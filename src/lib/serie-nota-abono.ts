// Serie exclusiva de Notas Abono. No entra en cobros ni en depositos.
export const SERIE_NOTA_ABONO = 'NA'

export function esSerieNotaAbono(serie: string | null | undefined): boolean {
  return (serie ?? '').trim().toUpperCase() === SERIE_NOTA_ABONO
}

// Una nota queda en serie NA y sin forma de pago. Un recibo NA anterior
// con forma de pago sigue siendo un pago ordinario.
export function esNotaAbono(recibo: { serie?: string | null; forma_pago?: number | null }): boolean {
  return esSerieNotaAbono(recibo.serie) && (recibo.forma_pago ?? 0) === 0
}
