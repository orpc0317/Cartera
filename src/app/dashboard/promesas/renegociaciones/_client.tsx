'use client'

import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Banknote, ChevronDown, ChevronUp, Download, Eye, FileText, History, List, Loader2, Plus, Receipt, Repeat, Search, Settings2, SlidersHorizontal, User, X,
} from 'lucide-react'
import { buscarPromesasVigentes, createRenegociacion, getRenegociaciones, obtenerSaldoRenegociacion } from '@/app/actions/renegociaciones'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { RequiredMark } from '@/components/ui/required-mark'
import { SegmentCard } from '@/components/ui/segment-card'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { ViewField } from '@/components/ui/view-field'
import { useCampoInvalido } from '@/lib/campo-invalido'
import { FormWizard, useWizardNav, WizardAltaActions, type WizardStep } from '@/components/ui/form-wizard'
import {
  LIST_BLOCK, LIST_HEAD, LIST_HEAD_BG, LIST_HEAD_LEFT, LIST_HEAD_RIGHT, LIST_SCROLLPORT, LIST_SHELL, LIST_THEAD,
} from '@/lib/list-table'
import { CLASE_BOTON_MODAL, FONDO_MODAL, FRANJA_BLANCA } from '@/lib/modal-look'
import { cuotaNivelada, fechaIso, nuevoSaldoCapital, nuevoSaldoGuardado, partirSaldo, round2, validarEnganche } from '@/lib/renegociacion-calculo'
import type { GrupoSaldo } from '@/lib/renegociacion-calculo'
import type { Empresa, Proyecto } from '@/lib/types/proyectos'
import type { PromesaVigente, RenegociacionLista, SaldoRenegociacion } from '@/lib/types/renegociaciones'

const FORMAS_CALCULO: Record<number, string> = { 1: 'Cuota Nivelada' }

const PASOS_RENEGOCIACION: readonly WizardStep[] = [
  { id: 'promesa', label: 'Seleccionar', icon: Search },
  { id: 'saldos', label: 'Promesa', icon: Receipt },
  { id: 'condiciones', label: 'Nuevas Condiciones', icon: SlidersHorizontal },
]

const fmt = (n: number) =>
  Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function textoCampo(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

const fmtDate = (d: string | null | undefined) => {
  const iso = fechaIso(d)
  if (!iso) return ''
  const [y, m, day] = iso.split('-')
  return `${day}/${m}/${y}`
}

const hoy = () => new Date().toISOString().slice(0, 10)

function cuotasEnganche(monto: number, plazo: number, primer: number) {
  if (!monto || !plazo || plazo < 1) return { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }
  const montoBase = primer > 0 ? monto - primer : monto
  const divisor = primer > 0 ? plazo - 1 : plazo
  if (divisor <= 0 || montoBase <= 0) return { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }
  const rawCuota = montoBase / divisor
  const cuota2dec = Math.floor(rawCuota * 100 + 1e-8) / 100
  if (Math.abs(rawCuota - cuota2dec) < 1e-9) return { cuotas: divisor, montoCuota: cuota2dec, ultimaCuota: 0 }
  const cuotasReg = divisor - 1
  const ultima = Math.round((montoBase - cuota2dec * cuotasReg) * 100 + 1e-8) / 100
  return { cuotas: cuotasReg, montoCuota: cuota2dec, ultimaCuota: ultima }
}

type ColDef = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }
type ColFilters = Record<string, Set<string>>

const ALL_COLUMNS: ColDef[] = [
  { key: 'promesa', label: 'Promesa', defaultVisible: true },
  { key: 'cliente', label: 'Cliente', defaultVisible: true },
  { key: 'proyecto', label: 'Proyecto', defaultVisible: true },
  { key: 'monto', label: 'Monto', defaultVisible: true },
  { key: 'plazo', label: 'Plazo', defaultVisible: true },
  { key: 'tasa', label: 'Tasa', defaultVisible: true },
  { key: 'empresa', label: 'Empresa', defaultVisible: false },
]

const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))
const PREFS_EVENT = 'renegociaciones-cols'
const prefsCache = new Map<string, ColPref[]>()

function normalizarPrefs(parsed: ColPref[]): ColPref[] {
  const known = new Set(ALL_COLUMNS.map((c) => c.key))
  const merged = parsed.filter((p) => known.has(p.key))
  for (const col of ALL_COLUMNS) {
    if (!merged.some((p) => p.key === col.key)) merged.push({ key: col.key, visible: col.defaultVisible })
  }
  return merged
}

function leerPrefs(key: string): ColPref[] {
  const cached = prefsCache.get(key)
  if (cached) return cached
  try {
    const raw = localStorage.getItem(key)
    const parsed = raw ? JSON.parse(raw) as ColPref[] : null
    const merged = Array.isArray(parsed) ? normalizarPrefs(parsed) : DEFAULT_PREFS
    prefsCache.set(key, merged)
    return merged
  } catch {
    prefsCache.set(key, DEFAULT_PREFS)
    return DEFAULT_PREFS
  }
}

function guardarPrefs(key: string, prefs: ColPref[]) {
  prefsCache.set(key, prefs)
  localStorage.setItem(key, JSON.stringify(prefs))
  window.dispatchEvent(new Event(PREFS_EVENT))
}

function suscribirPrefs(onStoreChange: () => void) {
  window.addEventListener(PREFS_EVENT, onStoreChange)
  return () => window.removeEventListener(PREFS_EVENT, onStoreChange)
}

type FormState = {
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
}

const EMPTY_FORM: FormState = {
  empresa: 0,
  proyecto: 0,
  promesa: 0,
  fecha: '',
  fechaPago: '',
  incluyeEnganche: true,
  incluyeCapital: true,
  incluyeInteres: true,
  incluyeMora: true,
  otros: 0,
  montoEnganche: 0,
  primerEnganche: 0,
  plazoEnganche: 0,
  moraEnganche: 0,
  formaFinanciamiento: 1,
  interesAnual: 0,
  plazo: 0,
  formaMora: 0,
  interesMora: 0,
  fijoMora: 0,
  diasGracia: 0,
  diasAfectos: 0,
}

