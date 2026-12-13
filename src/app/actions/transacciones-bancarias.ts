'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import type { TransaccionBancaria } from '@/lib/types/proyectos'
import type { NombresVer } from '@/lib/registro-ver'
import { leerNombres } from '@/lib/leer-nombres'
import { requirePermiso, leerAcceso } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { restringirProyecto } from '@/lib/acceso-proyecto'

// ─── Helpers ───────────────────────────────────────────────────────────────

async function getAuditUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { userId: null as string | null, email: null as string | null, nombre: null as string | null }
  const admin = createAdminClient()
  const { data } = await admin
    .schema('cartera')
    .from('t_usuario')
    .select('nombres, apellidos')
    .eq('userid', user.id)
    .maybeSingle()
  const nombre = data
    ? `${data.nombres ?? ''} ${data.apellidos ?? ''}`.trim() || null
    : null
  return { userId: user.id, email: user.email ?? null, nombre }
}

// ─── Lectura ──────────────────────────────────────────────────────────────

async function proyectosDeCuentaBancaria(
  empresa: number,
  cuentaBancaria: number,
): Promise<{ cuenta: string; esAdmin: boolean; proyectos: number[] } | { error: string }> {
  const acceso = await leerAcceso()
  if (!acceso) return { error: 'Sesión no válida.' }
  const admin = await clienteDatos()
  const consulta = admin
    .schema('cartera')
    .from('t_cuenta_bancaria')
    .select('proyecto')
    .eq('cuenta', acceso.cuenta)
    .eq('empresa', empresa)
    .eq('codigo', cuentaBancaria)
  const acotada = restringirProyecto(consulta, acceso, { empresa })
  if (!acotada) return { error: 'Acceso denegado.' }
  const { data, error } = await acotada
  if (error || !data || data.length === 0) return { error: 'Acceso denegado.' }
  return {
    cuenta: acceso.cuenta,
    esAdmin: acceso.esAdmin,
    proyectos: [...new Set(data.map((fila) => fila.proyecto as number))],
  }
}

const LIMITE_FILAS = 500

export type TransaccionFiltros = {
  fechaDesde?: string
  fechaHasta?: string
}

function haceDias(dias: number): string {
  const fecha = new Date()
  fecha.setUTCDate(fecha.getUTCDate() - dias)
  return fecha.toISOString().slice(0, 10)
}

export async function getTransaccionesBancarias(
  filtros: TransaccionFiltros = {},
): Promise<{ data: (TransaccionBancaria & NombresVer)[]; limitReached: boolean }> {
  const acceso = await leerAcceso()
  if (!acceso) return { data: [], limitReached: false }
  const admin = await clienteDatos()
  const desde = filtros.fechaDesde || haceDias(30)

  let consulta = admin
    .schema('cartera')
    .from('v_transaccion_bancaria_lista')
    .select('empresa, proyecto, cuenta_bancaria, numero_transaccion, tipo_transaccion, fecha, numero_documento, valor, estado, origen, a_nombre_de, comentario, partida, tipo_saldo, en_circulacion, fecha_conciliacion, tasa_cambio, cuenta_transferencia, transaccion_transferencia, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha, empresa_nombre, proyecto_nombre, cuenta_bancaria_nombre')
    .eq('cuenta', acceso.cuenta)
    .gte('fecha', desde)
  if (filtros.fechaHasta) consulta = consulta.lte('fecha', filtros.fechaHasta)
  consulta = consulta
    .order('fecha', { ascending: false })
    .order('numero_transaccion', { ascending: false })
    .limit(LIMITE_FILAS + 1)
  const acotada = restringirProyecto(consulta, acceso)
  if (!acotada) return { data: [], limitReached: false }
  const { data, error } = await acotada

  if (error) throw new Error(error.message)
  const rows = (data ?? []) as (TransaccionBancaria & NombresVer)[]
  const limitReached = rows.length > LIMITE_FILAS
  return { data: limitReached ? rows.slice(0, LIMITE_FILAS) : rows, limitReached }
}

export async function obtenerTransaccionBancaria(
  empresa: number,
  cuentaBancaria: number,
  numeroTransaccion: string,
): Promise<{ row?: TransaccionBancaria & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.TRX_BAN, 'consultar')
  if (guard) return guard
  const alcance = await proyectosDeCuentaBancaria(empresa, cuentaBancaria)
  if ('error' in alcance) return alcance
  const admin = await clienteDatos()
  let consulta = admin
    .schema('cartera')
    .from('t_transaccion_bancaria')
    .select('empresa, proyecto, cuenta_bancaria, numero_transaccion, tipo_transaccion, fecha, numero_documento, valor, estado, origen, a_nombre_de, comentario, partida, tipo_saldo, en_circulacion, fecha_conciliacion, tasa_cambio, cuenta_transferencia, transaccion_transferencia, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha')
    .eq('cuenta', alcance.cuenta)
    .eq('empresa', empresa)
    .eq('cuenta_bancaria', cuentaBancaria)
    .eq('numero_transaccion', numeroTransaccion)
  if (!alcance.esAdmin) consulta = consulta.in('proyecto', alcance.proyectos)
  const { data, error } = await consulta.maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'Registro no encontrado.' }
  const row = data as TransaccionBancaria & { proyecto?: number }
  const nombres = await leerNombres(admin, alcance.cuenta, {
    empresa,
    proyecto: row.proyecto,
    cuentaBancaria,
  })
  return { row: { ...row, ...nombres } }
}

