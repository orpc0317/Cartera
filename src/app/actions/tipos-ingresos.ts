'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import { toDbString } from '@/lib/utils'
import type { TipoIngreso, TipoIngresoForm } from '@/lib/types/tipos-ingresos'
import type { NombresVer } from '@/lib/registro-ver'
import { filaConNombres } from '@/lib/leer-nombres'
import { requirePermiso, getCuentaActiva, leerAcceso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { restringirProyecto } from '@/lib/acceso-proyecto'

// ─── Helpers privados ─────────────────────────────────────────────────────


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

export async function getTiposIngresos(): Promise<(TipoIngreso & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  const consulta = admin
    .schema('cartera')
    .from('v_tipo_ingreso_lista')
    .select('cuenta, empresa, proyecto, codigo, nombre, etiqueta, forma_pago, monto, moneda, hasta_monto, facturacion_item, facturacion_descripcion, mora, impuesto, editable, fijo, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha, empresa_nombre, proyecto_nombre')
    .eq('cuenta', acceso.cuenta)
    .order('empresa')
    .order('proyecto')
    .order('nombre')
  const acotada = restringirProyecto(consulta, acceso)
  if (!acotada) return []
  const { data, error } = await acotada
  if (error) throw new Error(error.message)
  return (data ?? []) as TipoIngreso[]
}

export async function obtenerTipoIngreso(
  empresa: number,
  proyecto: number,
  codigo: number,
): Promise<{ row?: TipoIngreso & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.TIN_CAT, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  return filaConNombres<TipoIngreso>(
    await clienteDatos(), cuenta, 't_tipo_ingreso',
    { cuenta, empresa, proyecto, codigo }, 'cuenta, empresa, proyecto, codigo, nombre, etiqueta, forma_pago, monto, moneda, hasta_monto, facturacion_item, facturacion_descripcion, mora, impuesto, editable, fijo, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha',
    { empresa, proyecto },
  )
}

// ─── Escritura ─────────────────────────────────────────────────────────────

export async function createTipoIngreso(
  form: TipoIngresoForm,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.TIN_CAT, 'agregar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_tipo_ingreso', {
    p_cuenta: cuenta,
    p_empresa: form.empresa,
    p_proyecto: form.proyecto,
    p_nombre: toDbString(form.nombre),
    p_etiqueta: stripAccents(form.etiqueta),
    p_forma_pago: form.forma_pago,
    p_moneda: form.moneda,
    p_monto: form.monto,
    p_hasta_monto: form.hasta_monto,
    p_facturacion_item: form.facturacion_item ? toDbString(form.facturacion_item) : '',
    p_facturacion_descripcion: form.facturacion_descripcion ? toDbString(form.facturacion_descripcion) : '',
    p_mora: form.mora,
    p_impuesto: form.impuesto,
    p_editable: form.editable,
    p_activo: form.activo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar el tipo de ingreso.' }

  return {}
}

export async function updateTipoIngreso(
  empresa: number,
  proyecto: number,
  codigo: number,
  form: TipoIngresoForm,
  lastModified?: string,
): Promise<{ error?: string; row?: TipoIngreso }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.TIN_CAT, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_actualizar_tipo_ingreso', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_codigo: codigo,
    p_nombre: toDbString(form.nombre),
    p_etiqueta: stripAccents(form.etiqueta),
    p_forma_pago: form.forma_pago,
    p_moneda: form.moneda,
    p_monto: form.monto,
    p_hasta_monto: form.hasta_monto,
    p_facturacion_item: form.facturacion_item ? toDbString(form.facturacion_item) : '',
    p_facturacion_descripcion: form.facturacion_descripcion ? toDbString(form.facturacion_descripcion) : '',
    p_mora: form.mora,
    p_impuesto: form.impuesto,
    p_editable: form.editable,
    p_activo: form.activo,
    p_modifico_fecha: lastModified,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string; row?: TipoIngreso } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo actualizar el tipo de ingreso.' }

  return { row: result.row }
}

export async function deleteTipoIngreso(
  empresa: number,
  proyecto: number,
  codigo: number,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.TIN_CAT, 'eliminar')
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
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_tipo_ingreso', {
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
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar el tipo de ingreso.' }

  return {}
}

// ─── Utilidades ────────────────────────────────────────────────────────────

/** Quita tildes pero NO convierte a mayúsculas (para el campo etiqueta). */
function stripAccents(s: string): string {
  return s
    .trim()
    .replace(/[áà]/gi, (m) => m === m.toUpperCase() ? 'A' : 'a')
    .replace(/[éè]/gi, (m) => m === m.toUpperCase() ? 'E' : 'e')
    .replace(/[íì]/gi, (m) => m === m.toUpperCase() ? 'I' : 'i')
    .replace(/[óò]/gi, (m) => m === m.toUpperCase() ? 'O' : 'o')
    .replace(/[úùü]/gi, (m) => m === m.toUpperCase() ? 'U' : 'u')
}
