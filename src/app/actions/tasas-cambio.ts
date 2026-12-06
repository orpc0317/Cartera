'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import type { TasaCambio, TasaCambioForm, TasaCambioGrupo } from '@/lib/types/tasas-cambio'
import type { NombresVer } from '@/lib/registro-ver'
import { leerNombres } from '@/lib/leer-nombres'
import { requirePermiso, getCuentaActiva, leerAcceso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { restringirProyecto } from '@/lib/acceso-proyecto'
export type { TasaCambio, TasaCambioForm } from '@/lib/types/tasas-cambio'

async function getAuditUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { userId: null, email: null, nombre: null }
  const { data } = await supabase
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

export async function getTasasCambio(): Promise<(TasaCambio & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  const consulta = admin
    .schema('cartera')
    .from('v_tasa_cambio_lista')
    .select('cuenta, empresa, proyecto, moneda, fecha, tasa_cambio, agrego_usuario, agrego_fecha, empresa_nombre, proyecto_nombre')
    .eq('cuenta', acceso.cuenta)
    .order('empresa', { ascending: true })
    .order('proyecto', { ascending: true })
    .order('moneda', { ascending: true })
    .order('fecha', { ascending: false })
  const acotada = restringirProyecto(consulta, acceso)
  if (!acotada) return []
  const { data, error } = await acotada
  if (error) throw new Error(error.message)
  return (data ?? []) as TasaCambio[]
}

export type GrupoTasasVer = TasaCambioGrupo & NombresVer & { historial: TasaCambio[] }

export async function obtenerGrupoTasas(
  empresa: number,
  proyecto: number,
  moneda: string,
): Promise<{ row?: GrupoTasasVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.TSC_CAT, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const admin = await clienteDatos()
  const { data, error } = await admin
    .schema('cartera')
    .from('t_moneda_tasa_cambio')
    .select('cuenta, empresa, proyecto, moneda, fecha, tasa_cambio, agrego_usuario, agrego_fecha')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('moneda', moneda)
    .order('fecha', { ascending: false })
  if (error) return { error: error.message }
  const historial = (data ?? []) as TasaCambio[]
  const nombres = await leerNombres(admin, cuenta, { empresa, proyecto })
  const primera = historial[0]
  return {
    row: {
      empresa,
      proyecto,
      moneda,
      ultima_fecha: primera?.fecha ?? '',
      ultima_tasa: primera?.tasa_cambio ?? 0,
      historial,
      ...nombres,
    },
  }
}

export async function createTasaCambio(form: TasaCambioForm): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.TSC_CAT, 'agregar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance

  if (!form.tasa_cambio || Number(form.tasa_cambio) <= 0)
    return { error: 'La tasa de cambio debe ser mayor a cero.' }

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_tasa_cambio', {
    p_cuenta: cuenta,
    p_empresa: form.empresa,
    p_proyecto: form.proyecto,
    p_moneda: form.moneda,
    p_fecha: form.fecha,
    p_tasa_cambio: Number(form.tasa_cambio),
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar la tasa de cambio.' }

  return {}
}

export async function deleteTasaCambio(
  empresa: number,
  proyecto: number,
  moneda: string,
  fecha: string,
  comentario: string,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.TSC_CAT, 'eliminar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance

  const motivo = comentario.trim()
  if (!motivo) return { error: 'El comentario es obligatorio.' }
  if (motivo.length > 255) return { error: 'El comentario no puede tener mas de 255 caracteres.' }

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_tasa_cambio', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_moneda: moneda,
    p_fecha: fecha,
    p_comentario: motivo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar la tasa.' }

  return {}
}
