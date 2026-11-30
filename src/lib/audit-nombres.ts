import { prepararNombres, type NombresAuditoria, type PedidoNombre } from '@/lib/audit-codigos'

type Fila = Record<string, unknown>

type Resultado = { data: Fila[] | null; error: { message: string } | null }

type Filtro = PromiseLike<Resultado> & {
  eq: (columna: string, valor: string | number) => Filtro
  in: (columna: string, valores: readonly (string | number)[]) => Filtro
  limit: (n: number) => Filtro
}

export type AdminAuditoria = {
  schema: (nombre: string) => {
    from: (tabla: string) => {
      select: (columnas: string) => Filtro
    }
  }
}

type Entrada = {
  id: number
  datos_antes: Record<string, unknown> | null
  datos_despues: Record<string, unknown> | null
}

type PedidoConId = PedidoNombre & { id: number }

export async function resolverNombresAuditoria(
  admin: AdminAuditoria,
  cuenta: string,
  tabla: string,
  entradas: Entrada[],
): Promise<Map<number, NombresAuditoria>> {
  const salida = new Map<number, NombresAuditoria>()
  const grupos = new Map<string, PedidoConId[]>()
  for (const entrada of entradas) {
    const preparado = prepararNombres(tabla, cuenta, entrada.datos_antes, entrada.datos_despues)
    salida.set(entrada.id, preparado.nombres)
    for (const pedido of preparado.pedidos) {
      const lista = grupos.get(pedido.tabla) ?? []
      lista.push({ ...pedido, id: entrada.id })
      grupos.set(pedido.tabla, lista)
    }
  }

  await Promise.all([...grupos.entries()].map(async ([tablaDestino, pedidos]) => {
    try {
      const textos = await textosDeGrupo(admin, tablaDestino, pedidos)
      for (const pedido of pedidos) {
        const texto = textos.get(pedido.clave)
        if (!texto) continue
        const nombres = salida.get(pedido.id)
        if (!nombres) continue
        const actual = nombres[pedido.campo] ?? {}
        actual[pedido.lado] = texto
        nombres[pedido.campo] = actual
      }
    } catch (error) {
      console.error(`audit nombres ${tablaDestino}:`, error instanceof Error ? error.message : error)
    }
  }))

  return salida
}

async function textosDeGrupo(
  admin: AdminAuditoria,
  tabla: string,
  pedidos: PedidoNombre[],
): Promise<Map<string, string>> {
  const textos = new Map<string, string>()
  const modo = pedidos[0]?.modo ?? 'nombre'
  const columnas = columnasDe(modo, pedidos)
  const filas = await leerFilas(admin, tabla, columnas, pedidos)
  const bancos = modo === 'cuenta_bancaria' ? await leerBancos(admin, filas) : null
  for (const pedido of pedidos) {
    const fila = filas.find((candidata) => coincide(candidata, pedido.filtros))
    if (!fila) continue
    const texto = modo === 'cuenta_bancaria' ? textoCuenta(fila, bancos) : textoNombre(fila)
    if (texto) textos.set(pedido.clave, texto)
  }
  return textos
}

function columnasDe(modo: PedidoNombre['modo'], pedidos: PedidoNombre[]): string {
  const columnas = new Set<string>(modo === 'cuenta_bancaria'
    ? ['cuenta', 'empresa', 'proyecto', 'codigo', 'nombre', 'numero', 'banco']
    : ['nombre'])
  for (const pedido of pedidos) {
    for (const columna of Object.keys(pedido.filtros)) columnas.add(columna)
  }
  return [...columnas].join(', ')
}

async function leerFilas(
  admin: AdminAuditoria,
  tabla: string,
  columnas: string,
  pedidos: PedidoNombre[],
): Promise<Fila[]> {
  let consulta = admin.schema('cartera').from(tabla).select(columnas)
  const claves = new Set(pedidos.flatMap((pedido) => Object.keys(pedido.filtros)))
  for (const columna of claves) {
    if (!pedidos.every((pedido) => columna in pedido.filtros)) continue
    const valores = [...new Set(pedidos.map((pedido) => pedido.filtros[columna]))]
    if (valores.length === 0) continue
    consulta = valores.length === 1 ? consulta.eq(columna, valores[0]) : consulta.in(columna, valores)
  }
  const { data, error } = await consulta.limit(1000)
  if (error) {
    console.error(`audit nombres ${tabla}: ${error.message}`)
    return []
  }
  return data ?? []
}

async function leerBancos(admin: AdminAuditoria, cuentas: Fila[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>()
  const codigos = [...new Set(
    cuentas
      .map((fila) => numero(fila.banco))
      .filter((codigo): codigo is number => codigo != null && codigo > 0),
  )]
  const cuenta = cuentas.find((fila) => typeof fila.cuenta === 'string')?.cuenta
  if (codigos.length === 0 || typeof cuenta !== 'string') return mapa
  const filas = await leerFilas(
    admin,
    't_banco',
    'cuenta, empresa, proyecto, codigo, nombre',
    codigos.map((codigo) => ({
      campo: 'banco',
      lado: 'despues',
      clave: '',
      tabla: 't_banco',
      modo: 'nombre',
      filtros: { cuenta, codigo },
    })),
  )
  for (const fila of filas) {
    const nombre = textoNombre(fila)
    if (!nombre) continue
    mapa.set(`${fila.empresa}|${fila.proyecto}|${fila.codigo}`, nombre)
  }
  return mapa
}

function textoCuenta(fila: Fila, bancos: Map<string, string> | null): string | null {
  const numeroCuenta = typeof fila.numero === 'string' ? fila.numero.trim() : ''
  const nombre = typeof fila.nombre === 'string' ? fila.nombre.trim() : ''
  const banco = bancos?.get(`${fila.empresa}|${fila.proyecto}|${fila.banco}`) ?? null
  if (banco && numeroCuenta) return `${banco} · ${numeroCuenta}`
  return nombre || numeroCuenta || banco || null
}

function textoNombre(fila: Fila): string | null {
  if (typeof fila.nombre !== 'string') return null
  const nombre = fila.nombre.trim()
  return nombre || null
}

function coincide(fila: Fila, filtros: Record<string, string | number>): boolean {
  return Object.entries(filtros).every(([columna, valor]) => String(fila[columna] ?? '') === String(valor))
}

function numero(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? valor : null
}