export type ReciboDeTransaccion = {
  serie: string
  numero: number
  fecha: string
  cliente_nombre: string
  tipo: 'Reserva' | 'Otros'
  moneda: string
  monto: number
}

export async function getRecibosDeTransaccion(
  empresa: number,
  cuentaBancaria: number,
  numeroTransaccion: string,
): Promise<{ data?: ReciboDeTransaccion[]; error?: string }> {
  const guard = await requirePermiso(PERMISOS.TRX_BAN, 'consultar')
  if (guard) return guard
  const alcance = await proyectosDeCuentaBancaria(empresa, cuentaBancaria)
  if ('error' in alcance) return alcance
  if (!alcance.cuenta) return { error: 'Sesion no valida.' }

  const admin = await clienteDatos()
  let consulta = admin
    .schema('cartera')
    .from('v_recibo_caja_lista')
    .select('serie, numero, fecha, cliente, cliente_nombre, reserva, moneda, monto')
    .eq('cuenta', alcance.cuenta)
    .eq('empresa', empresa)
    .eq('cuenta_deposito', cuentaBancaria)
    .eq('transaccion_bancaria', numeroTransaccion)
    .order('serie', { ascending: true })
    .order('numero', { ascending: true })
  if (!alcance.esAdmin) consulta = consulta.in('proyecto', alcance.proyectos)
  const { data, error } = await consulta
  if (error) return { error: error.message }

  const filas: ReciboDeTransaccion[] = (data ?? []).map((row) => ({
    serie: String(row.serie ?? ''),
    numero: Number(row.numero ?? 0),
    fecha: String(row.fecha ?? ''),
    cliente_nombre: (row.cliente_nombre as string | null) || (row.cliente ? String(row.cliente) : ''),
    tipo: Number(row.reserva ?? 0) > 0 ? 'Reserva' : 'Otros',
    moneda: String(row.moneda ?? ''),
    monto: Number(row.monto ?? 0),
  }))
  return { data: filas }
}

// ─── Anular ───────────────────────────────────────────────────────────────

export async function anularTransaccionBancaria(
  empresa: number,
  proyecto: number,
  cuentaBancaria: number,
  numeroTransaccion: string,
  fechaModifico: string,
  comentario: string,
): Promise<{ error?: string }> {
  const permCheck = await requirePermiso(PERMISOS.TRX_BAN, 'eliminar')
  if (permCheck) return permCheck
  const alcance = await proyectosDeCuentaBancaria(empresa, cuentaBancaria)
  if ('error' in alcance) return alcance
  if (!alcance.esAdmin && !alcance.proyectos.includes(proyecto)) return { error: 'Acceso denegado.' }
  if (!fechaModifico) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  const nota = comentario.trim()
  if (!nota) return { error: 'El comentario es requerido.' }

  const audit = await getAuditUser()
  if (!audit.userId) return { error: 'Sesión no válida.' }

  const admin = createAdminClient()
  const { error } = await admin.schema('cartera').rpc('fn_anular_transaccion_bancaria', {
    p_cuenta: alcance.cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_cuenta_bancaria: cuentaBancaria,
    p_numero_transaccion: numeroTransaccion,
    p_fecha_modifico: fechaModifico,
    p_usuario: audit.userId,
    p_usuario_email: audit.email,
    p_usuario_nombre: audit.nombre,
    p_comentario: nota,
  })

  if (error) return { error: error.message }

  revalidatePath('/dashboard/bancos/operaciones/transacciones')
  return {}
}

// ─── Eliminar ─────────────────────────────────────────────────────────────

export async function eliminarTransaccionBancaria(
  empresa: number,
  proyecto: number,
  cuentaBancaria: number,
  numeroTransaccion: string,
  fechaModifico: string,
  comentario: string,
): Promise<{ error?: string }> {
  const permCheck = await requirePermiso(PERMISOS.TRX_BAN, 'eliminar')
  if (permCheck) return permCheck
  const alcance = await proyectosDeCuentaBancaria(empresa, cuentaBancaria)
  if ('error' in alcance) return alcance
  if (!alcance.esAdmin && !alcance.proyectos.includes(proyecto)) return { error: 'Acceso denegado.' }
  if (!fechaModifico) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  const nota = comentario.trim()
  if (!nota) return { error: 'El comentario es obligatorio.' }
  if (nota.length > 255) return { error: 'El comentario no puede tener mas de 255 caracteres.' }

  const audit = await getAuditUser()
  if (!audit.userId) return { error: 'Sesión no válida.' }

  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_transaccion_bancaria', {
    p_cuenta: alcance.cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_cuenta_bancaria: cuentaBancaria,
    p_numero_transaccion: numeroTransaccion,
    p_fecha_modifico: fechaModifico,
    p_comentario: nota,
    p_usuario: audit.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar la transacción.' }

  revalidatePath('/dashboard/bancos/operaciones/transacciones')
  return {}
}
