'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteDatos } from '@/lib/supabase/datos'
import { toDbString } from '@/lib/utils'
import type { Proyecto, ProyectoForm, ProyectoMoneda } from '@/lib/types/proyectos'
import type { NombresVer } from '@/lib/registro-ver'
import { leerNombres } from '@/lib/leer-nombres'
import { requirePermiso, getCuentaActiva, leerAcceso, exigirProyecto, exigirEmpresa } from '@/app/actions/permisos'
import { restringirProyecto } from '@/lib/acceso-proyecto'
import { PERMISOS } from '@/lib/permisos'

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

const COLUMNAS_PROYECTO = 'cuenta, empresa, codigo, nombre, direccion_pais, direccion_departamento, direccion_municipio, direccion, codigo_postal, telefono1, telefono2, mora_automatica, fijar_parametros_mora, forma_mora, interes_mora, fijo_mora, mora_enganche, dias_gracia, dias_afectos, inicio_calculo_mora, calcular_mora_antes, minimo_mora, minimo_abono_capital, inicio_abono_capital_estricto, promesa_vencida, promesa_correlativo, visibilidad_ventas, visibilidad_cobros, logo_url, agrego_usuario, agrego_fecha, modifico_usuario, modifico_fecha'

type FilaProyecto = Omit<Proyecto, 'moneda'>
type ClienteLectura = Awaited<ReturnType<typeof clienteDatos>>

async function monedaPredeterminada(
  admin: ClienteLectura,
  cuenta: string,
  empresa: number,
  proyecto: number,
): Promise<{ moneda?: string; error?: string }> {
  const { data, error } = await admin
    .schema('cartera')
    .from('t_proyecto_moneda')
    .select('moneda')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('predeterminado', 1)
    .limit(1)
  if (error) return { error: error.message }
  return { moneda: data?.[0]?.moneda ?? '' }
}

function conMoneda(fila: FilaProyecto, moneda: string): Proyecto {
  return { ...fila, moneda }
}

export async function getProyectos(empresa?: number): Promise<(Proyecto & NombresVer)[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  const consulta = admin
    .schema('cartera')
    .from('v_proyecto_lista')
    .select(`${COLUMNAS_PROYECTO}, moneda, empresa_nombre, pais_nombre, departamento_nombre, municipio_nombre`)
    .eq('cuenta', acceso.cuenta)
    .order('nombre')
  const acotada = restringirProyecto(
    consulta,
    acceso,
    { empresa },
    { empresa: 'empresa', proyecto: 'codigo' },
  )
  if (!acotada) return []
  const { data, error } = await acotada
  if (error) throw new Error(error.message)
  return (data ?? []) as (Proyecto & NombresVer)[]
}

export type ProyectoVer = Proyecto & NombresVer & { monedas_del_proyecto?: ProyectoMoneda[] }

export async function obtenerProyecto(empresa: number, codigo: number): Promise<{ row?: ProyectoVer; error?: string }> {
  const guard = await requirePermiso(PERMISOS.PRO_CAT, 'consultar')
  if (guard) return guard
  const alcance = await exigirProyecto(empresa, codigo)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const admin = await clienteDatos()
  const { data, error } = await admin
    .schema('cartera')
    .from('t_proyecto')
    .select(COLUMNAS_PROYECTO)
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('codigo', codigo)
    .maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'Registro no encontrado.' }
  const row = data as FilaProyecto
  const [monedasResult, nombres] = await Promise.all([
    admin.schema('cartera').from('t_proyecto_moneda').select('cuenta, empresa, proyecto, moneda, predeterminado, activo, agrego_usuario, agrego_fecha')
      .eq('cuenta', cuenta).eq('empresa', empresa).eq('proyecto', codigo)
      .order('predeterminado', { ascending: false }).order('moneda'),
    leerNombres(admin, cuenta, {
      empresa,
      pais: row.direccion_pais ?? '',
      departamento: row.direccion_departamento ?? '',
      municipio: row.direccion_municipio ?? '',
    }),
  ])
  if (monedasResult.error) return { error: monedasResult.error.message }
  const monedas = (monedasResult.data ?? []) as ProyectoMoneda[]
  const predeterminada = monedas.find((item) => item.predeterminado === 1)?.moneda ?? ''
  return {
    row: { ...conMoneda(row, predeterminada), ...nombres, monedas_del_proyecto: monedas },
  }
}

export async function getProyectosUsuario(empresa?: number): Promise<Proyecto[]> {
  return getProyectos(empresa)
}

