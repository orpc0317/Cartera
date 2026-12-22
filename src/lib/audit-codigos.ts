import { REGIMENES_ISR, REGIMENES_IVA, TIPO_IDENTIFICACION, UNIDAD_MEDIDA } from '@/lib/constants'

// El historial guarda el código. Estas tablas dicen cómo mostrarlo.
// El catálogo fijo sale de aquí. La llave foránea arma una consulta que
// resuelve el nombre al abrir el historial, con la fila de ese lado del cambio.

const CAMPOS_OMITIDOS = new Set([
  'cuenta', 'codigo', 'agrego_usuario', 'agrego_fecha', 'modifico_usuario', 'modifico_fecha',
])

const SI_NO: Record<number, string> = { 0: 'No', 1: 'Si' }

const FORMA_MORA: Record<number, string> = { 0: 'Mensual', 1: 'Diario' }

const FORMAS_PAGO: Record<number, string> = {
  1: 'Efectivo',
  2: 'Cheque',
  3: 'Deposito',
  4: 'Transferencia',
}

const FORMA_CALCULO: Record<number, string> = {
  0: 'Eventual',
  1: 'Monto Mensual Fijo',
  2: '% (Anual) Precio Lote',
  3: '% (Anual) Precio Lote - Enganche',
  4: '% (Anual) Saldo Capital',
  5: '% Capital Cuota',
}

const FORMA_FINANCIAMIENTO: Record<number, string> = {
  1: 'Cuota Nivelada',
}

const TIPOS_TRANSACCION: Record<number, string> = {
  1: 'Cheque',
  2: 'Deposito',
  3: 'Nota Debito',
  4: 'Nota Credito',
  5: 'Transferencia',
}

const ACTIVO: Record<number, string> = { 0: 'Inactivo', 1: 'Activo' }

const VISIBILIDAD: Record<number, string> = { 0: 'Granular', 1: 'Abierto' }

const ESTADO_RESERVA: Record<number, string> = {
  1: 'Abierta',
  2: 'Promesa',
  3: 'Devolucion',
  4: 'Desistido',
  99: 'Anulado',
}

const ESTADO_PROMESA: Record<number, string> = {
  1: 'Vigente',
  2: 'Pagada',
  3: 'Anulada',
  99: 'Anulada',
}

const ESTADO_RECIBO: Record<number, string> = {
  1: 'Activo',
  99: 'Anulado',
}

const EFECTO_ABONO: Record<number, string> = {
  1: 'Reducir Numero Cuotas',
  2: 'Reducir Valor Cuota',
}

const ESTADO_TRANSACCION: Record<number, string> = {
  1: 'Operada',
  2: 'Anulada',
}

type MapaCodigo = Record<number, string> | Record<string, string>

const CATALOGO_CAMPO: Record<string, MapaCodigo> = {
  tipo_identificacion: TIPO_IDENTIFICACION,
  regimen_isr: REGIMENES_ISR,
  regimen_iva: REGIMENES_IVA,
  medida: UNIDAD_MEDIDA,
  forma_pago: FORMAS_PAGO,
  forma_mora: FORMA_MORA,
  forma_financiamiento: FORMA_FINANCIAMIENTO,
  tipo_transaccion: TIPOS_TRANSACCION,
  activo: ACTIVO,
  predeterminado: SI_NO,
  primera_firma: SI_NO,
  validar_identificacion: SI_NO,
  mora_automatica: SI_NO,
  fijar_parametros_mora: SI_NO,
  mora_enganche: SI_NO,
  calcular_mora_antes: SI_NO,
  promesa_vencida: SI_NO,
  promesa_correlativo: SI_NO,
  abono_capital: SI_NO,
  efecto_abono: EFECTO_ABONO,
  incluye_capital: SI_NO,
  incluye_interes: SI_NO,
  incluye_mora: SI_NO,
  inicial: SI_NO,
  condiciones_financiamiento: SI_NO,
  condiciones_enganche: SI_NO,
  condiciones_mora: SI_NO,
  financiamiento_forma: FORMA_FINANCIAMIENTO,
  financiamiento_condiciones: SI_NO,
  enganche_condiciones: SI_NO,
  enganche_mora: SI_NO,
  mora_forma: FORMA_MORA,
  mora_condiciones: SI_NO,
  venta: SI_NO,
  recibo_automatico: SI_NO,
  editable: SI_NO,
  impuesto: SI_NO,
  fijo: SI_NO,
}

