// Cálculo de saldos y de la cuota nivelada de una renegociación.
// La función SQL cartera.fn_renegociar_promesa repite estas reglas.
// La cuota nivelada está contrastada con el plan que genera la promesa:
// 15% a 48 meses sobre 15,000 y 18% a 48 meses sobre 17,500.

export type CuotaSaldo = {
  tipo_cuota: number
  cuota: number
  fecha: string
  capital: number
  capital_pagado: number
  interes: number
  interes_pagado: number
  mora: number
  mora_pagado: number
  renegociada?: number
}

export type GrupoSaldo = {
  capital: number
  interes: number
  mora: number
  total: number
  pagadas: number
  cuotas: number
}

export type SaldosRenegociacion = {
  enganche: GrupoSaldo
  financiamiento: GrupoSaldo
  total: GrupoSaldo
  pisoPlan: string | null
  pisoRecibo: string | null
  fechaMinima: string
}

export type FilaCuota = {
  cuota: number
  fecha: string
  capital: number
  interes: number
}

const ENGANCHE = 1
const FINANCIAMIENTO = 2

export function round2(n: number): number {
  const sign = n < 0 ? -1 : 1
  return sign * (Math.round(Math.abs(n) * 100 + 1e-8) / 100)
}

export function fechaIso(value: string | null | undefined): string {
  if (!value) return ''
  return value.slice(0, 10)
}