export async function createProyecto(form: ProyectoForm): Promise<{ error?: string; codigo?: number }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.PRO_CAT, 'agregar')
  if (permCheck) return permCheck
  const alcance = await exigirEmpresa(form.empresa)
  if (alcance) return alcance
  const auditUser = await getAuditUser()

  const STR_FIELDS = ['nombre', 'direccion_pais', 'direccion_departamento', 'direccion_municipio', 'direccion', 'codigo_postal'] as const
  const normalized: ProyectoForm = { ...form }
  for (const key of STR_FIELDS) {
    if (typeof normalized[key] === 'string') {
      (normalized as Record<string, unknown>)[key] = toDbString(normalized[key] as string)
    }
  }

  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_proyecto', {
    p_cuenta: cuenta,
    p_empresa: normalized.empresa,
    p_nombre: normalized.nombre,
    p_direccion_pais: normalized.direccion_pais,
    p_direccion_departamento: normalized.direccion_departamento,
    p_direccion_municipio: normalized.direccion_municipio,
    p_direccion: normalized.direccion,
    p_codigo_postal: normalized.codigo_postal,
    p_telefono1: normalized.telefono1,
    p_telefono2: normalized.telefono2 ?? '',
    p_mora_automatica: normalized.mora_automatica,
    p_fijar_parametros_mora: normalized.fijar_parametros_mora,
    p_forma_mora: normalized.forma_mora,
    p_interes_mora: normalized.interes_mora,
    p_fijo_mora: normalized.fijo_mora,
    p_mora_enganche: normalized.mora_enganche,
    p_dias_gracia: normalized.dias_gracia,
    p_dias_afectos: normalized.dias_afectos,
    p_inicio_calculo_mora: normalized.inicio_calculo_mora,
    p_calcular_mora_antes: normalized.calcular_mora_antes,
    p_minimo_mora: normalized.minimo_mora,
    p_minimo_abono_capital: normalized.minimo_abono_capital,
    p_inicio_abono_capital_estricto: normalized.inicio_abono_capital_estricto,
    p_promesa_vencida: normalized.promesa_vencida,
    p_promesa_correlativo: normalized.promesa_correlativo,
    p_visibilidad_ventas: normalized.visibilidad_ventas,
    p_visibilidad_cobros: normalized.visibilidad_cobros,
    p_logo_url: normalized.logo_url ?? '',
    p_moneda: normalized.moneda,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string; codigo?: number } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar el proyecto.' }

  revalidatePath('/dashboard/proyectos/proyectos')
  revalidatePath('/dashboard')
  return { codigo: result.codigo }
}

export async function updateProyecto(
  empresa: number,
  codigo: number,
  form: Partial<ProyectoForm>,
  lastModified?: string,
): Promise<{ error?: string; row?: Proyecto }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.PRO_CAT, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, codigo)
  if (alcance) return alcance
  const [auditUser, admin] = [await getAuditUser(), await clienteDatos()]

  const { data: oldRow } = await admin
    .schema('cartera')
    .from('t_proyecto')
    .select(COLUMNAS_PROYECTO)
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('codigo', codigo)
    .single()

  const now = new Date().toISOString()

  const STR_FIELDS = ['nombre', 'direccion_pais', 'direccion_departamento', 'direccion_municipio', 'direccion', 'codigo_postal'] as const
  const normalized: Partial<ProyectoForm> = { ...form }
  for (const key of STR_FIELDS) {
    if (typeof normalized[key] === 'string') {
      (normalized as Record<string, unknown>)[key] = toDbString(normalized[key] as string)
    }
  }

  // Validar nombre duplicado dentro de la misma empresa (excluyendo el registro actual)
  if (normalized.nombre) {
    const { data: existente } = await admin
      .schema('cartera')
      .from('t_proyecto')
      .select('codigo')
      .eq('cuenta', cuenta)
      .eq('empresa', empresa)
      .eq('nombre', normalized.nombre)
      .neq('codigo', codigo)
      .maybeSingle()
    if (existente) return { error: 'Ya existe un proyecto con ese nombre en esta empresa.' }
  }

  const { moneda: _moneda, ...proyectoPayload } = normalized
  const predeterminada = await monedaPredeterminada(admin, cuenta, empresa, codigo)
  if (predeterminada.error) return { error: predeterminada.error }

  let query = admin
    .schema('cartera')
    .from('t_proyecto')
    .update({ ...proyectoPayload, modifico_usuario: auditUser.userId, modifico_fecha: now })
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('codigo', codigo)

  if (lastModified) query = query.eq('modifico_fecha', lastModified)

  const { error, data } = await query.select()
  if (error) return { error: error.message }
  if (lastModified && (!data || data.length === 0)) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  await writeAudit({
    tabla: 't_proyecto', operacion: 'UPDATE', cuenta,
    registroId: { empresa, codigo },
    datoAntes: oldRow as Record<string, unknown> | null,
    datoDespues: data?.[0] as Record<string, unknown> | null,
    ...auditUser,
  })

  revalidatePath('/dashboard/proyectos/proyectos')
  return { row: conMoneda(data[0] as FilaProyecto, predeterminada.moneda ?? '') }
}