const CATALOGO_TABLA: Record<string, Record<string, MapaCodigo>> = {
  t_tipo_ingreso: { forma_pago: FORMA_CALCULO, mora: SI_NO },
  t_reserva: { estado: ESTADO_RESERVA },
  t_promesa: { estado: ESTADO_PROMESA },
  t_recibo_caja: { estado: ESTADO_RECIBO },
  t_transaccion_bancaria: { estado: ESTADO_TRANSACCION, en_circulacion: SI_NO },
  t_proyecto: { visibilidad_ventas: VISIBILIDAD, visibilidad_cobros: VISIBILIDAD },
}

type Padre = {
  columna: string
  campos: string[]
  tipo: 'numero' | 'texto'
  opcional?: boolean
}

type Foraneo = {
  tabla: string
  modo: 'nombre' | 'cuenta_bancaria'
  valor: 'numero' | 'texto'
  cuenta: boolean
  padres: Padre[]
}

const EMPRESA: Padre = { columna: 'empresa', campos: ['empresa'], tipo: 'numero' }
const PROYECTO: Padre = { columna: 'proyecto', campos: ['proyecto'], tipo: 'numero' }
const PAIS: Padre = { columna: 'pais', campos: ['pais', 'direccion_pais'], tipo: 'texto' }
const DEPARTAMENTO: Padre = {
  columna: 'departamento',
  campos: ['departamento', 'direccion_departamento'],
  tipo: 'texto',
}

function foraneoNombre(tabla: string, padres: Padre[]): Foraneo {
  return { tabla, modo: 'nombre', valor: 'numero', cuenta: true, padres }
}

const POR_PROYECTO = [EMPRESA, PROYECTO]

const FORANEOS: Record<string, Foraneo> = {
  empresa: foraneoNombre('t_empresa', []),
  proyecto: foraneoNombre('t_proyecto', [EMPRESA]),
  fase: foraneoNombre('t_fase', POR_PROYECTO),
  banco: foraneoNombre('t_banco', POR_PROYECTO),
  cliente: foraneoNombre('t_cliente', POR_PROYECTO),
  vendedor: foraneoNombre('t_vendedor', POR_PROYECTO),
  coordinador: foraneoNombre('t_coordinador', POR_PROYECTO),
  supervisor: foraneoNombre('t_supervisor', POR_PROYECTO),
  cobrador: foraneoNombre('t_cobrador', POR_PROYECTO),
  gface: foraneoNombre('t_gface', POR_PROYECTO),
  tipo_ingreso: foraneoNombre('t_tipo_ingreso', POR_PROYECTO),
  tipo_otros: foraneoNombre('t_tipo_ingreso', POR_PROYECTO),
  pais: { tabla: 't_pais', modo: 'nombre', valor: 'texto', cuenta: false, padres: [] },
  direccion_pais: { tabla: 't_pais', modo: 'nombre', valor: 'texto', cuenta: false, padres: [] },
  departamento: { tabla: 't_departamento', modo: 'nombre', valor: 'texto', cuenta: false, padres: [PAIS] },
  direccion_departamento: { tabla: 't_departamento', modo: 'nombre', valor: 'texto', cuenta: false, padres: [PAIS] },
  municipio: { tabla: 't_municipio', modo: 'nombre', valor: 'texto', cuenta: false, padres: [PAIS, DEPARTAMENTO] },
  direccion_municipio: { tabla: 't_municipio', modo: 'nombre', valor: 'texto', cuenta: false, padres: [PAIS, DEPARTAMENTO] },
  cuenta_bancaria: {
    tabla: 't_cuenta_bancaria',
    modo: 'cuenta_bancaria',
    valor: 'numero',
    cuenta: true,
    padres: [
      { ...EMPRESA, opcional: true },
      { ...PROYECTO, opcional: true },
    ],
  },
  cuenta_deposito: {
    tabla: 't_cuenta_bancaria',
    modo: 'cuenta_bancaria',
    valor: 'numero',
    cuenta: true,
    padres: [
      { ...EMPRESA, opcional: true },
      { ...PROYECTO, opcional: true },
    ],
  },
  cuenta_transferencia: {
    tabla: 't_cuenta_bancaria',
    modo: 'cuenta_bancaria',
    valor: 'numero',
    cuenta: true,
    padres: [
      { ...EMPRESA, opcional: true },
      { ...PROYECTO, opcional: true },
    ],
  },
}

