'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import type { TipoDocumento, TipoDocumentoForm } from '@/lib/types/tipos-documento'
import type { NombresVer } from '@/lib/registro-ver'
import { filaConNombres } from '@/lib/leer-nombres'
import { requirePermiso, getCuentaActiva, leerAcceso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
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

async function writeAudit(
  opts: {
    tabla: string
    operacion: 'INSERT' | 'UPDATE' | 'DELETE'
    cuenta: string
    registroId: Record<string, unknown>
    datoAntes: Record<string, unknown> | null
    datoDespues: Record<string, unknown> | null
    userId: string | null
    email: string | null
    nombre: string | null
  },
) {
  const admin = createAdminClient()
  await admin.schema('cartera').from('t_audit_log').insert({
    tabla: opts.tabla,
    operacion: opts.operacion,
    cuenta: opts.cuenta,
    registro_id: opts.registroId,
    datos_antes: opts.datoAntes,
    datos_despues: opts.datoDespues,
    usuario_id: opts.userId,
    usuario_email: opts.email,
    usuario_nombre: opts.nombre,
  })
}

export async function getTiposDocumento(empresa?: number, proyecto?: number): Promise<(TipoDocumento & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  let query = admin
    .schema('cartera')
    .from('v_tipo_documento_lista')
    .select('cuenta, empresa, proyecto, codigo, descripcion, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha, empresa_nombre, proyecto_nombre')
    .eq('cuenta', acceso.cuenta)
    .order('empresa')
    .order('proyecto')
    .order('descripcion')
  const acotada = restringirProyecto(query, acceso, { empresa, proyecto })
  if (!acotada) return []
  query = acotada
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as TipoDocumento[]
}

export async function obtenerTipoDocumento(
  empresa: number,
  proyecto: number,
  codigo: number,
): Promise<{ row?: TipoDocumento & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.TDO_CAT, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  return filaConNombres<TipoDocumento>(
    await clienteDatos(), cuenta, 't_tipo_documento',
    { cuenta, empresa, proyecto, codigo },
    'cuenta, empresa, proyecto, codigo, descripcion, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha',
    { empresa, proyecto },
  )
}

export async function createTipoDocumento(form: TipoDocumentoForm): Promise<{ error?: string }> {
  const guard = await requirePermiso(PERMISOS.TDO_CAT, 'agregar')
  if (guard) return guard
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance

  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const [auditUser, admin] = [await getAuditUser(), await clienteDatos()]

  const { data: max } = await admin
    .schema('cartera')
    .from('t_tipo_documento')
    .select('codigo')
    .eq('cuenta', cuenta)
    .eq('empresa', form.empresa)
    .eq('proyecto', form.proyecto)
    .order('codigo', { ascending: false })
    .limit(1)
    .maybeSingle()

  const codigo = (max?.codigo ?? 0) + 1
  const now = new Date().toISOString()

  // Validar descripcion duplicada dentro del mismo proyecto
  const { data: existente } = await admin
    .schema('cartera')
    .from('t_tipo_documento')
    .select('codigo')
    .eq('cuenta', cuenta)
    .eq('empresa', form.empresa)
    .eq('proyecto', form.proyecto)
    .eq('descripcion', form.descripcion.trim())
    .maybeSingle()
  if (existente) return { error: 'Ya existe un tipo de documento con esa descripcion en este proyecto.' }

  const { data, error } = await admin
    .schema('cartera')
    .from('t_tipo_documento')
    .insert({
      ...form,
      cuenta,
      codigo,
      agrego_usuario: auditUser.userId,
      agrego_fecha: now,
      modifico_usuario: auditUser.userId,
      modifico_fecha: now,
    })
    .select()
    .single()

  if (error) return { error: error.message }

  await writeAudit({
    tabla: 't_tipo_documento', operacion: 'INSERT', cuenta,
    registroId: { empresa: form.empresa, proyecto: form.proyecto, codigo },
    datoAntes: null, datoDespues: data as Record<string, unknown>,
    ...auditUser,
  })

  revalidatePath('/dashboard/generales/tipos-documento')
  return {}
}

export async function updateTipoDocumento(
  empresa: number,
  proyecto: number,
  codigo: number,
  descripcion: string,
  lastModified?: string,
): Promise<{ error?: string; row?: TipoDocumento }> {
  const guard = await requirePermiso(PERMISOS.TDO_CAT, 'modificar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance

  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const [auditUser, admin] = [await getAuditUser(), await clienteDatos()]

  const { data: oldRow } = await admin
    .schema('cartera')
    .from('t_tipo_documento')
    .select('cuenta, empresa, proyecto, codigo, descripcion, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('codigo', codigo)
    .single()

  // Validar descripcion duplicada (excluyendo el propio registro)
  const { data: existente } = await admin
    .schema('cartera')
    .from('t_tipo_documento')
    .select('codigo')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('descripcion', descripcion.trim())
    .neq('codigo', codigo)
    .maybeSingle()
  if (existente) return { error: 'Ya existe un tipo de documento con esa descripcion en este proyecto.' }

  const now = new Date().toISOString()

  let query = admin
    .schema('cartera')
    .from('t_tipo_documento')
    .update({ descripcion: descripcion.trim(), modifico_usuario: auditUser.userId, modifico_fecha: now })
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('codigo', codigo)

  if (lastModified) query = query.eq('modifico_fecha', lastModified)

  const { error, data } = await query.select()
  if (error) return { error: error.message }
  if (lastModified && (!data || data.length === 0)) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  await writeAudit({
    tabla: 't_tipo_documento', operacion: 'UPDATE', cuenta,
    registroId: { empresa, proyecto, codigo },
    datoAntes: oldRow as Record<string, unknown> | null,
    datoDespues: data?.[0] as Record<string, unknown> | null,
    ...auditUser,
  })

  revalidatePath('/dashboard/generales/tipos-documento')
  return { row: data[0] as TipoDocumento }
}

export async function deleteTipoDocumento(
  empresa: number,
  proyecto: number,
  codigo: number,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const guard = await requirePermiso(PERMISOS.TDO_CAT, 'eliminar')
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
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_tipo_documento', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_codigo: codigo,
    p_modifico_fecha: lastModified,
    p_comentario: motivo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar el tipo de documento.' }

  revalidatePath('/dashboard/generales/tipos-documento')
  return {}
}