export async function deleteProyecto(
  empresa: number,
  codigo: number,
  comentario: string,
  lastModified?: string,
): Promise<{ error?: string }> {
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.PRO_CAT, 'eliminar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, codigo)
  if (alcance) return alcance

  const motivo = comentario.trim()
  if (!motivo) return { error: 'El comentario es obligatorio.' }
  if (motivo.length > 255) return { error: 'El comentario no puede tener mas de 255 caracteres.' }
  if (!lastModified) {
    return { error: 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.' }
  }

  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_eliminar_proyecto', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_codigo: codigo,
    p_modifico_fecha: lastModified,
    p_comentario: motivo,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo eliminar el proyecto.' }

  revalidatePath('/dashboard/proyectos/proyectos')
  revalidatePath('/dashboard')
  return {}
}

// ─── Logo ──────────────────────────────────────────────────────────────────

const LOGO_ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
const LOGO_MAX_BYTES = 5 * 1024 * 1024 // 5 MB
const LOGO_BUCKET = 'project-logos'

/** Verifica que los primeros bytes del archivo coincidan con el tipo MIME declarado. */
function verifyMagicBytes(buffer: Uint8Array, mimeType: string): boolean {
  switch (mimeType) {
    case 'image/png':
      return (
        buffer[0] === 0x89 && buffer[1] === 0x50 &&
        buffer[2] === 0x4E && buffer[3] === 0x47
      )
    case 'image/jpeg':
      return buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
        buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50
      )
    case 'image/svg+xml':
      return true // SVG es texto XML; no tiene magic bytes fijos
    default:
      return false
  }
}

/** Extrae la ruta relativa al bucket desde una URL pública de Supabase Storage. */
function extractStoragePath(publicUrl: string, bucket: string): string | null {
  try {
    const marker = `/storage/v1/object/public/${bucket}/`
    const idx = publicUrl.indexOf(marker)
    return idx >= 0 ? decodeURIComponent(publicUrl.slice(idx + marker.length)) : null
  } catch { return null }
}

export async function uploadProjectLogo(
  formData: FormData,
  oldUrl?: string,
): Promise<{ url?: string; error?: string }> {
  const file = formData.get('file') as File | null
  if (!file || file.size === 0) return { error: 'Archivo no recibido.' }

  // Validar MIME type contra lista blanca
  if (!LOGO_ALLOWED_TYPES.includes(file.type))
    return { error: 'Formato no permitido. Use PNG, JPG, WebP o SVG.' }

  // Validar tamaño
  if (file.size > LOGO_MAX_BYTES)
    return { error: 'El archivo supera el tamaño máximo de 5 MB.' }

  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const permCheck = await requirePermiso(PERMISOS.PRO_CAT, 'modificar')
  if (permCheck) return permCheck

  // Leer bytes antes de subir para verificar magic bytes
  const arrayBuffer = await file.arrayBuffer()
  const buffer = new Uint8Array(arrayBuffer)

  // Verificar magic bytes — el file.type puede ser falsificado desde el cliente
  if (!verifyMagicBytes(buffer, file.type))
    return { error: 'El contenido del archivo no coincide con el tipo declarado.' }

  // Nombre de archivo generado — nunca usar el nombre original del usuario
  const ext = file.type === 'image/svg+xml' ? 'svg' : file.type.split('/')[1]
  const path = `${cuenta}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`

  const admin = createAdminClient()
  const { error } = await admin.storage
    .from(LOGO_BUCKET)
    .upload(path, buffer, { contentType: file.type, upsert: false })

  if (error) return { error: error.message }

  // Eliminar archivo anterior (best-effort — no falla si no existe o si la URL es inválida)
  if (oldUrl) {
    const oldPath = extractStoragePath(oldUrl, LOGO_BUCKET)
    if (oldPath) await admin.storage.from(LOGO_BUCKET).remove([oldPath]).catch(() => {})
  }

  const { data } = admin.storage.from(LOGO_BUCKET).getPublicUrl(path)
  return { url: data.publicUrl }
}

