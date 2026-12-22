'use client'

import {
  LIST_BLOCK,
  LIST_HEAD,
  LIST_HEAD_BG,
  LIST_HEAD_LEFT,
  LIST_HEAD_RIGHT,
  LIST_SCROLLPORT,
  LIST_SHELL,
  LIST_THEAD,
} from '@/lib/list-table'

import { nombreDeLista, nombreLeido, reemplazarFila, type NombresVer } from '@/lib/registro-ver'
import { useFilas, useRegistroVer } from '@/lib/use-registro-ver'
import { useState, useMemo, useRef, useCallback, useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ClipboardList, MapPin, Download,
  Plus, Search, X, Settings2, List,
  ChevronDown, ChevronUp, Eye, History,
  ChevronLeft, ChevronRight, Ban,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RequiredMark } from '@/components/ui/required-mark'
import {
  Table, TableBody, TableCell, TableHead,
  TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Dialog, DialogContent, DialogHeader,
  DialogTitle, DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FormWizard, useWizardNav, WizardAltaActions, type WizardStep } from '@/components/ui/form-wizard'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import { Badge } from '@/components/ui/badge'
import type { Empresa, Proyecto, Fase, Manzana, Lote, Cliente, Banco, CuentaBancaria, Vendedor, Cobrador, SerieRecibo, ProyectoMoneda } from '@/lib/types/proyectos'
import type { TasaCambio } from '@/lib/types/tasas-cambio'
import { createReserva, desistirReserva, getReservas, type ReservaRow,
  obtenerReserva,
} from '@/app/actions/lotes'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import { useCampoInvalido } from '@/lib/campo-invalido'
import { ViewField, LockedField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO } from '@/lib/modal-look'

// ─── Tipos locales ─────────────────────────────────────────────────────────

type ColFilters = Record<string, Set<string>>
type ColDef  = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }

// ─── Formulario de reserva ─────────────────────────────────────────────────

const FORMAS_PAGO: Record<number, string> = {
  1: 'Efectivo',
  2: 'Cheque',
  3: 'Deposito',
  4: 'Transferencia',
}

const PASOS_RESERVA: readonly WizardStep[] = [
  { id: 'seleccionar', label: 'Seleccionar', icon: Search },
  { id: 'lote', label: 'Lote', icon: MapPin },
]

const LABEL_CAMPO = 'font-semibold tracking-wider text-muted-foreground'
const LABEL_STYLE = { fontSize: 'var(--ui-form-label)' } as const

type ReservaForm = {
  empresa:         number
  proyecto:        number
  fase:            number
  manzana:         string
  lote:            string
  cliente:         number
  fecha:           string   // ISO date string YYYY-MM-DD
  monto:           string   // string para el input, se convertira a numero al guardar
  serie_recibo:     string
  recibo:           string   // numero de recibo; vacio si la serie es automatica
  forma_pago:      number   // 1=Efectivo 2=Cheque 3=Deposito 4=Transferencia
  banco:           number   // solo Cheque
  num_cuenta:      string   // solo Cheque
  cuenta_bancaria: number   // solo Deposito/Transferencia
  num_documento:   string   // Cheque/Deposito/Transferencia
  vendedor:        number
  cobrador:        number
  moneda:          string   // moneda seleccionada para la reserva
}

const today = new Date().toISOString().split('T')[0]

const EMPTY_FORM: ReservaForm = {
  empresa:         0,
  proyecto:        0,
  fase:            0,
  manzana:         '',
  lote:            '',
  cliente:         0,
  fecha:           today,
  monto:           '',
  serie_recibo:     '',
  recibo:           '',
  forma_pago:      0,
  banco:           0,
  num_cuenta:      '',
  cuenta_bancaria: 0,
  num_documento:   '',
  vendedor:        0,
  cobrador:        0,
  moneda:          '',
}

// ─── Catalogo de monedas (ISO → pais para bandera) ─────────────────────────

const CURRENCY_FLAG_MAP = new Map<string, string>([
  ['ARS', 'ar'], ['BOB', 'bo'], ['BRL', 'br'], ['CAD', 'ca'],
  ['CLP', 'cl'], ['COP', 'co'], ['CRC', 'cr'], ['CUP', 'cu'],
  ['DOP', 'do'], ['EUR', 'eu'], ['GBP', 'gb'], ['GTQ', 'gt'],
  ['HNL', 'hn'], ['MXN', 'mx'], ['NIO', 'ni'], ['PAB', 'pa'],
  ['PEN', 'pe'], ['PYG', 'py'], ['SVC', 'sv'], ['USD', 'us'],
  ['UYU', 'uy'], ['VES', 've'],
])

const RESERVA_ESTADOS: Record<number, { label: string; cls: string }> = {
  1:  { label: 'Abierta',    cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
  2:  { label: 'Promesa',    cls: 'bg-sky-100     text-sky-700     border-sky-200'     },
  3:  { label: 'Devolucion', cls: 'bg-amber-100   text-amber-700   border-amber-200'   },
  4:  { label: 'Desistido',  cls: 'bg-orange-100  text-orange-700  border-orange-200'  },
  99: { label: 'Anulado',    cls: 'bg-red-100     text-red-700     border-red-200'     },
}

// ─── Columnas ──────────────────────────────────────────────────────────────

const ALL_COLUMNS: ColDef[] = [
  { key: '__empresa',          label: 'Empresa',          defaultVisible: false },
  { key: '__proyecto',         label: 'Proyecto',         defaultVisible: true  },
  { key: '__fase',             label: 'Fase',             defaultVisible: true  },
  { key: '__manzana',          label: 'Manzana',          defaultVisible: true  },
  { key: 'lote',               label: 'Lote',             defaultVisible: true  },
  { key: '__cliente',          label: 'Cliente',          defaultVisible: true  },
  { key: '__vendedor',         label: 'Vendedor',         defaultVisible: false },
  { key: 'fecha',              label: 'Fecha',            defaultVisible: true  },
  { key: '__moneda',           label: 'Moneda',           defaultVisible: true  },
  { key: 'monto',              label: 'Monto',            defaultVisible: true  },
  { key: '__forma_pago',       label: 'Forma Pago',       defaultVisible: false },
  { key: '__banco',            label: 'Banco',            defaultVisible: false },
  { key: 'num_cuenta',         label: 'Numero Cuenta',    defaultVisible: false },
  { key: '__cuenta_bancaria',  label: 'Cuenta Bancaria',  defaultVisible: false },
  { key: 'num_documento',      label: 'Documento', defaultVisible: false },
  { key: '__estado',           label: 'Estado',           defaultVisible: true  },
]

const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))

// ─── Export CSV ────────────────────────────────────────────────────────────

const NEVER_EXPORT = new Set(['cuenta', 'agrego_usuario', 'modifico_usuario'])

const COL_LABELS: Record<string, string> = Object.fromEntries(
  [{ key: 'numero', label: 'Numero' }, ...ALL_COLUMNS].map((c) => [c.key, c.label]),
)

function formatCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value)
  return str.includes(',') || str.includes('\n') || str.includes('"')
    ? `"${str.replace(/"/g, '""')}"`
    : str
}

