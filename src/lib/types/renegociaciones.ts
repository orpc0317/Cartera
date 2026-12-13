import type { GrupoSaldo } from '@/lib/renegociacion-calculo'

export type PromesaVigente = {
  empresa: number
  proyecto: number
  numero: number
  referencia: string
  fecha: string
  cliente: number
  cliente_nombre: string
  fase_nombre: string
  manzana: string
  lote: string
}

export type RenegociacionLista = {
  cuenta: string
  empresa: number
  proyecto: number
  promesa: number
  apartir_de: string
  enganche_condiciones: number
  enganche_monto: number
  enganche_primer: number
  enganche_plazo: number
  enganche_mora: number
  financiamiento_forma: number
  financiamiento_monto: number
  financiamiento_plazo: number
  financiamiento_fecha_primera_cuota: string
  financiamiento_tasa_interes: number
  mora_forma: number
  mora_tasa_interes: number
  mora_fijo: number
  mora_dias_afectos: number
  mora_dias_gracia: number
  version: number
  estado: number
  incluye_capital: number
  incluye_interes: number
  incluye_mora: number
  saldo_capital: number
  saldo_interes: number
  saldo_mora: number
  saldos: {
    enganche?: GrupoSaldo
    financiamiento?: GrupoSaldo
    total?: GrupoSaldo
    otros?: number
    incluye_enganche?: number
    nuevo_saldo?: number
  } | null
  moneda: string
  manzana: string
  lote: string
  empresa_nombre: string
  proyecto_nombre: string
  cliente_nombre: string
}

export type CondicionesVigentes = {
  forma_financiamiento: number
  interes_anual: number
  plazo_financiamiento: number
  fecha_financiamiento: string | null
  monto_financiamiento: number
  monto_enganche: number
  primer_enganche: number
  plazo_enganche: number
  forma_mora: number
  interes_mora: number
  fijo_mora: number
  dias_gracia: number
  dias_afectos: number
  mora_enganche: number
  moneda: string
  fecha: string
  modifico_fecha: string
  estado: number
  numero: number
  cliente_nombre: string
  manzana: string
  lote: string
}

export type SaldoRenegociacion = {
  condiciones: CondicionesVigentes
  enganche: GrupoSaldo
  financiamiento: GrupoSaldo
  total: GrupoSaldo
  pisoPlan: string | null
  pisoRecibo: string | null
  fechaMinima: string
  bloqueo: string | null
  moraEditable: boolean
  moraProyecto: {
    forma_mora: number
    interes_mora: number
    fijo_mora: number
    dias_gracia: number
    dias_afectos: number
  }
}

export type RenegociacionInput = {
  empresa: number
  proyecto: number
  promesa: number
  fecha: string
  fechaPago: string
  incluyeEnganche: boolean
  incluyeCapital: boolean
  incluyeInteres: boolean
  incluyeMora: boolean
  otros: number
  montoEnganche: number
  primerEnganche: number
  plazoEnganche: number
  moraEnganche: number
  formaFinanciamiento: number
  interesAnual: number
  plazo: number
  formaMora: number
  interesMora: number
  fijoMora: number
  diasGracia: number
  diasAfectos: number
  modificoFecha: string
}
