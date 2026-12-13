'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import { getCuentaActiva, exigirProyecto, leerAcceso, requirePermiso } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { restringirProyecto } from '@/lib/acceso-proyecto'
import { calcularSaldos, fechaIso, mensajeFecha, validarEnganche, type CuotaSaldo } from '@/lib/renegociacion-calculo'
import type { NombresVer } from '@/lib/registro-ver'
import type { Promesa } from '@/lib/types/promesas'
import type { PromesaVigente, RenegociacionInput, RenegociacionLista, SaldoRenegociacion } from '@/lib/types/renegociaciones'

const LIMITE = 500

function textoBusqueda(value: string) {
  return value.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

function patronContiene(value: string) {
  const literal = value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
  return `%${literal}%`
}

const COLUMNAS_LISTA = 'cuenta, empresa, proyecto, promesa, apartir_de, enganche_condiciones, enganche_monto, enganche_primer, enganche_plazo, enganche_mora, financiamiento_forma, financiamiento_monto, financiamiento_plazo, financiamiento_fecha_primera_cuota, financiamiento_tasa_interes, mora_forma, mora_tasa_interes, mora_fijo, mora_dias_afectos, mora_dias_gracia, version, estado, incluye_capital, incluye_interes, incluye_mora, saldo_capital, saldo_interes, saldo_mora, saldos, moneda, manzana, lote, empresa_nombre, proyecto_nombre, cliente_nombre'

const COLUMNAS_PROMESA = 'cuenta, empresa, proyecto, numero, fecha, cliente, manzana, lote, moneda, interes_anual, forma_mora, interes_mora, fijo_mora, mora_enganche, dias_gracia, dias_afectos, forma_financiamiento, fecha_financiamiento, monto_financiamiento, plazo_financiamiento, monto_enganche, primer_enganche, plazo_enganche, estado, modifico_fecha, cliente_nombre'

export async function getRenegociaciones(): Promise<{ data: RenegociacionLista[]; limitReached: boolean }> {
  const acceso = await leerAcceso()
  if (!acceso) return { data: [], limitReached: false }
  const query = (await clienteDatos())
    .schema('cartera')
    .from('v_renegociacion_lista')
    .select(COLUMNAS_LISTA)
    .eq('cuenta', acceso.cuenta)
    .order('apartir_de', { ascending: false })
    .order('promesa', { ascending: false })
    .limit(LIMITE + 1)
  const acotada = restringirProyecto(query, acceso, {})
  if (!acotada) return { data: [], limitReached: false }
  const { data, error } = await acotada
  if (error) throw new Error(error.message)
  const rows = (data ?? []) as RenegociacionLista[]
  const limitReached = rows.length > LIMITE
  return { data: limitReached ? rows.slice(0, LIMITE) : rows, limitReached }
}

export async function buscarPromesasVigentes(
  empresa: number,
  proyecto: number,
  numero: number | null,
  cliente: string,
  referencia: string,
): Promise<{ data: PromesaVigente[]; error?: string }> {
  const guard = await requirePermiso(PERMISOS.REN_OPE, 'consultar')
  if (guard) return { data: [], error: guard.error }
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { data: [], error: 'Sesión no válida.' }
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
    .select('empresa, proyecto, numero, referencia, fecha, cliente, manzana, lote, cliente_nombre, fase_nombre')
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
      cliente: row.cliente as number,
      cliente_nombre: (row.cliente_nombre as string) ?? '',
      fase_nombre: (row.fase_nombre as string) ?? '',
      manzana: (row.manzana as string) ?? '',
      lote: (row.lote as string) ?? '',
    })),
  }
}

