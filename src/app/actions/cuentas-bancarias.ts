'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import { toDbString } from '@/lib/utils'
import type { CuentaBancaria, CuentaBancariaForm } from '@/lib/types/proyectos'
import type { NombresVer } from '@/lib/registro-ver'
import { filaConNombres } from '@/lib/leer-nombres'
import { requirePermiso, getCuentaActiva, leerAcceso, exigirProyecto } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { restringirProyecto } from '@/lib/acceso-proyecto'

// ─── Helpers (mirrored from bancos.ts) ────────────────────────────────────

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

export async function getCuentasBancarias(
  empresa?: number,
  proyecto?: number,
): Promise<(CuentaBancaria & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  let query = admin
    .schema('cartera')
    .from('v_cuenta_bancaria_lista')
    .select('cuenta, empresa, proyecto, codigo, numero, nombre, banco, moneda, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha, empresa_nombre, proyecto_nombre, banco_nombre')
    .eq('cuenta', acceso.cuenta)
    .order('nombre')
  const acotada = restringirProyecto(query, acceso, { empresa, proyecto })
  if (!acotada) return []
  query = acotada
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data as CuentaBancaria[]
}

export async function obtenerCuentaBancaria(
  empresa: number,
  proyecto: number,
  codigo: number,
): Promise<{ row?: CuentaBancaria & NombresVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.CUE_BAN, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  return filaConNombres<CuentaBancaria>(
    await clienteDatos(), cuenta, 't_cuenta_bancaria',
    { cuenta, empresa, proyecto, codigo }, 'cuenta, empresa, proyecto, codigo, numero, nombre, banco, moneda, activo, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha',
    (row) => ({ empresa: row.empresa, proyecto: row.proyecto, banco: row.banco }),
  )
}

// ─── Escritura ─────────────────────────────────────────────────────────────

export async function createCuentaBancaria(
  form: CuentaBancariaForm,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.CUE_BAN, 'agregar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(form.empresa, form.proyecto)
  if (alcance) return alcance
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_cuenta_bancaria', {
    p_cuenta: cuenta,
    p_empresa: form.empresa,
    p_proyecto: form.proyecto,
    p_banco: form.banco,
    p_numero: toDbString(form.numero),
    p_nombre: toDbString(form.nombre),
    p_moneda: form.moneda,
    p_activo: form.activo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar la cuenta bancaria.' }

  revalidatePath('/dashboard/bancos/cuentas-bancarias')
  return {}
}

export async function updateCuentaBancaria(
  empresa: number,
  proyecto: number,
  codigo: number,
  form: Partial<CuentaBancariaForm>,
  lastModified?: string,
): Promise<{ error?: string; row?: CuentaBancaria }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.CUE_BAN, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_actualizar_cuenta_bancaria', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_codigo: codigo,
    p_banco: form.banco ?? 0,
    p_numero: toDbString(form.numero ?? ''),
    p_nombre: toDbString(form.nombre ?? ''),
    p_moneda: form.moneda ?? '',
    p_activo: form.activo ?? 0,
    p_modifico_fecha: lastModified,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string; row?: CuentaBancaria } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo actualizar la cuenta bancaria.' }

  revalidatePath('/dashboard/bancos/cuentas-bancarias')
  return { row: result.row }
}

export async function deleteCuentaBancaria(
  empresa: number,
  proyecto: number,
  codigo: number,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.CUE_BAN, 'eliminar')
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
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_cuenta_bancaria', {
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
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar la cuenta bancaria.' }

  revalidatePath('/dashboard/bancos/cuentas-bancarias')
  return {}
}
