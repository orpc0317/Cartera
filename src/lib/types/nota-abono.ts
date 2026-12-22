// Tipos para las pantallas Nota Abono y Nota Abono Capital.
// El recibo queda en t_recibo_caja con serie NA, sin forma de pago.

export type { PromesaBusqueda, PlanPagoPendiente } from '@/lib/types/pago-cuotas'
export type { SaldosAbonoCapital, SaldoRubro } from '@/lib/types/abono-capital'

export type RegistrarNotaAbonoPayload = {
  empresa: number
  proyecto: number
  promesa: number
  fecha: string
  cobrador: number
  moneda: string
  tasa_cambio: number
  monto: number
  comentario: string
  modifico_fecha: string
}

export type RegistrarNotaAbonoCapitalPayload = RegistrarNotaAbonoPayload & {
  abono_capital: number
}