export async function obtenerSaldoRenegociacion(
  empresa: number,
  proyecto: number,
  promesa: number,
  fecha: string,
): Promise<{ saldo?: SaldoRenegociacion; error?: string }> {
  const guard = await requirePermiso(PERMISOS.REN_OPE, 'consultar')
  if (guard) return guard
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const corte = fechaIso(fecha)
  if (!corte) return { error: 'La fecha es requerida.' }

  const db = await clienteDatos()
  const [promesaRes, planRes, reciboRes, proyectoRes] = await Promise.all([
    db.schema('cartera').from('v_promesa_lista').select(COLUMNAS_PROMESA)
      .eq('cuenta', cuenta).eq('empresa', empresa).eq('proyecto', proyecto).eq('numero', promesa).maybeSingle(),
    db.schema('cartera').from('t_plan_pago')
      .select('tipo_cuota, cuota, fecha, capital, capital_pagado, interes, interes_pagado, mora, mora_pagado, renegociada')
      .eq('cuenta', cuenta).eq('empresa', empresa).eq('proyecto', proyecto).eq('promesa', promesa),
    db.schema('cartera').from('t_recibo_caja').select('fecha')
      .eq('cuenta', cuenta).eq('empresa', empresa).eq('proyecto', proyecto).eq('promesa', promesa).neq('estado', 99)
      .order('fecha', { ascending: false }).limit(1),
    db.schema('cartera').from('t_proyecto')
      .select('fijar_parametros_mora, forma_mora, interes_mora, fijo_mora, dias_gracia, dias_afectos')
      .eq('cuenta', cuenta).eq('empresa', empresa).eq('codigo', proyecto).maybeSingle(),
  ])
  if (promesaRes.error) return { error: promesaRes.error.message }
  if (reciboRes.error) return { error: reciboRes.error.message }
  if (proyectoRes.error) return { error: proyectoRes.error.message }
  if (!promesaRes.data) return { error: 'Promesa no encontrada.' }
  if (!proyectoRes.data) return { error: 'Proyecto no encontrado.' }

  let cuotas = (planRes.data ?? []) as CuotaSaldo[]
  if (planRes.error?.message.includes('renegociada')) {
    const sinMarca = await db.schema('cartera').from('t_plan_pago')
      .select('tipo_cuota, cuota, fecha, capital, capital_pagado, interes, interes_pagado, mora, mora_pagado')
      .eq('cuenta', cuenta).eq('empresa', empresa).eq('proyecto', proyecto).eq('promesa', promesa)
    if (sinMarca.error) return { error: sinMarca.error.message }
    cuotas = (sinMarca.data ?? []) as CuotaSaldo[]
  } else if (planRes.error) {
    return { error: planRes.error.message }
  }

  const row = promesaRes.data as Promesa & NombresVer
  const fechaRecibo = (reciboRes.data?.[0]?.fecha as string | undefined) ?? null
  const saldos = calcularSaldos(cuotas, corte, row.fecha, fechaRecibo)
  const bloqueo = row.estado !== 1
    ? 'Solo se puede renegociar una promesa vigente.'
    : mensajeFecha(corte, saldos)

  return {
    saldo: {
      condiciones: {
        forma_financiamiento: row.forma_financiamiento,
        interes_anual: Number(row.interes_anual),
        plazo_financiamiento: row.plazo_financiamiento,
        fecha_financiamiento: row.fecha_financiamiento,
        monto_financiamiento: Number(row.monto_financiamiento),
        monto_enganche: Number(row.monto_enganche),
        primer_enganche: Number(row.primer_enganche),
        plazo_enganche: row.plazo_enganche,
        forma_mora: row.forma_mora,
        interes_mora: Number(row.interes_mora),
        fijo_mora: Number(row.fijo_mora),
        dias_gracia: row.dias_gracia,
        dias_afectos: row.dias_afectos,
        mora_enganche: row.mora_enganche,
        moneda: row.moneda,
        fecha: fechaIso(row.fecha),
        modifico_fecha: row.modifico_fecha ?? '',
        estado: row.estado,
        numero: row.numero,
        cliente_nombre: row.cliente_nombre ?? '',
        manzana: row.manzana,
        lote: row.lote,
      },
      enganche: saldos.enganche,
      financiamiento: saldos.financiamiento,
      total: saldos.total,
      pisoPlan: saldos.pisoPlan,
      pisoRecibo: saldos.pisoRecibo,
      fechaMinima: saldos.fechaMinima,
      bloqueo,
      moraEditable: proyectoRes.data.fijar_parametros_mora === 1,
      moraProyecto: {
        forma_mora: proyectoRes.data.forma_mora,
        interes_mora: Number(proyectoRes.data.interes_mora),
        fijo_mora: Number(proyectoRes.data.fijo_mora),
        dias_gracia: proyectoRes.data.dias_gracia,
        dias_afectos: proyectoRes.data.dias_afectos,
      },
    },
  }
}

