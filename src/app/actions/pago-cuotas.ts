'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import { getCuentaActiva, requirePermiso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { esSerieNotaAbono } from '@/lib/serie-nota-abono'
import { getPlanPago } from '@/app/actions/plan-pago'
import type {
  PromesaBusqueda, PlanPagoPendiente, CuotaPendiente, RegistrarPagoCuotasPayload,
} from '@/lib/types/pago-cuotas'

function textoBusqueda(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

function patronContiene(value: string) {
  const literal = value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
  return `%${literal}%`
}

// ─── Identificar Promesa ────────────────────────────────────────────────────

/**
 * Busca Promesas vigentes (estado = 1) dentro de una empresa/proyecto ya
 * seleccionados, por numero, referencia, codigo de cliente o nombre de
 * cliente. Un cliente puede tener mas de una promesa, por lo que se
 * devuelve la lista completa de coincidencias para que el usuario elija
 * la correcta.
 */
export async function buscarPromesas(
  empresa: number,
  proyecto: number,
  numero: number | null,
  cliente: string,
  referencia: string,
): Promise<{ data: PromesaBusqueda[]; error?: string }> {
  const guard = await requirePermiso(PERMISOS.PAG_CUO, 'consultar')
  if (guard) return { data: [], error: guard.error }
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { data: [], error: 'Sesion no valida.' }
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return { data: [], error: alcance.error }
  const texto = cliente.trim().replace(/[%_]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  const ref = textoBusqueda(referencia)
  if (numero == null && !texto && !ref) return { data: [], error: 'Indica el cliente, la promesa o la referencia.' }
  if (numero != null && (!Number.isInteger(numero) || numero <= 0)) {
    return { data: [], error: 'El numero de promesa debe ser entero.' }
  }

  const db = await clienteDatos()
  let query = db.schema('cartera').from('v_promesa_lista')
    .select('empresa, proyecto, numero, referencia, fecha, cliente, fase, manzana, lote, moneda, cliente_nombre, fase_nombre, modifico_fecha')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('estado', 1)
    .order('cliente_nombre', { ascending: true })
    .order('numero', { ascending: true })
    .limit(50)
  if (numero != null) query = query.eq('numero', numero)
  if (ref) query = query.ilike('referencia', patronContiene(ref))
  if (texto) {
    query = /^\d+$/.test(texto)
      ? query.or(`cliente.eq.${Number(texto)},cliente_nombre.ilike.%${texto}%`)
      : query.ilike('cliente_nombre', `%${texto}%`)
  }
  const { data, error } = await query
  if (error) return { data: [], error: error.message }
  return {
    data: (data ?? []).map((row) => ({
      empresa: row.empresa as number,
      proyecto: row.proyecto as number,
      numero: row.numero as number,
      referencia: (row.referencia as string) ?? '',
      fecha: row.fecha as string,
      cliente_codigo: row.cliente as number,
      cliente_nombre: (row.cliente_nombre as string) ?? '',
      fase: row.fase as number,
      fase_nombre: (row.fase_nombre as string) ?? '',
      manzana: (row.manzana as string) ?? '',
      lote: (row.lote as string) ?? '',
      moneda: (row.moneda as string) ?? '',
      modifico_fecha: (row.modifico_fecha as string) ?? '',
    })),
  }
}

// ─── Cuotas pendientes de una Promesa ──────────────────────────────────────

/**
 * Reutiliza getPlanPago (plan-pago.ts) y lo transforma a saldos pendientes
 * (monto - monto_pagado por rubro), filtrando las cuotas ya pagadas
 * (estado = 2). El orden ya viene correcto desde getPlanPago: tipo_cuota
 * (1 Enganche, 2 Financiamiento) y luego cuota ascendente.
 */
export async function getCuotasPendientes(
  empresa: number,
  proyecto: number,
  promesa: number,
): Promise<{ plan?: PlanPagoPendiente; error?: string }> {
  const guard = await requirePermiso(PERMISOS.PAG_CUO, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const plan = await getPlanPago(empresa, proyecto, promesa)

  const otrosPorCuota = new Map<string, Map<number, number>>()
  for (const o of plan.otros) {
    const key = `${o.tipo_cuota}-${o.cuota}`
    if (!otrosPorCuota.has(key)) otrosPorCuota.set(key, new Map())
    otrosPorCuota.get(key)!.set(o.tipo_otros, (o.monto ?? 0) - (o.monto_pagado ?? 0))
  }

  const cuotas: CuotaPendiente[] = plan.cuotas
    .filter((c) => c.estado !== 2)
    .map((c) => {
      const saldoCuota = (c.capital - c.capital_pagado) + (c.interes - c.interes_pagado)
      const saldoMora  = c.mora - c.mora_pagado
      const otrosMap   = otrosPorCuota.get(`${c.tipo_cuota}-${c.cuota}`) ?? new Map<number, number>()
      const otros      = plan.otrosColumnas.map((col) => ({
        codigo:   col.codigo,
        etiqueta: col.etiqueta,
        saldo:    otrosMap.get(col.codigo) ?? 0,
      }))
      const saldoOtrosTotal = otros.reduce((s, o) => s + o.saldo, 0)
      return {
        tipo_cuota:  c.tipo_cuota,
        cuota:       c.cuota,
        fecha:       c.fecha,
        saldo_cuota: saldoCuota,
        otros,
        saldo_mora:  saldoMora,
        saldo_total: saldoCuota + saldoOtrosTotal + saldoMora,
      }
    })

  return { plan: { cuotas, otrosColumnas: plan.otrosColumnas } }
}

// ─── Grabar el recibo (Pasos 1-4) ───────────────────────────────────────────

/**
 * Registra el pago de cuotas sobre el Plan de Pagos de una Promesa vigente.
 * Delega el recibo, los saldos, el lock del encabezado y el historial a
 * cartera.fn_registrar_pago_cuotas. Si un paso falla, no queda nada.
 */
export async function registrarPagoCuotas(
  payload: RegistrarPagoCuotasPayload,
): Promise<{ error?: string; numero_recibo?: number; promesa_pagada?: boolean }> {
  const guard = await requirePermiso(PERMISOS.PAG_CUO, 'agregar')
  if (guard) return guard
  const alcance = await exigirProyecto(payload.empresa, payload.proyecto)
  if (alcance) return alcance

  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesion no valida.' }

  if (!payload.empresa || !payload.proyecto || !payload.promesa)
    return { error: 'Selecciona una promesa valida.' }
  if (!payload.serie) return { error: 'Selecciona la serie de recibo.' }
  if (esSerieNotaAbono(payload.serie)) return { error: 'La serie NA es exclusiva de Notas Abono.' }
  if (!payload.fecha) return { error: 'La fecha es requerida.' }
  if (!payload.cobrador) return { error: 'Selecciona el cobrador.' }
  if (!payload.forma_pago) return { error: 'Selecciona la forma de pago.' }
  if (!payload.moneda) return { error: 'Selecciona la moneda.' }
  if (!payload.tasa_cambio || payload.tasa_cambio <= 0) return { error: 'No hay tasa de cambio valida para la moneda seleccionada.' }
  if (!payload.monto || payload.monto <= 0) return { error: 'El monto a pagar debe ser mayor a cero.' }
  if (!payload.modifico_fecha) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Sesion no valida.' }

  const admin = createAdminClient()

  const { data, error } = await admin
    .schema('cartera')
    .rpc('fn_registrar_pago_cuotas', {
      p_cuenta:            cuenta,
      p_empresa:           payload.empresa,
      p_proyecto:          payload.proyecto,
      p_promesa:           payload.promesa,
      p_serie:             payload.serie,
      p_numero:            payload.numero || 0,
      p_fecha:             payload.fecha,
      p_cobrador:          payload.cobrador,
      p_forma_pago:        payload.forma_pago,
      p_banco:             payload.banco || 0,
      p_numero_cuenta:     payload.numero_cuenta || null,
      p_numero_documento:  payload.numero_documento || null,
      p_cuenta_bancaria:   payload.cuenta_bancaria || 0,
      p_moneda:            payload.moneda,
      p_tasa_cambio:       payload.tasa_cambio,
      p_monto:             payload.monto,
      p_cliente_nombre:    payload.cliente_nombre,
      p_usuario:           user.id,
      p_modifico_fecha:    payload.modifico_fecha,
    })

  if (error) return { error: error.message }

  const result = data as { numero_recibo?: number; promesa_pagada?: boolean; error?: string } | null
  if (result?.error && !result.numero_recibo) return { error: result.error }
  return { numero_recibo: result?.numero_recibo, promesa_pagada: result?.promesa_pagada }
}
