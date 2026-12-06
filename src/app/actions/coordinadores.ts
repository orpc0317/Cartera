'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import type { Coordinador, CoordinadorForm } from '@/lib/types/proyectos'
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

// ─── Lectura ───────────────────────────────────────────────────────────────

export async function getCoordinadores(empresa?: number, proyecto?: number): Promise<(Coordinador & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  let query = admin
    .schema('cartera')
    .from('v_coordinador_lista')
    .select('cuenta, empresa, proyecto, supervisor, codigo, nombre, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha, empresa_nombre, proyecto_nombre, supervisor_nombre')
    .eq('cuenta', acceso.cuenta)
    .order('empresa').order('proyecto').order('nombre')
  const acotada = restringirProyecto(query, acceso, { empresa, proyecto })
  if (!acotada) return []
  query = acotada
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as Coordinador[]
}

export async function obtenerCoordinador(
  empresa: number,
  proyecto: number,
  codigo: number,
): Promise<{ row?: Coordinador & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.COO_CAT, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  return filaConNombres<Coordinador>(
    await clienteDatos(), cuenta, 't_coordinador',
    { cuenta, empresa, proyecto, codigo }, 'cuenta, empresa, proyecto, supervisor, codigo, nombre, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha',
    (row) => ({ empresa: row.empresa, proyecto: row.proyecto, supervisor: row.supervisor }),
  )
}

// ─── Crear ─────────────────────────────────────────────────────────────────

export async function createCoordinador(form: CoordinadorForm): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.COO_CAT, 'agregar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_coordinador', {
    p_cuenta: cuenta,
    p_empresa: form.empresa,
    p_proyecto: form.proyecto,
    p_supervisor: form.supervisor,
    p_nombre: form.nombre,
    p_activo: form.activo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar el coordinador.' }

  revalidatePath('/dashboard/promesas/coordinadores')
  revalidatePath('/dashboard')
  return {}
}

// ─── Actualizar ────────────────────────────────────────────────────────────

export async function updateCoordinador(
  empresa: number,
  proyecto: number,
  codigo: number,
  form: CoordinadorForm,
  lastModified?: string,
): Promise<{ error?: string; row?: Coordinador }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.COO_CAT, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_actualizar_coordinador', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_codigo: codigo,
    p_supervisor: form.supervisor,
    p_nombre: form.nombre,
    p_activo: form.activo,
    p_modifico_fecha: lastModified,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string; row?: Coordinador } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo actualizar el coordinador.' }

  revalidatePath('/dashboard/promesas/coordinadores')
  return { row: result.row }
}

// ─── Eliminar ──────────────────────────────────────────────────────────────

export async function deleteCoordinador(
  empresa: number,
  proyecto: number,
  codigo: number,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.COO_CAT, 'eliminar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance

  const motivo = comentario.trim()
  if (!motivo) return { error: 'El comentario es obligatorio.' }
  if (motivo.length > 255) return { error: 'El comentario no puede tener mas de 255 caracteres.' }
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_coordinador', {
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
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar el coordinador.' }

  revalidatePath('/dashboard/promesas/coordinadores')
  return {}
}