const ETIQUETA_TABLA: Record<string, string> = {
  't_tipo_ingreso.forma_pago': 'Forma Calculo',
}

const ETIQUETAS: Record<string, string> = {
  nombre: 'Nombre',
  razon_social: 'Razon Social',
  identificacion_tributaria: 'ID Tributaria',
  tipo_identificacion: 'Identificacion',
  regimen_isr: 'Regimen ISR',
  regimen_iva: 'Regimen IVA',
  direccion: 'Direccion',
  pais: 'Pais',
  direccion_pais: 'Pais',
  departamento: 'Departamento',
  direccion_departamento: 'Departamento',
  municipio: 'Municipio',
  direccion_municipio: 'Municipio',
  codigo_postal: 'Codigo Postal',
  empresa: 'Empresa',
  proyecto: 'Proyecto',
  fase: 'Fase',
  manzana: 'Manzana',
  lote: 'Lote',
  telefono1: 'Telefono 1',
  telefono2: 'Telefono 2',
  correo: 'Correo',
  nombre_factura: 'Nombre Factura',
  etiqueta: 'Etiqueta',
  mora_automatica: 'Mora Automatica',
  fijar_parametros_mora: 'Fijar Parametros Mora',
  forma_mora: 'Forma Calculo',
  interes_mora: 'Interes Mora',
  fijo_mora: 'Mora Fija',
  mora_enganche: 'Mora Enganche',
  dias_gracia: 'Dias Gracia',
  dias_afectos: 'Dias Afectos',
  inicio_calculo_mora: 'Inicio Calculo Mora',
  calcular_mora_antes: 'Calcular Mora Antes',
  minimo_mora: 'Mora Minima',
  minimo_abono_capital: 'Minimo Abono Capital',
  efecto_abono: 'Efecto Abono',
  inicio_abono_capital_estricto: 'Inicio abono cap. estricto',
  promesa_vencida: 'Promesa Vencida',
  promesa_correlativo: 'Promesa Correlativo',
  medida: 'Medida',
  moneda: 'Moneda',
  valor: 'Valor',
  extension: 'Extension',
  finca: 'Finca',
  folio: 'Folio',
  libro: 'Libro',
  norte: 'Norte (colindancia)',
  sur: 'Sur (colindancia)',
  este: 'Este (colindancia)',
  oeste: 'Oeste (colindancia)',
  otro: 'Otras colindancias',
  estado: 'Estado',
  comentario: 'Comentario',
  boleta_deposito: 'No. Documento',
  cuenta_deposito: 'Cuenta Deposito',
  cuenta_bancaria: 'Cuenta Bancaria',
  cuenta_transferencia: 'Cuenta Transferencia',
  transaccion_bancaria: 'No. Transaccion',
  cliente: 'Cliente',
  vendedor: 'Vendedor',
  coordinador: 'Coordinador',
  supervisor: 'Supervisor',
  cobrador: 'Cobrador',
  banco: 'Banco',
  gface: 'Certificador',
  forma_pago: 'Forma Pago',
  forma_financiamiento: 'Forma Calculo',
  tipo_transaccion: 'Tipo Transaccion',
  tipo_ingreso: 'Tipo Ingreso',
  tipo_otros: 'Tipo Ingreso',
  activo: 'Activo',
  predeterminado: 'Predeterminado',
  serie_factura: 'Serie Factura',
  visibilidad_ventas: 'Visibilidad Ventas',
  visibilidad_cobros: 'Visibilidad Cobros',
  recibo_automatico: 'Automatico',
  referencia: 'Referencia',
  observacion: 'Observacion',
  apartir_de: 'Fecha Renegociacion',
  fecha_primera_cuota: 'Fecha Pago',
  financiamiento_fecha_primera_cuota: 'Fecha Pago',
  monto_financiamiento: 'Monto Financiamiento',
  financiamiento_monto: 'Monto Financiamiento',
  plazo_financiamiento: 'Plazo',
  financiamiento_plazo: 'Plazo',
  interes_anual: 'Interes Anual',
  financiamiento_tasa_interes: 'Interes Anual',
  financiamiento_forma: 'Forma Calculo',
  financiamiento_condiciones: 'Condiciones Financiamiento',
  enganche_condiciones: 'Condiciones Enganche',
  enganche_monto: 'Monto Enganche',
  enganche_primer: '1er Pago',
  enganche_plazo: 'Plazo Enganche',
  enganche_mora: 'Mora Enganche',
  mora_forma: 'Forma Calculo',
  mora_condiciones: 'Condiciones Mora',
  mora_tasa_interes: 'Interes Mora',
  mora_fijo: 'Mora Fija',
  mora_dias_afectos: 'Dias Afectos',
  mora_dias_gracia: 'Dias Gracia',
  incluye_capital: 'Incluir Capital',
  incluye_interes: 'Incluir Interes',
  incluye_mora: 'Incluir Mora',
  saldo_capital: 'Saldo Capital',
  saldo_interes: 'Saldo Interes',
  saldo_mora: 'Saldo Mora',
  inicial: 'Inicial',
  condiciones_financiamiento: 'Condiciones Financiamiento',
  condiciones_enganche: 'Condiciones Enganche',
  condiciones_mora: 'Condiciones Mora',
  monto_enganche: 'Monto Enganche',
  primer_enganche: '1er Pago',
  plazo_enganche: 'Plazo Enganche',
}