function ColumnFilter({ label, values, active, onChange }: {
  label: string
  values: string[]
  active: Set<string>
  onChange: (next: Set<string>) => void
}) {
  const isFiltered = active.size > 0
  return (
    <Popover>
      <PopoverTrigger render={
        <button type="button" className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium transition-colors hover:bg-accent ${isFiltered ? 'text-primary' : 'text-muted-foreground'}`}>
          {label}
          <ChevronDown className="h-3 w-3" />
          {isFiltered && <span className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">{active.size}</span>}
        </button>
      } />
      <PopoverContent className="w-52 p-2" align="start">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">{label}</span>
          {isFiltered && (
            <button type="button" onClick={() => onChange(new Set())} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <X className="h-3 w-3" /> Limpiar
            </button>
          )}
        </div>
        <div className="max-h-48 overflow-y-auto space-y-1">
          {values.map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-accent">
              <Checkbox
                checked={active.has(v)}
                onCheckedChange={(checked: boolean) => {
                  const next = new Set(active)
                  if (checked) next.add(v)
                  else next.delete(v)
                  onChange(next)
                }}
              />
              <span className="truncate">{v || '(vacio)'}</span>
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function grupoDe(saldos: RenegociacionLista['saldos'], clave: 'enganche' | 'financiamiento' | 'total'): GrupoSaldo {
  const g = saldos?.[clave]
  return {
    capital: Number(g?.capital ?? 0),
    interes: Number(g?.interes ?? 0),
    mora: Number(g?.mora ?? 0),
    total: Number(g?.total ?? 0),
    pagadas: Number(g?.pagadas ?? 0),
    cuotas: Number(g?.cuotas ?? 0),
  }
}

function SaldoTabla({ enganche, financiamiento, total, moneda, marco = true }: {
  enganche: GrupoSaldo
  financiamiento: GrupoSaldo
  total: GrupoSaldo
  moneda: string
  marco?: boolean
}) {
  const filas: { label: string; grupo: GrupoSaldo; fuerte?: boolean }[] = [
    { label: 'Enganche', grupo: enganche },
    { label: 'Financiamiento', grupo: financiamiento },
    { label: 'Total', grupo: total, fuerte: true },
  ]
  return (
    <div className={marco ? 'overflow-x-auto rounded-xl border border-border/60' : 'overflow-x-auto'}>
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/30 hover:bg-muted/30">
            <TableHead />
            <TableHead className="text-right">Capital</TableHead>
            <TableHead className="text-right">Interes</TableHead>
            <TableHead className="text-right">Mora</TableHead>
            <TableHead className="text-right">Total</TableHead>
            <TableHead className="text-right">Cuotas</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filas.map((fila) => (
            <TableRow key={fila.label} className={fila.fuerte ? 'bg-muted/20' : undefined}>
              <TableCell className="font-medium">{fila.label}</TableCell>
              <TableCell className="text-right tabular-nums">{moneda} {fmt(fila.grupo.capital)}</TableCell>
              <TableCell className="text-right tabular-nums">{fmt(fila.grupo.interes)}</TableCell>
              <TableCell className="text-right tabular-nums">{fmt(fila.grupo.mora)}</TableCell>
              <TableCell className={`text-right tabular-nums ${fila.fuerte ? 'font-semibold' : ''}`}>{moneda} {fmt(fila.grupo.total)}</TableCell>
              <TableCell className="text-right tabular-nums">{fila.grupo.pagadas} / {fila.grupo.cuotas}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

function etiquetaCampo(className = '') {
  return `font-semibold tracking-wider text-muted-foreground ${className}`
}

export function RenegociacionesClient({
  iniciales, initialLimitReached, proyectos, empresas, puedeAgregar, userId,
}: {
  iniciales: RenegociacionLista[]
  initialLimitReached: boolean
  proyectos: Proyecto[]
  empresas: Empresa[]
  puedeAgregar: boolean
  userId: string
}) {
  const router = useRouter()
  const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido('promesa')
  const [filas, setFilas] = useState(iniciales)
  const [limitReached, setLimitReached] = useState(initialLimitReached)
  const [listaOrigen, setListaOrigen] = useState(iniciales)
  const [limiteOrigen, setLimiteOrigen] = useState(initialLimitReached)
  const [search, setSearch] = useState('')
  const [colFilters, setColFilters] = useState<ColFilters>({})
  const [cursorIdx, setCursorIdx] = useState<number | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [viewTarget, setViewTarget] = useState<RenegociacionLista | null>(null)
  const esAlta = dialogOpen && !viewTarget
  const [auditOpen, setAuditOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [otrosTexto, setOtrosTexto] = useState('0')
  const [montoEngancheTexto, setMontoEngancheTexto] = useState('0.00')
  const [primerEngancheTexto, setPrimerEngancheTexto] = useState('0.00')
  const [saldo, setSaldo] = useState<SaldoRenegociacion | null>(null)
  const [cargandoSaldo, setCargandoSaldo] = useState(false)
  const [saving, setSaving] = useState(false)
  const [filtroPromesa, setFiltroPromesa] = useState('')
  const [filtroReferencia, setFiltroReferencia] = useState('')
  const [filtroCliente, setFiltroCliente] = useState('')
  const [resultados, setResultados] = useState<PromesaVigente[]>([])
  const [busquedaHecha, setBusquedaHecha] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [elegida, setElegida] = useState<PromesaVigente | null>(null)
  const storageKey = `renegociaciones_cols_v1_${userId}`
  const colPrefs = useSyncExternalStore(suscribirPrefs, () => leerPrefs(storageKey), () => DEFAULT_PREFS)
  const cargaRef = useRef(0)
  function cambiarPaso(id: string) {
    if (id === 'promesa') {
      cargaRef.current += 1
      setCargandoSaldo(false)
    }
    setActiveTab(id)
  }
  const wizard = useWizardNav(PASOS_RENEGOCIACION, activeTab, cambiarPaso, esAlta)
  const prefillRef = useRef(0)
  const busquedaRef = useRef(0)

  if (iniciales !== listaOrigen || initialLimitReached !== limiteOrigen) {
    setListaOrigen(iniciales)
    setLimiteOrigen(initialLimitReached)
    setFilas(iniciales)
    setLimitReached(initialLimitReached)
  }

  function setColPrefs(next: ColPref[] | ((prev: ColPref[]) => ColPref[])) {
    const prev = leerPrefs(storageKey)
    guardarPrefs(storageKey, typeof next === 'function' ? next(prev) : next)
  }

  const visibleCols = colPrefs.filter((p) => p.visible)
  const empresaMap = useMemo(() => new Map(empresas.map((e) => [e.codigo, e.nombre])), [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`, p.nombre])), [proyectos])
  const proyectosFiltrados = useMemo(() => proyectos.filter((p) => p.empresa === form.empresa), [proyectos, form.empresa])

  const textoFila = useCallback((row: RenegociacionLista) => ({
    fecha: fmtDate(row.apartir_de),
    promesa: String(row.promesa),
    cliente: row.cliente_nombre ?? '',
    proyecto: row.proyecto_nombre || proyectoMap.get(`${row.empresa}-${row.proyecto}`) || '',
    monto: fmt(Number(row.monto_financiamiento)),
    plazo: String(row.plazo_financiamiento),
    tasa: fmt(Number(row.interes_anual)),
    empresa: row.empresa_nombre || empresaMap.get(row.empresa) || '',
  }), [empresaMap, proyectoMap])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return filas.filter((row) => {
      const t = textoFila(row)
      if (q && !Object.values(t).some((v) => v.toLowerCase().includes(q)) && !`${row.manzana} ${row.lote}`.toLowerCase().includes(q)) return false
      return Object.entries(colFilters).every(([col, vals]) => vals.has(t[col as keyof typeof t] ?? ''))
    })
  }, [filas, search, colFilters, textoFila])

  const filtroClave = `${search}|${Object.entries(colFilters).map(([k, v]) => `${k}:${[...v].sort().join(',')}`).sort().join(';')}`
  const [filtroVisto, setFiltroVisto] = useState(filtroClave)
  if (filtroClave !== filtroVisto) {
    setFiltroVisto(filtroClave)
    setCursorIdx(null)
  }

  const montoNuevo = saldo
    ? nuevoSaldoCapital(saldo, form.incluyeEnganche, form.incluyeCapital, form.incluyeInteres, form.incluyeMora, form.otros)
    : 0
  const renegociaEnganche = saldo != null && saldo.enganche.total > 0 && form.incluyeEnganche
  const partes = partirSaldo(montoNuevo, renegociaEnganche ? form.montoEnganche : 0)
  const montoFin = partes.financiamiento
  const preview = montoFin > 0 && form.plazo > 0 && form.fechaPago
    ? cuotaNivelada(montoFin, form.plazo, form.interesAnual, form.fechaPago)
    : null
  const ultima = preview?.filas[preview.filas.length - 1]
  const moraEditable = saldo?.moraEditable === true
  const tipoCalculo = form.fijoMora > 0 ? 1 : 0
  const moneda = saldo?.condiciones.moneda || viewTarget?.moneda || ''

  function aplicarPrefill(next: SaldoRenegociacion) {
    if (prefillRef.current === next.condiciones.numero) return
    prefillRef.current = next.condiciones.numero
    const mora = next.condiciones
    const fechaPromesaPago = fechaIso(next.condiciones.fecha_financiamiento)
    const montoEnganche = round2(next.enganche.total)
    const primerEnganche = Math.min(round2(Number(next.condiciones.primer_enganche)), montoEnganche)
    setForm((prev) => ({
      ...prev,
      formaFinanciamiento: next.condiciones.forma_financiamiento || 1,
      interesAnual: Number(next.condiciones.interes_anual),
      plazo: next.condiciones.plazo_financiamiento,
      fechaPago: fechaPromesaPago && fechaPromesaPago >= prev.fecha ? fechaPromesaPago : prev.fecha,
      formaMora: mora.forma_mora,
      interesMora: Number(mora.fijo_mora) > 0 ? 0 : Number(mora.interes_mora),
      fijoMora: Number(mora.fijo_mora) > 0 ? Number(mora.fijo_mora) : 0,
      diasGracia: mora.dias_gracia,
      diasAfectos: mora.dias_afectos,
      incluyeEnganche: true,
      incluyeCapital: true,
      incluyeInteres: true,
      incluyeMora: true,
      otros: 0,
      montoEnganche,
      primerEnganche,
      plazoEnganche: next.condiciones.plazo_enganche,
      moraEnganche: next.condiciones.mora_enganche === 1 ? 1 : 0,
    }))
    setOtrosTexto('0')
    setMontoEngancheTexto(montoEnganche.toFixed(2))
    setPrimerEngancheTexto(primerEnganche.toFixed(2))
  }

  async function cargarSaldo(empresa: number, proyecto: number, promesa: number, fecha: string) {
    const ticket = ++cargaRef.current
    if (!promesa || !fecha) {
      setSaldo(null)
      setCargandoSaldo(false)
      return null
    }
    setCargandoSaldo(true)
    try {
      const res = await obtenerSaldoRenegociacion(empresa, proyecto, promesa, fecha)
      if (ticket !== cargaRef.current) return null
      if (res.error || !res.saldo) {
        setSaldo(null)
        toast.error(res.error ?? 'No se pudo calcular el saldo.')
        return null
      }
      setSaldo(res.saldo)
      aplicarPrefill(res.saldo)
      return res.saldo
    } finally {
      if (ticket === cargaRef.current) setCargandoSaldo(false)
    }
  }

  function openCreate() {
    const empresa = empresas[0]?.codigo ?? 0
    const proyecto = proyectos.find((p) => p.empresa === empresa)?.codigo ?? 0
    const fecha = hoy()
    limpiarCampoInvalido()
    cargaRef.current += 1
    prefillRef.current = 0
    setViewTarget(null)
    setSaldo(null)
    setCargandoSaldo(false)
    busquedaRef.current += 1
    setFiltroPromesa('')
    setFiltroReferencia('')
    setFiltroCliente('')
    setResultados([])
    setBusquedaHecha(false)
    setBuscando(false)
    setElegida(null)
    setForm({ ...EMPTY_FORM, empresa, proyecto, fecha, fechaPago: fecha })
    setOtrosTexto('0')
    setMontoEngancheTexto('0.00')
    setPrimerEngancheTexto('0.00')
    wizard.reiniciar()
    setDialogOpen(true)
  }

  function openView(row: RenegociacionLista) {
    limpiarCampoInvalido()
    setSaldo(null)
    setViewTarget(row)
    setDialogOpen(true)
  }

  function setColFilter(key: string, values: Set<string>) {
    setColFilters((prev) => {
      const next = { ...prev }
      if (values.size === 0) delete next[key]
      else next[key] = values
      return next
    })
  }

  function celda(row: RenegociacionLista, key: string) {
    return textoFila(row)[key as keyof ReturnType<typeof textoFila>] ?? ''
  }

  function promesaMarcada() {
    return Boolean(elegida && form.empresa && form.proyecto && form.fecha)
  }

  function promesaIdentificada() {
    return promesaMarcada() && Boolean(saldo && !saldo.bloqueo && !cargandoSaldo)
  }

  function limpiarEleccion() {
    prefillRef.current = 0
    cargaRef.current += 1
    setElegida(null)
    setSaldo(null)
    setCargandoSaldo(false)
    setForm((prev) => ({ ...prev, promesa: 0 }))
  }

  function abandonarBusqueda() {
    busquedaRef.current += 1
    setBuscando(false)
    setResultados([])
    setBusquedaHecha(false)
  }

  async function buscarVigentes() {
    limpiarCampoInvalido()
    if (!form.empresa) { rechazar('empresa', 'Selecciona una empresa.', 'promesa'); return }
    if (!form.proyecto) { rechazar('proyecto', 'Selecciona un proyecto.', 'promesa'); return }
    const numeroTexto = filtroPromesa.trim()
    const cliente = filtroCliente.trim()
    const referencia = filtroReferencia.trim()
    if (!numeroTexto && !cliente && !referencia) {
      rechazar('filtro_criterio', 'Indica el cliente, la promesa o la referencia.', 'promesa')
      return
    }
    const numero = numeroTexto ? Number(numeroTexto) : null
    if (numeroTexto && (!Number.isInteger(numero) || (numero ?? 0) <= 0)) {
      rechazar('filtro_promesa', 'El numero de promesa debe ser entero.', 'promesa')
      return
    }
    const empresa = form.empresa
    const proyecto = form.proyecto
    const ticket = ++busquedaRef.current
    setBuscando(true)
    const res = await buscarPromesasVigentes(empresa, proyecto, numero, cliente, referencia)
    if (ticket !== busquedaRef.current) return
    setBuscando(false)
    setBusquedaHecha(true)
    if (res.error) {
      setResultados([])
      limpiarEleccion()
      toast.error(res.error)
      return
    }
    setResultados(res.data)
    const sigue = elegida
      && elegida.empresa === empresa
      && elegida.proyecto === proyecto
      && res.data.some((row) => row.numero === elegida.numero)
    if (!sigue) limpiarEleccion()
  }

  function descartarSaldo() {
    cargaRef.current += 1
    setSaldo(null)
    setCargandoSaldo(false)
  }

  function marcarPromesa(row: PromesaVigente, marcada: boolean) {
    limpiarCampoInvalido()
    prefillRef.current = 0
    descartarSaldo()
    if (!marcada) {
      setElegida(null)
      setForm((prev) => ({ ...prev, promesa: 0 }))
      return
    }
    setElegida(row)
    setForm((prev) => ({ ...prev, empresa: row.empresa, proyecto: row.proyecto, promesa: row.numero }))
  }

  function irAPaso(id: string) {
    if (id === activeTab) return
    if (id === 'promesa') {
      cambiarPaso('promesa')
      return
    }
    if (!promesaIdentificada()) return
    cambiarPaso(id)
  }

  async function irSiguiente() {
    if (activeTab === 'promesa') {
      if (cargandoSaldo) return
      if (!form.empresa) { rechazar('empresa', 'Selecciona una empresa.', 'promesa'); return }
      if (!form.proyecto) { rechazar('proyecto', 'Selecciona un proyecto.', 'promesa'); return }
      if (!elegida) { rechazar('filtro_promesa', 'Selecciona una promesa de la lista.', 'promesa'); return }
      if (!form.fecha) { rechazar('fecha', 'La fecha es requerida.', 'promesa'); return }
      if (form.promesa !== elegida.numero) {
        setForm((prev) => ({ ...prev, empresa: elegida.empresa, proyecto: elegida.proyecto, promesa: elegida.numero }))
      }
      const saldoListo = await cargarSaldo(elegida.empresa, elegida.proyecto, elegida.numero, form.fecha)
      if (!saldoListo || saldoListo.bloqueo) return
      wizard.siguiente()
      return
    }
    wizard.siguiente()
  }

  async function handleSave() {
    if (!form.empresa) { rechazar('empresa', 'Selecciona una empresa.', 'promesa'); return }
    if (!form.proyecto) { rechazar('proyecto', 'Selecciona un proyecto.', 'promesa'); return }
    if (!form.promesa) { rechazar('filtro_promesa', 'Selecciona una promesa de la lista.', 'promesa'); return }
    if (!form.fecha) { rechazar('fecha', 'La fecha es requerida.', 'promesa'); return }
    if (saldo?.bloqueo) { rechazar('fecha', saldo.bloqueo, 'promesa'); return }
    if (form.otros < 0) { rechazar('otros', 'Otros debe ser mayor o igual a cero.', 'condiciones'); return }
    if (montoNuevo <= 0) { rechazar('incluye_capital', 'El nuevo saldo a financiar debe ser mayor que cero.', 'condiciones'); return }
    if (renegociaEnganche) {
      const enganche = validarEnganche(form.montoEnganche, form.plazoEnganche, form.primerEnganche, montoNuevo)
      if (enganche) { rechazar(enganche.id, enganche.mensaje, 'condiciones'); return }
    }
    if (montoFin > 0 && !form.fechaPago) { rechazar('fecha_pago', 'La fecha de pago es requerida.', 'condiciones'); return }
    if (montoFin > 0 && form.fechaPago < form.fecha) { rechazar('fecha_pago', 'La fecha de pago no puede ser anterior a la renegociacion.', 'condiciones'); return }
    if (form.interesAnual < 0) { rechazar('interes_anual', 'El interes anual debe ser mayor o igual a cero.', 'condiciones'); return }
    if (montoFin > 0 && (!form.plazo || form.plazo < 1)) { rechazar('plazo', 'El plazo debe ser mayor que cero.', 'condiciones'); return }
    if (!saldo?.condiciones.modifico_fecha) { toast.error('Recarga el saldo antes de guardar.'); return }

    const mora = form
    if (mora.fijoMora > 0 && !Number.isInteger(mora.fijoMora)) {
      rechazar('fijo_mora', 'El monto de mora debe ser un numero entero.', 'condiciones')
      return
    }

    setSaving(true)
    const result = await createRenegociacion({
      empresa: form.empresa,
      proyecto: form.proyecto,
      promesa: form.promesa,
      fecha: form.fecha,
      fechaPago: montoFin > 0 ? form.fechaPago : (form.fechaPago >= form.fecha ? form.fechaPago : form.fecha),
      incluyeEnganche: renegociaEnganche,
      incluyeCapital: form.incluyeCapital,
      incluyeInteres: form.incluyeInteres,
      incluyeMora: form.incluyeMora,
      otros: form.otros,
      montoEnganche: renegociaEnganche ? round2(form.montoEnganche) : 0,
      primerEnganche: renegociaEnganche && form.montoEnganche > 0 ? round2(form.primerEnganche) : 0,
      plazoEnganche: renegociaEnganche && form.montoEnganche > 0 ? form.plazoEnganche : 0,
      moraEnganche: renegociaEnganche ? form.moraEnganche : 0,
      formaFinanciamiento: form.formaFinanciamiento,
      interesAnual: form.interesAnual,
      plazo: montoFin > 0 ? form.plazo : 0,
      formaMora: mora.formaMora,
      interesMora: mora.interesMora,
      fijoMora: mora.fijoMora,
      diasGracia: mora.diasGracia,
      diasAfectos: mora.diasAfectos,
      modificoFecha: saldo.condiciones.modifico_fecha,
    })
    setSaving(false)
    if (result.error) {
      toast.error(result.error)
      if (result.error.includes('modificado')) router.refresh()
      return
    }
    toast.success(`Renegociacion registrada. Cuota ${fmt(result.cuota ?? 0)}.`)
    setDialogOpen(false)
    const lista = await getRenegociaciones().catch(() => null)
    if (lista) {
      setFilas(lista.data)
      setLimitReached(lista.limitReached)
    }
    router.refresh()
  }

  function exportCsv() {
    const headers = ['Fecha', ...visibleCols.map((c) => ALL_COLUMNS.find((col) => col.key === c.key)!.label)]
    const lines = filtered.map((row) => {
      const t = textoFila(row)
      return [t.fecha, ...visibleCols.map((c) => t[c.key as keyof typeof t] ?? '')]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(',')
    })
    const blob = new Blob([[headers.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `renegociaciones-${hoy()}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  function handleTableKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (filtered.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursorIdx((prev) => (prev === null ? 0 : Math.min(prev + 1, filtered.length - 1)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursorIdx((prev) => (prev === null ? 0 : Math.max(prev - 1, 0)))
    } else if (e.key === 'Enter' && cursorIdx !== null) {
      e.preventDefault()
      openView(filtered[cursorIdx])
    } else if (e.key === 'Escape') {
      setCursorIdx(null)
    }
  }

  const hasActiveFilters = Object.keys(colFilters).length > 0
  const labelCls = etiquetaCampo()
  const labelStyle = { fontSize: 'var(--ui-form-label)' }

  function tarjetaPromesa() {
    if (!elegida) return null
    return (
      <SegmentCard label="PROMESA" icon={FileText} bodyClassName="grid-cols-6">
        <div className="col-span-6">
          <ViewField label="Empresa" value={empresaMap.get(form.empresa) ?? ''} />
        </div>
        <div className="col-span-6">
          <ViewField label="Proyecto" value={proyectoMap.get(`${form.empresa}-${form.proyecto}`) ?? ''} />
        </div>
        <div className="col-span-2">
          <ViewField label="Promesa" value={String(elegida.numero)} />
        </div>
        <div className="col-span-2">
          <ViewField label="Referencia" value={elegida.referencia} />
        </div>
        <div className="col-span-2">
          <ViewField label="Fecha" value={fmtDate(form.fecha)} />
        </div>
      </SegmentCard>
    )
  }

  function tarjetaCliente() {
    if (!elegida) return null
    return (
      <SegmentCard label="CLIENTE / LOTE" icon={User} bodyClassName="grid-cols-6">
        <div className="col-span-6">
          <ViewField label="Cliente" value={elegida.cliente ? `${elegida.cliente} - ${elegida.cliente_nombre}` : elegida.cliente_nombre} />
        </div>
        <div className="col-span-2">
          <ViewField label="Fase" value={elegida.fase_nombre} />
        </div>
        <div className="col-span-2">
          <ViewField label="Manzana" value={elegida.manzana} />
        </div>
        <div className="col-span-2">
          <ViewField label="Lote" value={elegida.lote} />
        </div>
      </SegmentCard>
    )
  }

  function listaNuevoSaldo() {
    if (!saldo) return null
    const filas: { id: string; label: string; monto: number; marcado: boolean; onChange: (marcado: boolean) => void }[] = [
      {
        id: 'incluye_enganche',
        label: 'Enganche',
        monto: saldo.enganche.total,
        marcado: form.incluyeEnganche,
        onChange: (marcado) => setForm((prev) => ({ ...prev, incluyeEnganche: marcado })),
      },
      {
        id: 'incluye_capital',
        label: 'Saldo Capital',
        monto: saldo.financiamiento.capital,
        marcado: form.incluyeCapital,
        onChange: (marcado) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, incluyeCapital: marcado })) },
      },
      {
        id: 'incluye_interes',
        label: 'Interes Devengado',
        monto: saldo.financiamiento.interes,
        marcado: form.incluyeInteres,
        onChange: (marcado) => setForm((prev) => ({ ...prev, incluyeInteres: marcado })),
      },
      {
        id: 'incluye_mora',
        label: 'Mora Devengada',
        monto: saldo.financiamiento.mora,
        marcado: form.incluyeMora,
        onChange: (marcado) => setForm((prev) => ({ ...prev, incluyeMora: marcado })),
      },
    ]
    return (
      <SegmentCard label="NUEVO SALDO" icon={Banknote} bodyClassName="block overflow-hidden p-0">
        <Table scrollable={false}>
          <TableHeader>
            <TableRow className="bg-muted/30 hover:bg-muted/30">
              <TableHead>Rubro</TableHead>
              <TableHead className="text-right">Saldo</TableHead>
              <TableHead className="text-center">Seleccionar</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filas.map((fila) => (
              <TableRow key={fila.id}>
                <TableCell>{fila.label}</TableCell>
                <TableCell className="text-right tabular-nums">{fmt(fila.monto)}</TableCell>
                <TableCell>
                  <div className="flex justify-center">
                    <Checkbox
                      id={fila.id}
                      checked={fila.marcado}
                      aria-label={fila.label}
                      onCheckedChange={(checked) => fila.onChange(checked === true)}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell>Otros</TableCell>
              <TableCell className="text-right">
                <Input
                  id="otros"
                  variant="l-border"
                  type="text"
                  inputMode="decimal"
                  className="ml-auto w-28 text-right"
                  value={otrosTexto}
                  aria-invalid={campoInvalido?.id === 'otros' || undefined}
                  onChange={(e) => {
                    const texto = e.target.value
                    if (texto !== '' && !/^-?\d*\.?\d{0,2}$/.test(texto)) return
                    setOtrosTexto(texto)
                    const n = texto === '' || texto === '-' || texto === '.' || texto === '-.' ? 0 : Number(texto)
                    const otros = Number.isFinite(n) ? n : 0
                    setForm((prev) => ({ ...prev, otros }))
                    if (otros < 0) rechazar('otros', 'Otros debe ser mayor o igual a cero.', 'condiciones')
                    else if (campoInvalido?.id === 'otros') limpiarCampoInvalido()
                  }}
                  onBlur={() => {
                    if (form.otros < 0) return
                    setOtrosTexto(form.otros.toFixed(2))
                  }}
                />
                <MensajeCampo id="otros" campo={campoInvalido} />
              </TableCell>
              <TableCell />
            </TableRow>
            <TableRow className="bg-muted/20">
              <TableCell className="font-semibold">Nuevo Saldo Capital</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{moneda} {fmt(montoNuevo)}</TableCell>
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>
        <div className="px-3 pb-2">
          <MensajeCampo id="incluye_capital" campo={campoInvalido} />
        </div>
      </SegmentCard>
    )
  }

  function condicionesActuales(c: SaldoRenegociacion['condiciones']) {
    const fijo = Number(c.fijo_mora) > 0
    const monto = Number(c.monto_financiamiento)
    const plazo = c.plazo_financiamiento
    const plan = monto > 0 && plazo > 0
      ? cuotaNivelada(monto, plazo, Number(c.interes_anual), fechaIso(c.fecha_financiamiento) || '2000-01-01')
      : null
    const ultimaFila = plan?.filas[plan.filas.length - 1]
    const ultimaCuota = ultimaFila ? ultimaFila.capital + ultimaFila.interes : 0
    const montoEnganche = Number(c.monto_enganche)
    const primerEnganche = Number(c.primer_enganche)
    const plazoEnganche = c.plazo_enganche
    const enganche = cuotasEnganche(montoEnganche, plazoEnganche, primerEnganche)
    return (
      <>
        <SegmentCard label="ENGANCHE">
          <ViewField label="Monto" value={montoEnganche ? `${c.moneda} ${fmt(montoEnganche)}` : ''} />
          <ViewField label="Plazo" value={plazoEnganche ? String(plazoEnganche) : ''} />
          <ViewField label="1er Pago" value={primerEnganche ? `${c.moneda} ${fmt(primerEnganche)}` : ''} />
          <ViewField label="Cuotas" value={enganche.cuotas ? String(enganche.cuotas) : ''} />
          <ViewField label="Monto Cuota" value={enganche.montoCuota ? fmt(enganche.montoCuota) : ''} />
          <ViewField label="Ultima Cuota" value={enganche.ultimaCuota ? fmt(enganche.ultimaCuota) : ''} />
          <div className="col-span-2 flex items-center gap-2 py-1">
            <Checkbox checked={c.mora_enganche === 1} disabled />
            <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora</span>
          </div>
        </SegmentCard>
        <SegmentCard label="FINANCIAMIENTO">
          <ViewField label="Forma Calculo" value={FORMAS_CALCULO[c.forma_financiamiento] ?? String(c.forma_financiamiento)} />
          <ViewField label="Interes Anual (%)" value={fmt(Number(c.interes_anual))} />
          <ViewField label="Plazo" value={String(c.plazo_financiamiento)} />
          <ViewField label="Fecha Pago" value={fmtDate(c.fecha_financiamiento)} />
          <div className="col-span-2 grid grid-cols-3 gap-2">
            <ViewField label="Monto Financiamiento" value={monto ? `${c.moneda} ${fmt(monto)}` : ''} />
            <ViewField label="Monto Cuota" value={plan ? fmt(plan.pmt) : ''} />
            <ViewField label="Ultima Cuota" value={plan ? fmt(ultimaCuota) : ''} />
          </div>
        </SegmentCard>
        <SegmentCard label="MORA">
          <div className="col-span-2 grid grid-cols-3 gap-2">
            <ViewField label="Forma Mora" value={c.forma_mora === 1 ? 'Diario' : 'Mensual'} />
            <ViewField label="Tipo Calculo" value={fijo ? 'Valor Fijo' : 'Tasa'} />
            {fijo
              ? <ViewField label="Monto" value={fmt(Number(c.fijo_mora))} />
              : <ViewField label="Tasa (%)" value={fmt(Number(c.interes_mora))} />}
          </div>
          <div className="col-span-2 grid grid-cols-2 gap-2">
            <ViewField label="Dias Gracia" value={String(c.dias_gracia)} />
            <ViewField label="Dias Afectos" value={c.dias_afectos === 1 ? 'Un Mes' : 'Todos Los Dias'} />
          </div>
        </SegmentCard>
      </>
    )
  }

  function condicionesNuevas(c: SaldoRenegociacion['condiciones']) {
    const fijo = form.fijoMora > 0
    const muestraEnganche = saldo != null && saldo.enganche.total > 0
    const engancheVista = cuotasEnganche(Number(c.monto_enganche), c.plazo_enganche, Number(c.primer_enganche))
    const engancheEnBlanco = !(form.montoEnganche > 0)
    const engancheNuevo = engancheEnBlanco
      ? { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }
      : cuotasEnganche(form.montoEnganche, form.plazoEnganche, form.primerEnganche)
    return (
      <>
        {muestraEnganche && !renegociaEnganche && (
          <SegmentCard label="ENGANCHE">
            <ViewField label="Monto" value={Number(c.monto_enganche) ? `${c.moneda} ${fmt(Number(c.monto_enganche))}` : ''} />
            <ViewField label="Plazo" value={c.plazo_enganche ? String(c.plazo_enganche) : ''} />
            <ViewField label="1er Pago" value={Number(c.primer_enganche) ? `${c.moneda} ${fmt(Number(c.primer_enganche))}` : ''} />
            <ViewField label="Cuotas" value={engancheVista.cuotas ? String(engancheVista.cuotas) : ''} />
            <ViewField label="Monto Cuota" value={engancheVista.montoCuota ? fmt(engancheVista.montoCuota) : ''} />
            <ViewField label="Ultima Cuota" value={engancheVista.ultimaCuota ? fmt(engancheVista.ultimaCuota) : ''} />
            <div className="col-span-2 flex items-center gap-2 py-1">
              <Checkbox checked={c.mora_enganche === 1} disabled />
              <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora</span>
            </div>
          </SegmentCard>
        )}
        {renegociaEnganche && (
          <SegmentCard label="ENGANCHE">
            <div className="grid gap-1">
              <Label htmlFor="monto_enganche" className={labelCls} style={labelStyle}>Monto</Label>
              <Input
                id="monto_enganche"
                variant="l-border"
                type="text"
                inputMode="decimal"
                value={montoEngancheTexto}
                aria-invalid={campoInvalido?.id === 'monto_enganche' || undefined}
                onChange={(e) => {
                  const texto = e.target.value
                  if (texto !== '' && !/^\d*\.?\d{0,2}$/.test(texto)) return
                  setMontoEngancheTexto(texto)
                  const n = texto === '' || texto === '.' ? 0 : Number(texto)
                  const monto = Number.isFinite(n) ? n : 0
                  const borrado = texto === ''
                  if (borrado) setPrimerEngancheTexto('')
                  setForm((prev) => ({
                    ...prev,
                    montoEnganche: monto,
                    plazoEnganche: borrado ? 0 : prev.plazoEnganche,
                    primerEnganche: borrado ? 0 : prev.primerEnganche,
                  }))
                  if (campoInvalido?.id === 'monto_enganche') limpiarCampoInvalido()
                }}
                onBlur={(e) => {
                  const texto = e.target.value
                  const n = texto === '' || texto === '.' ? 0 : Number(texto)
                  const monto = round2(Number.isFinite(n) ? n : 0)
                  setMontoEngancheTexto(monto.toFixed(2))
                  setForm((prev) => ({
                    ...prev,
                    montoEnganche: monto,
                    plazoEnganche: monto > 0 ? prev.plazoEnganche : 0,
                    primerEnganche: monto > 0 ? prev.primerEnganche : 0,
                  }))
                  if (!(monto > 0)) setPrimerEngancheTexto('')
                  if (monto > montoNuevo) rechazar('monto_enganche', 'El monto de enganche no puede ser mayor al nuevo saldo.', 'condiciones')
                }}
              />
              <MensajeCampo id="monto_enganche" campo={campoInvalido} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="plazo_enganche" className={labelCls} style={labelStyle}>Plazo</Label>
              <Input
                id="plazo_enganche"
                variant="l-border"
                type="number"
                min={0}
                step={1}
                value={engancheEnBlanco ? '' : (form.plazoEnganche || '')}
                aria-invalid={campoInvalido?.id === 'plazo_enganche' || undefined}
                onChange={(e) => {
                  if (campoInvalido?.id === 'plazo_enganche') limpiarCampoInvalido()
                  setForm((prev) => ({ ...prev, plazoEnganche: Math.max(0, Math.trunc(Number(e.target.value) || 0)) }))
                }}
              />
              <MensajeCampo id="plazo_enganche" campo={campoInvalido} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="primer_enganche" className={labelCls} style={labelStyle}>1er Pago</Label>
              <Input
                id="primer_enganche"
                variant="l-border"
                type="text"
                inputMode="decimal"
                value={engancheEnBlanco ? '' : primerEngancheTexto}
                aria-invalid={campoInvalido?.id === 'primer_enganche' || undefined}
                onChange={(e) => {
                  const texto = e.target.value
                  if (texto !== '' && !/^\d*\.?\d{0,2}$/.test(texto)) return
                  setPrimerEngancheTexto(texto)
                  const n = texto === '' || texto === '.' ? 0 : Number(texto)
                  setForm((prev) => ({ ...prev, primerEnganche: Number.isFinite(n) ? n : 0 }))
                  if (campoInvalido?.id === 'primer_enganche') limpiarCampoInvalido()
                }}
                onBlur={() => {
                  if (!(form.montoEnganche > 0)) {
                    setPrimerEngancheTexto('')
                    setForm((prev) => ({ ...prev, primerEnganche: 0 }))
                    return
                  }
                  setPrimerEngancheTexto(round2(form.primerEnganche).toFixed(2))
                }}
              />
              <MensajeCampo id="primer_enganche" campo={campoInvalido} />
            </div>
            <ViewField label="Cuotas" value={engancheNuevo.cuotas ? String(engancheNuevo.cuotas) : ''} />
            <ViewField label="Monto Cuota" value={engancheNuevo.montoCuota ? fmt(engancheNuevo.montoCuota) : ''} />
            <ViewField label="Ultima Cuota" value={engancheNuevo.ultimaCuota ? fmt(engancheNuevo.ultimaCuota) : ''} />
            <div className="col-span-2 flex items-center gap-2 py-1">
              <Checkbox
                id="mora-enganche-nueva"
                checked={form.moraEnganche === 1}
                onCheckedChange={(checked) => setForm((prev) => ({ ...prev, moraEnganche: checked === true ? 1 : 0 }))}
              />
              <Label htmlFor="mora-enganche-nueva" className={labelCls} style={labelStyle}>Mora</Label>
            </div>
          </SegmentCard>
        )}
        <SegmentCard label="FINANCIAMIENTO">
          <div className="grid gap-1">
            <Label className={labelCls} style={labelStyle}>Forma Calculo</Label>
            <Select value={String(form.formaFinanciamiento)} onValueChange={(v) => setForm((prev) => ({ ...prev, formaFinanciamiento: Number(v) }))}>
              <SelectTrigger variant="l-border" className="w-full">
                <SelectValue>{(v: string) => FORMAS_CALCULO[Number(v)] ?? v}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(FORMAS_CALCULO).map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="interes_anual" className={labelCls} style={labelStyle}>Interes Anual (%) <RequiredMark /></Label>
            <Input id="interes_anual" variant="l-border" type="number" min={0} step="0.01" value={form.interesAnual} aria-invalid={campoInvalido?.id === 'interes_anual' || undefined} onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, interesAnual: Number(e.target.value) || 0 })) }} />
            <MensajeCampo id="interes_anual" campo={campoInvalido} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="plazo" className={labelCls} style={labelStyle}>Plazo <RequiredMark /></Label>
            <Input id="plazo" variant="l-border" type="number" min={1} step={1} value={form.plazo || ''} aria-invalid={campoInvalido?.id === 'plazo' || undefined} onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, plazo: Number(e.target.value) || 0 })) }} />
            <MensajeCampo id="plazo" campo={campoInvalido} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="fecha_pago" className={labelCls} style={labelStyle}>Fecha Pago <RequiredMark /></Label>
            <Input id="fecha_pago" variant="l-border" type="date" min={form.fecha} value={form.fechaPago} aria-invalid={campoInvalido?.id === 'fecha_pago' || undefined} onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, fechaPago: e.target.value })) }} />
            <MensajeCampo id="fecha_pago" campo={campoInvalido} />
          </div>
          <div className="col-span-2 grid grid-cols-3 gap-2">
            <ViewField label="Monto Financiamiento" value={`${moneda} ${fmt(montoFin)}`} />
            <ViewField label="Monto Cuota" value={preview ? fmt(preview.pmt) : ''} />
            <ViewField label="Ultima Cuota" value={ultima ? fmt(ultima.capital + ultima.interes) : ''} />
          </div>
        </SegmentCard>
        <SegmentCard label="MORA">
          {moraEditable ? (
            <>
              <div className="col-span-2 grid grid-cols-3 gap-2">
                <div className="grid gap-1">
                  <Label className={labelCls} style={labelStyle}>Forma Mora</Label>
                  <Select value={String(form.formaMora)} onValueChange={(v) => setForm((prev) => ({ ...prev, formaMora: Number(v) }))}>
                    <SelectTrigger variant="l-border" className="w-full">
                      <SelectValue>{(v: string) => v === '1' ? 'Diario' : 'Mensual'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Mensual</SelectItem>
                      <SelectItem value="1">Diario</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1">
                  <Label className={labelCls} style={labelStyle}>Tipo Calculo</Label>
                  <Select value={String(tipoCalculo)} onValueChange={(v) => {
                    const next = Number(v)
                    setForm((prev) => next === 1 ? { ...prev, interesMora: 0, fijoMora: prev.fijoMora || 0 } : { ...prev, fijoMora: 0 })
                  }}>
                    <SelectTrigger variant="l-border" className="w-full">
                      <SelectValue>{(v: string) => v === '1' ? 'Valor Fijo' : 'Tasa'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Tasa</SelectItem>
                      <SelectItem value="1">Valor Fijo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {fijo ? (
                  <div className="grid gap-1">
                    <Label htmlFor="fijo_mora" className={labelCls} style={labelStyle}>Monto</Label>
                    <Input id="fijo_mora" variant="l-border" type="number" min={0} step={1} value={form.fijoMora} aria-invalid={campoInvalido?.id === 'fijo_mora' || undefined} onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, fijoMora: Number(e.target.value) || 0 })) }} />
                    <MensajeCampo id="fijo_mora" campo={campoInvalido} />
                  </div>
                ) : (
                  <div className="grid gap-1">
                    <Label className={labelCls} style={labelStyle}>Tasa (%)</Label>
                    <Input variant="l-border" type="number" min={0} step="0.01" value={form.interesMora} onChange={(e) => setForm((prev) => ({ ...prev, interesMora: Number(e.target.value) || 0 }))} />
                  </div>
                )}
              </div>
              <div className="col-span-2 grid grid-cols-2 gap-2">
                <div className="grid gap-1">
                  <Label className={labelCls} style={labelStyle}>Dias Gracia</Label>
                  <Input variant="l-border" type="number" min={0} value={form.diasGracia} onChange={(e) => setForm((prev) => ({ ...prev, diasGracia: Number(e.target.value) || 0 }))} />
                </div>
                <div className="grid gap-1">
                  <Label className={labelCls} style={labelStyle}>Dias Afectos</Label>
                  <Select value={String(form.diasAfectos)} onValueChange={(v) => setForm((prev) => ({ ...prev, diasAfectos: Number(v) }))}>
                    <SelectTrigger variant="l-border" className="w-full">
                      <SelectValue>{(v: string) => v === '1' ? 'Un Mes' : 'Todos Los Dias'}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">Todos Los Dias</SelectItem>
                      <SelectItem value="1">Un Mes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="col-span-2 grid grid-cols-3 gap-2">
                <ViewField label="Forma Mora" value={form.formaMora === 1 ? 'Diario' : 'Mensual'} />
                <ViewField label="Tipo Calculo" value={fijo ? 'Valor Fijo' : 'Tasa'} />
                {fijo
                  ? <ViewField label="Monto" value={fmt(form.fijoMora)} />
                  : <ViewField label="Tasa (%)" value={fmt(form.interesMora)} />}
              </div>
              <div className="col-span-2 grid grid-cols-2 gap-2">
                <ViewField label="Dias Gracia" value={String(form.diasGracia)} />
                <ViewField label="Dias Afectos" value={form.diasAfectos === 1 ? 'Un Mes' : 'Todos Los Dias'} />
              </div>
            </>
          )}
        </SegmentCard>
      </>
    )
  }

  return (
    <div className={LIST_SHELL}>
      <div className={`${LIST_BLOCK} flex items-start justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-sky-100 p-2.5">
            <Repeat className="h-5 w-5 text-sky-700" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Renegociaciones</h1>
            <p className="text-sm text-muted-foreground">Nuevas condiciones de una promesa y su plan de pagos</p>
          </div>
        </div>
        {puedeAgregar && (
          <Button onClick={openCreate} className="gap-2 bg-sky-700 text-white hover:bg-sky-800">
            <Plus className="h-4 w-4" />
            Nueva Renegociacion
          </Button>
        )}
      </div>

      <div className={`${LIST_BLOCK} flex items-center gap-2`}>
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input variant="l-border" placeholder="Buscar renegociaciones..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8 text-sm" />
        </div>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={() => setColFilters({})} className="gap-1.5 text-muted-foreground">
            <X className="h-3.5 w-3.5" /> Limpiar filtros
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv} className="gap-1.5">
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </Button>
          <Popover>
            <PopoverTrigger render={<Button variant="outline" size="sm" className="gap-1.5"><Settings2 className="h-3.5 w-3.5" />Columnas</Button>} />
            <PopoverContent className="w-56 p-3" align="end">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold">Columnas visibles</span>
                <button type="button" onClick={() => setColPrefs(DEFAULT_PREFS)} className="text-xs text-muted-foreground hover:text-foreground">Restablecer</button>
              </div>
              <div className="space-y-0.5">
                {colPrefs.map((pref, i) => {
                  const col = ALL_COLUMNS.find((c) => c.key === pref.key)!
                  return (
                    <div key={pref.key} className="flex items-center gap-1.5 rounded px-1 py-1 hover:bg-accent">
                      <Checkbox checked={pref.visible} onCheckedChange={() => setColPrefs((prev) => prev.map((p) => p.key === pref.key ? { ...p, visible: !p.visible } : p))} />
                      <span className="flex-1 text-sm">{col.label}</span>
                      <button type="button" disabled={i === 0} onClick={() => setColPrefs((prev) => {
                        const next = [...prev]
                        const j = next.findIndex((p) => p.key === pref.key)
                        if (j <= 0) return prev
                        ;[next[j - 1], next[j]] = [next[j], next[j - 1]]
                        return next
                      })} className="text-muted-foreground disabled:opacity-25"><ChevronUp className="h-3.5 w-3.5" /></button>
                      <button type="button" disabled={i === colPrefs.length - 1} onClick={() => setColPrefs((prev) => {
                        const next = [...prev]
                        const j = next.findIndex((p) => p.key === pref.key)
                        if (j < 0 || j >= next.length - 1) return prev
                        ;[next[j + 1], next[j]] = [next[j], next[j + 1]]
                        return next
                      })} className="text-muted-foreground disabled:opacity-25"><ChevronDown className="h-3.5 w-3.5" /></button>
                    </div>
                  )
                })}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <div
        className={LIST_SCROLLPORT}
        tabIndex={0}
        onKeyDown={handleTableKeyDown}
        onFocus={() => { if (cursorIdx === null && filtered.length > 0) setCursorIdx(0) }}
      >
        <Table scrollable={false}>
          <TableHeader className={LIST_THEAD}>
            <TableRow className={LIST_HEAD_BG}>
              <TableHead className={`${LIST_HEAD_LEFT} w-28`}>
                <span className="text-xs font-medium text-muted-foreground">Fecha</span>
              </TableHead>
              {visibleCols.map((col) => (
                <TableHead key={col.key} className={LIST_HEAD}>
                  <ColumnFilter
                    label={ALL_COLUMNS.find((c) => c.key === col.key)!.label}
                    values={[...new Set(filas.map((row) => celda(row, col.key)).filter(Boolean))].sort()}
                    active={colFilters[col.key] ?? new Set()}
                    onChange={(v) => setColFilter(col.key, v)}
                  />
                </TableHead>
              ))}
              <TableHead className={`${LIST_HEAD_RIGHT} w-12`} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={visibleCols.length + 2} className="py-16 text-center text-muted-foreground">
                  {search || hasActiveFilters
                    ? 'No se encontraron renegociaciones con ese criterio.'
                    : puedeAgregar
                      ? 'Todavia no hay renegociaciones. Haz clic en "Nueva Renegociacion" para comenzar.'
                      : 'No hay renegociaciones.'}
                </TableCell>
              </TableRow>
            ) : filtered.map((row, rowIdx) => {
              const active = cursorIdx === rowIdx
              return (
                <TableRow
                  key={`${row.empresa}-${row.proyecto}-${row.promesa}-${row.apartir_de}`}
                  className={`group cursor-pointer transition-colors ${active ? 'bg-sky-50 dark:bg-sky-950/30' : 'hover:bg-muted/40'}`}
                  onClick={() => setCursorIdx(rowIdx)}
                  onDoubleClick={() => openView(row)}
                >
                  <TableCell className={`sticky left-0 z-10 whitespace-nowrap ${active ? 'border-l-[3px] border-l-sky-700 bg-sky-50 font-semibold text-sky-700 dark:bg-sky-950/30' : 'bg-card text-muted-foreground group-hover:bg-muted/40'}`}>
                    {fmtDate(row.apartir_de)}
                  </TableCell>
                  {visibleCols.map((col) => (
                    <TableCell key={col.key} className={col.key === 'monto' || col.key === 'tasa' ? 'text-right tabular-nums' : 'text-muted-foreground'}>
                      {col.key === 'tasa' ? `${celda(row, col.key)}%` : celda(row, col.key)}
                    </TableCell>
                  ))}
                  <TableCell className={`sticky right-0 z-10 ${active ? 'bg-sky-50 dark:bg-sky-950/30' : 'bg-card group-hover:bg-muted/40'}`}>
                    <button type="button" title="Ver" onClick={() => openView(row)} className={`inline-flex h-8 w-8 items-center justify-center rounded-md transition-opacity hover:bg-accent ${active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                      <Eye className="h-4 w-4" />
                    </button>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <p className="text-xs text-muted-foreground">{filtered.length} renegociacion{filtered.length === 1 ? '' : 'es'}</p>
        {limitReached && <p className="text-xs text-muted-foreground">Se muestran las 500 mas recientes.</p>}
      </div>

      <Dialog modal={false} open={dialogOpen} onOpenChange={(open) => {
        if (!open && auditOpen) return
        setDialogOpen(open)
      }}>
        <DialogContent className={`flex max-h-[90vh] w-[92vw] flex-col overflow-hidden sm:max-w-7xl ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 shrink-0 border-b border-border/50 bg-gradient-to-br from-sky-50/70 to-transparent px-5 pb-2 pt-4">
            <div className="flex items-center gap-3 pr-8">
              <div className="shrink-0 rounded-xl bg-sky-100 p-2 text-sky-700"><Repeat className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-base font-semibold leading-tight">
                  Renegociaciones
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          <div className={viewTarget ? 'flex-1 space-y-4 overflow-y-auto py-3 pr-1' : 'flex min-h-0 flex-1 flex-col overflow-hidden py-2'}>
            {viewTarget ? (
              <>
                <SaldoTabla
                  moneda={viewTarget.moneda}
                  enganche={grupoDe(viewTarget.saldos, 'enganche')}
                  financiamiento={grupoDe(viewTarget.saldos, 'financiamiento')}
                  total={grupoDe(viewTarget.saldos, 'total')}
                />
                <SegmentCard label="INCLUIDO">
                  {viewTarget.saldos?.incluye_enganche != null ? (
                    <ViewField label="Enganche" value={viewTarget.saldos.incluye_enganche === 1 ? fmt(grupoDe(viewTarget.saldos, 'enganche').total) : 'No'} />
                  ) : null}
                  <ViewField label="Saldo Capital" value={viewTarget.incluye_capital === 1 ? fmt(viewTarget.saldos?.incluye_enganche == null ? Number(viewTarget.saldo_capital) : grupoDe(viewTarget.saldos, 'financiamiento').capital) : 'No'} />
                  <ViewField label="Interes Devengado" value={viewTarget.incluye_interes === 1 ? fmt(viewTarget.saldos?.incluye_enganche == null ? Number(viewTarget.saldo_interes) : grupoDe(viewTarget.saldos, 'financiamiento').interes) : 'No'} />
                  <ViewField label="Mora Devengada" value={viewTarget.incluye_mora === 1 ? fmt(viewTarget.saldos?.incluye_enganche == null ? Number(viewTarget.saldo_mora) : grupoDe(viewTarget.saldos, 'financiamiento').mora) : 'No'} />
                  <ViewField label="Otros" value={fmt(Number(viewTarget.saldos?.otros ?? 0))} />
                  <ViewField label="Nuevo Saldo" value={`${viewTarget.moneda} ${fmt(nuevoSaldoGuardado(Number(viewTarget.monto_financiamiento), viewTarget.saldos?.nuevo_saldo))}`} />
                  <ViewField label="Monto Financiamiento" value={`${viewTarget.moneda} ${fmt(Number(viewTarget.monto_financiamiento))}`} />
                </SegmentCard>
                <SegmentCard label="NUEVAS CONDICIONES">
                  <ViewField label="Monto Enganche" value={`${viewTarget.moneda} ${fmt(Number(viewTarget.monto_enganche))}`} />
                  <ViewField label="1er Pago" value={`${viewTarget.moneda} ${fmt(Number(viewTarget.primer_enganche))}`} />
                  <ViewField label="Plazo Enganche" value={String(viewTarget.plazo_enganche ?? 0)} />
                  <ViewField label="Mora Enganche" value={viewTarget.mora_enganche === 1 ? 'Si' : 'No'} />
                  <ViewField label="Forma Calculo" value={FORMAS_CALCULO[viewTarget.forma_financiamiento] ?? String(viewTarget.forma_financiamiento)} />
                  <ViewField label="Interes Anual (%)" value={fmt(Number(viewTarget.interes_anual))} />
                  <ViewField label="Plazo" value={String(viewTarget.plazo_financiamiento)} />
                  <ViewField label="Fecha Pago" value={fmtDate(viewTarget.fecha_primera_cuota)} />
                  <ViewField label="Forma Mora" value={viewTarget.forma_mora === 1 ? 'Diario' : 'Mensual'} />
                  <ViewField label="Tipo Calculo" value={Number(viewTarget.fijo_mora) > 0 ? 'Valor Fijo' : 'Tasa'} />
                  {Number(viewTarget.fijo_mora) > 0
                    ? <ViewField label="Monto" value={fmt(Number(viewTarget.fijo_mora))} />
                    : <ViewField label="Tasa (%)" value={fmt(Number(viewTarget.interes_mora))} />}
                  <ViewField label="Dias Gracia" value={String(viewTarget.dias_gracia)} />
                  <ViewField label="Dias Afectos" value={viewTarget.dias_afectos === 1 ? 'Un Mes' : 'Todos Los Dias'} />
                </SegmentCard>
              </>
            ) : (
              <FormWizard
                steps={PASOS_RENEGOCIACION}
                value={activeTab}
                onValueChange={irAPaso}
                maxIndice={activeTab === 'promesa' && !promesaIdentificada() ? 0 : wizard.maxIndice}
                className="min-h-0 flex-1"
                navClassName={`-mx-4 border-b px-4 py-2 ${FRANJA_BLANCA}`}
                contenidoClassName={activeTab === 'promesa' ? 'overflow-y-hidden pt-3' : 'space-y-4 pt-3'}
              >
                {activeTab === 'promesa' && (
                <div className="flex items-stretch gap-6">
                <div className="flex w-[32rem] shrink-0 flex-col gap-3">
                <SegmentCard label="PROMESA" icon={Search} bodyClassName="grid-cols-6">
                  <div className="col-span-6 grid gap-1">
                    <Label htmlFor="empresa" className={labelCls} style={labelStyle}>Empresa <RequiredMark /></Label>
                    <Select value={String(form.empresa || '')} onValueChange={(v) => {
                      limpiarCampoInvalido()
                      const empresa = Number(v)
                      const proyecto = proyectos.find((p) => p.empresa === empresa)?.codigo ?? 0
                      abandonarBusqueda()
                      prefillRef.current = 0
                      cargaRef.current += 1
                      setElegida(null)
                      setSaldo(null)
                      setCargandoSaldo(false)
                      setForm((prev) => ({ ...prev, empresa, proyecto, promesa: 0 }))
                    }}>
                      <SelectTrigger id="empresa" variant="l-border" className="w-full" aria-invalid={campoInvalido?.id === 'empresa' || undefined}>
                        <SelectValue placeholder="Selecciona empresa">{(v: string) => v ? (empresaMap.get(Number(v)) ?? v) : null}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {empresas.map((e) => <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <MensajeCampo id="empresa" campo={campoInvalido} />
                  </div>
                  <div className="col-span-6 grid gap-1">
                    <Label htmlFor="proyecto" className={labelCls} style={labelStyle}>Proyecto <RequiredMark /></Label>
                    <Select value={String(form.proyecto || '')} onValueChange={(v) => {
                      limpiarCampoInvalido()
                      const proyecto = Number(v)
                      abandonarBusqueda()
                      prefillRef.current = 0
                      cargaRef.current += 1
                      setElegida(null)
                      setSaldo(null)
                      setCargandoSaldo(false)
                      setForm((prev) => ({ ...prev, proyecto, promesa: 0 }))
                    }}>
                      <SelectTrigger id="proyecto" variant="l-border" className="w-full" aria-invalid={campoInvalido?.id === 'proyecto' || undefined}>
                        <SelectValue placeholder="Selecciona proyecto">{(v: string) => v ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {proyectosFiltrados.map((p) => <SelectItem key={p.codigo} value={String(p.codigo)}>{p.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <MensajeCampo id="proyecto" campo={campoInvalido} />
                  </div>
                  <div className="col-span-6 grid gap-1">
                    <Label htmlFor="filtro_cliente" className={labelCls} style={labelStyle}>Cliente</Label>
                    <Input
                      id="filtro_cliente"
                      variant="l-border"
                      value={filtroCliente}
                      aria-invalid={campoInvalido?.id === 'filtro_criterio' || undefined}
                      placeholder="Nombre o codigo de cliente"
                      onChange={(e) => {
                        limpiarCampoInvalido()
                        setFiltroCliente(textoCampo(e.target.value))
                        setResultados([])
                        setBusquedaHecha(false)
                        if (elegida) limpiarEleccion()
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') void buscarVigentes() }}
                    />
                  </div>
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="filtro_promesa" className={labelCls} style={labelStyle}>Promesa</Label>
                    <Input
                      id="filtro_promesa"
                      variant="l-border"
                      inputMode="numeric"
                      value={filtroPromesa}
                      aria-invalid={campoInvalido?.id === 'filtro_promesa' || campoInvalido?.id === 'filtro_criterio' || undefined}
                      placeholder="Numero de promesa"
                      onChange={(e) => {
                        limpiarCampoInvalido()
                        setFiltroPromesa(e.target.value)
                        setResultados([])
                        setBusquedaHecha(false)
                        if (elegida) limpiarEleccion()
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') void buscarVigentes() }}
                    />
                    <MensajeCampo id="filtro_promesa" campo={campoInvalido} />
                  </div>
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="filtro_referencia" className={labelCls} style={labelStyle}>Referencia</Label>
                    <Input
                      id="filtro_referencia"
                      variant="l-border"
                      value={filtroReferencia}
                      aria-invalid={campoInvalido?.id === 'filtro_criterio' || undefined}
                      placeholder="Referencia"
                      onChange={(e) => {
                        limpiarCampoInvalido()
                        setFiltroReferencia(textoCampo(e.target.value))
                        setResultados([])
                        setBusquedaHecha(false)
                        if (elegida) limpiarEleccion()
                      }}
                      onKeyDown={(e) => { if (e.key === 'Enter') void buscarVigentes() }}
                    />
                  </div>
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="fecha" className={labelCls} style={labelStyle}>Fecha <RequiredMark /></Label>
                    <Input
                      id="fecha"
                      variant="l-border"
                      type="date"
                      min={saldo?.fechaMinima}
                      value={form.fecha}
                      aria-invalid={campoInvalido?.id === 'fecha' || undefined}
                      onChange={(e) => {
                        const fecha = e.target.value
                        limpiarCampoInvalido()
                        descartarSaldo()
                        setForm((prev) => ({
                          ...prev,
                          fecha,
                          fechaPago: prev.fechaPago && prev.fechaPago < fecha ? fecha : prev.fechaPago,
                        }))
                      }}
                    />
                    <MensajeCampo id="fecha" campo={campoInvalido} />
                  </div>
                  <div className="col-span-6 min-h-5">
                    <MensajeCampo id="filtro_criterio" campo={campoInvalido} />
                  </div>
                  <div className="col-span-6 flex items-end pb-1">
                    <Button type="button" variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => void buscarVigentes()} disabled={buscando || form.proyecto === 0}>
                      {buscando ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Search className="mr-1.5 h-3.5 w-3.5" />}
                      Buscar
                    </Button>
                  </div>
                </SegmentCard>
                <div className="flex min-h-10 items-center gap-2 text-sm text-muted-foreground">
                  {cargandoSaldo && (
                    <>
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      Calculando saldos...
                    </>
                  )}
                  {!cargandoSaldo && saldo?.bloqueo && (
                    <p className="text-destructive">{saldo.bloqueo}</p>
                  )}
                </div>
                </div>

                <div className="w-px self-stretch bg-primary/30" />

                <div className="relative min-w-0 flex-1">
                  <div className="absolute inset-0 flex min-h-0 flex-col">
                    <SegmentCard label="PROMESAS VIGENTES" icon={List} className="flex h-full min-h-0 flex-col" bodyClassName="block min-h-0 flex-1 overflow-auto p-0">
                      {!busquedaHecha ? (
                        <p className="p-3 text-sm text-muted-foreground">Busca para listar las promesas vigentes.</p>
                      ) : resultados.length === 0 ? (
                        <p className="p-3 text-sm text-muted-foreground">No hay promesas vigentes con esos criterios.</p>
                      ) : (
                        <Table scrollable={false}>
                          <TableHeader className="sticky top-0 z-10 bg-popover">
                            <TableRow className="bg-muted/30">
                              <TableHead>Promesa</TableHead>
                              <TableHead>Cliente</TableHead>
                              <TableHead>Referencia</TableHead>
                              <TableHead>Fecha</TableHead>
                              <TableHead>Fase</TableHead>
                              <TableHead>Manzana</TableHead>
                              <TableHead>Lote</TableHead>
                              <TableHead className="text-center">Seleccionar</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {resultados.map((row) => {
                              const activa = elegida?.empresa === row.empresa && elegida?.proyecto === row.proyecto && elegida?.numero === row.numero
                              return (
                                <TableRow
                                  key={row.numero}
                                  className={activa ? 'bg-sky-50 dark:bg-sky-950/30' : undefined}
                                >
                                  <TableCell className="font-mono text-xs">{row.numero}</TableCell>
                                  <TableCell>{row.cliente} - {row.cliente_nombre}</TableCell>
                                  <TableCell>{row.referencia}</TableCell>
                                  <TableCell>{fmtDate(row.fecha)}</TableCell>
                                  <TableCell>{row.fase_nombre}</TableCell>
                                  <TableCell>{row.manzana}</TableCell>
                                  <TableCell>{row.lote}</TableCell>
                                  <TableCell>
                                    <div className="flex justify-center">
                                      <Checkbox
                                        checked={activa}
                                        aria-label={`Promesa ${row.numero}`}
                                        onCheckedChange={(checked) => marcarPromesa(row, checked === true)}
                                      />
                                    </div>
                                  </TableCell>
                                </TableRow>
                              )
                            })}
                          </TableBody>
                        </Table>
                      )}
                    </SegmentCard>
                  </div>
                </div>
                </div>
                )}

                {activeTab === 'saldos' && (
                  <>
                    {cargandoSaldo && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" /> Calculando saldos...
                      </div>
                    )}
                    <div className="flex items-start gap-6">
                      <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                        {tarjetaPromesa()}
                        {tarjetaCliente()}
                        {saldo && (
                          <SegmentCard label="SALDOS" icon={Receipt} bodyClassName="block overflow-hidden p-0">
                            <SaldoTabla
                              marco={false}
                              moneda={moneda}
                              enganche={saldo.enganche}
                              financiamiento={saldo.financiamiento}
                              total={saldo.total}
                            />
                            <p className="px-3 py-2 text-xs text-muted-foreground">
                              El interes y la mora son los ya devengados. El interes de cuotas posteriores al corte queda fuera.
                            </p>
                          </SegmentCard>
                        )}
                      </div>
                      <div className="w-px self-stretch bg-primary/30" />
                      <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                        {saldo && condicionesActuales(saldo.condiciones)}
                      </div>
                    </div>
                  </>
                )}

                {activeTab === 'condiciones' && saldo && (
                  <div className="flex items-start gap-6">
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                      {tarjetaPromesa()}
                      {tarjetaCliente()}
                      {listaNuevoSaldo()}
                    </div>
                    <div className="w-px self-stretch bg-primary/30" />
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                      {condicionesNuevas(saldo.condiciones)}
                    </div>
                  </div>
                )}
              </FormWizard>
            )}
          </div>

          <DialogFooter className={`${FRANJA_BLANCA} -mx-4 -mb-4 border-t border-border/60 px-4 py-3`}>
            {viewTarget ? (
              <>
                <Button type="button" variant="ghost" size="sm" className={`mr-auto ${CLASE_BOTON_MODAL}`} onClick={() => setAuditOpen(true)}>
                  <History className="h-4 w-4" /> Historial
                </Button>
                <Button type="button" variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setDialogOpen(false)}>
                  <X className="h-4 w-4" /> Cerrar
                </Button>
              </>
            ) : (
              <WizardAltaActions
                nav={{ esPrimero: wizard.esPrimero, esUltimo: wizard.esUltimo, anterior: wizard.anterior, siguiente: irSiguiente }}
                onSave={handleSave}
                pending={saving}
                pendingLabel="Guardando..."
                className={CLASE_BOTON_MODAL}
                siguienteDeshabilitado={(activeTab === 'promesa' && !promesaMarcada()) || cargandoSaldo}
                leading={
                  <Button type="button" variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setDialogOpen(false)} disabled={saving}>
                    <X className="h-4 w-4" /> Cancelar
                  </Button>
                }
              />
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {viewTarget && (
        <AuditLogDialog
          open={auditOpen}
          onOpenChange={setAuditOpen}
          tabla="t_promesa_parametros"
          cuenta={viewTarget.cuenta}
          registroId={{
            empresa: viewTarget.empresa,
            proyecto: viewTarget.proyecto,
            promesa: viewTarget.promesa,
            apartir_de: fechaIso(viewTarget.apartir_de),
          }}
          titulo={`Renegociacion ${fmtDate(viewTarget.apartir_de)}`}
        />
      )}
    </div>
  )
}
