// Serie exclusiva de Notas Abono. No entra en cobros ni en depositos.
export const SERIE_NOTA_ABONO = 'NA'

export function esSerieNotaAbono(serie: string | null | undefined): boolean {
  return (serie ?? '').trim().toUpperCase() === SERIE_NOTA_ABONO
}