export type NombresAuditoria = Record<string, { antes?: string; despues?: string }>

export type PedidoNombre = {
  campo: string
  lado: 'antes' | 'despues'
  clave: string
  tabla: string
  modo: 'nombre' | 'cuenta_bancaria'
  filtros: Record<string, string | number>
}

export function camposCambiados(
  antes: Record<string, unknown> | null,
  despues: Record<string, unknown> | null,
): string[] {
  if (!antes || !despues) return []
  return Object.keys(despues).filter(
    (campo) => !CAMPOS_OMITIDOS.has(campo) && JSON.stringify(antes[campo]) !== JSON.stringify(despues[campo]),
  )
}

export function etiquetaCampo(tabla: string, campo: string): string {
  return ETIQUETA_TABLA[`${tabla}.${campo}`] ?? ETIQUETAS[campo] ?? humanizar(campo)
}

export function prepararNombres(
  tabla: string,
  cuenta: string,
  antes: Record<string, unknown> | null,
  despues: Record<string, unknown> | null,
): { nombres: NombresAuditoria; pedidos: PedidoNombre[] } {
  const nombres: NombresAuditoria = {}
  const pedidos: PedidoNombre[] = []
  if (!antes || !despues) return { nombres, pedidos }
  for (const campo of camposCambiados(antes, despues)) {
    lado(tabla, cuenta, campo, 'antes', antes, nombres, pedidos)
    lado(tabla, cuenta, campo, 'despues', despues, nombres, pedidos)
  }
  return { nombres, pedidos }
}

function lado(
  tabla: string,
  cuenta: string,
  campo: string,
  cual: 'antes' | 'despues',
  fila: Record<string, unknown>,
  nombres: NombresAuditoria,
  pedidos: PedidoNombre[],
) {
  const valor = fila[campo]
  const catalogo = etiquetaCatalogo(tabla, campo, valor)
  if (catalogo !== undefined) {
    if (catalogo != null) asignar(nombres, campo, cual, catalogo)
    return
  }
  const foraneo = FORANEOS[campo]
  if (!foraneo) return
  const pedido = pedidoForaneo(foraneo, cuenta, fila, valor)
  if (pedido === 'vacio') {
    asignar(nombres, campo, cual, '—')
    return
  }
  if (pedido) pedidos.push({ campo, lado: cual, ...pedido })
}

