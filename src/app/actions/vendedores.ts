'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import type { Vendedor, VendedorForm } from '@/lib/types/proyectos'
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

export async function getVendedores(empresa?: number, proyecto?: number): Promise<(Vendedor & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  let query = admin
    .schema('cartera')
    .from('v_vendedor_lista')
    .select('cuenta, empresa, proyecto, codigo, nombre, coordinador, userid, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha, empresa_nombre, proyecto_nombre, coordinador_nombre')
    .eq('cuenta', acceso.cuenta)
    .order('empresa').order('proyecto').order('nombre')
  const acotada = restringirProyecto(query, acceso, { empresa, proyecto })
  if (!acotada) return []
  query = acotada
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as Vendedor[]
}

export async function obtenerVendedor(
  empresa: number,
  proyecto: number,
  codigo: number,
): Promise<{ row?: Vendedor & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.VEN_CAT, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  return filaConNombres<Vendedor>(
    await clienteDatos(), cuenta, 't_vendedor',
    { cuenta, empresa, proyecto, codigo }, 'cuenta, empresa, proyecto, codigo, nombre, coordinador, userid, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha',
    (row) => ({ empresa: row.empresa, proyecto: row.proyecto, coordinador: row.coordinador ?? 0 }),
  )
}

// ─── Crear ─────────────────────────────────────────────────────────────────

export async function createVendedor(form: VendedorForm): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.VEN_CAT, 'agregar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_vendedor', {
    p_cuenta: cuenta,
    p_empresa: form.empresa,
    p_proyecto: form.proyecto,
    p_nombre: form.nombre,
    p_coordinador: form.coordinador ?? 0,
    p_activo: form.activo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar el vendedor.' }

  revalidatePath('/dashboard/promesas/vendedores')
  revalidatePath('/dashboard')
  return {}
}

// ─── Actualizar ────────────────────────────────────────────────────────────

export async function updateVendedor(
  empresa: number,
  proyecto: number,
  codigo: number,
  form: Partial<VendedorForm>,
  lastModified?: string,
): Promise<{ error?: string; row?: Vendedor }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.VEN_CAT, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_actualizar_vendedor', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_codigo: codigo,
    p_nombre: form.nombre ?? '',
    p_coordinador: form.coordinador ?? 0,
    p_activo: form.activo ?? 0,
    p_modifico_fecha: lastModified,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string; row?: Vendedor } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo actualizar el vendedor.' }

  revalidatePath('/dashboard/promesas/vendedores')
  return { row: result.row }
}

// ─── Eliminar ──────────────────────────────────────────────────────────────

export async function deleteVendedor(
  empresa: number,
  proyecto: number,
  codigo: number,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.VEN_CAT, 'eliminar')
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
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_vendedor', {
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
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar el vendedor.' }

  revalidatePath('/dashboard/promesas/vendedores')
  return {}
}