// ─── Monedas por Proyecto ─────────────────────────────────────────────────────

export async function getProyectoMonedas(): Promise<ProyectoMoneda[]> {
  const acceso = await leerAcceso()
  if (!acceso) return []
  const admin = await clienteDatos()
  const consulta = admin
    .schema('cartera')
    .from('t_proyecto_moneda')
    .select('cuenta, empresa, proyecto, moneda, predeterminado, activo, agrego_usuario, agrego_fecha')
    .eq('cuenta', acceso.cuenta)
    .order('predeterminado', { ascending: false })
    .order('moneda')
  const acotada = restringirProyecto(consulta, acceso)
  if (!acotada) return []
  const { data, error } = await acotada
  if (error) throw new Error(error.message)
  return (data ?? []) as ProyectoMoneda[]
}

export async function addProyectoMoneda(
  empresa: number,
  proyecto: number,
  moneda: string,
): Promise<{ error?: string }> {
  const permCheck = await requirePermiso(PERMISOS.PRO_CAT, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const auditUser = await getAuditUser()
  const admin = createAdminClient()
  const { data, error } = await admin.schema('cartera').rpc('fn_agregar_proyecto_moneda', {
    p_cuenta: cuenta,
    p_empresa: empresa,
    p_proyecto: proyecto,
    p_moneda: moneda,
    p_usuario: auditUser.userId,
  })
  if (error) return { error: error.message }
  const result = data as { ok: boolean; error?: string } | null
  if (!result?.ok) return { error: result?.error ?? 'No se pudo agregar la moneda.' }

  revalidatePath('/dashboard/proyectos/proyectos')
  return {}
}

export async function toggleProyectoMonedaActivo(
  empresa: number,
  proyecto: number,
  moneda: string,
  nuevoActivo: number,
): Promise<{ error?: string }> {
  const permCheck = await requirePermiso(PERMISOS.PRO_CAT, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const [auditUser, admin] = [await getAuditUser(), await clienteDatos()]

  const { data: row } = await admin
    .schema('cartera')
    .from('t_proyecto_moneda')
    .select('cuenta, empresa, proyecto, moneda, predeterminado, activo, agrego_usuario, agrego_fecha')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('moneda', moneda)
    .maybeSingle()

  if (!row) return { error: 'Moneda no encontrada en el proyecto.' }
  if (nuevoActivo === 0 && row.predeterminado === 1)
    return { error: 'No se puede desactivar la moneda predeterminada del proyecto.' }

  const { error } = await admin
    .schema('cartera')
    .from('t_proyecto_moneda')
    .update({ activo: nuevoActivo })
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('moneda', moneda)

  if (error) return { error: error.message }

  await writeAudit({
    tabla: 't_proyecto_moneda', operacion: 'UPDATE', cuenta,
    registroId: { empresa, proyecto, moneda },
    datoAntes: row as Record<string, unknown>,
    datoDespues: { ...row, activo: nuevoActivo } as Record<string, unknown>,
    ...auditUser,
  })

  revalidatePath('/dashboard/proyectos/proyectos')
  return {}
}

export async function setProyectoMonedaPredeterminada(
  empresa: number,
  proyecto: number,
  moneda: string,
): Promise<{ error?: string }> {
  const permCheck = await requirePermiso(PERMISOS.PRO_CAT, 'modificar')
  if (permCheck) return permCheck
  const alcance = await exigirProyecto(empresa, proyecto)
  if (alcance) return alcance
  const cuenta = await getCuentaActiva()
  if (!cuenta) return { error: 'Sesión no válida.' }
  const admin = await clienteDatos()

  const { data: row } = await admin
    .schema('cartera')
    .from('t_proyecto_moneda')
    .select('activo, predeterminado')
    .eq('cuenta', cuenta)
    .eq('empresa', empresa)
    .eq('proyecto', proyecto)
    .eq('moneda', moneda)
    .maybeSingle()

  if (!row) return { error: 'Moneda no encontrada en el proyecto.' }

  // La moneda predeterminada se fija al crear el proyecto y no puede modificarse.
  return { error: 'La moneda predeterminada del proyecto no puede cambiarse.' }
}