function etiquetaCatalogo(tabla: string, campo: string, valor: unknown): string | null | undefined {
  const mapa = CATALOGO_TABLA[tabla]?.[campo] ?? CATALOGO_CAMPO[campo]
  if (!mapa) return undefined
  return leerMapa(mapa, valor)
}

function leerMapa(mapa: MapaCodigo, valor: unknown): string | null {
  const tabla = mapa as Record<string, string>
  if (valor == null || valor === '') return '—'
  if (valor === true) return tabla['1'] ?? null
  if (valor === false) return tabla['0'] ?? null
  if (typeof valor === 'string') {
    if (tabla[valor] != null) return tabla[valor]
    const n = comoNumero(valor)
    if (n != null && tabla[String(n)] != null) return tabla[String(n)]
    if (n === 0) return '—'
    return null
  }
  const n = comoNumero(valor)
  if (n == null) return null
  if (tabla[String(n)] != null) return tabla[String(n)]
  if (n === 0) return '—'
  return null
}

function pedidoForaneo(
  foraneo: Foraneo,
  cuenta: string,
  fila: Record<string, unknown>,
  valor: unknown,
): { clave: string; tabla: string; modo: Foraneo['modo']; filtros: Record<string, string | number> } | 'vacio' | null {
  const codigo = codigoDe(foraneo.valor, valor)
  if (codigo === 'vacio') return 'vacio'
  if (codigo == null) return null
  const filtros: Record<string, string | number> = {}
  if (foraneo.cuenta) {
    if (!cuenta) return null
    filtros.cuenta = cuenta
  }
  for (const padre of foraneo.padres) {
    const padreValor = leerPadre(fila, padre)
    if (padreValor == null) {
      if (padre.opcional) continue
      return null
    }
    filtros[padre.columna] = padreValor
  }
  filtros.codigo = codigo
  return {
    clave: claveDe(foraneo.tabla, filtros),
    tabla: foraneo.tabla,
    modo: foraneo.modo,
    filtros,
  }
}

function codigoDe(tipo: 'numero' | 'texto', valor: unknown): string | number | 'vacio' | null {
  if (tipo === 'texto') {
    if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor)
    if (typeof valor !== 'string' || valor.trim() === '') return 'vacio'
    return valor.trim()
  }
  const n = comoNumero(valor)
  if (n == null) return valor == null || valor === '' ? 'vacio' : null
  if (n < 1) return 'vacio'
  return n
}

function leerPadre(fila: Record<string, unknown>, padre: Padre): string | number | null {
  for (const campo of padre.campos) {
    const valor = fila[campo]
    if (padre.tipo === 'texto') {
      if (typeof valor === 'string' && valor.trim() !== '') return valor.trim()
      continue
    }
    const n = comoNumero(valor)
    if (n != null && n > 0) return n
  }
  return null
}

function claveDe(tabla: string, filtros: Record<string, string | number>): string {
  const partes = Object.keys(filtros).sort().map((clave) => `${clave}=${filtros[clave]}`)
  return `${tabla}|${partes.join('|')}`
}

function asignar(nombres: NombresAuditoria, campo: string, lado: 'antes' | 'despues', texto: string) {
  const actual = nombres[campo] ?? {}
  actual[lado] = texto
  nombres[campo] = actual
}

function comoNumero(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor
  if (typeof valor === 'string' && valor.trim() !== '') {
    const n = Number(valor)
    if (Number.isFinite(n)) return n
  }
  return null
}

function humanizar(campo: string): string {
  return campo
    .split('_')
    .filter(Boolean)
    .map((parte) => parte.charAt(0).toUpperCase() + parte.slice(1))
    .join(' ')
}
