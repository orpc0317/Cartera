'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import type { SerieFactura, SerieFacturaForm } from '@/lib/types/series-facturas'
import type { NombresVer } from '@/lib/registro-ver'
import { filaConNombres } from '@/lib/leer-nombres'
import { requirePermiso, getCuentaActiva, leerAcceso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { restringirProyecto } from '@/lib/acceso-proyecto'

const COLUMNS = 'cuenta, empresa, proyecto, serie, gface, id_docto_gface, establecimiento, dispositivo, carpeta_dtes, formato, predeterminado, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha'

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()
}

function blankToNull(value: string | null | undefined): string | null {
  if (value == null) return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

function asSmallint(value: number, label: string): { error: string } | { value: number } {
  if (!Number.isInteger(value) || value < 0 || value > 32767) {
    return { error: `${label} debe ser un entero entre 0 y 32767.` }
  }
  return { value }
}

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

function parseForm(form: SerieFacturaForm): { error: string } | {
  value: {
    serie: string
    gface: number
    id_docto_gface: string | null
    establecimiento: number
    dispositivo: number
    carpeta_dtes: string | null
    formato: number
    predeterminado: number
    activo: number
  }
} {
  if (!form.empresa) return { error: 'La empresa es requerida.' }
  if (!form.proyecto) return { error: 'El proyecto es requerido.' }
  const serie = normalizeText(form.serie ?? '')
  if (!serie) return { error: 'La serie es requerida.' }

  const formato = asSmallint(form.formato, 'Formato')
  if ('error' in formato) return formato
  const establecimiento = asSmallint(form.establecimiento, 'Establecimiento')
  if ('error' in establecimiento) return establecimiento
  const dispositivo = asSmallint(form.dispositivo, 'Dispositivo')
  if ('error' in dispositivo) return dispositivo
  if (!Number.isInteger(form.gface) || form.gface < 0) {
    return { error: 'El certificador seleccionado no es valido.' }
  }

  return {
    value: {
      serie,
      gface: form.gface,
      id_docto_gface: blankToNull(normalizeText(form.id_docto_gface ?? '')),
      establecimiento: establecimiento.value,
      dispositivo: dispositivo.value,
      carpeta_dtes: blankToNull(form.carpeta_dtes),
      formato: formato.value,
      predeterminado: form.predeterminado === 1 ? 1 : 0,
      activo: form.activo === 1 ? 1 : 0,
    },
  }
}

function refrescar() {
  revalidatePath('/dashboard/cuentas-cobrar/series-facturas')
  revalidatePath('/dashboard/cuentas-cobrar/series-recibos')
}

export async function getSeriesFacturas(): Promise<(SerieFactura & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  const consulta = admin
    .schema('cartera')
    .from('v_serie_factura_lista')
    .select(`${COLUMNS}, empresa_nombre, proyecto_nombre, gface_nombre`)
    .eq('cuenta', acceso.cuenta)
    .order('empresa')
    .order('proyecto')
    .order('serie')
  const acotada = restringirProyecto(consulta, acceso)
  if (!acotada) return []
  const { data, error } = await acotada
  if (error) throw new Error(error.message)
  return data as (SerieFactura & NombresVer)[]
}

export async function obtenerSerieFactura(
  empresa: number,
  proyecto: number,
  serie: string,
): Promise<{ row?: SerieFactura & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.SER_FAC, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  return filaConNombres<SerieFactura>(
    await clienteDatos(), cuenta, 't_serie_factura',
    { cuenta, empresa, proyecto, serie }, COLUMNS,
    (row) => ({ empresa: row.empresa, proyecto: row.proyecto, gface: row.gface }),
  )
}

export async function createSerieFactura(form: SerieFacturaForm): Promise<{ error?: string }> {
  const guard = await requirePermiso(PERMISOS.SER_FAC, 'agregar')
  if (guard) return guard
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance

  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }

  const parsed = parseForm(form)
  if ('error' in parsed) return parsed
  const value = parsed.value

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_serie_factura', {
    p_cuenta: cuenta,
    p_empresa: form.empresa,
    p_proyecto: form.proyecto,
    p_serie: value.serie,
    p_gface: value.gface,
    p_id_docto_gface: value.id_docto_gface,
    p_establecimiento: value.establecimiento,
    p_dispositivo: value.dispositivo,
    p_carpeta_dtes: value.carpeta_dtes,
    p_formato: value.formato,
    p_predeterminado: value.predeterminado,
    p_activo: value.activo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar la serie.' }

  refrescar()
  return {}
}

export async function updateSerieFactura(
  empresa: number,
  proyecto: number,
  serie: string,
  form: SerieFacturaForm,
  lastModified?: string,
): Promise<{ error?: string; row?: SerieFactura }> {
  const guard = await requirePermiso(PERMISOS.SER_FAC, 'modificar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance

  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }

  const parsed = parseForm(form)
  if ('error' in parsed) return parsed
  const value = parsed.value
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_actualizar_serie_factura', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_serie: serie,
    p_gface: value.gface,
    p_id_docto_gface: value.id_docto_gface,
    p_establecimiento: value.establecimiento,
    p_dispositivo: value.dispositivo,
    p_carpeta_dtes: value.carpeta_dtes,
    p_formato: value.formato,
    p_predeterminado: value.predeterminado,
    p_activo: value.activo,
    p_modifico_fecha: lastModified,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string; row?: SerieFactura } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo actualizar la serie.' }

  refrescar()
  return { row: result.row }
}

export async function deleteSerieFactura(
  empresa: number,
  proyecto: number,
  serie: string,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const guard = await requirePermiso(PERMISOS.SER_FAC, 'eliminar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance

  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }

  const motivo = comentario.trim()
  if (!motivo) return { error: 'El comentario es obligatorio.' }
  if (motivo.length > 255) return { error: 'El comentario no puede tener mas de 255 caracteres.' }
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_serie_factura', {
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
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar la serie de facturas.' }

  refrescar()
  return {}
}