function exportCsv(rows: Reserva[], colPrefs: ColPref[]) {
  const keys = ['numero', ...colPrefs.filter((c) => c.visible).map((c) => c.key)]
    .filter((k) => !NEVER_EXPORT.has(k))
  const headers = keys.map((k) => COL_LABELS[k] ?? k)
  const lines = [
    headers.join(','),
    ...rows.map((r) => keys.map((k) => formatCsvCell(r[k as keyof Reserva])).join(',')),
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `reservas-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// ─── Helpers de formato ────────────────────────────────────────────────────

const fmt = (n: number) =>
  n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ─── Subcomponentes ────────────────────────────────────────────────────────
function ColumnFilter({
  label, values, active, onChange,
}: { label: string; values: string[]; active: Set<string>; onChange: (next: Set<string>) => void }) {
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
              <Checkbox checked={active.has(v)} onCheckedChange={(checked: boolean) => {
                const next = new Set(active); checked ? next.add(v) : next.delete(v); onChange(next)
              }} />
              <span className="truncate">{v || '(vacio)'}</span>
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function ClienteCombobox({
  clientes, value, onChange, disabled, placeholder, id, invalid,
}: {
  clientes: Cliente[]
  value: number
  onChange: (v: number) => void
  disabled?: boolean
  placeholder?: string
  id?: string
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const wrapperRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [popoverWidth, setPopoverWidth] = useState<number | undefined>()

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim()
    if (!q) return clientes
    return clientes.filter((c) => c.nombre.toLowerCase().includes(q))
  }, [clientes, query])

  const selected = clientes.find((c) => c.codigo === value)

  useEffect(() => {
    if (open) {
      if (wrapperRef.current) setPopoverWidth(wrapperRef.current.offsetWidth)
      const t = setTimeout(() => inputRef.current?.focus(), 50)
      return () => clearTimeout(t)
    } else {
      setQuery('')
    }
  }, [open])

  return (
    <div ref={wrapperRef} className="w-full">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger render={
          <button
            type="button"
            id={id}
            data-invalid={invalid || undefined}
            disabled={disabled}
            className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm shadow-xs ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed data-invalid:border-destructive"
          >
            <span className={`truncate ${!selected ? 'text-muted-foreground' : ''}`}>
              {selected ? selected.nombre : (placeholder ?? 'Selecciona...')}
            </span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </button>
        } />
        <PopoverContent
          align="start"
          className="p-0 overflow-hidden"
          style={popoverWidth ? { width: popoverWidth } : undefined}
        >
          <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              placeholder="Buscar cliente..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button type="button" title="Limpiar busqueda" onClick={() => setQuery('')} className="text-muted-foreground hover:text-foreground">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="max-h-52 overflow-y-auto">
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Sin resultados.</p>
            ) : (
              filtered.map((c) => (
                <button
                  key={c.codigo}
                  type="button"
                  className={`flex w-full cursor-default items-center px-3 py-2 text-sm hover:bg-accent ${
                    c.codigo === value ? 'bg-accent/40 font-medium' : 'text-foreground/80'
                  }`}
                  onClick={() => { onChange(c.codigo); setOpen(false) }}
                >
                  <span className="flex-1 truncate text-left">{c.nombre}</span>
                  {c.codigo === value && <span className="ml-2 shrink-0 text-teal-600">✓</span>}
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

function ColumnManager({ prefs, onToggle, onMove, onReset }: {
  prefs: ColPref[]; onToggle: (key: string) => void; onMove: (key: string, dir: -1 | 1) => void; onReset: () => void
}) {
  return (
    <Popover>
      <PopoverTrigger render={
        <Button variant="outline" size="sm" className="gap-1.5">
          <Settings2 className="h-3.5 w-3.5" />
          Columnas
        </Button>
      } />
      <PopoverContent className="w-56 p-3" align="end">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold">Columnas visibles</span>
          <button type="button" onClick={onReset} className="text-xs text-muted-foreground hover:text-foreground">Restablecer</button>
        </div>
        <div className="space-y-0.5">
          {prefs.map((pref, i) => {
            const col = ALL_COLUMNS.find((c) => c.key === pref.key)!
            return (
              <div key={pref.key} className="flex items-center gap-1.5 rounded px-1 py-1 hover:bg-accent">
                <Checkbox checked={pref.visible} onCheckedChange={() => onToggle(pref.key)} />
                <span className="flex-1 text-sm">{col.label}</span>
                <button type="button" disabled={i === 0} onClick={() => onMove(pref.key, -1)} title="Subir" className="text-muted-foreground hover:text-foreground disabled:opacity-25"><ChevronUp className="h-3.5 w-3.5" /></button>
                <button type="button" disabled={i === prefs.length - 1} onClick={() => onMove(pref.key, 1)} title="Bajar" className="text-muted-foreground hover:text-foreground disabled:opacity-25"><ChevronDown className="h-3.5 w-3.5" /></button>
              </div>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

// ─── Tipo Reserva (estado local, no hay tabla aun) ─────────────────────────

type Reserva = {
  id: string        // string version of numero (usado como React key)
  numero:          number
  cuenta:          string
  empresa:         number
  proyecto:        number
  fase:            number
  manzana:         string
  lote:            string
  cliente:         number
  fecha:           string
  monto:           number
  moneda:          string
  estado:          number
  forma_pago:      number
  banco:           number
  num_cuenta:      string
  cuenta_bancaria: number
  num_documento:   string
  vendedor:        number
  cobrador:        number
  serie_recibo:    string
  recibo:          string
  modifico_fecha?: string
  lote_modifico_fecha?: string
}

// ─── Props ─────────────────────────────────────────────────────────────────

interface Props {
  reservasIniciales:  (ReservaRow & NombresVer)[]
  initialLimitReached: boolean
  lotesDisponibles:  Lote[]
  manzanas:          Manzana[]
  fases:             Fase[]
  proyectos:         Proyecto[]
  empresas:          Empresa[]
  clientes:          Cliente[]
  bancos:            Banco[]
  cuentasBancarias:  CuentaBancaria[]
  vendedores:        Vendedor[]
  cobradores:        Cobrador[]
  seriesRecibo:      SerieRecibo[]
  proyectoMonedas:   ProyectoMoneda[]
  tasasCambio:       TasaCambio[]
  puedeAgregar:      boolean
  puedeModificar:    boolean
  userId:            string
}

// ─── Componente principal ──────────────────────────────────────────────────

// Devuelve la serie predeterminada de una lista ya filtrada por empresa+proyecto
function getDefaultSerie(series: SerieRecibo[]): string {
  if (series.length === 0) return ''
  // Comparacion numerica explicita por si Supabase devuelve smallint como string
  return (series.find((s) => Number(s.predeterminado) === 1) ?? series[0]).serie
}

function filterSeries(all: SerieRecibo[], empresa: number, proyecto: number): SerieRecibo[] {
  return all.filter(
    (s) => Number(s.activo) === 1
        && ((s.empresa === empresa && s.proyecto === proyecto)
         || (s.empresa === 0 && s.proyecto === 0)),
  )
}

function claveManzana(fase: number, codigo: string) {
  return `${fase}|${codigo}`
}

function textoFiltro(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

/** Mapea ReservaRow (BD) al tipo local Reserva */
function mapReservas(rows: (ReservaRow & NombresVer)[]): (Reserva & NombresVer)[] {
  return rows.map((r) => ({
    id:              String(r.numero),
    numero:          r.numero,
    cuenta:          r.cuenta,
    empresa:         r.empresa,
    proyecto:        r.proyecto,
    fase:            r.fase,
    manzana:         r.manzana,
    lote:            r.lote,
    cliente:         r.cliente,
    fecha:           r.fecha,
    monto:           r.monto,
    moneda:          r.moneda,
    estado:          r.estado,
    forma_pago:      r.forma_pago,
    banco:           r.banco,
    num_cuenta:      r.numero_cuenta,
    cuenta_bancaria: r.cuenta_deposito,
    num_documento:   r.numero_documento,
    vendedor:        r.vendedor,
    cobrador:        r.cobrador,
    serie_recibo:    r.recibo_serie,
    recibo:          String(r.recibo_numero),
    modifico_fecha:  r.modifico_fecha,
    lote_modifico_fecha: r.lote_modifico_fecha,
    empresa_nombre:  r.empresa_nombre,
    proyecto_nombre: r.proyecto_nombre,
    fase_nombre:     r.fase_nombre,
    cliente_nombre:  r.cliente_nombre,
    vendedor_nombre: r.vendedor_nombre,
    banco_nombre:    r.banco_nombre,
    cuenta_deposito_nombre: r.cuenta_deposito_nombre,
  }))
}

export function ReservasClient({
  reservasIniciales, initialLimitReached, lotesDisponibles, manzanas, fases, proyectos, empresas, clientes,
  bancos, cuentasBancarias, vendedores, cobradores, seriesRecibo, proyectoMonedas, tasasCambio, puedeAgregar, puedeModificar, userId,
}: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [filtrosPending, startFiltrosTransition] = useTransition()
  const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido()

  // ── Estado de tabla ─────────────────────────────────────────────────────────────────
  const [reservas, setReservas] = useState<(Reserva & NombresVer)[]>(() => mapReservas(reservasIniciales))
  const [limitReached, setLimitReached] = useState(initialLimitReached)
  const [filtroEstado, setFiltroEstado] = useState('1')
  const [filtroNumero, setFiltroNumero] = useState('')
  const [filtroCliente, setFiltroCliente] = useState('')

  useEffect(() => {
    setReservas(mapReservas(reservasIniciales))
  }, [reservasIniciales])

  // ── Busqueda y filtros ────────────────────────────────────────────────
  const [search, setSearch] = useState('')
  const [colFilters, setColFilters] = useState<ColFilters>({})
  const [fechaDesde, setFechaDesde] = useState('')
  const [fechaHasta, setFechaHasta] = useState('')

  // ── Dialogo ───────────────────────────────────────────────────────────
  const [dialogOpen, setDialogOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [viewTarget, setViewTarget] = useState<(Reserva & NombresVer) | null>(null)
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_RESERVA, activeTab, setActiveTab, esAlta)
  const [filtroFase, setFiltroFase] = useState(0)
  const [filtroManzana, setFiltroManzana] = useState('')
  const [filtroLote, setFiltroLote] = useState('')
  const [auditTarget, setAuditTarget] = useState<Reserva | null>(null)
  const [desistirConfirmOpen, setDesistirConfirmOpen] = useState(false)

  // ── Formulario ────────────────────────────────────────────────────────
  const [form, setForm] = useState<ReservaForm>(EMPTY_FORM)
  // Control de concurrencia optimista: modifico_fecha del lote seleccionado
  const [loteLastModified, setLoteLastModified] = useState<string | undefined>(undefined)
  const [isSaving,         setIsSaving]         = useState(false)

  // ── Mapas FK ──────────────────────────────────────────────────────────
  const empresaMap          = useMemo(() => new Map(empresas.map((e)  => [e.codigo, e.nombre])), [empresas])
  const proyectoMap         = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`, p.nombre])), [proyectos])
  const faseMap             = useMemo(() => new Map(fases.map((f)     => [`${f.empresa}-${f.proyecto}-${f.codigo}`, f.nombre])), [fases])
  const clienteMap          = useMemo(() => new Map(clientes.map((c)  => [c.codigo, c.nombre])), [clientes])
  const bancoMap            = useMemo(() => new Map(bancos.map((b)    => [b.codigo, b.nombre])), [bancos])
  const cuentaBancariaMap   = useMemo(() => new Map(cuentasBancarias.map((cb) => [cb.codigo, `${bancoMap.get(cb.banco) ?? cb.banco}: ${cb.numero}`])), [cuentasBancarias, bancoMap])
  const vendedorMap         = useMemo(() => new Map(vendedores.map((v) => [`${v.empresa}-${v.proyecto}-${v.codigo}`, v.nombre])), [vendedores])
  const cobradorMap         = useMemo(() => new Map(cobradores.map((c) => [`${c.empresa}-${c.proyecto}-${c.codigo}`, c.nombre])), [cobradores])

  // ── Listas filtradas para los selects del formulario ─────────────────

  // Proyectos disponibles segun empresa elegida
  const proyectosPorEmpresa = useMemo(
    () => proyectos.filter((p) => p.empresa === form.empresa),
    [proyectos, form.empresa],
  )

  // Lotes disponibles filtrados por empresa + proyecto elegidos
  const lotesEnProyecto = useMemo(
    () => lotesDisponibles.filter(
      (l) => l.empresa === form.empresa && l.proyecto === form.proyecto,
    ),
    [lotesDisponibles, form.empresa, form.proyecto],
  )

  const fasesFiltro = useMemo(() => {
    const fasesIds = new Set(lotesEnProyecto.map((l) => l.fase))
    return fases.filter((f) => f.empresa === form.empresa && f.proyecto === form.proyecto && fasesIds.has(f.codigo))
  }, [fases, lotesEnProyecto, form.empresa, form.proyecto])

  const manzanasFiltro = useMemo(() => {
    const base = filtroFase ? lotesEnProyecto.filter((l) => l.fase === filtroFase) : lotesEnProyecto
    const ids = new Set(base.map((l) => claveManzana(l.fase, l.manzana)))
    return manzanas.filter((m) => m.empresa === form.empresa && m.proyecto === form.proyecto && ids.has(claveManzana(m.fase, m.codigo)))
  }, [manzanas, lotesEnProyecto, form.empresa, form.proyecto, filtroFase])

  const lotesLista = useMemo(() => {
    const texto = filtroLote.trim()
    return lotesEnProyecto
      .filter((l) => {
        if (filtroFase && l.fase !== filtroFase) return false
        if (filtroManzana && claveManzana(l.fase, l.manzana) !== filtroManzana) return false
        if (texto && !l.codigo.toUpperCase().includes(texto)) return false
        return true
      })
      .sort((a, b) => a.fase - b.fase || a.manzana.localeCompare(b.manzana) || a.codigo.localeCompare(b.codigo))
  }, [lotesEnProyecto, filtroFase, filtroManzana, filtroLote])

  const loteSeleccionado = useMemo(
    () => lotesDisponibles.find((l) =>
      l.empresa === form.empresa && l.proyecto === form.proyecto &&
      l.fase === form.fase && l.manzana === form.manzana && l.codigo === form.lote,
    ) ?? null,
    [lotesDisponibles, form.empresa, form.proyecto, form.fase, form.manzana, form.lote],
  )

  // Capturar modifico_fecha del lote elegido para control de concurrencia optimista.
  // Se limpia automaticamente cuando lote se resetea por cascada (empresa/proyecto/fase/manzana).
  useEffect(() => {
    if (!form.lote) { setLoteLastModified(undefined); return }
    const lote = lotesDisponibles.find(
      (l) => l.empresa === form.empresa && l.proyecto === form.proyecto &&
             l.fase === form.fase && l.manzana === form.manzana && l.codigo === form.lote,
    )
    setLoteLastModified(lote?.modifico_fecha ?? undefined)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.lote, form.empresa, form.proyecto, form.fase, form.manzana])

  // Default moneda to the selected lote's currency
  useEffect(() => {
    if (!form.lote) return
    const lote = lotesDisponibles.find(
      (l) => l.empresa === form.empresa && l.proyecto === form.proyecto &&
             l.fase === form.fase && l.manzana === form.manzana && l.codigo === form.lote,
    )
    if (lote) f('moneda', lote.moneda)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.lote, form.empresa, form.proyecto, form.fase, form.manzana])

  // Clientes filtrados por proyecto
  const clientesPorProyecto = useMemo(
    () => clientes.filter((c) => c.proyecto === form.proyecto),
    [clientes, form.proyecto],
  )

  // Vendedores activos filtrados por empresa + proyecto
  const vendedoresPorProyecto = useMemo(
    () => vendedores.filter((v) => v.activo === 1 && v.empresa === form.empresa && v.proyecto === form.proyecto),
    [vendedores, form.empresa, form.proyecto],
  )

  // Cobradores activos filtrados por empresa + proyecto
  const cobradoresPorProyecto = useMemo(
    () => cobradores.filter((c) => c.activo === 1 && c.empresa === form.empresa && c.proyecto === form.proyecto),
    [cobradores, form.empresa, form.proyecto],
  )

  // Monedas activas del proyecto seleccionado
  const monedasPorProyecto = useMemo(
    () => proyectoMonedas.filter((m) => m.activo === 1 && m.empresa === form.empresa && m.proyecto === form.proyecto),
    [proyectoMonedas, form.empresa, form.proyecto],
  )

  // Moneda predeterminada del proyecto (moneda base del Plan de Pagos)
  const monedaBase = useMemo(
    () => proyectoMonedas.find((m) => m.activo === 1 && m.empresa === form.empresa && m.proyecto === form.proyecto && m.predeterminado === 1)?.moneda ?? '',
    [proyectoMonedas, form.empresa, form.proyecto],
  )

  // Tasa de cambio vigente para la moneda seleccionada en la fecha de la reserva.
  // Se recalcula automaticamente (useMemo) cada vez que cambia fecha o moneda. Esta
  // es la tasa que se graba en t_recibo_caja.tasa_cambio y la que luego usa
  // fn_crear_promesa para convertir el monto de la reserva a la moneda base del
  // Plan de Pagos cuando la reserva se convierte en promesa — no se recalcula despues.
  const tasaCambio = useMemo(() => {
    if (!form.moneda || form.moneda === monedaBase) return 1
    const candidatos = tasasCambio
      .filter((t) => t.empresa === form.empresa && t.proyecto === form.proyecto && t.moneda === form.moneda && t.fecha <= form.fecha)
      .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
    return candidatos[0]?.tasa_cambio ?? null
  }, [tasasCambio, form.empresa, form.proyecto, form.moneda, monedaBase, form.fecha])

  // Bancos filtrados por empresa + proyecto
  const bancosPorProyecto = useMemo(
    () => bancos.filter((b) => b.empresa === form.empresa && b.proyecto === form.proyecto),
    [bancos, form.empresa, form.proyecto],
  )

  // Cuentas bancarias activas filtradas por empresa + proyecto
  const cuentasActivas = useMemo(
    () => cuentasBancarias.filter((cb) => cb.activo === 1 && cb.empresa === form.empresa && cb.proyecto === form.proyecto),
    [cuentasBancarias, form.empresa, form.proyecto],
  )

  // Series de recibo para el proyecto seleccionado (ordenadas alfabetico, ya vienen asi del servidor).
  // Incluye series globales (empresa=0, proyecto=0) como fallback.
  const seriesReciboPorProyecto = useMemo(
    () => filterSeries(seriesRecibo, form.empresa, form.proyecto),
    [seriesRecibo, form.empresa, form.proyecto],
  )

  // Serie de recibo actualmente seleccionada (para leer recibo_automatico)
  const serieSeleccionada = useMemo(
    () => seriesReciboPorProyecto.find((s) => s.serie === form.serie_recibo) ?? null,
    [seriesReciboPorProyecto, form.serie_recibo],
  )
  const reciboAutomatico = serieSeleccionada?.recibo_automatico === 1

  // ── Funcion de actualizacion del formulario ───────────────────────────

  function f(key: keyof ReservaForm, value: string | number) {
    limpiarCampoInvalido()
    setForm((prev) => {
      const next = { ...prev, [key]: value }
      // Al cambiar forma_pago, pre-seleccionar primer banco / primera cuenta bancaria segun aplique
      if (key === 'forma_pago') {
        const fp = Number(value)
        next.num_cuenta      = ''
        next.num_documento   = ''
        next.banco           = fp === 2
          ? (bancos.find((b) => b.empresa === prev.empresa && b.proyecto === prev.proyecto)?.codigo ?? 0)
          : 0
        next.cuenta_bancaria = (fp === 3 || fp === 4)
          ? (cuentasBancarias.find((cb) => cb.activo === 1 && cb.empresa === prev.empresa && cb.proyecto === prev.proyecto)?.codigo ?? 0)
          : 0
      }
      // Al cambiar serie_recibo, limpiar el numero de recibo manual
      if (key === 'serie_recibo') {
        next.recibo = ''
      }
      return next
    })
  }

  // ── Pipeline de filtrado de la tabla ─────────────────────────────────

  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => {
      const u = { ...prev }
      if (next.size === 0) delete u[col]
      else u[col] = next
      return u
    })
  }

  const afterSearch = useMemo(() => reservas.filter((r) => {
    const q = search.toLowerCase()
    if (!q) return true
    const proyNombre = nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? '').toLowerCase()
    const clienteNombre = nombreDeLista(r.cliente_nombre, clienteMap.get(r.cliente) ?? '').toLowerCase()
    return proyNombre.includes(q) || clienteNombre.includes(q) || r.lote.toLowerCase().includes(q) || r.fecha.includes(q)
  }), [reservas, search, proyectoMap, clienteMap])

  const filtered = useMemo(() => afterSearch.filter((r) => {
    return Object.entries(colFilters).every(([col, vals]) => {
      if (col === '__empresa')         return vals.has(String(r.empresa))
      if (col === '__proyecto')        return vals.has(`${r.empresa}-${r.proyecto}`)
      if (col === '__fase')            return vals.has(`${r.empresa}-${r.proyecto}-${r.fase}`)
      if (col === '__manzana')         return vals.has(r.manzana)
      if (col === '__cliente')         return vals.has(String(r.cliente))
      if (col === '__vendedor')        return vals.has(`${r.empresa}-${r.proyecto}-${r.vendedor}`)
      if (col === 'lote')              return vals.has(r.lote)
      if (col === 'fecha')             return vals.has(r.fecha)
      if (col === '__moneda')          return vals.has(r.moneda)
      if (col === '__forma_pago')      return vals.has(String(r.forma_pago))
      if (col === '__banco')           return vals.has(String(r.banco))
      if (col === '__cuenta_bancaria') return vals.has(String(r.cuenta_bancaria))
      if (col === '__estado')           return vals.has(String(r.estado))
      return vals.has(String(r[col as keyof Reserva] ?? ''))
    })
  }), [afterSearch, colFilters])

  const hasActiveFilters = Object.keys(colFilters).length > 0

  function aplicarSegmento() {
    const numero = filtroNumero.trim() ? Number(filtroNumero) : undefined
    if (filtroNumero.trim() && Number.isNaN(numero)) {
      toast.error('El numero de reserva debe ser numerico.')
      return
    }
    startFiltrosTransition(async () => {
      const result = await getReservas({
        estado: filtroEstado ? Number(filtroEstado) : null,
        numero,
        cliente: filtroCliente.trim() || undefined,
        fechaDesde: fechaDesde || undefined,
        fechaHasta: fechaHasta || undefined,
      })
      setReservas(mapReservas(result.data))
      setLimitReached(result.limitReached)
      setSearch('')
      setColFilters({})
    })
  }

  // ── Preferencias de columnas ──────────────────────────────────────────
  const STORAGE_KEY = `reservas_cols_v1_${userId}`
  const [colPrefs, setColPrefs] = useState<ColPref[]>(DEFAULT_PREFS)

  // Cargar preferencias guardadas al montar (solo client-side, evita hydration mismatch:
  // el server siempre renderiza DEFAULT_PREFS; localStorage se lee despues del mount)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) return
      const parsed: ColPref[] = JSON.parse(raw)
      const knownKeys = new Set(parsed.map((p) => p.key))
      setColPrefs([
        ...parsed.filter((p) => ALL_COLUMNS.some((c) => c.key === p.key)),
        ...DEFAULT_PREFS.filter((p) => !knownKeys.has(p.key)),
      ])
    } catch { /* ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function saveColPrefs(next: ColPref[]) {
    setColPrefs(next)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* quota */ }
  }
  function toggleCol(key: string) { saveColPrefs(colPrefs.map((p) => p.key === key ? { ...p, visible: !p.visible } : p)) }
  function moveCol(key: string, dir: -1 | 1) {
    const idx = colPrefs.findIndex((p) => p.key === key)
    if (idx < 0) return
    const next = [...colPrefs]
    const swap = idx + dir
    if (swap < 0 || swap >= next.length) return
    ;[next[idx], next[swap]] = [next[swap], next[idx]]
    saveColPrefs(next)
  }
  const visibleCols = colPrefs.filter((p) => p.visible)

  // ── Cursor de teclado ─────────────────────────────────────────────────
  const tableRef = useRef<HTMLDivElement>(null)
  const [cursorIdx, setCursorIdx] = useState<number | null>(null)

  // -- Paginacion --------------------------------------------------------
  const PAGE_SIZE = 50
  const [page, setPage] = useState(0)
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const pagedRows = useMemo(
    () => filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [filtered, page],
  )

  const handleTableKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (filtered.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursorIdx((prev) => {
        const next = prev === null ? page * PAGE_SIZE : Math.min(prev + 1, filtered.length - 1)
        if (next >= (page + 1) * PAGE_SIZE) setPage((p) => p + 1)
        return next
      })
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursorIdx((prev) => {
        const next = prev === null ? page * PAGE_SIZE : Math.max(prev - 1, 0)
        if (next < page * PAGE_SIZE) setPage((p) => Math.max(p - 1, 0))
        return next
      })
    } else if (e.key === 'Enter' && cursorIdx !== null) {
      e.preventDefault()
      openView(filtered[cursorIdx])
    } else if (e.key === 'Escape') {
      setCursorIdx(null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, cursorIdx, page])

  useEffect(() => { setCursorIdx(null); setPage(0) }, [search, colFilters, fechaDesde, fechaHasta])

  // ── Acciones de dialogo ───────────────────────────────────────────────

  function datosProyecto(empresa: number, proyecto: number): Pick<ReservaForm, 'empresa' | 'proyecto' | 'fase' | 'manzana' | 'lote' | 'moneda' | 'vendedor' | 'cobrador' | 'banco' | 'cuenta_bancaria' | 'serie_recibo'> {
    return {
      empresa,
      proyecto,
      fase: 0,
      manzana: '',
      lote: '',
      moneda: '',
      vendedor: vendedores.find((v) => v.empresa === empresa && v.proyecto === proyecto)?.codigo ?? 0,
      cobrador: cobradores.find((c) => c.empresa === empresa && c.proyecto === proyecto)?.codigo ?? 0,
      banco: 0,
      cuenta_bancaria: 0,
      serie_recibo: getDefaultSerie(filterSeries(seriesRecibo, empresa, proyecto)),
    }
  }

  function limpiarFiltrosLote() {
    setFiltroFase(0)
    setFiltroManzana('')
    setFiltroLote('')
  }

  function soltarLoteFueraDeFiltro(fase: number, manzana: string, texto: string) {
    const criterio = texto.trim()
    setForm((prev) => {
      if (!prev.lote) return prev
      if (fase && prev.fase !== fase) return { ...prev, fase: 0, manzana: '', lote: '', moneda: '' }
      if (manzana && claveManzana(prev.fase, prev.manzana) !== manzana) return { ...prev, fase: 0, manzana: '', lote: '', moneda: '' }
      if (criterio && !prev.lote.toUpperCase().includes(criterio)) return { ...prev, fase: 0, manzana: '', lote: '', moneda: '' }
      return prev
    })
  }

  function cambiarEmpresa(empresa: number) {
    limpiarCampoInvalido()
    const proyecto = proyectos.find((p) => p.empresa === empresa)?.codigo ?? 0
    limpiarFiltrosLote()
    setForm((prev) => ({ ...prev, ...datosProyecto(empresa, proyecto) }))
  }

  function cambiarProyecto(proyecto: number) {
    limpiarCampoInvalido()
    limpiarFiltrosLote()
    setForm((prev) => ({ ...prev, ...datosProyecto(prev.empresa, proyecto) }))
  }

  function cambiarFiltroFase(fase: number) {
    limpiarCampoInvalido()
    const manzana = fase && filtroManzana && !filtroManzana.startsWith(`${fase}|`) ? '' : filtroManzana
    setFiltroFase(fase)
    if (manzana !== filtroManzana) setFiltroManzana(manzana)
    soltarLoteFueraDeFiltro(fase, manzana, filtroLote)
  }

  function cambiarFiltroManzana(manzana: string) {
    limpiarCampoInvalido()
    setFiltroManzana(manzana)
    soltarLoteFueraDeFiltro(filtroFase, manzana, filtroLote)
  }

  function cambiarFiltroLote(texto: string) {
    limpiarCampoInvalido()
    const limpio = textoFiltro(texto)
    setFiltroLote(limpio)
    soltarLoteFueraDeFiltro(filtroFase, filtroManzana, limpio)
  }

  function loteMarcado() {
    return Boolean(form.empresa && form.proyecto && form.fase && form.manzana && form.lote)
  }

  function marcarLote(lote: Lote, marcada: boolean) {
    limpiarCampoInvalido()
    if (!marcada) {
      setForm((prev) => ({ ...prev, fase: 0, manzana: '', lote: '', moneda: '' }))
      return
    }
    setForm((prev) => ({
      ...prev,
      fase: lote.fase,
      manzana: lote.manzana,
      lote: lote.codigo,
      moneda: lote.moneda,
    }))
  }

  function medidaLote(fase: number) {
    return fases.find((f) => f.empresa === form.empresa && f.proyecto === form.proyecto && f.codigo === fase)?.medida ?? ''
  }

  function openCreate() {
    limpiarCampoInvalido()
    setViewTarget(null)
    setIsEditing(true)
    const emp = empresas[0]?.codigo ?? 0
    const proy = proyectos.find((p) => p.empresa === emp)?.codigo ?? 0
    const fpago = Number(Object.keys(FORMAS_PAGO)[0])
    const banco1 = fpago === 2 ? (bancos.find((b) => b.empresa === emp && b.proyecto === proy)?.codigo ?? 0) : 0
    const cb1 = (fpago === 3 || fpago === 4) ? (cuentasBancarias.find((cb) => cb.activo === 1 && cb.empresa === emp && cb.proyecto === proy)?.codigo ?? 0) : 0
    limpiarFiltrosLote()
    setForm({
      ...EMPTY_FORM,
      ...datosProyecto(emp, proy),
      forma_pago: fpago,
      banco: banco1,
      cuenta_bancaria: cb1,
    })
    wizard.reiniciar()
    setDialogOpen(true)
  }


  const claveVer = dialogOpen && viewTarget ? `${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.numero}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerReserva(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      const [mapped] = mapReservas([row])
      const fresco = {
        ...mapped,
        empresa_nombre: row.empresa_nombre,
        proyecto_nombre: row.proyecto_nombre,
        fase_nombre: row.fase_nombre,
        cliente_nombre: row.cliente_nombre,
        vendedor_nombre: row.vendedor_nombre,
        banco_nombre: row.banco_nombre,
        cobrador_nombre: row.cobrador_nombre,
      }
      setReservas((prev) => reemplazarFila(prev, (r) => `${r.empresa}-${r.proyecto}-${r.numero}`, fresco))
      if (editando) return
      setViewTarget(fresco)
    },
  })

  function openView(r: Reserva) {
    limpiarCampoInvalido()
    setActiveTab('general')
    setViewTarget(r)
    setIsEditing(false)
    setDialogOpen(true)
  }

  function handleDesistir() {
    if (!puedeModificar || !viewTarget || viewTarget.estado !== 1) return
    const reserva = viewTarget
    const reservaFecha = reserva.modifico_fecha
    const loteFecha = reserva.lote_modifico_fecha
    if (!reservaFecha || !loteFecha) {
      toast.error('Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.')
      return
    }
    startTransition(async () => {
      const res = await desistirReserva(
        reserva.empresa, reserva.proyecto, reserva.fase,
        reserva.manzana, reserva.lote, reserva.numero,
        reservaFecha, loteFecha,
      )
      if (res.error) { toast.error(res.error); return }
      toast.success('Reserva desistida. El lote queda disponible.')
      setDesistirConfirmOpen(false)
      const desistida = { ...reserva, estado: 4 }
      setViewTarget(desistida)
      setReservas((prev) => prev.map((r) =>
        r.empresa === reserva.empresa && r.proyecto === reserva.proyecto && r.numero === reserva.numero
          ? desistida
          : r,
      ))
      router.refresh()
    })
  }

  function cancelEdit() {
    limpiarCampoInvalido()
    setDialogOpen(false)
  }

  // ── Guardar ────────────────────────────────────────────────────────────────

  async function handleSave() {
    if (!form.empresa)  { rechazar('res-empresa', 'Selecciona una empresa.', 'seleccionar');  return }
    if (!form.proyecto) { rechazar('res-proyecto', 'Selecciona un proyecto.', 'seleccionar');  return }
    if (!form.fase)     { rechazar('res-fase', 'Selecciona una fase.', 'seleccionar');     return }
    if (!form.manzana)  { rechazar('res-manzana', 'Selecciona una manzana.', 'seleccionar');  return }
    if (!form.lote)     { rechazar('res-lote', 'Selecciona un lote.', 'seleccionar');      return }
    if (!form.vendedor)  { rechazar('res-vendedor', 'Selecciona un vendedor.', 'lote');                     return }
    if (!form.cliente)    { rechazar('res-cliente', 'Selecciona un cliente.', 'lote');                     return }
    if (!form.fecha)      { rechazar('res-fecha', 'La fecha es requerida.', 'lote');                     return }
    if (!form.moneda)     { rechazar('res-moneda', 'Selecciona la moneda.', 'lote');                      return }
    if (form.moneda !== monedaBase && !tasaCambio) { rechazar('res-moneda', 'No hay tasa de cambio registrada para esa moneda en esta fecha.', 'lote'); return }
    const montoNum = parseFloat(form.monto.replace(',', '.'))
    if (isNaN(montoNum) || montoNum <= 0) { rechazar('res-monto', 'El monto debe ser mayor a 0.', 'lote'); return }
    if (loteSeleccionado && montoNum > loteSeleccionado.valor) {
      rechazar('res-monto', `El monto no puede ser mayor al valor del lote (${loteSeleccionado.moneda} ${fmt(loteSeleccionado.valor)}).`, 'lote')
      return
    }
    if (!form.serie_recibo) { rechazar('res-serie-recibo', 'Selecciona la serie de recibo.', 'lote');           return }
    if (!reciboAutomatico && !form.recibo.trim()) { rechazar('res-recibo', 'Ingresa el numero de recibo.', 'lote'); return }
    if (!form.forma_pago) { rechazar('res-forma-pago', 'Selecciona la forma de pago.', 'lote');               return }
    if (form.forma_pago === 2 && !form.banco)           { rechazar('res-banco', 'Selecciona el banco.', 'lote');            return }
    if (form.forma_pago === 2 && !form.num_cuenta.trim()) { rechazar('res-num-cuenta', 'Ingresa el numero de cuenta.', 'lote');  return }
    if (form.forma_pago === 2 && !form.num_documento.trim()) { rechazar('res-num-doc-cheque', 'Ingresa el numero de documento.', 'lote'); return }
    if ((form.forma_pago === 3 || form.forma_pago === 4) && !form.cuenta_bancaria) { rechazar('res-cuenta-bancaria', 'Selecciona la cuenta bancaria.', 'lote'); return }
    if ((form.forma_pago === 3 || form.forma_pago === 4) && !form.num_documento.trim()) { rechazar('res-num-doc', 'Ingresa el numero de documento.', 'lote'); return }
    if (!form.cobrador) { rechazar('res-cobrador', 'Selecciona un cobrador.', 'lote'); return }

    // ── Creacion con persistencia en BD ────────────────────────────────────
    setIsSaving(true)
    const result = await createReserva(
      {
        empresa:          form.empresa,
        proyecto:         form.proyecto,
        fase:             form.fase,
        manzana:          form.manzana,
        lote:             form.lote,
        cliente:          form.cliente,
        cliente_nombre:   clienteMap.get(form.cliente) ?? '',
        fase_nombre:      faseMap.get(`${form.empresa}-${form.proyecto}-${form.fase}`) ?? '',
        vendedor:         form.vendedor,
        cobrador:         form.cobrador,
        serie_recibo:     form.serie_recibo,
        recibo:           form.recibo,
        recibo_automatico: reciboAutomatico,
        fecha:            form.fecha,
        monto:            form.monto,
        forma_pago:       form.forma_pago,
        banco:            form.banco,
        num_cuenta:       form.num_cuenta,
        num_documento:    form.num_documento,
        cuenta_bancaria:  form.cuenta_bancaria,
        moneda:           form.moneda,
        tasa_cambio:      tasaCambio ?? 1,
      },
      loteLastModified,
    )
    setIsSaving(false)

    if (!result.ok) {
      toast.error(result.error)
      return
    }

    toast.success('Reserva grabada correctamente.')
    router.refresh()
    setDialogOpen(false)
  }

  // ── Render ────────────────────────────────────────────────────────────

  const iconBadgeBg = 'bg-teal-100'
  const iconColor   = 'text-teal-600'


  function irAPaso(id: string) {
    if (id === activeTab) return
    if (id === 'seleccionar') {
      setActiveTab('seleccionar')
      return
    }
    if (!loteMarcado()) return
    setActiveTab(id)
  }

  function irSiguiente() {
    if (activeTab !== 'seleccionar') {
      wizard.siguiente()
      return
    }
    if (!form.empresa) { rechazar('res-empresa', 'Selecciona una empresa.', 'seleccionar'); return }
    if (!form.proyecto) { rechazar('res-proyecto', 'Selecciona un proyecto.', 'seleccionar'); return }
    if (!form.fase) { rechazar('res-fase', 'Selecciona una fase.', 'seleccionar'); return }
    if (!form.manzana) { rechazar('res-manzana', 'Selecciona una manzana.', 'seleccionar'); return }
    if (!form.lote) { rechazar('res-lote', 'Selecciona un lote.', 'seleccionar'); return }
    wizard.siguiente()
  }


  function pasoSeleccionar() {
    return (
      <div className="flex h-full min-h-0 items-stretch gap-6">
        <div className="flex w-[22rem] shrink-0 flex-col gap-3">
          <SegmentCard label="LOTE" icon={Search} bodyClassName="grid-cols-1">
            <div className="grid gap-1">
              <Label htmlFor="res-empresa" className={LABEL_CAMPO} style={LABEL_STYLE}>Empresa <RequiredMark /></Label>
              <Select value={form.empresa ? String(form.empresa) : ''} onValueChange={(v) => cambiarEmpresa(Number(v))}>
                <SelectTrigger variant="l-border" id="res-empresa" aria-invalid={campoInvalido?.id === 'res-empresa' || undefined} className="w-full">
                  <SelectValue placeholder="Selecciona empresa">{(v: string) => v ? (empresaMap.get(Number(v)) ?? v) : null}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {empresas.map((e) => (
                    <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <MensajeCampo id="res-empresa" campo={campoInvalido} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="res-proyecto" className={LABEL_CAMPO} style={LABEL_STYLE}>Proyecto <RequiredMark /></Label>
              <Select value={form.proyecto ? String(form.proyecto) : ''} onValueChange={(v) => cambiarProyecto(Number(v))} disabled={!form.empresa}>
                <SelectTrigger variant="l-border" id="res-proyecto" aria-invalid={campoInvalido?.id === 'res-proyecto' || undefined} className="w-full">
                  <SelectValue placeholder={form.empresa ? 'Selecciona proyecto' : 'Primero selecciona empresa'}>{(v: string) => v ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {proyectosPorEmpresa.map((proy) => (
                    <SelectItem key={proy.codigo} value={String(proy.codigo)}>{proy.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <MensajeCampo id="res-proyecto" campo={campoInvalido} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="res-fase" className={LABEL_CAMPO} style={LABEL_STYLE}>Fase</Label>
              <Select value={filtroFase ? String(filtroFase) : '__all__'} onValueChange={(v) => cambiarFiltroFase(!v || v === '__all__' ? 0 : Number(v))} disabled={!form.proyecto}>
                <SelectTrigger variant="l-border" id="res-fase" aria-invalid={campoInvalido?.id === 'res-fase' || undefined} className="w-full">
                  <SelectValue placeholder="Todas">{(v: string) => !v || v === '__all__' ? 'Todas' : (faseMap.get(`${form.empresa}-${form.proyecto}-${Number(v)}`) ?? v)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas</SelectItem>
                  {fasesFiltro.map((fa) => (
                    <SelectItem key={fa.codigo} value={String(fa.codigo)}>{fa.nombre}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <MensajeCampo id="res-fase" campo={campoInvalido} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="res-manzana" className={LABEL_CAMPO} style={LABEL_STYLE}>Manzana</Label>
              <Select value={filtroManzana || '__all__'} onValueChange={(v) => cambiarFiltroManzana(!v || v === '__all__' ? '' : v)} disabled={!form.proyecto}>
                <SelectTrigger variant="l-border" id="res-manzana" aria-invalid={campoInvalido?.id === 'res-manzana' || undefined} className="w-full">
                  <SelectValue placeholder="Todas">{(v: string) => {
                    if (!v || v === '__all__') return 'Todas'
                    const sep = v.indexOf('|')
                    return sep >= 0 ? v.slice(sep + 1) : v
                  }}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">Todas</SelectItem>
                  {manzanasFiltro.map((m) => {
                    const nombreFase = faseMap.get(`${form.empresa}-${form.proyecto}-${m.fase}`) ?? String(m.fase)
                    return (
                      <SelectItem key={claveManzana(m.fase, m.codigo)} value={claveManzana(m.fase, m.codigo)}>
                        {filtroFase ? m.codigo : `${nombreFase} ${m.codigo}`}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
              <MensajeCampo id="res-manzana" campo={campoInvalido} />
            </div>
            <div className="grid gap-1">
              <Label htmlFor="filtro-lote" className={LABEL_CAMPO} style={LABEL_STYLE}>Lote</Label>
              <Input
                id="filtro-lote"
                variant="l-border"
                value={filtroLote}
                placeholder="Codigo de lote"
                onChange={(e) => cambiarFiltroLote(e.target.value)}
              />
            </div>
          </SegmentCard>
        </div>
        <div className="w-px self-stretch bg-primary/30" />
        <div className="relative min-w-0 flex-1">
          <div className="absolute inset-0 flex min-h-0 flex-col">
            <SegmentCard label="LOTES DISPONIBLES" icon={List} className="flex h-full min-h-0 flex-col" bodyClassName="block min-h-0 flex-1 overflow-auto p-0">
              <div id="res-lote" tabIndex={-1} className="min-h-full outline-none" aria-invalid={campoInvalido?.id === 'res-lote' || undefined}>
                {lotesLista.length === 0 ? (
                  <p className="p-3 text-sm text-muted-foreground">No hay lotes disponibles con esos criterios.</p>
                ) : (
                  <Table scrollable={false}>
                    <TableHeader className="sticky top-0 z-10 bg-popover">
                      <TableRow className="bg-muted/30">
                        <TableHead>Fase</TableHead>
                        <TableHead>Manzana</TableHead>
                        <TableHead>Lote</TableHead>
                        <TableHead className="text-right">Extension</TableHead>
                        <TableHead className="text-right">Precio Venta</TableHead>
                        <TableHead className="text-center">Seleccionar</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lotesLista.map((lote) => {
                        const activa = form.fase === lote.fase && form.manzana === lote.manzana && form.lote === lote.codigo
                        const medida = medidaLote(lote.fase)
                        return (
                          <TableRow key={`${lote.fase}|${lote.manzana}|${lote.codigo}`} className={activa ? 'bg-teal-50 dark:bg-teal-950/30' : undefined}>
                            <TableCell>{faseMap.get(`${lote.empresa}-${lote.proyecto}-${lote.fase}`) ?? lote.fase}</TableCell>
                            <TableCell>{lote.manzana}</TableCell>
                            <TableCell className="font-mono text-xs">{lote.codigo}</TableCell>
                            <TableCell className="text-right tabular-nums">{fmt(lote.extension)}{medida ? ` ${medida}` : ''}</TableCell>
                            <TableCell className="text-right tabular-nums">{lote.moneda} {fmt(lote.valor)}</TableCell>
                            <TableCell>
                              <div className="flex justify-center">
                                <Checkbox
                                  checked={activa}
                                  aria-label={`Lote ${lote.codigo}`}
                                  onCheckedChange={(checked) => marcarLote(lote, checked === true)}
                                />
                              </div>
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                  </Table>
                )}
              </div>
            </SegmentCard>
            <MensajeCampo id="res-lote" campo={campoInvalido} />
          </div>
        </div>
      </div>
    )
  }


  function pasoReserva() {
    const lote = loteSeleccionado
    const medida = medidaLote(form.fase)
    const flagPrecio = lote ? CURRENCY_FLAG_MAP.get(lote.moneda) : undefined
    return (
      <div className="flex items-start gap-6">
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
          <SegmentCard label="LOTE" icon={MapPin}>
            <div className="col-span-2">
              <ViewField label="Empresa" value={empresaMap.get(form.empresa) ?? ''} />
            </div>
            <div className="col-span-2">
              <ViewField label="Proyecto" value={proyectoMap.get(`${form.empresa}-${form.proyecto}`) ?? ''} />
            </div>
            <div className="col-span-2 grid grid-cols-3 gap-2">
              <ViewField label="Fase" value={faseMap.get(`${form.empresa}-${form.proyecto}-${form.fase}`) ?? ''} />
              <ViewField label="Manzana" value={form.manzana} />
              <ViewField label="Lote" value={form.lote} />
            </div>
            <div className="grid gap-1">
              <span className="font-semibold tracking-wider leading-none text-muted-foreground" style={{ fontSize: 'var(--ui-viewfield-label)' }}>Precio Venta</span>
              <div className="flex items-center rounded-none bg-transparent border-0 border-b border-primary/50 px-2 gap-1.5" style={{ height: 'var(--ui-field-height)' }}>
                {lote ? (
                  <>
                    {flagPrecio && <img src={`https://flagcdn.com/w20/${flagPrecio}.png`} width={20} height={14} alt={lote.moneda} className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                    <span className="font-medium leading-none text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}>{`${lote.moneda} ${fmt(lote.valor)}`}</span>
                  </>
                ) : null}
              </div>
            </div>
            <ViewField label="Extension" value={lote ? `${fmt(lote.extension)}${medida ? ` ${medida}` : ''}` : ''} />
            <div className="col-span-2 grid grid-cols-3 gap-2">
              <ViewField label="Finca" value={lote?.finca ?? ''} />
              <ViewField label="Folio" value={lote?.folio ?? ''} />
              <ViewField label="Libro" value={lote?.libro ?? ''} />
            </div>
          </SegmentCard>
          <SegmentCard label="COLINDANCIAS">
            <ViewField label="Norte" value={lote?.norte ?? ''} />
            <ViewField label="Sur" value={lote?.sur ?? ''} />
            <ViewField label="Este" value={lote?.este ?? ''} />
            <ViewField label="Oeste" value={lote?.oeste ?? ''} />
            <div className="col-span-2">
              <ViewField label="Otros" value={lote?.otro ?? ''} />
            </div>
          </SegmentCard>
        </div>
        <div className="w-px self-stretch bg-primary/30" />
        <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                  <SegmentCard label="Generales">

                  {/* Fecha + Moneda + Monto en 3 columnas */}
                  <div className="col-span-2 grid grid-cols-3 gap-2">

                    {/* Fecha */}
                    <div className="grid gap-1">
                      <Label htmlFor="res-fecha" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Fecha <RequiredMark /></Label>
                      <Input variant="l-border"
                        id="res-fecha"
                        aria-invalid={campoInvalido?.id === 'res-fecha' || undefined}
                        type="date"
                        value={form.fecha}
                        onChange={(e) => f('fecha', e.target.value)}
                      />
                      <MensajeCampo id="res-fecha" campo={campoInvalido} />
                    </div>

                    {/* Moneda */}
                    <div className="grid gap-1">
                      <Label htmlFor="res-moneda" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda <RequiredMark /></Label>
                      <Select
                        value={form.moneda}
                        onValueChange={(v) => f('moneda', v ?? '')}
                        disabled={!form.proyecto}
                      >
                        <SelectTrigger variant="l-border" id="res-moneda" aria-invalid={campoInvalido?.id === 'res-moneda' || undefined} className="w-full">
                          <SelectValue placeholder={form.proyecto ? (monedasPorProyecto.length === 0 ? 'Sin monedas' : 'Selecciona moneda') : '—'}>
                            {(v: string) => {
                              if (!v) return null
                              const flag = CURRENCY_FLAG_MAP.get(v)
                              return (
                                <span className="flex items-center gap-1.5 leading-none">
                                  {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt={v} className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                                  {v}
                                </span>
                              )
                            }}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {monedasPorProyecto.map((m) => {
                            const flag = CURRENCY_FLAG_MAP.get(m.moneda)
                            return (
                              <SelectItem key={m.moneda} value={m.moneda}>
                                <span className="flex items-center gap-1.5 leading-none">
                                  {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt={m.moneda} className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                                  {m.moneda}
                                </span>
                              </SelectItem>
                            )
                          })}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="res-moneda" campo={campoInvalido} />
                    </div>

                    {/* Monto */}
                    <div className="grid gap-1">
                      <Label htmlFor="res-monto" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Monto <RequiredMark /></Label>
                      <Input variant="l-border"
                        id="res-monto"
                        aria-invalid={campoInvalido?.id === 'res-monto' || undefined}
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0.00"
                        value={form.monto}
                        onChange={(e) => f('monto', e.target.value)}
                        className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <MensajeCampo id="res-monto" campo={campoInvalido} />
                    </div>

                  </div>

                  {form.moneda && form.moneda !== monedaBase && (
                    <div className="col-span-2">
                      <LockedField
                        label={`Tasa Cambio (${form.moneda} > ${monedaBase})`}
                        value={tasaCambio ? tasaCambio.toFixed(4) : undefined}
                      />
                      {!tasaCambio && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          No hay tasa de cambio registrada para {form.moneda} en esta fecha.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Cliente */}
                  <div className="col-span-2 grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Cliente <RequiredMark /></Label>
                    <ClienteCombobox
                      clientes={clientesPorProyecto}
                      value={form.cliente}
                      onChange={(v) => f('cliente', v)}
                      disabled={!form.proyecto}
                      id="res-cliente"
                      invalid={campoInvalido?.id === 'res-cliente'}
                      placeholder={form.proyecto ? 'Selecciona cliente...' : 'Primero selecciona proyecto'}
                    />
                    <MensajeCampo id="res-cliente" campo={campoInvalido} />
                  </div>

                  {/* Vendedor */}
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="res-vendedor" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Vendedor <RequiredMark /></Label>
                    <Select
                      value={form.vendedor ? String(form.vendedor) : ''}
                      onValueChange={(v) => f('vendedor', Number(v))}
                      disabled={!form.proyecto}
                    >
                      <SelectTrigger variant="l-border" id="res-vendedor" aria-invalid={campoInvalido?.id === 'res-vendedor' || undefined} className="w-full">
                        <SelectValue placeholder={form.proyecto ? 'Selecciona vendedor' : 'Primero selecciona proyecto'}>{(v: string) => v ? (vendedorMap.get(`${form.empresa}-${form.proyecto}-${Number(v)}`) ?? v) : null}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {vendedoresPorProyecto.map((vend) => (
                          <SelectItem key={vend.codigo} value={String(vend.codigo)}>{vend.nombre}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <MensajeCampo id="res-vendedor" campo={campoInvalido} />
                  </div>
                  </SegmentCard>

                    <SegmentCard label="PAGO">

                    {/* Serie + Recibo en grid-cols-3 */}
                    <div className="col-span-2 grid grid-cols-3 gap-2">

                      {/* Serie */}
                      <div className="grid gap-1">
                        <Label htmlFor="res-serie-recibo" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Serie <RequiredMark /></Label>
                        <Select
                          value={form.serie_recibo}
                          onValueChange={(v) => f('serie_recibo', v ?? '')}
                        >
                          <SelectTrigger variant="l-border" id="res-serie-recibo" aria-invalid={campoInvalido?.id === 'res-serie-recibo' || undefined} className="w-full">
                            <SelectValue placeholder={seriesReciboPorProyecto.length === 0 ? 'Sin series' : 'Selecciona serie'} />
                          </SelectTrigger>
                          <SelectContent>
                            {seriesReciboPorProyecto.map((s) => (
                              <SelectItem key={s.serie} value={s.serie}>{s.serie}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <MensajeCampo id="res-serie-recibo" campo={campoInvalido} />
                      </div>

                      {/* Numero Recibo */}
                      {!reciboAutomatico ? (
                        <div className="grid gap-1">
                          <Label htmlFor="res-recibo" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Numero Recibo <RequiredMark /></Label>
                          <Input variant="l-border"
                            id="res-recibo"
                            aria-invalid={campoInvalido?.id === 'res-recibo' || undefined}
                            placeholder="No. recibo"
                            value={form.recibo}
                            onChange={(e) => f('recibo', e.target.value)}
                          />
                          <MensajeCampo id="res-recibo" campo={campoInvalido} />
                        </div>
                      ) : <div />}

                      {/* Spacer */}
                      <div />

                    </div>

                    {/* Cobrador */}
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="res-cobrador" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Cobrador <RequiredMark /></Label>
                      <Select
                        value={form.cobrador ? String(form.cobrador) : ''}
                        onValueChange={(v) => f('cobrador', Number(v))}
                        disabled={!form.proyecto}
                      >
                        <SelectTrigger variant="l-border" id="res-cobrador" aria-invalid={campoInvalido?.id === 'res-cobrador' || undefined} className="w-full">
                          <SelectValue placeholder={form.proyecto ? 'Selecciona cobrador' : 'Primero selecciona proyecto'}>{(v: string) => v ? (cobradorMap.get(`${form.empresa}-${form.proyecto}-${Number(v)}`) ?? v) : null}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {cobradoresPorProyecto.map((cob) => (
                            <SelectItem key={cob.codigo} value={String(cob.codigo)}>{cob.nombre}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="res-cobrador" campo={campoInvalido} />
                    </div>
                    </SegmentCard>

                    <SegmentCard label="Forma Pago">

                    {/* Forma Pago */}
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="res-forma-pago" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Forma Pago <RequiredMark /></Label>
                      <Select
                        value={form.forma_pago ? String(form.forma_pago) : ''}
                        onValueChange={(v) => f('forma_pago', Number(v))}
                      >
                        <SelectTrigger variant="l-border" id="res-forma-pago" aria-invalid={campoInvalido?.id === 'res-forma-pago' || undefined} className="w-full">
                          <SelectValue placeholder="Selecciona forma de pago">{(v: string) => v ? (FORMAS_PAGO[Number(v)] ?? v) : null}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(FORMAS_PAGO).map(([k, label]) => (
                            <SelectItem key={k} value={k}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="res-forma-pago" campo={campoInvalido} />
                    </div>

                    {/* Cheque: Banco */}
                    {form.forma_pago === 2 && (
                      <div className="col-span-2 grid gap-1">
                        <Label htmlFor="res-banco" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Banco <RequiredMark /></Label>
                        <Select
                          value={form.banco ? String(form.banco) : ''}
                          onValueChange={(v) => f('banco', Number(v))}
                        >
                          <SelectTrigger variant="l-border" id="res-banco" aria-invalid={campoInvalido?.id === 'res-banco' || undefined} className="w-full">
                            <SelectValue placeholder={bancosPorProyecto.length === 0 ? 'Sin bancos registrados' : 'Selecciona banco'}>{(v: string) => v ? (bancoMap.get(Number(v)) ?? v) : null}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {bancosPorProyecto.map((b) => (
                              <SelectItem key={b.codigo} value={String(b.codigo)}>{b.nombre}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <MensajeCampo id="res-banco" campo={campoInvalido} />
                      </div>
                    )}

                    {/* Cheque: No. Cuenta + No. Documento */}
                    {form.forma_pago === 2 && (
                      <>
                        <div className="grid gap-1">
                          <Label htmlFor="res-num-cuenta" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>No. Cuenta <RequiredMark /></Label>
                          <Input variant="l-border"
                            id="res-num-cuenta"
                            aria-invalid={campoInvalido?.id === 'res-num-cuenta' || undefined}
                            placeholder="Numero de cuenta"
                            value={form.num_cuenta}
                            onChange={(e) => f('num_cuenta', e.target.value)}
                          />
                          <MensajeCampo id="res-num-cuenta" campo={campoInvalido} />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="res-num-doc-cheque" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>No. Documento <RequiredMark /></Label>
                          <Input variant="l-border"
                            id="res-num-doc-cheque"
                            aria-invalid={campoInvalido?.id === 'res-num-doc-cheque' || undefined}
                            placeholder="Numero de cheque"
                            value={form.num_documento}
                            onChange={(e) => f('num_documento', e.target.value)}
                          />
                          <MensajeCampo id="res-num-doc-cheque" campo={campoInvalido} />
                        </div>
                      </>
                    )}

                    {/* Deposito / Transferencia: Cuenta Bancaria */}
                    {(form.forma_pago === 3 || form.forma_pago === 4) && (
                      <div className="col-span-2 grid gap-1">
                        <Label htmlFor="res-cuenta-bancaria" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Cuenta Bancaria <RequiredMark /></Label>
                        <Select
                          value={form.cuenta_bancaria ? String(form.cuenta_bancaria) : ''}
                          onValueChange={(v) => f('cuenta_bancaria', Number(v))}
                        >
                          <SelectTrigger variant="l-border" id="res-cuenta-bancaria" aria-invalid={campoInvalido?.id === 'res-cuenta-bancaria' || undefined} className="w-full">
                            <SelectValue placeholder={cuentasActivas.length === 0 ? 'Sin cuentas activas' : 'Selecciona cuenta bancaria'}>{(v: string) => v ? (cuentaBancariaMap.get(Number(v)) ?? v) : null}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {cuentasActivas.map((cb) => (
                              <SelectItem key={cb.codigo} value={String(cb.codigo)}>{bancoMap.get(cb.banco) ?? cb.banco}: {cb.numero}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <MensajeCampo id="res-cuenta-bancaria" campo={campoInvalido} />
                      </div>
                    )}

                    {/* Deposito / Transferencia: No. Documento */}
                    {(form.forma_pago === 3 || form.forma_pago === 4) && (
                      <div className="col-span-2 grid gap-1">
                        <Label htmlFor="res-num-doc" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>No. Documento <RequiredMark /></Label>
                        <Input variant="l-border"
                          id="res-num-doc"
                          aria-invalid={campoInvalido?.id === 'res-num-doc' || undefined}
                          placeholder="Numero de documento"
                          value={form.num_documento}
                          onChange={(e) => f('num_documento', e.target.value)}
                        />
                        <MensajeCampo id="res-num-doc" campo={campoInvalido} />
                      </div>
                    )}
                    </SegmentCard>

        </div>
      </div>
    )
  }

  function pasoGeneral() {
    if (!viewTarget) return null
    return (
                <div className="flex gap-6 items-start">

                  {/* Columna izquierda */}
                  <div className="flex-1 grid grid-cols-2 gap-2">

                    <SegmentCard label="Identificacion">
                  <div className="col-span-2">
                    <ViewField label="Empresa"  value={nombreLeido(viewTarget.empresa_nombre, empresaMap.get(viewTarget.empresa))} />
                  </div>
                  <div className="col-span-2">
                    <ViewField label="Proyecto" value={nombreLeido(viewTarget.proyecto_nombre, proyectoMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}`))} />
                  </div>
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <ViewField label="Numero" value={String(viewTarget.numero)} />
                  </div>
                  </SegmentCard>

                  <SegmentCard label="General">
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <ViewField label="Fecha" value={viewTarget.fecha ? viewTarget.fecha.split('-').reverse().join('/') : ''} />
                    <div />{/* spacer */}
                    <div className="grid gap-1">
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Estado</span>
                      <div className="h-8 flex items-center px-1">
                        {(() => {
                          const est = RESERVA_ESTADOS[viewTarget.estado]
                          return est
                            ? <Badge variant="outline" className={`font-normal ${est.cls}`}>{est.label}</Badge>
                            : <Badge variant="outline" className="font-normal">{viewTarget.estado}</Badge>
                        })()}
                      </div>
                    </div>
                  </div>
                  <div className="col-span-2">
                    <ViewField label="Cliente" value={nombreLeido(viewTarget.cliente_nombre, clienteMap.get(viewTarget.cliente))} />
                  </div>
                  <ViewField label="Vendedor" value={nombreLeido(viewTarget.vendedor_nombre, vendedorMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.vendedor}`))} />
                  </SegmentCard>

                  <SegmentCard label="Lote">
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <ViewField label="Fase"    value={nombreLeido(viewTarget.fase_nombre, faseMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.fase}`))} />
                    <ViewField label="Manzana" value={viewTarget.manzana} />
                    <ViewField label="Lote"    value={viewTarget.lote} />
                  </div>
                  </SegmentCard>

                  </div>

                  {/* Separador vertical */}
                  <div className="w-px self-stretch bg-primary/30" />

                  {/* Columna derecha — PAGO */}
                  <div className="flex-1 grid grid-cols-2 gap-2">

                    <SegmentCard label="PAGO">
                    <ViewField label="Serie"  value={viewTarget.serie_recibo} />
                    <ViewField label="Numero" value={viewTarget.recibo} />
                    <div className="grid gap-1">
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda</span>
                      <div className="flex items-center rounded-none bg-transparent border-0 border-b border-primary/50 px-2 gap-1.5" style={{ height: 'var(--ui-field-height)' }}>
                        {(() => {
                          const flag = CURRENCY_FLAG_MAP.get(viewTarget.moneda)
                          return (
                            <>
                              {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt={viewTarget.moneda} className="rounded-[2px] shrink-0" />}
                              <span className="font-medium text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}>{viewTarget.moneda}</span>
                            </>
                          )
                        })()}
                      </div>
                    </div>
                    <ViewField label="Monto" value={viewTarget.monto ? fmt(viewTarget.monto) : ''} />
                    <div className="col-span-2">
                      <ViewField label="Cobrador" value={nombreLeido(viewTarget.cobrador_nombre, cobradorMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.cobrador}`))} />
                    </div>
                    </SegmentCard>

                    {viewTarget.forma_pago !== 1 && (
                      <SegmentCard label="Forma Pago">
                        <div className="col-span-2">
                          <ViewField label="Forma Pago" value={FORMAS_PAGO[viewTarget.forma_pago] ?? `#${viewTarget.forma_pago}`} />
                        </div>
                        {viewTarget.forma_pago === 2 && (
                          <>
                            <ViewField label="Banco"         value={nombreLeido(viewTarget.banco_nombre, bancoMap.get(viewTarget.banco))} />
                            <ViewField label="No. Cuenta"    value={viewTarget.num_cuenta} />
                            <div className="col-span-2">
                              <ViewField label="No. Documento" value={viewTarget.num_documento} />
                            </div>
                          </>
                        )}
                        {(viewTarget.forma_pago === 3 || viewTarget.forma_pago === 4) && (
                          <>
                            <div className="col-span-2">
                              <ViewField label="Cuenta Bancaria" value={cuentaBancariaMap.get(viewTarget.cuenta_bancaria)} />
                            </div>
                            <div className="col-span-2">
                              <ViewField label="No. Documento" value={viewTarget.num_documento} />
                            </div>
                          </>
                        )}
                      </SegmentCard>
                    )}

                  </div>

                </div>
    )
  }

  return (
    <div className={LIST_SHELL}>

      {/* ── Header ── */}
      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-teal-100 p-2.5">
            <ClipboardList className="h-5 w-5 text-teal-700" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Reservas</h1>
        </div>
        {puedeAgregar && (
          <div className="flex flex-col items-end gap-1">
            <Button
              onClick={openCreate}
              disabled={lotesDisponibles.length === 0}
              title={lotesDisponibles.length === 0 ? 'No hay lotes disponibles en este momento' : undefined}
              className="gap-2 bg-teal-600 hover:bg-teal-700 text-white"
            >
              <Plus className="h-4 w-4" />
              Nueva Reserva
            </Button>
            {lotesDisponibles.length === 0 && (
              <p className="text-xs text-muted-foreground">No hay lotes disponibles.</p>
            )}
          </div>
        )}
      </div>

      {/* ── Busqueda + Export + ColumnManager ── */}
      <div className={`${LIST_BLOCK} flex items-center gap-2`}>
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input variant="l-border"
            placeholder="Buscar reservas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-8 text-sm"
          />
        </div>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={() => setColFilters({})} className="gap-1.5 text-muted-foreground">
            <X className="h-3.5 w-3.5" /> Limpiar filtros
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => exportCsv(filtered, colPrefs)} className="gap-1.5">
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </Button>
          <ColumnManager prefs={colPrefs} onToggle={toggleCol} onMove={moveCol} onReset={() => saveColPrefs(DEFAULT_PREFS)} />
        </div>
      </div>

      {/* ── Filtros rapidos: fecha + vendedor ── */}
      <div className={`${LIST_BLOCK} flex flex-wrap items-center gap-2`}>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground shrink-0">Desde</span>
          <Input variant="l-border"
            type="date"
            value={fechaDesde}
            onChange={(e) => setFechaDesde(e.target.value)}
            className="h-8 w-36 text-xs"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-xs text-muted-foreground shrink-0">Hasta</span>
          <Input variant="l-border"
            type="date"
            value={fechaHasta}
            onChange={(e) => setFechaHasta(e.target.value)}
            className="h-8 w-36 text-xs"
          />
        </div>
        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="">Todos los estados</option>
          {Object.entries(RESERVA_ESTADOS).map(([codigo, est]) => (
            <option key={codigo} value={codigo}>{est.label}</option>
          ))}
        </select>
        <Input variant="l-border" value={filtroNumero} onChange={(e) => setFiltroNumero(e.target.value)} placeholder="Numero" className="h-8 w-24 text-xs" />
        <Input variant="l-border" value={filtroCliente} onChange={(e) => setFiltroCliente(e.target.value)} placeholder="Cliente" className="h-8 w-40 text-xs" />
        <Button variant="outline" size="sm" onClick={aplicarSegmento} disabled={filtrosPending}>
          {filtrosPending ? 'Buscando...' : 'Aplicar'}
        </Button>
      </div>
      {limitReached && (
        <div className={`${LIST_BLOCK} text-sm text-amber-700 dark:text-amber-400`}>
          Se alcanzo el limite de 500 registros mostrados. Refina los filtros para ver resultados mas especificos.
        </div>
      )}

      {/* ── Tabla ── */}
      <div
        ref={tableRef}
        className={LIST_SCROLLPORT}
        tabIndex={0}
        onKeyDown={handleTableKeyDown}
        onFocus={() => { if (cursorIdx === null && filtered.length > 0) setCursorIdx(page * PAGE_SIZE) }}
      >
        <Table scrollable={false}>
          <TableHeader className={LIST_THEAD}>
            <TableRow className={LIST_HEAD_BG}>
              <TableHead className={`${LIST_HEAD_LEFT} w-20`}><span className="text-xs font-medium text-muted-foreground">Numero</span></TableHead>
              {visibleCols.map((col) => {
                const def = ALL_COLUMNS.find((c) => c.key === col.key)!
                if (col.key === '__empresa') {
                  return (
                    <TableHead key="__empresa" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Empresa"
                        values={[...new Set(reservas.map((r) => empresaMap.get(r.empresa) ?? `#${r.empresa}`))].sort()}
                        active={new Set([...(colFilters['__empresa'] ?? new Set())].map((k) => empresaMap.get(Number(k)) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(empresas.map((e) => [e.nombre, String(e.codigo)]))
                          setColFilter('__empresa', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__proyecto') {
                  return (
                    <TableHead key="__proyecto" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Proyecto"
                        values={[...new Set(reservas.map((r) => nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? `#${r.proyecto}`)))].sort()}
                        active={new Set([...(colFilters['__proyecto'] ?? new Set())].map((k) => proyectoMap.get(k) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(proyectos.map((p) => [p.nombre, `${p.empresa}-${p.codigo}`]))
                          setColFilter('__proyecto', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__cliente') {
                  return (
                    <TableHead key="__cliente" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Cliente"
                        values={[...new Set(reservas.map((r) => nombreDeLista(r.cliente_nombre, clienteMap.get(r.cliente) ?? `#${r.cliente}`)))].sort()}
                        active={new Set([...(colFilters['__cliente'] ?? new Set())].map((k) => clienteMap.get(Number(k)) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(clientes.map((c) => [c.nombre, String(c.codigo)]))
                          setColFilter('__cliente', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__fase') {
                  return (
                    <TableHead key="__fase" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Fase"
                        values={[...new Set(reservas.map((r) => faseMap.get(`${r.empresa}-${r.proyecto}-${r.fase}`) ?? `#${r.fase}`))].sort()}
                        active={new Set([...(colFilters['__fase'] ?? new Set())].map((k) => faseMap.get(k) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(fases.map((f) => [f.nombre, `${f.empresa}-${f.proyecto}-${f.codigo}`]))
                          setColFilter('__fase', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__manzana') {
                  return (
                    <TableHead key="__manzana" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Manzana"
                        values={[...new Set(reservas.map((r) => r.manzana).filter(Boolean))].sort()}
                        active={colFilters['__manzana'] ?? new Set()}
                        onChange={(v) => setColFilter('__manzana', v)}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__vendedor') {
                  return (
                    <TableHead key="__vendedor" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Vendedor"
                        values={[...new Set(reservas.map((r) => vendedorMap.get(`${r.empresa}-${r.proyecto}-${r.vendedor}`) ?? `#${r.vendedor}`))].sort()}
                        active={new Set([...(colFilters['__vendedor'] ?? new Set())].map((k) => vendedorMap.get(k) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(vendedores.map((v) => [v.nombre, `${v.empresa}-${v.proyecto}-${v.codigo}`]))
                          setColFilter('__vendedor', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__moneda') {
                  return (
                    <TableHead key="__moneda" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Moneda"
                        values={[...new Set(reservas.map((r) => r.moneda).filter(Boolean))].sort()}
                        active={colFilters['__moneda'] ?? new Set()}
                        onChange={(v) => setColFilter('__moneda', v)}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__forma_pago') {
                  return (
                    <TableHead key="__forma_pago" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Forma Pago"
                        values={Object.entries(FORMAS_PAGO).map(([, v]) => v)}
                        active={new Set([...(colFilters['__forma_pago'] ?? new Set())].map((k) => FORMAS_PAGO[Number(k)] ?? k))}
                        onChange={(labels) => {
                          const byLabel = new Map(Object.entries(FORMAS_PAGO).map(([k, v]) => [v, k]))
                          setColFilter('__forma_pago', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__banco') {
                  return (
                    <TableHead key="__banco" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Banco"
                        values={[...new Set(reservas.map((r) => bancoMap.get(r.banco) ?? `#${r.banco}`))].sort()}
                        active={new Set([...(colFilters['__banco'] ?? new Set())].map((k) => bancoMap.get(Number(k)) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(bancos.map((b) => [b.nombre, String(b.codigo)]))
                          setColFilter('__banco', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__cuenta_bancaria') {
                  return (
                    <TableHead key="__cuenta_bancaria" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Cuenta Bancaria"
                        values={[...new Set(reservas.map((r) => cuentaBancariaMap.get(r.cuenta_bancaria) ?? `#${r.cuenta_bancaria}`))].sort()}
                        active={new Set([...(colFilters['__cuenta_bancaria'] ?? new Set())].map((k) => cuentaBancariaMap.get(Number(k)) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(cuentasBancarias.map((cb) => [cuentaBancariaMap.get(cb.codigo) ?? String(cb.codigo), String(cb.codigo)]))
                          setColFilter('__cuenta_bancaria', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === 'monto') {
                  return (
                    <TableHead key="monto" className={`${LIST_HEAD} w-36 text-right`}>
                      <span className="text-xs font-medium text-muted-foreground">Monto</span>
                    </TableHead>
                  )
                }
                if (col.key === '__estado') {
                  return (
                    <TableHead key="__estado" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Estado"
                        values={Object.entries(RESERVA_ESTADOS).map(([, v]) => v.label)}
                        active={new Set([...(colFilters['__estado'] ?? new Set())].map((k) => RESERVA_ESTADOS[Number(k)]?.label ?? k))}
                        onChange={(labels) => {
                          const byLabel = new Map(Object.entries(RESERVA_ESTADOS).map(([k, v]) => [v.label, k]))
                          setColFilter('__estado', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                return (
                  <TableHead key={col.key} className={LIST_HEAD}>
                    <ColumnFilter
                      label={def.label}
                      values={[...new Set(reservas.map((r) => String(r[col.key as keyof Reserva] ?? '')))].sort()}
                      active={colFilters[col.key] ?? new Set()}
                      onChange={(v) => setColFilter(col.key, v)}
                    />
                  </TableHead>
                )
              })}
              <TableHead className={`${LIST_HEAD_RIGHT} w-12`} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={visibleCols.length + 2} className="py-16 text-center text-muted-foreground">
                  {search || hasActiveFilters
                    ? 'No se encontraron reservas con ese criterio.'
                    : 'Todavia no hay reservas. Haz clic en "Nueva Reserva" para comenzar.'}
                </TableCell>
              </TableRow>
            ) : (
              pagedRows.map((r, rowIdx) => {
                const globalIdx = page * PAGE_SIZE + rowIdx
                const isActive = cursorIdx === globalIdx
                return (
                  <TableRow
                    key={r.id}
                    className={`group cursor-pointer transition-colors ${isActive ? 'bg-teal-50 dark:bg-teal-950/30' : 'hover:bg-muted/40'}`}
                    onClick={() => setCursorIdx(globalIdx)}
                    onDoubleClick={() => openView(r)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs transition-colors ${
                      isActive
                        ? 'bg-teal-50 dark:bg-teal-950/30 border-l-[3px] border-l-teal-600 text-teal-700 dark:text-teal-400 font-semibold'
                        : 'bg-card text-muted-foreground group-hover:bg-muted/40'
                    }`}>
                      {r.numero}
                    </TableCell>

                    {visibleCols.map((col) => {
                      switch (col.key) {
                        case '__empresa':
                          return <TableCell key="__empresa" className="text-muted-foreground">{empresaMap.get(r.empresa) ?? `#${r.empresa}`}</TableCell>
                        case '__proyecto':
                          return <TableCell key="__proyecto" className="font-medium">{nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? `#${r.proyecto}`)}</TableCell>
                        case '__fase':
                          return <TableCell key="__fase" className="text-muted-foreground">{faseMap.get(`${r.empresa}-${r.proyecto}-${r.fase}`) ?? `#${r.fase}`}</TableCell>
                        case '__manzana':
                          return <TableCell key="__manzana" className="text-muted-foreground">{r.manzana}</TableCell>
                        case 'lote':
                          return <TableCell key="lote" className="font-mono text-xs text-muted-foreground">{r.lote}</TableCell>
                        case '__cliente':
                          return <TableCell key="__cliente" className="text-muted-foreground">{nombreDeLista(r.cliente_nombre, clienteMap.get(r.cliente) ?? `#${r.cliente}`)}</TableCell>
                        case '__vendedor':
                          return <TableCell key="__vendedor" className="text-muted-foreground">{nombreDeLista(r.vendedor_nombre, vendedorMap.get(`${r.empresa}-${r.proyecto}-${r.vendedor}`) ?? `#${r.vendedor}`)}</TableCell>
                        case 'fecha':
                          return <TableCell key="fecha" className="text-muted-foreground">{r.fecha ? r.fecha.split('-').reverse().join('/') : '—'}</TableCell>
                        case '__moneda': {
                          const flag = CURRENCY_FLAG_MAP.get(r.moneda)
                          return (
                            <TableCell key="__moneda" className="text-muted-foreground">
                              <span className="inline-flex items-center gap-1.5">
                                {flag && (
                                  <img
                                    src={`https://flagcdn.com/w20/${flag}.png`}
                                    width={20} height={14}
                                    alt={r.moneda}
                                    className="rounded-[2px] shrink-0"
                                  />
                                )}
                                {r.moneda}
                              </span>
                            </TableCell>
                          )
                        }
                        case 'monto': {
                          return (
                            <TableCell key="monto" className="w-36 text-right text-sm">
                              {fmt(r.monto)}
                            </TableCell>
                          )
                        }
                        case '__forma_pago':
                          return <TableCell key="__forma_pago" className="text-muted-foreground">{FORMAS_PAGO[r.forma_pago] ?? `#${r.forma_pago}`}</TableCell>
                        case '__banco':
                          return <TableCell key="__banco" className="text-muted-foreground">{bancoMap.get(r.banco) ?? (r.banco ? `#${r.banco}` : '—')}</TableCell>
                        case 'num_cuenta':
                          return <TableCell key="num_cuenta" className="font-mono text-xs text-muted-foreground">{r.num_cuenta || '—'}</TableCell>
                        case '__cuenta_bancaria':
                          return <TableCell key="__cuenta_bancaria" className="text-muted-foreground">{cuentaBancariaMap.get(r.cuenta_bancaria) ?? (r.cuenta_bancaria ? `#${r.cuenta_bancaria}` : '—')}</TableCell>
                        case 'num_documento':
                          return <TableCell key="num_documento" className="font-mono text-xs text-muted-foreground">{r.num_documento || '—'}</TableCell>
                        case '__estado': {
                          const est = RESERVA_ESTADOS[r.estado]
                          return (
                            <TableCell key="__estado">
                              {est
                                ? <Badge variant="outline" className={`font-normal ${est.cls}`}>{est.label}</Badge>
                                : <Badge variant="outline" className="font-normal">{r.estado}</Badge>}
                            </TableCell>
                          )
                        }
                        default:
                          return <TableCell key={col.key} className="text-muted-foreground">{String(r[col.key as keyof Reserva] ?? '—')}</TableCell>
                      }
                    })}

                    <TableCell className={`sticky right-0 z-10 transition-colors ${isActive ? 'bg-teal-50 dark:bg-teal-950/30' : 'bg-card group-hover:bg-muted/40'}`}>
                      <button
                        type="button"
                        onClick={() => openView(r)}
                        title="Ver"
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-sm font-medium transition-opacity hover:bg-accent hover:text-accent-foreground focus-visible:outline-none ${isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <p className="text-xs text-muted-foreground">
          {filtered.length > 0
            ? `${page * PAGE_SIZE + 1}\u2013${Math.min((page + 1) * PAGE_SIZE, filtered.length)} de ${filtered.length} reserva${filtered.length !== 1 ? 's' : ''}`
            : '0 reservas'}
        </p>
        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button type="button" aria-label="Página anterior" disabled={page === 0} onClick={() => { setPage((p) => p - 1); setCursorIdx(null) }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/60 text-muted-foreground transition-colors hover:bg-accent disabled:opacity-30 disabled:cursor-not-allowed">
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="text-xs text-muted-foreground tabular-nums px-1">{page + 1} / {totalPages}</span>
            <button type="button" aria-label="Página siguiente" disabled={page >= totalPages - 1} onClick={() => { setPage((p) => p + 1); setCursorIdx(null) }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/60 text-muted-foreground transition-colors hover:bg-accent disabled:opacity-30 disabled:cursor-not-allowed">
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* ── Dialogo Nueva / Ver Reserva ── */}
      <Dialog modal={false} open={dialogOpen} onOpenChange={(open) => {
        if (!open && (auditTarget !== null || desistirConfirmOpen)) return
        setDialogOpen(open)
        if (!open) { setIsEditing(false); setDesistirConfirmOpen(false) }
      }}>
        <DialogContent className={`grid h-[min(760px,calc(100%-1.5rem))] w-full max-w-7xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden sm:max-w-7xl ${FONDO_MODAL}`}>

          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-teal-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${iconBadgeBg}`}>
                <ClipboardList className={`h-5 w-5 ${iconColor}`} />
              </div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Reservas
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {esAlta ? (
            <FormWizard
              steps={PASOS_RESERVA}
              value={activeTab}
              onValueChange={irAPaso}
              maxIndice={activeTab === 'seleccionar' && !loteMarcado() ? 0 : wizard.maxIndice}
              className="min-h-0 self-stretch overflow-hidden"
              navClassName={`-mx-4 border-b px-4 py-2 ${FRANJA_BLANCA}`}
              contenidoClassName={activeTab === 'seleccionar' ? 'overflow-hidden pt-3' : 'pt-3'}
            >
              {activeTab === 'lote' ? pasoReserva() : pasoSeleccionar()}
            </FormWizard>
          ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-0.5 flex min-h-0 flex-col self-stretch overflow-hidden">
            <div className={`-mx-4 -mt-4 shrink-0 border-b px-4 py-2 ${FRANJA_BLANCA}`}><TabsList variant="line" className="bg-transparent">
              <TabsTrigger value="general" className={CLASE_PESTANA_MODAL}>
                <MapPin className="h-3.5 w-3.5" /> General
              </TabsTrigger>
            </TabsList></div>

            {/* ── Tab General ── */}
            <TabsContent value="general" className="mt-0 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-1">
{pasoGeneral()}
</TabsContent>
          </Tabs>
          )}

          <DialogFooter className={`mt-4 shrink-0 ${FRANJA_BLANCA}`}>
            {!isEditing ? (
              <div className="flex w-full items-center gap-1">
                {viewTarget && (
                  <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setAuditTarget(viewTarget)}>
                    <History className="mr-1.5 h-3.5 w-3.5" /> Historial
                  </Button>
                )}
                {viewTarget?.estado === 1 && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className={CLASE_BOTON_PELIGRO}
                    onClick={() => setDesistirConfirmOpen(true)}
                    disabled={!puedeModificar || isPending || lecturaPendiente || !viewTarget.modifico_fecha || !viewTarget.lote_modifico_fecha}
                  >
                    <Ban className="mr-1.5 h-3.5 w-3.5" /> Desistir Reserva
                  </Button>
                )}
              </div>
            ) : (
              <WizardAltaActions
                nav={{ esPrimero: wizard.esPrimero, esUltimo: wizard.esUltimo, anterior: wizard.anterior, siguiente: irSiguiente }}
                onSave={() => void handleSave()}
                pending={isSaving}
                pendingLabel="Guardando…"
                className={CLASE_BOTON_MODAL}
                siguienteDeshabilitado={activeTab === 'seleccionar' && !loteMarcado()}
                leading={(
                  <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={cancelEdit} disabled={isSaving}>
                    <X className="mr-1.5 h-3.5 w-3.5" /> Cancelar
                  </Button>
                )}
              />
            )}
          </DialogFooter>

        </DialogContent>
      </Dialog>

      <AlertDialog open={desistirConfirmOpen} onOpenChange={setDesistirConfirmOpen}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Desistir reserva?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                La reserva <strong className="font-semibold text-foreground">{viewTarget?.numero ?? ''}</strong> del <strong className="font-semibold text-foreground">{viewTarget?.fecha ? viewTarget.fecha.split('-').reverse().join('/') : ''}</strong>, lote <strong className="font-semibold text-foreground">{viewTarget?.lote ?? ''}</strong>, cambiará a estado <strong className="font-semibold text-foreground">Desistida</strong> y el lote quedará disponible.
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className={FRANJA_BLANCA}>
            <AlertDialogCancel variant="ghost" size="sm" className={CLASE_BOTON_MODAL} disabled={isPending}>
              <X className="mr-1.5 h-3.5 w-3.5" /> Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              variant="ghost"
              size="sm"
              onClick={handleDesistir}
              disabled={isPending || !puedeModificar}
              className={CLASE_BOTON_PELIGRO}
            >
              <Ban className="mr-1.5 h-3.5 w-3.5" /> {isPending ? 'Desistiendo…' : 'Desistir Reserva'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Audit log */}
      {auditTarget && (
        <AuditLogDialog
          open={!!auditTarget}
          onOpenChange={(o) => !o && setAuditTarget(null)}
          tabla="t_reserva"
          cuenta={auditTarget.cuenta}
          registroId={{ empresa: auditTarget.empresa, proyecto: auditTarget.proyecto, numero: auditTarget.numero }}
          titulo={String(auditTarget.numero)}
        />
      )}

    </div>
  )
}