export function addDays(fecha: string, days: number): string {
  const [y, m, d] = fechaIso(fecha).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

export function sumarMes(fecha: string, diaAncla: number): string {
  const [y, m] = fechaIso(fecha).split('-').map(Number)
  const cursor = new Date(Date.UTC(y, m - 1, 1))
  cursor.setUTCMonth(cursor.getUTCMonth() + 1)
  const year = cursor.getUTCFullYear()
  const month = cursor.getUTCMonth()
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const day = Math.min(Math.max(diaAncla, 1), last)
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function abierto(monto: number, pagado: number): number {
  return round2(Math.max(0, Number(monto) - Number(pagado)))
}

export function cuotaSaldada(c: CuotaSaldo): boolean {
  return Number(c.capital_pagado) + 1e-9 >= Number(c.capital)
    && Number(c.interes_pagado) + 1e-9 >= Number(c.interes)
    && Number(c.mora_pagado) + 1e-9 >= Number(c.mora)
}

function grupoVacio(): GrupoSaldo {
  return { capital: 0, interes: 0, mora: 0, total: 0, pagadas: 0, cuotas: 0 }
}

function sumarGrupo(destino: GrupoSaldo, origen: GrupoSaldo) {
  destino.capital = round2(destino.capital + origen.capital)
  destino.interes = round2(destino.interes + origen.interes)
  destino.mora = round2(destino.mora + origen.mora)
  destino.total = round2(destino.capital + destino.interes + destino.mora)
  destino.pagadas += origen.pagadas
  destino.cuotas += origen.cuotas
}

export function calcularSaldos(
  cuotas: CuotaSaldo[],
  fechaCorte: string,
  fechaPromesa: string,
  fechaReciboMax: string | null,
): SaldosRenegociacion {
  const corte = fechaIso(fechaCorte)
  const enganche = grupoVacio()
  const financiamiento = grupoVacio()
  let pisoPlan: string | null = null

  for (const raw of cuotas) {
    const c = { ...raw, fecha: fechaIso(raw.fecha) }
    const grupo = c.tipo_cuota === ENGANCHE ? enganche : c.tipo_cuota === FINANCIAMIENTO ? financiamiento : null
    if (!grupo) continue
    grupo.cuotas += 1
    if (cuotaSaldada(c)) {
      grupo.pagadas += 1
      if (Number(c.renegociada ?? 0) !== 1 && (!pisoPlan || c.fecha > pisoPlan)) pisoPlan = c.fecha
    }
    grupo.capital = round2(grupo.capital + abierto(c.capital, c.capital_pagado))
    if (c.fecha <= corte) {
      grupo.interes = round2(grupo.interes + abierto(c.interes, c.interes_pagado))
      grupo.mora = round2(grupo.mora + abierto(c.mora, c.mora_pagado))
    }
  }

  enganche.total = round2(enganche.capital + enganche.interes + enganche.mora)
  financiamiento.total = round2(financiamiento.capital + financiamiento.interes + financiamiento.mora)
  const total = grupoVacio()
  sumarGrupo(total, enganche)
  sumarGrupo(total, financiamiento)

  const pisoRecibo = fechaReciboMax ? fechaIso(fechaReciboMax) : null
  const pisos = [fechaIso(fechaPromesa), pisoPlan, pisoRecibo].filter((f): f is string => !!f)
  const piso = pisos.reduce((a, b) => (a > b ? a : b))

  return {
    enganche,
    financiamiento,
    total,
    pisoPlan,
    pisoRecibo,
    fechaMinima: addDays(piso, 1),
  }
}

export function nuevoSaldoCapital(
  saldos: SaldosRenegociacion,
  incluyeEnganche: boolean,
  incluyeCapital: boolean,
  incluyeInteres: boolean,
  incluyeMora: boolean,
  otros: number,
): number {
  const extra = Number.isFinite(otros) && otros > 0 ? otros : 0
  return round2(
    (incluyeEnganche ? saldos.enganche.total : 0)
    + (incluyeCapital ? saldos.financiamiento.capital : 0)
    + (incluyeInteres ? saldos.financiamiento.interes : 0)
    + (incluyeMora ? saldos.financiamiento.mora : 0)
    + extra,
  )
}

export function nuevoSaldoGuardado(montoFinanciamiento: number, nuevoSaldo: number | null | undefined): number {
  if (nuevoSaldo != null && Number.isFinite(Number(nuevoSaldo))) return round2(Number(nuevoSaldo))
  return round2(Number(montoFinanciamiento) || 0)
}

export function partirSaldo(nuevoSaldo: number, montoEnganche: number): { enganche: number; financiamiento: number } {
  const enganche = round2(Math.max(0, Number(montoEnganche) || 0))
  const tope = round2(Math.max(0, Number(nuevoSaldo) || 0))
  if (enganche > tope) return { enganche, financiamiento: 0 }
  return { enganche, financiamiento: round2(tope - enganche) }
}

export function validarEnganche(
  monto: number,
  plazo: number,
  primer: number,
  tope: number,
): { id: string; mensaje: string } | null {
  if (!Number.isFinite(monto) || monto < 0) {
    return { id: 'monto_enganche', mensaje: 'El monto de enganche debe ser mayor o igual a cero.' }
  }
  if (round2(monto) > round2(tope)) {
    return { id: 'monto_enganche', mensaje: 'El monto de enganche no puede ser mayor al nuevo saldo.' }
  }
  if (round2(monto) === 0) return null
  if (!Number.isInteger(plazo) || plazo < 1 || plazo > 600) {
    return { id: 'plazo_enganche', mensaje: 'El plazo de enganche debe ser mayor a cero cuando el monto de enganche es mayor a cero.' }
  }
  if (!Number.isFinite(primer) || primer < 0) {
    return { id: 'primer_enganche', mensaje: 'El primer pago debe ser mayor o igual a cero.' }
  }
  if (round2(primer) > round2(monto)) {
    return { id: 'primer_enganche', mensaje: 'El primer pago no puede ser mayor al monto de enganche.' }
  }
  if (round2(primer) === round2(monto) && plazo !== 1) {
    return { id: 'plazo_enganche', mensaje: 'El plazo de enganche debe ser 1 cuando el primer pago cubre el monto.' }
  }
  if (round2(primer) > 0 && round2(primer) < round2(monto) && plazo < 2) {
    return { id: 'plazo_enganche', mensaje: 'El plazo de enganche debe ser mayor a uno cuando queda saldo despues del primer pago.' }
  }
  return null
}

export function cuotaNivelada(monto: number, plazo: number, interesAnual: number, fechaInicio: string): { pmt: number; filas: FilaCuota[] } {
  const r = interesAnual / 100 / 12
  const pmt = r === 0
    ? round2(monto / plazo)
    : round2(monto * r * Math.pow(1 + r, plazo) / (Math.pow(1 + r, plazo) - 1))
  const dia = Number(fechaIso(fechaInicio).slice(8, 10))
  let saldo = round2(monto)
  let fecha = fechaIso(fechaInicio)
  const filas: FilaCuota[] = []
  for (let i = 1; i <= plazo; i += 1) {
    const interes = round2(saldo * r)
    const capital = i === plazo ? round2(saldo) : round2(pmt - interes)
    filas.push({ cuota: i, fecha, capital, interes })
    saldo = round2(saldo - capital)
    fecha = sumarMes(fecha, dia)
  }
  return { pmt, filas }
}

export function mensajeFecha(fecha: string, saldos: SaldosRenegociacion): string | null {
  const corte = fechaIso(fecha)
  if (!corte) return 'La fecha es requerida.'
  if (saldos.pisoPlan && corte <= saldos.pisoPlan) {
    return 'La fecha no puede ser igual o anterior a una cuota pagada por completo.'
  }
  if (saldos.pisoRecibo && corte <= saldos.pisoRecibo) {
    return 'La fecha no puede ser igual o anterior a un recibo de esta promesa.'
  }
  if (corte < saldos.fechaMinima) {
    return 'La fecha debe ser posterior a la fecha de la promesa.'
  }
  return null
}
