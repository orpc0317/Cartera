'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import { getCuentaActiva, requirePermiso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { esSerieNotaAbono } from '@/lib/serie-nota-abono'
import { getPlanPago } from '@/app/actions/plan-pago'
import type { PromesaBusqueda } from '@/lib/types/pago-cuotas'
import type {
  RegistrarAbonoCapitalPayload, SaldoRubro, SaldosAbonoCapital,
} from '@/lib/types/abono-capital'

function textoBusqueda(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

function patronContiene(value: string) {
  const literal = value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
  return `%${literal}%`
}

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

function saldoVacio(): SaldoRubro {
  return { total: 0, pagado: 0, pendiente: 0 }
}

function sumarCapital(destino: SaldoRubro, capital: number, pagado: number) {
  destino.total = round2(destino.total + capital)
  destino.pagado = round2(destino.pagado + pagado)
  destino.pendiente = round2(destino.total - destino.pagado)
}

export async function buscarPromesas(
  empresa: number,
  proyecto: number,
  numero: number | null,
  cliente: string,
  referencia: string,
): Promise<{ data: PromesaBusqueda[]; error?: string }> {
  const guard = await requirePermiso(PERMISOS.ABO_CAP, 'consultar')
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

export async function getSaldosAbonoCapital(
  empresa: number,
  proyecto: number,
  promesa: number,
  fecha: string,
): Promise<{ saldos?: SaldosAbonoCapital; error?: string }> {
  const guard = await requirePermiso(PERMISOS.ABO_CAP, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesion no valida.' }
  if (!fecha) return { error: 'La fecha es requerida.' }

  const plan = await getPlanPago(empresa, proyecto, promesa)
  const db = await clienteDatos()
  const { data: proyectoRow, error: proyectoError } = await db
    .schema('cartera')
    .from('t_proyecto')
    .select('minimo_abono_capital')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('codigo', proyecto)
    .maybeSingle()
  if (proyectoError) return { error: proyectoError.message }

  const enganche = saldoVacio()
  const financiamiento = saldoVacio()
  const abono = saldoVacio()
  let interesPendiente = 0
  let moraPendiente = 0
  let otrosPendiente = 0
  let alDia = true

  const otrosPorCuota = new Map<string, number>()
  for (const o of plan.otros) {
    const key = `${o.tipo_cuota}-${o.cuota}`
    otrosPorCuota.set(key, round2((otrosPorCuota.get(key) ?? 0) + Math.max(0, (o.monto ?? 0) - (o.monto_pagado ?? 0))))
  }

  for (const c of plan.cuotas) {
    const capital = Number(c.capital ?? 0)
    const pagado = Number(c.capital_pagado ?? 0)
    if (c.tipo_cuota === 1) sumarCapital(enganche, capital, pagado)
    else if (c.tipo_cuota === 2) sumarCapital(financiamiento, capital, pagado)
    else if (c.tipo_cuota === 3) sumarCapital(abono, capital, pagado)

    const interes = Math.max(0, Number(c.interes ?? 0) - Number(c.interes_pagado ?? 0))
    const mora = Math.max(0, Number(c.mora ?? 0) - Number(c.mora_pagado ?? 0))
    const otros = otrosPorCuota.get(`${c.tipo_cuota}-${c.cuota}`) ?? 0
    interesPendiente = round2(interesPendiente + interes)
    moraPendiente = round2(moraPendiente + mora)
    otrosPendiente = round2(otrosPendiente + otros)

    if (c.fecha <= fecha) {
      const capitalPendiente = round2(capital - pagado)
      if (capitalPendiente > 0 || interes > 0 || mora > 0 || otros > 0) alDia = false
    }
  }

  const capital = saldoVacio()
  sumarCapital(capital, enganche.total + financiamiento.total + abono.total, enganche.pagado + financiamiento.pagado + abono.pagado)

  return {
    saldos: {
      enganche,
      financiamiento,
      abono,
      capital,
      interes_pendiente: interesPendiente,
      mora_pendiente: moraPendiente,
      otros_pendiente: otrosPendiente,
      al_dia: alDia && plan.cuotas.length > 0,
      minimo_abono_capital: Number(proyectoRow?.minimo_abono_capital ?? 0),
    },
  }
}

export async function registrarAbonoCapital(
  payload: RegistrarAbonoCapitalPayload,
): Promise<{ error?: string; numero_recibo?: number; promesa_pagada?: boolean }> {
  const guard = await requirePermiso(PERMISOS.ABO_CAP, 'agregar')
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
  if (!payload.monto || payload.monto <= 0) return { error: 'El monto a abonar debe ser mayor a cero.' }
  if (payload.abono_capital !== 1 && payload.abono_capital !== 2) {
    return { error: 'Selecciona si el abono reduce el numero de cuotas o el valor de la cuota.' }
  }
  if (!payload.modifico_fecha) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Sesion no valida.' }

  const admin = createAdminClient()

  const { data, error } = await admin
    .schema('cartera')
    .rpc('fn_registrar_abono_capital', {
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
      p_abono_capital:     payload.abono_capital,
    })

  if (error) return { error: error.message }

  const result = data as { numero_recibo?: number; promesa_pagada?: boolean; error?: string } | null
  if (result?.error && !result.numero_recibo) return { error: result.error }
  return { numero_recibo: result?.numero_recibo, promesa_pagada: result?.promesa_pagada }
}
