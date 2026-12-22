'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import { toDbString } from '@/lib/utils'
import type { SerieRecibo, SerieReciboForm, SerieFactura } from '@/lib/types/proyectos'
import type { NombresVer } from '@/lib/registro-ver'
import { filaConNombres } from '@/lib/leer-nombres'
import { requirePermiso, getCuentaActiva, leerAcceso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { esSerieNotaAbono } from '@/lib/serie-nota-abono'
import { restringirProyecto } from '@/lib/acceso-proyecto'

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

// ─── Lectura ───────────────────────────────────────────────────────────────

export async function getSeriesFactura(empresa?: number, proyecto?: number): Promise<SerieFactura[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  let query = admin
    .schema('cartera')
    .from('t_serie_factura')
    .select('empresa, proyecto, serie')
    .eq('cuenta', acceso.cuenta)
    .order('empresa')
    .order('proyecto')
    .order('serie')
  const acotada = restringirProyecto(query, acceso, { empresa, proyecto })
  if (!acotada) return []
  query = acotada
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as SerieFactura[]
}

export async function getSeriesRecibos(empresa?: number, proyecto?: number): Promise<(SerieRecibo & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  let query = admin
    .schema('cartera')
    .from('v_serie_recibo_lista')
    .select('cuenta, empresa, proyecto, serie, serie_factura, dias_fecha, correlativo, formato, predeterminado, recibo_automatico, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha, empresa_nombre, proyecto_nombre')
    .eq('cuenta', acceso.cuenta)
    .order('empresa')
    .order('proyecto')
    .order('serie')
  const acotada = restringirProyecto(query, acceso, { empresa, proyecto })
  if (!acotada) return []
  query = acotada
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as SerieRecibo[]
}

export async function obtenerSerieRecibo(
  empresa: number,
  proyecto: number,
  serie: string,
): Promise<{ row?: SerieRecibo & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.SER_REC, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  return filaConNombres<SerieRecibo>(
    await clienteDatos(), cuenta, 't_serie_recibo',
    { cuenta, empresa, proyecto, serie }, 'cuenta, empresa, proyecto, serie, serie_factura, dias_fecha, correlativo, formato, predeterminado, recibo_automatico, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha',
    { empresa, proyecto },
  )
}

// ─── Escritura ─────────────────────────────────────────────────────────────

export async function createSerieRecibo(form: SerieReciboForm): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.SER_REC, 'agregar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance
  const auditUser = await getAuditUser()
  const serie = toDbString(form.serie)
  if (esSerieNotaAbono(serie)) return { error: 'La serie NA es exclusiva de Notas Abono.' }
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_serie_recibo', {
    p_cuenta: cuenta,
    p_empresa: form.empresa,
    p_proyecto: form.proyecto,
    p_serie: serie,
    p_serie_factura: form.serie_factura || null,
    p_dias_fecha: form.dias_fecha,
    p_correlativo: form.correlativo ?? 0,
    p_formato: form.formato,
    p_predeterminado: form.predeterminado,
    p_recibo_automatico: form.recibo_automatico,
    p_activo: form.activo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar la serie.' }

  return {}
}

export async function updateSerieRecibo(
  empresa: number,
  proyecto: number,
  serie: string,
  form: Partial<SerieReciboForm>,
  lastModified?: string,
): Promise<{ error?: string; row?: SerieRecibo }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.SER_REC, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  if (esSerieNotaAbono(serie)) return { error: 'La serie NA es exclusiva de Notas Abono.' }
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_actualizar_serie_recibo', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_serie: serie,
    p_serie_factura: form.serie_factura ?? '',
    p_dias_fecha: form.dias_fecha ?? 0,
    p_correlativo: form.correlativo ?? 0,
    p_formato: form.formato ?? 0,
    p_predeterminado: form.predeterminado ?? 0,
    p_recibo_automatico: form.recibo_automatico ?? 0,
    p_activo: form.activo ?? 0,
    p_modifico_fecha: lastModified,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string; row?: SerieRecibo } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo actualizar la serie de recibos.' }

  return { row: result.row }
}

export async function deleteSerieRecibo(
  empresa: number,
  proyecto: number,
  serie: string,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.SER_REC, 'eliminar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance

  if (esSerieNotaAbono(serie)) return { error: 'La serie NA es exclusiva de Notas Abono.' }
  const motivo = comentario.trim()
  if (!motivo) return { error: 'El comentario es obligatorio.' }
  if (motivo.length > 255) return { error: 'El comentario no puede tener mas de 255 caracteres.' }
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_serie_recibo', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_serie: serie,
    p_modifico_fecha: lastModified,
    p_comentario: motivo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar la serie de recibos.' }

  return {}
}
