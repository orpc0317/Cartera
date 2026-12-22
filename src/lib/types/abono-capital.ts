// Tipos para la pantalla Abono Capital.
// El recibo queda con abono_capital = 1 y el plan se reconstruye
// a partir de esa fecha. efecto_abono 1 reduce el numero de cuotas;
// 2 reduce el valor de la cuota.

export type { PromesaBusqueda } from '@/lib/types/pago-cuotas'

export type SaldoRubro = {
  total: number
  pagado: number
  pendiente: number
}

export type SaldosAbonoCapital = {
  enganche: SaldoRubro
  financiamiento: SaldoRubro
  abono: SaldoRubro
  capital: SaldoRubro
  interes_pendiente: number
  mora_pendiente: number
  otros_pendiente: number
  al_dia: boolean
  minimo_abono_capital: number
}

export type RegistrarAbonoCapitalPayload = {
  empresa: number
  proyecto: number
  promesa: number
  serie: string
  numero: number
  fecha: string
  cobrador: number
  forma_pago: number
  banco: number
  numero_cuenta: string
  numero_documento: string
  cuenta_bancaria: number
  moneda: string
  tasa_cambio: number
  monto: number
  cliente_nombre: string
  modifico_fecha: string
  efecto_abono: number
}