export async function createRenegociacion(
  input: RenegociacionInput,
): Promise<{ error?: string; monto?: number; cuota?: number; plazo?: number }> {
  const guard = await requirePermiso(PERMISOS.REN_OPE, 'agregar')
  if (guard) return guard
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const alcance = await exigirProyecto(input.empresa, input.proyecto)
  if (alcance) return alcance
  if (!input.modificoFecha) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  if (!input.promesa) return { error: 'Selecciona una promesa.' }
  if (!Number.isInteger(input.plazo) || input.plazo < 0 || input.plazo > 600) {
    return { error: 'El plazo debe estar entre 0 y 600.' }
  }
  if (input.interesAnual < 0) return { error: 'El interes anual debe ser mayor o igual a cero.' }
  if (input.formaFinanciamiento !== 1) return { error: 'La forma de calculo no esta disponible.' }
  if (!Number.isFinite(input.otros) || input.otros < 0) return { error: 'Otros debe ser mayor o igual a cero.' }
  if (input.fijoMora < 0 || input.fijoMora > 32767 || (input.fijoMora > 0 && !Number.isInteger(input.fijoMora))) {
    return { error: 'El monto de mora debe ser un numero entero.' }
  }
  const enganche = input.incluyeEnganche
    ? validarEnganche(input.montoEnganche, input.plazoEnganche, input.primerEnganche, Number.MAX_SAFE_INTEGER)
    : null
  if (enganche) return { error: enganche.mensaje }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Sesión no válida.' }

  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_renegociar_promesa', {
    p_cuenta: cuenta,
    p_empresa: input.empresa,
    p_proyecto: input.proyecto,
    p_promesa: input.promesa,
    p_fecha: fechaIso(input.fecha),
    p_fecha_pago: fechaIso(input.fechaPago),
    p_incluye_enganche: input.incluyeEnganche ? 1 : 0,
    p_incluye_capital: input.incluyeCapital ? 1 : 0,
    p_incluye_interes: input.incluyeInteres ? 1 : 0,
    p_incluye_mora: input.incluyeMora ? 1 : 0,
    p_otros: input.otros,
    p_monto_enganche: input.incluyeEnganche ? input.montoEnganche : 0,
    p_primer_enganche: input.incluyeEnganche ? input.primerEnganche : 0,
    p_plazo_enganche: input.incluyeEnganche && input.montoEnganche > 0 ? input.plazoEnganche : 0,
    p_mora_enganche: input.incluyeEnganche ? input.moraEnganche : 0,
    p_forma_financiamiento: input.formaFinanciamiento,
    p_interes_anual: input.interesAnual,
    p_plazo: input.plazo,
    p_forma_mora: input.formaMora,
    p_interes_mora: input.interesMora,
    p_fijo_mora: input.fijoMora,
    p_dias_gracia: input.diasGracia,
    p_dias_afectos: input.diasAfectos,
    p_modifico_fecha: input.modificoFecha,
    p_usuario: user.id,
  })
  if (error) return { error: error.message }
  const result = data as { ok?: boolean; error?: string; monto?: number; cuota?: number; plazo?: number } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo registrar la renegociacion.' }
  return { monto: Number(result.monto), cuota: Number(result.cuota), plazo: Number(result.plazo) }
}
