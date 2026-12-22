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
import { useState, useTransition, useMemo, useCallback, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Eye, Pencil, Trash2, Plus, Search, History, Ban,
  Settings2, ChevronDown, ChevronUp, X, FileSignature, Download,
  ChevronLeft, ChevronRight, FileText, Upload, Paperclip, Tags, Wallet, Receipt, Check,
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FormWizard, useWizardNav, WizardAltaActions } from '@/components/ui/form-wizard'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import { PlanPagoDialog } from '@/components/ui/plan-pago-dialog'
import { createPromesa, getPromesas, updatePromesa, deletePromesa, anularPromesa,
  obtenerPromesa,
} from '@/app/actions/promesas'
import {
  getPromesaDocumentos, uploadPromesaDocumento,
  deletePromesaDocumento, getPromesaDocumentoUrl,
} from '@/app/actions/promesa-documentos'
import { getPromesaOtros } from '@/app/actions/promesa-otros'
import type { Promesa, PromesaForm } from '@/lib/types/promesas'
import type { Empresa, Proyecto, Fase, Manzana, Lote, Cliente, Vendedor } from '@/lib/types/proyectos'
import type { TipoDocumento } from '@/lib/types/tipos-documento'
import type { PromesaDocumento } from '@/lib/types/promesa-documentos'
import type { PromesaOtro, PromesaOtroPayload } from '@/lib/types/promesa-otros'
import type { TipoIngreso } from '@/lib/types/tipos-ingresos'
import { useCampoInvalido } from '@/lib/campo-invalido'
import { ViewField, LockedField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO, FOCO_LINEA } from '@/lib/modal-look'

// â”€â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const CURRENCY_FLAG_MAP = new Map<string, string>([
  ['ARS', 'ar'], ['BOB', 'bo'], ['BRL', 'br'], ['CAD', 'ca'],
  ['CLP', 'cl'], ['COP', 'co'], ['CRC', 'cr'], ['CUP', 'cu'],
  ['DOP', 'do'], ['EUR', 'eu'], ['GBP', 'gb'], ['GTQ', 'gt'],
  ['HNL', 'hn'], ['MXN', 'mx'], ['NIO', 'ni'], ['PAB', 'pa'],
  ['PEN', 'pe'], ['PYG', 'py'], ['SVC', 'sv'], ['USD', 'us'],
  ['UYU', 'uy'], ['VES', 've'],
])

const SKIP_KEYS = new Set(['moneda', 'manzana', 'lote'])

const NEVER_EXPORT = new Set(['cuenta', 'agrego_usuario', 'modifico_usuario'])

const fmtDate = (d: string | null | undefined) => {
  if (!d) return ''
  const [y, m, day] = d.split('-')
  return `${day}/${m}/${y}`
}

const fmtNum = (n: number) => n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const fmtBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function calcEnganche(monto: number, plazo: number, primer: number) {
  if (!monto || !plazo || plazo < 1) return { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }
  const montoBase = primer > 0 ? monto - primer : monto
  const divisor   = primer > 0 ? plazo - 1      : plazo
  if (divisor <= 0 || montoBase <= 0) return { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }
  const rawCuota  = montoBase / divisor
  const cuota2dec = Math.floor(rawCuota * 100) / 100
  if (Math.abs(rawCuota - cuota2dec) < 1e-9) {
    return { cuotas: divisor, montoCuota: cuota2dec, ultimaCuota: 0 }
  }
  const cuotasReg = divisor - 1
  const ultima    = Math.round((montoBase - cuota2dec * cuotasReg) * 100) / 100
  return { cuotas: cuotasReg, montoCuota: cuota2dec, ultimaCuota: ultima }
}

function calcFinanciamiento(monto: number, plazo: number) {
  if (!monto || !plazo || plazo < 1) return { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }
  const rawCuota  = monto / plazo
  const cuota2dec = Math.floor(rawCuota * 100) / 100
  if (Math.abs(rawCuota - cuota2dec) < 1e-9) {
    return { cuotas: plazo, montoCuota: cuota2dec, ultimaCuota: 0 }
  }
  const cuotasReg = plazo - 1
  const ultima    = Math.round((monto - cuota2dec * cuotasReg) * 100) / 100
  return { cuotas: cuotasReg, montoCuota: cuota2dec, ultimaCuota: ultima }
}

const FORMAS_CALCULO: Record<number, string> = {
  1: 'Cuota Nivelada',
}

// Forma de calculo del tipo de ingreso (t_tipo_ingreso.forma_pago) — misma
// constante usada en la pantalla de catalogo Tipos de Ingresos.
const FORMA_CALCULO_OTROS: Record<number, string> = {
  1: 'Monto Mensual Fijo',
  2: '% (Anual) Precio Lote',
  3: '% (Anual) Precio Lote - Enganche',
  4: '% (Anual) Saldo Capital',
  5: '% Capital Cuota',
}

const EMPTY_FORM: PromesaForm = {
  empresa: 0,
  proyecto: 0,
  numero: 0,
  referencia: '',
  fecha: new Date().toISOString().slice(0, 10),
  cliente: 0,
  vendedor: 0,
  fase: 0,
  manzana: '',
  lote: '',
  moneda: '',
  valor_lote: 0,
  subsidio: 0,
  arras: 0,
  monto_enganche: 0,
  primer_enganche: 0,
  plazo_enganche: 0,
  interes_anual: 0,
  forma_mora: 0,
  interes_mora: 0,
  fijo_mora: 0,
  mora_enganche: 0,
  dias_gracia: 0,
  dias_afectos: 0,
  forma_financiamiento: 1,
  fecha_financiamiento: null,
  monto_financiamiento: 0,
  plazo_financiamiento: 0,
  fecha_cancelacion: null,
  venta: 1,
  observacion: '',
  estado: 1,
}

// â”€â”€â”€ Column definitions â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

type ColDef  = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }

const ALL_COLUMNS: ColDef[] = [
  { key: 'empresa',  label: 'Empresa',  defaultVisible: false },
  { key: 'proyecto', label: 'Proyecto', defaultVisible: true  },
  { key: 'fecha',    label: 'Fecha',    defaultVisible: true  },
  { key: 'fase',     label: 'Fase',     defaultVisible: true  },
  { key: 'manzana',  label: 'Manzana',  defaultVisible: true  },
  { key: 'lote',     label: 'Lote',     defaultVisible: true  },
  { key: 'cliente',  label: 'Cliente',  defaultVisible: true  },
  { key: 'vendedor', label: 'Vendedor', defaultVisible: false },
]

const COL_LABELS: Record<string, string> = {
  numero: 'Numero',
  ...Object.fromEntries(ALL_COLUMNS.map((c) => [c.key, c.label])),
}

type ColFilters = Record<string, Set<string>>

// â”€â”€â”€ Helper components â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function ColumnFilter({ label, values, active, onChange }: {
  label: string; values: string[]; active: Set<string>; onChange: (next: Set<string>) => void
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
                  checked ? next.add(v) : next.delete(v)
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

function ColumnManager({ prefs, onToggle, onMove, onReset }: {
  prefs: ColPref[]; onToggle: (key: string) => void; onMove: (key: string, dir: -1 | 1) => void; onReset: () => void
}) {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" className="gap-1.5"><Settings2 className="h-3.5 w-3.5" />Columnas</Button>} />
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
            className={`flex h-8 w-full items-center justify-between rounded-t-sm border-0 border-b border-input bg-muted/30 px-2.5 py-1 transition-colors outline-none focus:bg-muted/40 focus-visible:bg-muted/40 disabled:cursor-not-allowed disabled:border-dashed disabled:bg-muted/20 ${FOCO_LINEA}`}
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
            <Input variant="l-border"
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
                  {c.codigo === value && <span className="ml-2 shrink-0 text-zinc-600">✓</span>}
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

// â”€â”€â”€ Main component â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const PASOS_ALTA = [
  { id: 'general', label: 'General', icon: FileSignature },
  { id: 'otros', label: 'Otros', icon: Wallet },
]

export function PromesasClient({
  initialData,
  initialLimitReached,
  empresas,
  proyectos,
  fases,
  manzanas,
  lotes,
  clientes,
  vendedores,
  tiposDocumento,
  tiposIngreso,
  puedeAgregar,
  puedeModificar,
  puedeEliminar,
  userId,
}: {
  initialData: (Promesa & NombresVer)[]
  initialLimitReached: boolean
  empresas: Empresa[]
  proyectos: Proyecto[]
  fases: Fase[]
  manzanas: Manzana[]
  lotes: Lote[]
  clientes: Cliente[]
  vendedores: Vendedor[]
  tiposDocumento: TipoDocumento[]
  tiposIngreso: TipoIngreso[]
  puedeAgregar: boolean
  puedeModificar: boolean
  puedeEliminar: boolean
  userId: string
}) {
  const [filas, setFilas] = useFilas(initialData)

  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [filtrosPending, startFiltrosTransition] = useTransition()
  const [limitReached, setLimitReached] = useState(initialLimitReached)
  const [filtroEstado, setFiltroEstado] = useState('1')
  const [filtroNumero, setFiltroNumero] = useState('')
  const [filtroReferencia, setFiltroReferencia] = useState('')
  const [filtroCliente, setFiltroCliente] = useState('')
  const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido()

  const [search, setSearch]           = useState('')
  const [dialogOpen, setDialogOpen]   = useState(false)
  const [isEditing, setIsEditing]     = useState(false)
  const [hadConflict, setHadConflict] = useState(false)
  const [viewTarget, setViewTarget]   = useState<(Promesa & NombresVer) | null>(null)
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_ALTA, activeTab, setActiveTab, esAlta)
  const [deleteTarget, setDeleteTarget] = useState<Promesa | null>(null)
  const [auditTarget, setAuditTarget]   = useState<Promesa | null>(null)
  const [planPagoTarget, setPlanPagoTarget] = useState<Promesa | null>(null)
  const [anularTarget, setAnularTarget]         = useState<Promesa | null>(null)
  const [anularComentario, setAnularComentario] = useState('')
  const [eliminarComentario, setEliminarComentario] = useState('')
  const [tipoCalculo, setTipoCalculo]   = useState(0)
  const [form, setForm]               = useState<PromesaForm>(EMPTY_FORM)
  const [colFilters, setColFilters]   = useState<ColFilters>({})

  // -- Documentos --------------------------------------------------------------
  const [documentos, setDocumentos]       = useState<PromesaDocumento[]>([])
  const [docsLoading, setDocsLoading]     = useState(false)
  const [docTipo, setDocTipo]             = useState(0)
  const [docUploading, setDocUploading]   = useState(false)
  const [docDeleteTarget, setDocDeleteTarget] = useState<PromesaDocumento | null>(null)
  const [docEliminarComentario, setDocEliminarComentario] = useState('')
  const [previewDoc, setPreviewDoc]       = useState<PromesaDocumento | null>(null)
  const [previewUrl, setPreviewUrl]       = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const docInputRef = useRef<HTMLInputElement>(null)

  // -- Otros ingresos ----------------------------------------------------------
  const [otros, setOtros]                 = useState<PromesaOtro[]>([])
  const [otrosLoading, setOtrosLoading]   = useState(false)
  const [otroSeleccion, setOtroSeleccion] = useState(0)

  // -- Column prefs ----------------------------------------------------------
  const STORAGE_KEY = `promesas_cols_v1_${userId}`
  const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))

  const [colPrefs, setColPrefs] = useState<ColPref[]>(DEFAULT_PREFS)

  // Cargar preferencias guardadas al montar (solo client-side, evita hydration mismatch:
  // el server siempre renderiza DEFAULT_PREFS; localStorage se lee despues del mount)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const parsed: ColPref[] = JSON.parse(saved)
        const merged = DEFAULT_PREFS.map((dp) => {
          const found = parsed.find((p) => p.key === dp.key)
          return found ?? dp
        })
        setColPrefs(merged.sort((a, b) => {
          const ai = parsed.findIndex((p) => p.key === a.key)
          const bi = parsed.findIndex((p) => p.key === b.key)
          if (ai === -1) return 1
          if (bi === -1) return -1
          return ai - bi
        }))
      }
    } catch { /* ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(colPrefs))
  }, [colPrefs, STORAGE_KEY])

  // -- FK Maps ---------------------------------------------------------------
  const empresaMap  = useMemo(() => new Map(empresas.map((e)  => [e.codigo,  e.nombre])),  [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`,  p.nombre])),  [proyectos])
  const faseMap     = useMemo(() => new Map(fases.map((f)     => [`${f.empresa}-${f.proyecto}-${f.codigo}`,  f.nombre])),  [fases])
  const clienteMap  = useMemo(() => new Map(clientes.map((c)  => [`${c.empresa}-${c.proyecto}-${c.codigo}`,  c.nombre])),  [clientes])
  const vendedorMap = useMemo(() => new Map(vendedores.map((v) => [`${v.empresa}-${v.proyecto}-${v.codigo}`, v.nombre])), [vendedores])

  // -- Cascade filters for form ---------------------------------------------
  const proyectosFiltrados  = useMemo(() => proyectos.filter((p) => p.empresa === form.empresa),  [proyectos, form.empresa])
  const fasesFiltradas       = useMemo(() => fases.filter((fa) => fa.empresa === form.empresa && fa.proyecto === form.proyecto), [fases, form.empresa, form.proyecto])
  const manzanasFiltradas    = useMemo(() => manzanas.filter((m) => m.empresa === form.empresa && m.proyecto === form.proyecto && m.fase === form.fase), [manzanas, form.empresa, form.proyecto, form.fase])
  const lotesFiltrados       = useMemo(() => lotes.filter((l) => l.empresa === form.empresa && l.proyecto === form.proyecto && l.fase === form.fase && l.manzana === form.manzana && l.promesa === 0), [lotes, form.empresa, form.proyecto, form.fase, form.manzana])
  const loteActivoForm       = useMemo(() => lotes.find((l) => l.empresa === form.empresa && l.proyecto === form.proyecto && l.fase === form.fase && l.manzana === form.manzana && l.codigo === form.lote), [lotes, form.empresa, form.proyecto, form.fase, form.manzana, form.lote])
  const medidaForm           = useMemo(() => fases.find((f) => f.empresa === form.empresa && f.proyecto === form.proyecto && f.codigo === form.fase)?.medida ?? '', [fases, form.empresa, form.proyecto, form.fase])
  const loteActivoVista      = useMemo(() => viewTarget ? lotes.find((l) => l.empresa === viewTarget.empresa && l.proyecto === viewTarget.proyecto && l.fase === viewTarget.fase && l.manzana === viewTarget.manzana && l.codigo === viewTarget.lote) : undefined, [lotes, viewTarget])
  const medidaVista          = useMemo(() => viewTarget ? fases.find((f) => f.empresa === viewTarget.empresa && f.proyecto === viewTarget.proyecto && f.codigo === viewTarget.fase)?.medida ?? '' : '', [fases, viewTarget])
  const engancheCalcForm          = useMemo(() => calcEnganche(form.monto_enganche, form.plazo_enganche, form.primer_enganche), [form.monto_enganche, form.plazo_enganche, form.primer_enganche])
  const engancheCalcVista          = useMemo(() => viewTarget ? calcEnganche(viewTarget.monto_enganche, viewTarget.plazo_enganche, viewTarget.primer_enganche) : { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }, [viewTarget])
  const montoFinancCalc            = useMemo(() => Math.max(0, (form.valor_lote || 0) - (form.subsidio || 0) - (form.monto_enganche || 0)), [form.valor_lote, form.subsidio, form.monto_enganche])
  const financiamientoCalcForm     = useMemo(() => calcFinanciamiento(montoFinancCalc, form.plazo_financiamiento), [montoFinancCalc, form.plazo_financiamiento])
  const financiamientoCalcVista    = useMemo(() => viewTarget ? calcFinanciamiento(viewTarget.monto_financiamiento, viewTarget.plazo_financiamiento) : { cuotas: 0, montoCuota: 0, ultimaCuota: 0 }, [viewTarget])
  const clientesFiltrados    = useMemo(() => clientes.filter((c) => c.empresa === form.empresa && c.proyecto === form.proyecto), [clientes, form.empresa, form.proyecto])
  const vendedoresFiltrados  = useMemo(() => vendedores.filter((v) => v.empresa === form.empresa && v.proyecto === form.proyecto), [vendedores, form.empresa, form.proyecto])
  const proyectoActivo       = useMemo(() => proyectos.find((p) => p.empresa === form.empresa && p.codigo === form.proyecto), [proyectos, form.empresa, form.proyecto])
  const moraEditable         = proyectoActivo?.fijar_parametros_mora === 1
  const tiposDocumentoFiltrados = useMemo(() => viewTarget ? tiposDocumento.filter((t) => t.empresa === viewTarget.empresa && t.proyecto === viewTarget.proyecto) : [], [tiposDocumento, viewTarget])
  const tipoDocumentoMap        = useMemo(() => new Map(tiposDocumento.map((t) => [`${t.empresa}-${t.proyecto}-${t.codigo}`, t.descripcion])), [tiposDocumento])

  // -- Otros ingresos ---------------------------------------------------------
  const tipoIngresoMap = useMemo(() => new Map(tiposIngreso.map((t) => [`${t.empresa}-${t.proyecto}-${t.codigo}`, t])), [tiposIngreso])
  const tiposIngresoDisponibles = useMemo(() => tiposIngreso.filter((t) =>
    t.empresa === form.empresa && t.proyecto === form.proyecto && t.forma_pago > 0 && t.activo === 1 &&
    !otros.some((o) => o.tipo_otros === t.codigo)
  ), [tiposIngreso, form.empresa, form.proyecto, otros])

  // -- Unique filter values for table columns --------------------------------
  const uniqueEmpresaNames  = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? '')))].filter(Boolean).sort(), [filas, empresaMap])
  const uniqueProyectoNames = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? '')))].filter(Boolean).sort(), [filas, proyectoMap])
  const uniqueFechaVals     = useMemo(() => [...new Set(filas.map((r) => r.fecha))].filter(Boolean).sort(), [filas])
  const uniqueFaseNames     = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.fase_nombre, faseMap.get(`${r.empresa}-${r.proyecto}-${r.fase}`) ?? '')))].filter(Boolean).sort(), [filas, faseMap])
  const uniqueManzanaVals   = useMemo(() => [...new Set(filas.map((r) => r.manzana))].filter(Boolean).sort(), [filas])
  const uniqueLoteVals      = useMemo(() => [...new Set(filas.map((r) => r.lote))].filter(Boolean).sort(), [filas])
  const uniqueClienteNames  = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.cliente_nombre, clienteMap.get(`${r.empresa}-${r.proyecto}-${r.cliente}`) ?? '')))].filter(Boolean).sort(), [filas, clienteMap])
  const uniqueVendedorNames = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.vendedor_nombre, vendedorMap.get(`${r.empresa}-${r.proyecto}-${r.vendedor}`) ?? '')))].filter(Boolean).sort(), [filas, vendedorMap])

  // -- Filtered rows ---------------------------------------------------------
  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return filas.filter((r) => {
      if (q &&
          !String(r.numero).includes(q) &&
          !r.referencia.toLowerCase().includes(q) &&
          !nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? '').toLowerCase().includes(q) &&
          !nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? '').toLowerCase().includes(q) &&
          !nombreDeLista(r.cliente_nombre, clienteMap.get(`${r.empresa}-${r.proyecto}-${r.cliente}`) ?? '').toLowerCase().includes(q)) {
        return false
      }
      return Object.entries(colFilters).every(([col, vals]) => {
        if (col === 'empresa')  return vals.has(nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? ''))
        if (col === 'proyecto') return vals.has(nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? ''))
        if (col === 'fecha')    return vals.has(r.fecha)
        if (col === 'fase')     return vals.has(nombreDeLista(r.fase_nombre, faseMap.get(`${r.empresa}-${r.proyecto}-${r.fase}`) ?? ''))
        if (col === 'manzana')  return vals.has(r.manzana)
        if (col === 'lote')     return vals.has(r.lote)
        if (col === 'cliente')  return vals.has(nombreDeLista(r.cliente_nombre, clienteMap.get(`${r.empresa}-${r.proyecto}-${r.cliente}`) ?? ''))
        if (col === 'vendedor') return vals.has(nombreDeLista(r.vendedor_nombre, vendedorMap.get(`${r.empresa}-${r.proyecto}-${r.vendedor}`) ?? ''))
        return vals.has(String((r as Record<string, unknown>)[col] ?? ''))
      })
    })
  }, [filas, search, colFilters, empresaMap, proyectoMap, faseMap, clienteMap, vendedorMap])

  function aplicarSegmento() {
    const numero = filtroNumero.trim() ? Number(filtroNumero) : undefined
    if (filtroNumero.trim() && Number.isNaN(numero)) {
      toast.error('El numero de promesa debe ser numerico.')
      return
    }
    startFiltrosTransition(async () => {
      const result = await getPromesas({
        estado: filtroEstado ? Number(filtroEstado) : null,
        numero,
        referencia: filtroReferencia.trim() || undefined,
        cliente: filtroCliente.trim() || undefined,
      })
      setFilas(result.data)
      setLimitReached(result.limitReached)
      setSearch('')
      setColFilters({})
    })
  }

  const hasActiveFilters = Object.keys(colFilters).length > 0

  // -- Pagination ------------------------------------------------------------
  const PAGE_SIZE = 50
  const [page, setPage] = useState(0)
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const pagedRows = useMemo(() => filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), [filtered, page])

  // -- Keyboard navigation ---------------------------------------------------
  const tableRef = useRef<HTMLDivElement>(null)
  const [cursorIdx, setCursorIdx] = useState<number | null>(null)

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

  useEffect(() => { setCursorIdx(null); setPage(0) }, [search, colFilters])

  // -- Column filter helper --------------------------------------------------
  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => {
      const u = { ...prev }
      if (next.size === 0) delete u[col]
      else u[col] = next
      return u
    })
  }

  // -- form helper (cascade) ------------------------------------------------
  const f = useCallback((key: string, value: unknown) => {
    limpiarCampoInvalido()
    const v = typeof value === 'string' && !SKIP_KEYS.has(key)
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((prev) => {
      const next = { ...prev, [key]: v }
      if (key === 'empresa') {
        const empCod = v as number
        const firstPro = proyectos.find((p) => p.empresa === empCod)
        const pCod = firstPro?.codigo ?? 0
        const firstFa = fases.find((fa) => fa.empresa === empCod && fa.proyecto === pCod)
        const fCod = firstFa?.codigo ?? 0
        const firstMz = manzanas.find((m) => m.empresa === empCod && m.proyecto === pCod && m.fase === fCod)
        const mzCod = firstMz?.codigo ?? ''
        const firstLote = lotes.find((l) => l.empresa === empCod && l.proyecto === pCod && l.fase === fCod && l.manzana === mzCod && l.promesa === 0)
        const firstVen = vendedores.find((ven) => ven.empresa === empCod && ven.proyecto === pCod)
        next.proyecto  = pCod
        next.fase      = fCod
        next.manzana   = mzCod
        next.lote      = firstLote?.codigo ?? ''
        next.moneda    = firstLote?.moneda ?? ''
        next.valor_lote = firstLote?.valor ?? 0
        next.cliente   = 0
        next.vendedor  = firstVen?.codigo ?? 0
        next.forma_mora   = firstPro?.forma_mora   ?? 0
        next.interes_mora = firstPro?.interes_mora ?? 0
        next.fijo_mora    = firstPro?.fijo_mora    ?? 0
        next.dias_gracia  = firstPro?.dias_gracia  ?? 0
        next.dias_afectos  = firstPro?.dias_afectos ?? 0
      }
      if (key === 'proyecto') {
        const pCod = v as number
        const proObj = proyectos.find((p) => p.empresa === prev.empresa && p.codigo === pCod)
        const firstFa = fases.find((fa) => fa.empresa === prev.empresa && fa.proyecto === pCod)
        const fCod = firstFa?.codigo ?? 0
        const firstMz = manzanas.find((m) => m.empresa === prev.empresa && m.proyecto === pCod && m.fase === fCod)
        const mzCod = firstMz?.codigo ?? ''
        const firstLote = lotes.find((l) => l.empresa === prev.empresa && l.proyecto === pCod && l.fase === fCod && l.manzana === mzCod && l.promesa === 0)
        const firstVen = vendedores.find((ven) => ven.empresa === prev.empresa && ven.proyecto === pCod)
        next.fase       = fCod
        next.manzana    = mzCod
        next.lote       = firstLote?.codigo ?? ''
        next.moneda     = firstLote?.moneda ?? ''
        next.valor_lote = firstLote?.valor ?? 0
        next.cliente    = 0
        next.vendedor   = firstVen?.codigo ?? 0
        next.forma_mora   = proObj?.forma_mora   ?? 0
        next.interes_mora = proObj?.interes_mora ?? 0
        next.fijo_mora    = proObj?.fijo_mora    ?? 0
        next.dias_gracia  = proObj?.dias_gracia  ?? 0
        next.dias_afectos  = proObj?.dias_afectos ?? 0
      }
      if (key === 'fase') {
        const fCod = v as number
        const firstMz = manzanas.find((m) => m.empresa === prev.empresa && m.proyecto === prev.proyecto && m.fase === fCod)
        const mzCod = firstMz?.codigo ?? ''
        const firstLote = lotes.find((l) => l.empresa === prev.empresa && l.proyecto === prev.proyecto && l.fase === fCod && l.manzana === mzCod && l.promesa === 0)
        next.manzana    = mzCod
        next.lote       = firstLote?.codigo ?? ''
        next.moneda     = firstLote?.moneda ?? ''
        next.valor_lote = firstLote?.valor ?? 0
      }
      if (key === 'manzana') {
        const mzCod = v as string
        const firstLote = lotes.find((l) => l.empresa === prev.empresa && l.proyecto === prev.proyecto && l.fase === prev.fase && l.manzana === mzCod && l.promesa === 0)
        next.lote       = firstLote?.codigo ?? ''
        next.moneda     = firstLote?.moneda ?? ''
        next.valor_lote = firstLote?.valor ?? 0
      }
      if (key === 'lote') {
        const loteData = lotes.find((l) => l.empresa === prev.empresa && l.proyecto === prev.proyecto && l.fase === prev.fase && l.manzana === prev.manzana && l.codigo === (v as string))
        next.moneda     = loteData?.moneda ?? prev.moneda
        next.valor_lote = loteData?.valor ?? prev.valor_lote
      }
      return next
    })
    if (key === 'empresa') {
      const empCod = value as number
      const firstPro = proyectos.find((p) => p.empresa === empCod)
      setTipoCalculo((firstPro?.fijo_mora ?? 0) > 0 ? 1 : 0)
    } else if (key === 'proyecto') {
      const pCod = value as number
      const proObj = proyectos.find((p) => p.empresa === form.empresa && p.codigo === pCod)
      setTipoCalculo((proObj?.fijo_mora ?? 0) > 0 ? 1 : 0)
    }
  }, [proyectos, fases, manzanas, lotes, vendedores, form.empresa, limpiarCampoInvalido])

  // -- Dialog open/close helpers --------------------------------------------


  const claveVer = dialogOpen && viewTarget ? `${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.numero}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerPromesa(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      setFilas((prev) => reemplazarFila(prev, (r) => `${r.empresa}-${r.proyecto}-${r.numero}`, row))
      if (editando) {
        setViewTarget((prev) => prev ? { ...prev, modifico_fecha: row.modifico_fecha } : row)
        return
      }
      setViewTarget(row)
      setTipoCalculo((row.fijo_mora ?? 0) > 0 ? 1 : 0)
    },
  })

  function openView(promesa: Promesa) {
    limpiarCampoInvalido()
    setActiveTab('general')
    setViewTarget(promesa)
    setTipoCalculo((promesa.fijo_mora ?? 0) > 0 ? 1 : 0)
    setIsEditing(false)
    setDialogOpen(true)
  }

  // -- Documentos --------------------------------------------------------------

  useEffect(() => {
    if (!viewTarget) { setDocumentos([]); return }
    setDocsLoading(true)
    getPromesaDocumentos(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero)
      .then(setDocumentos)
      .catch(() => toast.error('No se pudieron cargar los documentos.'))
      .finally(() => setDocsLoading(false))
    setPreviewDoc(null)
    setPreviewUrl('')
  }, [viewTarget])

  async function refreshDocumentos() {
    if (!viewTarget) return
    try {
      const docs = await getPromesaDocumentos(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero)
      setDocumentos(docs)
    } catch {
      toast.error('No se pudieron cargar los documentos.')
    }
  }

  // -- Otros ingresos ------------------------------------------------------------

  useEffect(() => {
    if (!viewTarget) { setOtros([]); setOtroSeleccion(0); return }
    setOtrosLoading(true)
    getPromesaOtros(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero)
      .then((data) => { setOtros(data) })
      .catch(() => toast.error('No se pudieron cargar los otros ingresos.'))
      .finally(() => setOtrosLoading(false))
    setOtroSeleccion(0)
  }, [viewTarget])

  function handleAgregarOtro() {
    if (!otroSeleccion) return
    const tipo = tiposIngreso.find((t) => t.empresa === form.empresa && t.proyecto === form.proyecto && t.codigo === otroSeleccion)
    if (!tipo) return
    setOtros((prev) => [...prev, {
      cuenta: '',
      empresa: form.empresa,
      proyecto: form.proyecto,
      promesa: viewTarget?.numero ?? 0,
      secuencia: prev.length + 1,
      tipo_otros: tipo.codigo,
      monto: tipo.monto,
      hasta_monto: tipo.hasta_monto,
      mora: tipo.mora,
      apartir_de: form.fecha || new Date().toISOString().slice(0, 10),
      aplicar_hasta: '1900-01-01',
    }])
    setOtroSeleccion(0)
  }

  function handleQuitarOtro(idx: number) {
    setOtros((prev) => prev.filter((_, i) => i !== idx))
  }

  function handleOtroChange(idx: number, key: 'monto' | 'hasta_monto' | 'mora' | 'apartir_de' | 'aplicar_hasta', value: number | string) {
    setOtros((prev) => prev.map((o, i) => i === idx ? { ...o, [key]: value } : o))
  }


  function handleDocFileSelect(file: File) {
    if (!viewTarget) return
    if (!docTipo) { toast.error('Selecciona el tipo de documento antes de cargar el archivo.'); return }
    if (file.type !== 'application/pdf') { toast.error('Solo se aceptan archivos PDF.'); return }
    if (file.size > 10 * 1024 * 1024) { toast.error('El archivo supera el tamaño máximo de 10 MB.'); return }

    // Se sube de inmediato al seleccionar el archivo — no depende del botón
    // "Guardar" de la promesa, que solo actualiza referencia/observacion/estado.
    setDocUploading(true)
    const fd = new FormData()
    fd.append('file', file)
    uploadPromesaDocumento(fd, viewTarget.empresa, viewTarget.proyecto, viewTarget.numero, docTipo)
      .then(async (res) => {
        if (res.error) { toast.error(res.error); return }
        toast.success('Documento cargado.')
        await refreshDocumentos()
      })
      .finally(() => setDocUploading(false))
  }

  function handleDeleteDocumento() {
    if (!viewTarget || !docDeleteTarget || !docEliminarComentario.trim()) return
    startTransition(async () => {
      const res = await deletePromesaDocumento(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero, docDeleteTarget.secuencia, docEliminarComentario)
      if (res.error) { toast.error(res.error); return }
      toast.success('Documento eliminado.')
      if (previewDoc?.secuencia === docDeleteTarget.secuencia) { setPreviewDoc(null); setPreviewUrl('') }
      setDocDeleteTarget(null)
      setDocEliminarComentario('')
      await refreshDocumentos()
    })
  }

  async function handleViewDocumento(doc: PromesaDocumento) {
    if (!viewTarget) return
    const res = await getPromesaDocumentoUrl(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero, doc.secuencia)
    if (res.error || !res.url) { toast.error(res.error ?? 'No se pudo abrir el documento.'); return }
    window.open(res.url, '_blank', 'noopener,noreferrer')
  }

  async function handleSelectDocumento(doc: PromesaDocumento) {
    if (!viewTarget) return
    setPreviewDoc(doc)
    setPreviewUrl('')
    setPreviewLoading(true)
    const res = await getPromesaDocumentoUrl(viewTarget.empresa, viewTarget.proyecto, viewTarget.numero, doc.secuencia)
    setPreviewLoading(false)
    if (res.error || !res.url) { toast.error(res.error ?? 'No se pudo previsualizar el documento.'); return }
    setPreviewUrl(res.url)
  }

  function openCreate() {
    limpiarCampoInvalido()
    wizard.reiniciar()
    const empCod  = empresas[0]?.codigo ?? 0
    const firstPro = proyectos.find((p) => p.empresa === empCod)
    const proCod  = firstPro?.codigo ?? 0
    const faCod   = fases.find((fa) => fa.empresa === empCod && fa.proyecto === proCod)?.codigo ?? 0
    const firstMz = manzanas.find((m) => m.empresa === empCod && m.proyecto === proCod && m.fase === faCod)
    const mzCod   = firstMz?.codigo ?? ''
    const firstLote = lotes.find((l) => l.empresa === empCod && l.proyecto === proCod && l.fase === faCod && l.manzana === mzCod && l.promesa === 0)
    const firstVen  = vendedores.find((ven) => ven.empresa === empCod && ven.proyecto === proCod)

    setForm({
      ...EMPTY_FORM,
      empresa:      empCod,
      proyecto:     proCod,
      fase:         faCod,
      manzana:      mzCod,
      lote:         firstLote?.codigo  ?? '',
      moneda:       firstLote?.moneda  ?? '',
      valor_lote:   firstLote?.valor   ?? 0,
      vendedor:     firstVen?.codigo   ?? 0,
      forma_mora:   firstPro?.forma_mora   ?? 0,
      interes_mora: firstPro?.interes_mora ?? 0,
      fijo_mora:    firstPro?.fijo_mora    ?? 0,
      dias_gracia:  firstPro?.dias_gracia  ?? 0,
      dias_afectos:  firstPro?.dias_afectos ?? 0,
    })
    setTipoCalculo((firstPro?.fijo_mora ?? 0) > 0 ? 1 : 0)
    setViewTarget(null)
    setIsEditing(true)
    setDialogOpen(true)
  }

  function startEdit() {
    limpiarCampoInvalido()
    setActiveTab('general')
    if (!viewTarget) return
    setForm({
      empresa:              viewTarget.empresa,
      proyecto:             viewTarget.proyecto,
      numero:               viewTarget.numero,
      referencia:           viewTarget.referencia ?? '',
      fecha:                viewTarget.fecha,
      cliente:              viewTarget.cliente,
      vendedor:             viewTarget.vendedor,
      fase:                 viewTarget.fase,
      manzana:              viewTarget.manzana,
      lote:                 viewTarget.lote,
      moneda:               viewTarget.moneda,
      valor_lote:           viewTarget.valor_lote,
      subsidio:             viewTarget.subsidio,
      arras:                viewTarget.arras,
      monto_enganche:       viewTarget.monto_enganche,
      primer_enganche:      viewTarget.primer_enganche,
      plazo_enganche:       viewTarget.plazo_enganche,
      interes_anual:        viewTarget.interes_anual,
      forma_mora:           viewTarget.forma_mora,
      interes_mora:         viewTarget.interes_mora,
      fijo_mora:            viewTarget.fijo_mora,
      mora_enganche:        viewTarget.mora_enganche,
      dias_gracia:          viewTarget.dias_gracia,
      dias_afectos:          viewTarget.dias_afectos,
      forma_financiamiento: viewTarget.forma_financiamiento,
      fecha_financiamiento: viewTarget.fecha_financiamiento,
      monto_financiamiento: viewTarget.monto_financiamiento,
      plazo_financiamiento: viewTarget.plazo_financiamiento,
      fecha_cancelacion:    viewTarget.fecha_cancelacion,
      venta:                viewTarget.venta,
      observacion:          viewTarget.observacion ?? '',
      estado:               viewTarget.estado,
    })
    setTipoCalculo((viewTarget.fijo_mora ?? 0) > 0 ? 1 : 0)
    setIsEditing(true)
  }

  function cancelEdit() {
    limpiarCampoInvalido()
    if (viewTarget) {
      setIsEditing(false)
      return
    }
    setDialogOpen(false)
    setIsEditing(false)
    setActiveTab('general')
    setDocTipo(0)
    if (hadConflict) { setHadConflict(false); router.refresh() }
  }

  // -- Save / Delete --------------------------------------------------------

  function handleSave() {
    if (viewTarget) {
      const noChanges =
        form.referencia  === (viewTarget.referencia  ?? '') &&
        form.observacion === (viewTarget.observacion ?? '') &&
        form.estado      === viewTarget.estado
      if (noChanges) { setIsEditing(false); return }
    }

    if (!viewTarget) {
      // -- Validaciones de negocio (solo al crear) ---------------------------
      if (!form.cliente) {
        rechazar('cliente', 'El cliente es obligatorio.')
        return
      }
      if (!form.fase) {
        rechazar('fase', 'La fase es requerida.')
        return
      }
      if (!form.manzana) {
        rechazar('manzana', 'La manzana es requerida.')
        return
      }
      if (!form.lote) {
        rechazar('lote', 'El lote es requerido.')
        return
      }
      if (form.subsidio < 0) {
        rechazar('subsidio', 'El subsidio debe ser mayor o igual a cero.')
        return
      }
      if (form.subsidio > (form.valor_lote || 0)) {
        rechazar('subsidio', 'El subsidio no puede ser mayor al Valor Original del lote.')
        return
      }
      if (form.arras < 0) {
        rechazar('arras', 'Las arras deben ser mayor o igual a cero.')
        return
      }
      if (form.arras > (form.valor_lote || 0)) {
        rechazar('arras', 'Las arras no pueden ser mayor al Valor Original del lote.')
        return
      }

      const disponibleEnganche = (form.valor_lote || 0) - (form.subsidio || 0)

      if (form.monto_enganche < 0) {
        rechazar('monto_enganche', 'El monto de enganche debe ser mayor o igual a cero.')
        return
      }
      if (form.monto_enganche > disponibleEnganche) {
        rechazar('monto_enganche', 'El monto de enganche no puede ser mayor a Valor Original menos Subsidio.')
        return
      }
      if ((form.monto_enganche || 0) + montoFinancCalc <= 0) {
        rechazar('monto_enganche', 'El monto de enganche o el monto de financiamiento debe ser mayor a cero.')
        return
      }
      if (form.monto_enganche > 0 && form.plazo_enganche <= 0) {
        rechazar('plazo_enganche', 'El plazo de enganche debe ser mayor a cero cuando el monto de enganche es mayor a cero.')
        return
      }
      if (form.interes_anual < 0) {
        rechazar('interes_anual', 'El interes anual debe ser mayor o igual a cero.')
        return
      }
      if (montoFinancCalc > 0 && !form.fecha_financiamiento) {
        rechazar('fecha_financiamiento', 'La fecha de 1era cuota es obligatoria cuando el monto de financiamiento es mayor a cero.')
        return
      }
      if (montoFinancCalc > 0 && form.plazo_financiamiento <= 0) {
        rechazar('plazo_financiamiento', 'El plazo de financiamiento debe ser mayor a cero cuando el monto de financiamiento es mayor a cero.')
        return
      }
    }

    startTransition(async () => {
      const otrosPayload: PromesaOtroPayload[] = otros.map((o) => ({
        tipo_otros: o.tipo_otros,
        monto: o.monto,
        hasta_monto: o.hasta_monto,
        mora: o.mora,
        apartir_de: o.apartir_de,
        aplicar_hasta: o.aplicar_hasta,
      }))
      if (viewTarget) {
        const res = await updatePromesa(
          viewTarget.empresa,
          viewTarget.proyecto,
          viewTarget.numero,
          { referencia: form.referencia, observacion: form.observacion, estado: form.estado },
          viewTarget.modifico_fecha,
        )
        if (res.error) {
          if (res.error.includes('modificado por otro usuario')) setHadConflict(true)
          toast.error(res.error)
          return
        }
        if (!res.row) { toast.error('No se pudo recargar el registro.'); return }
        toast.success('Promesa actualizada.')
        setViewTarget(res.row)
        setIsEditing(false)
        router.refresh()
      } else {
        const res = await createPromesa({
          ...form,
          plazo_enganche: form.monto_enganche > 0 ? form.plazo_enganche : 0,
          monto_financiamiento: montoFinancCalc,
          fecha_financiamiento: montoFinancCalc > 0 ? form.fecha_financiamiento : '1900-01-01',
        }, loteActivoForm?.modifico_fecha, otrosPayload)
        if (res.error) { toast.error(res.error); return }
        toast.success('Promesa creada.')
        setDialogOpen(false)
        router.refresh()
      }
    })
  }

  function handleDelete() {
    if (!deleteTarget || !eliminarComentario.trim()) return
    startTransition(async () => {
      const res = await deletePromesa(deleteTarget.empresa, deleteTarget.proyecto, deleteTarget.numero, eliminarComentario, deleteTarget.modifico_fecha)
      if (res.error) {
        toast.error(res.error)
        if (res.error.includes('ya fue eliminada') || res.error.includes('modificado por otro usuario')) {
          setDeleteTarget(null)
          setEliminarComentario('')
          setDialogOpen(false)
          router.refresh()
        }
        return
      }
      toast.success('Promesa eliminada.')
      setDeleteTarget(null)
      setEliminarComentario('')
      setDialogOpen(false)
      router.refresh()
    })
  }

  function handleAnular() {
    if (!anularTarget || !anularComentario.trim()) return
    startTransition(async () => {
      const res = await anularPromesa(anularTarget.empresa, anularTarget.proyecto, anularTarget.numero, anularComentario, anularTarget.modifico_fecha)
      if (res.error) { toast.error(res.error); return }
      toast.success('Promesa anulada.')
      setAnularTarget(null)
      setAnularComentario('')
      setDialogOpen(false)
      router.refresh()
    })
  }

  // -- Export CSV -----------------------------------------------------------

  function exportCsv() {
    const keys = ['numero', ...colPrefs.filter((p) => p.visible && !NEVER_EXPORT.has(p.key)).map((p) => p.key)]
    const headers = keys.map((k) => COL_LABELS[k] ?? k)
    const rows = filtered.map((r) =>
      keys.map((k) => {
        if (k === 'empresa')  return nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? r.empresa)
        if (k === 'proyecto') return nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? r.proyecto)
        if (k === 'fecha')    return fmtDate(r.fecha)
        if (k === 'fase')     return nombreDeLista(r.fase_nombre, faseMap.get(`${r.empresa}-${r.proyecto}-${r.fase}`) ?? r.fase)
        if (k === 'cliente')  return nombreDeLista(r.cliente_nombre, clienteMap.get(`${r.empresa}-${r.proyecto}-${r.cliente}`) ?? r.cliente)
        if (k === 'vendedor') return nombreDeLista(r.vendedor_nombre, vendedorMap.get(`${r.empresa}-${r.proyecto}-${r.vendedor}`) ?? r.vendedor)
        return (r as Record<string, unknown>)[k] ?? ''
      })
    )
    const csv = [headers, ...rows].map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `promesas-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  // -- Column manager helpers -----------------------------------------------

  function toggleCol(key: string) {
    setColPrefs((prev) => prev.map((p) => p.key === key ? { ...p, visible: !p.visible } : p))
  }
  function moveCol(key: string, dir: -1 | 1) {
    setColPrefs((prev) => {
      const idx = prev.findIndex((p) => p.key === key)
      if (idx < 0) return prev
      const next = [...prev]
      const swap = idx + dir
      if (swap < 0 || swap >= next.length) return prev
      ;[next[idx], next[swap]] = [next[swap], next[idx]]
      return next
    })
  }
  function resetCols() { setColPrefs(DEFAULT_PREFS) }

  // -- Icon badge for modal header ------------------------------------------
  const iconBadgeBg = isEditing && viewTarget ? 'bg-amber-100'   : 'bg-zinc-100'
  const iconColor   = isEditing && viewTarget ? 'text-amber-600' : 'text-zinc-600'
  const modalIcon   = isEditing && !viewTarget
    ? <Plus        className={`h-4 w-4 ${iconColor}`} />
    : isEditing
    ? <Pencil      className={`h-4 w-4 ${iconColor}`} />
    : <FileSignature className={`h-4 w-4 ${iconColor}`} />

  // â”€â”€â”€ Render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

  function pasoGeneral() {
    return (
    <>

              {/* View mode */}
              {!isEditing && viewTarget ? (
                <div className="flex gap-6 items-start">
                  <div className="flex-1 grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                    <div className="col-span-2"><ViewField label="Empresa"  value={nombreLeido(viewTarget.empresa_nombre, empresaMap.get(viewTarget.empresa)   ?? '')} /></div>
                    <div className="col-span-2"><ViewField label="Proyecto" value={nombreLeido(viewTarget.proyecto_nombre, proyectoMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}`) ?? '')} /></div>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <ViewField label="Numero" value={String(viewTarget.numero)} />
                    </div>
                  </SegmentCard>
                  <SegmentCard label="GENERAL">
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <ViewField label="Referencia" value={viewTarget.referencia} />
                      <div />
                      <ViewField label="Fecha"      value={fmtDate(viewTarget.fecha)} />
                    </div>
                    <div className="col-span-2"><ViewField label="Cliente"  value={nombreLeido(viewTarget.cliente_nombre, clienteMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.cliente}`)  ?? '')} /></div>
                    <div className="col-span-2"><ViewField label="Vendedor" value={nombreLeido(viewTarget.vendedor_nombre, vendedorMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.vendedor}`) ?? '')} /></div>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <div className="flex items-center gap-2 py-1">
                        <Checkbox checked={viewTarget.venta === 1} disabled />
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Es Venta</span>
                      </div>
                    </div>
                  </SegmentCard>
                  <SegmentCard label="LOTE">
                    <div className="col-span-2 grid grid-cols-4 gap-2">
                      <div className="col-span-2"><ViewField label="Fase"    value={nombreLeido(viewTarget.fase_nombre, faseMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.fase}`) ?? '')} /></div>
                      <ViewField label="Manzana" value={viewTarget.manzana} />
                      <ViewField label="Lote"    value={viewTarget.lote} />
                    </div>
                    <ViewField label="Extension"       value={loteActivoVista ? `${loteActivoVista.extension} ${medidaVista}`.trim() : ''} />
                    <ViewField label="Precio Venta" value={viewTarget.moneda ? `${viewTarget.moneda} ${fmtNum(viewTarget.valor_lote)}` : ''} />
                    <ViewField label="Arras" value={viewTarget.moneda ? `${viewTarget.moneda} ${fmtNum(viewTarget.arras)}` : ''} />
                    <ViewField label="Subsidio" value={viewTarget.moneda ? `${viewTarget.moneda} ${fmtNum(viewTarget.subsidio)}` : ''} />
                  </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="ENGANCHE">
                      <div className="col-span-2 grid grid-cols-2 gap-2">
                        <ViewField label="Monto"  value={viewTarget.monto_enganche  ? `${viewTarget.moneda} ${fmtNum(viewTarget.monto_enganche)}`  : ''} />
                        <ViewField label="Plazo"  value={viewTarget.plazo_enganche  ? String(viewTarget.plazo_enganche)  : ''} />
                      </div>
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <ViewField label="1er Pago"    value={viewTarget.primer_enganche ? `${viewTarget.moneda} ${fmtNum(viewTarget.primer_enganche)}` : ''} />
                        <ViewField label="Cuotas"      value={engancheCalcVista.cuotas      ? String(engancheCalcVista.cuotas)     : ''} />
                        <ViewField label="Monto Cuota" value={engancheCalcVista.montoCuota  ? fmtNum(engancheCalcVista.montoCuota)  : ''} />
                        <ViewField label="Ultima Cuota" value={engancheCalcVista.ultimaCuota ? fmtNum(engancheCalcVista.ultimaCuota) : ''} />
                      </div>
                      <div className="col-span-2 flex items-center gap-2 py-1">
                        <Checkbox checked={viewTarget.mora_enganche === 1} disabled />
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora</span>
                      </div>
                    </SegmentCard>
                    <SegmentCard label="FINANCIAMIENTO">
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <div className="col-span-2">
                          <ViewField label="Forma Calculo" value={FORMAS_CALCULO[viewTarget.forma_financiamiento] ?? `#${viewTarget.forma_financiamiento}`} />
                        </div>
                        <ViewField label="Interes Anual (%)"    value={viewTarget.interes_anual    ? fmtNum(viewTarget.interes_anual)              : ''} />
                        <ViewField label="1era Cuota" value={fmtDate(viewTarget.fecha_financiamiento)} />
                      </div>
                      <div className="col-span-2 grid grid-cols-2 gap-2">
                        <ViewField label="Monto Financiamiento" value={viewTarget.monto_financiamiento ? `${viewTarget.moneda} ${fmtNum(viewTarget.monto_financiamiento)}` : ''} />
                        <ViewField label="Plazo"                value={viewTarget.plazo_financiamiento ? String(viewTarget.plazo_financiamiento) : ''} />
                      </div>
                      <div className="col-span-2 grid grid-cols-3 gap-2">
                        <ViewField label="Cuotas"       value={financiamientoCalcVista.cuotas      ? String(financiamientoCalcVista.cuotas)     : ''} />
                        <ViewField label="Monto Cuota"  value={financiamientoCalcVista.montoCuota  ? fmtNum(financiamientoCalcVista.montoCuota)  : ''} />
                        <ViewField label="Ultima Cuota" value={financiamientoCalcVista.ultimaCuota ? fmtNum(financiamientoCalcVista.ultimaCuota) : ''} />
                      </div>
                    </SegmentCard>
                    <SegmentCard label="MORA">
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <ViewField label="Forma Calculo" value={viewTarget.forma_mora === 1 ? 'Diario' : 'Mensual'} />
                      </div>
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <ViewField label="Tipo Calculo"  value={tipoCalculo === 1 ? 'Valor Fijo' : 'Tasa'} />
                        {tipoCalculo === 0
                          ? <ViewField label="Tasa (%)" value={viewTarget.interes_mora ? fmtNum(viewTarget.interes_mora) : ''} />
                          : <ViewField label="Monto"    value={viewTarget.fijo_mora    ? fmtNum(viewTarget.fijo_mora)    : ''} />
                        }
                        <ViewField label="Dias Gracia"  value={viewTarget.dias_gracia ? String(viewTarget.dias_gracia) : ''} />
                        <ViewField label="Dias Afectos" value={viewTarget.dias_afectos === 1 ? 'Un Mes' : 'Todos Los Dias'} />
                      </div>
                    </SegmentCard>
                    <SegmentCard label="OTROS">
                      <div className="col-span-2 grid gap-1.5">
                        <span className="font-semibold tracking-wider leading-none text-muted-foreground" style={{ fontSize: 'var(--ui-viewfield-label)' }}>Observacion</span>
                        <div className="min-h-[2.5rem] flex items-start rounded-none bg-transparent border-0 border-b border-primary/50 px-3 py-2">
                          <span className="font-medium text-foreground whitespace-pre-wrap" style={{ fontSize: 'var(--ui-viewfield-value)' }}>{viewTarget.observacion || ''}</span>
                        </div>
                      </div>
                    </SegmentCard>
                  </div>
                </div>

              /* Edit mode */
              ) : isEditing && viewTarget ? (
                <div className="flex gap-6 items-start">
                  <div className="flex-1 grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                    <div className="col-span-2 grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Empresa</Label>
                      <Select value={String(form.empresa)} disabled>
                        <SelectTrigger variant="l-border" className="w-full">
                          <SelectValue>
                            {(v: string) => v && v !== '0' ? (empresaMap.get(Number(v)) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {empresas.map((e) => <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Proyecto</Label>
                      <Select value={String(form.proyecto)} disabled>
                        <SelectTrigger variant="l-border" className="w-full">
                          <SelectValue>
                            {(v: string) => v && v !== '0' ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {proyectos.filter((p) => p.empresa === form.empresa).map((p) => <SelectItem key={p.codigo} value={String(p.codigo)}>{p.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <LockedField label="Numero" value={String(viewTarget.numero)} />
                    </div>
                  </SegmentCard>
                  <SegmentCard label="GENERAL">
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <div className="grid gap-1">
                        <Label htmlFor="referencia-edit" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Referencia</Label>
                        <Input variant="l-border" id="referencia-edit" value={form.referencia} onChange={(e) => f('referencia', e.target.value)} placeholder="No. de contrato o referencia" />
                      </div>
                      <div />
                      <LockedField label="Fecha" value={fmtDate(viewTarget.fecha)} />
                    </div>
                    <div className="col-span-2"><LockedField label="Cliente" value={nombreLeido(viewTarget.cliente_nombre, clienteMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.cliente}`) ?? '')} /></div>
                    <div className="col-span-2"><LockedField label="Vendedor" value={nombreLeido(viewTarget.vendedor_nombre, vendedorMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.vendedor}`) ?? '')} /></div>
                    <div className="col-span-2 flex items-center gap-2 pt-1">
                      <Checkbox id="es-venta-edit" checked={viewTarget.venta === 1} disabled />
                      <Label htmlFor="es-venta-edit" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Es Venta</Label>
                    </div>
                  </SegmentCard>
                  <SegmentCard label="LOTE">
                    <div className="col-span-2 grid grid-cols-4 gap-2">
                      <div className="col-span-2"><LockedField label="Fase" value={nombreLeido(viewTarget.fase_nombre, faseMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.fase}`) ?? '')} /></div>
                      <LockedField label="Manzana" value={viewTarget.manzana} />
                      <LockedField label="Lote" value={viewTarget.lote} />
                    </div>
                    <LockedField label="Extension" value={loteActivoVista ? `${loteActivoVista.extension} ${medidaVista}`.trim() : ''} />
                    <LockedField label="Precio Venta" value={viewTarget.moneda ? `${viewTarget.moneda} ${fmtNum(viewTarget.valor_lote)}` : ''} />
                    <LockedField label="Arras" value={viewTarget.moneda ? `${viewTarget.moneda} ${fmtNum(viewTarget.arras)}` : ''} />
                    <LockedField label="Subsidio" value={viewTarget.moneda ? `${viewTarget.moneda} ${fmtNum(viewTarget.subsidio)}` : ''} />
                  </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="ENGANCHE">
                      <div className="col-span-2 grid grid-cols-2 gap-2">
                        <LockedField label="Monto" value={viewTarget.monto_enganche ? `${viewTarget.moneda} ${fmtNum(viewTarget.monto_enganche)}` : ''} />
                        <LockedField label="Plazo" value={viewTarget.plazo_enganche ? String(viewTarget.plazo_enganche) : ''} />
                      </div>
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <LockedField label="1er Pago" value={viewTarget.primer_enganche ? `${viewTarget.moneda} ${fmtNum(viewTarget.primer_enganche)}` : ''} />
                        <LockedField label="Cuotas" value={engancheCalcVista.cuotas ? String(engancheCalcVista.cuotas) : ''} />
                        <LockedField label="Monto Cuota" value={engancheCalcVista.montoCuota ? fmtNum(engancheCalcVista.montoCuota) : ''} />
                        <LockedField label="Ultima Cuota" value={engancheCalcVista.ultimaCuota ? fmtNum(engancheCalcVista.ultimaCuota) : ''} />
                      </div>
                      <div className="col-span-2 flex items-center gap-2 py-1">
                        <Checkbox id="mora-enganche-view" checked={viewTarget.mora_enganche === 1} disabled />
                        <Label htmlFor="mora-enganche-view" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Mora</Label>
                      </div>
                    </SegmentCard>
                    <SegmentCard label="FINANCIAMIENTO">
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <div className="col-span-2">
                          <LockedField label="Forma Calculo" value={FORMAS_CALCULO[viewTarget.forma_financiamiento] ?? `#${viewTarget.forma_financiamiento}`} />
                        </div>
                        <LockedField label="Interes Anual (%)" value={viewTarget.interes_anual ? fmtNum(viewTarget.interes_anual) : ''} />
                        <LockedField label="1era Cuota" value={fmtDate(viewTarget.fecha_financiamiento)} />
                      </div>
                      <div className="col-span-2 grid grid-cols-2 gap-2">
                        <LockedField label="Monto Financiamiento" value={viewTarget.monto_financiamiento ? `${viewTarget.moneda} ${fmtNum(viewTarget.monto_financiamiento)}` : ''} />
                        <LockedField label="Plazo" value={viewTarget.plazo_financiamiento ? String(viewTarget.plazo_financiamiento) : ''} />
                      </div>
                      <div className="col-span-2 grid grid-cols-3 gap-2">
                        <LockedField label="Cuotas" value={financiamientoCalcVista.cuotas ? String(financiamientoCalcVista.cuotas) : ''} />
                        <LockedField label="Monto Cuota" value={financiamientoCalcVista.montoCuota ? fmtNum(financiamientoCalcVista.montoCuota) : ''} />
                        <LockedField label="Ultima Cuota" value={financiamientoCalcVista.ultimaCuota ? fmtNum(financiamientoCalcVista.ultimaCuota) : ''} />
                      </div>
                    </SegmentCard>
                    <SegmentCard label="MORA">
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <LockedField label="Forma Calculo" value={viewTarget.forma_mora === 1 ? 'Diario' : 'Mensual'} />
                      </div>
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <LockedField label="Tipo Calculo" value={tipoCalculo === 1 ? 'Valor Fijo' : 'Tasa'} />
                        {tipoCalculo === 0
                          ? <LockedField label="Tasa (%)" value={viewTarget.interes_mora ? fmtNum(viewTarget.interes_mora) : ''} />
                          : <LockedField label="Monto" value={viewTarget.fijo_mora ? fmtNum(viewTarget.fijo_mora) : ''} />
                        }
                        <LockedField label="Dias Gracia" value={viewTarget.dias_gracia ? String(viewTarget.dias_gracia) : ''} />
                        <LockedField label="Dias Afectos" value={viewTarget.dias_afectos === 1 ? 'Un Mes' : 'Todos Los Dias'} />
                      </div>
                    </SegmentCard>
                    <SegmentCard label="OTROS">
                      <div className="col-span-2 grid gap-1">
                        <Label htmlFor="observacion-edit" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Observacion</Label>
                        <textarea
                          id="observacion-edit"
                          value={form.observacion ?? ''}
                          onChange={(e) => f('observacion', e.target.value)}
                          placeholder="Observaciones"
                          rows={2}
                          style={{ fontSize: 'var(--ui-input)' }}
                          className="flex min-h-[80px] w-full rounded-lg border border-input bg-transparent px-3 py-2 outline-none placeholder:text-muted-foreground focus-visible:border-ring disabled:cursor-not-allowed resize-none"
                        />
                      </div>
                    </SegmentCard>
                  </div>
                </div>

              /* Create mode */
              ) : (
                <div className="flex gap-6 items-start">
                  <div className="flex-1 grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                  <div className="col-span-2 grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Empresa</Label>
                    <Select value={String(form.empresa)} onValueChange={(v) => f('empresa', Number(v))}>
                      <SelectTrigger variant="l-border" className="w-full">
                        <SelectValue placeholder="Selecciona empresa">
                          {(v: string) => v && v !== '0' ? (empresaMap.get(Number(v)) ?? v) : null}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {empresas.map((e) => <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2 grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Proyecto</Label>
                    <Select value={String(form.proyecto)} onValueChange={(v) => f('proyecto', Number(v))}>
                      <SelectTrigger variant="l-border" className="w-full">
                        <SelectValue placeholder="Selecciona proyecto">
                          {(v: string) => v && v !== '0' ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {proyectosFiltrados.map((p) => <SelectItem key={p.codigo} value={String(p.codigo)}>{p.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Numero</Label>
                      <Input variant="l-border"
                        type="number"
                        min={1}
                        step={1}
                        value={form.numero === 0 ? '' : form.numero}
                        onChange={(e) => setForm((prev) => ({ ...prev, numero: Number(e.target.value) || 0 }))}
                        placeholder={proyectoActivo?.promesa_correlativo === 1 ? 'Asignado automáticamente' : 'Ej: 1001'}
                        disabled={proyectoActivo?.promesa_correlativo === 1}
                      />
                      {proyectoActivo?.promesa_correlativo === 1 && (
                        <p className="text-[11px] text-muted-foreground">El sistema asigna el número automáticamente.</p>
                      )}
                    </div>
                  </div>
                  </SegmentCard>
                  <SegmentCard label="GENERAL">
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Referencia</Label>
                      <Input variant="l-border"
                        value={form.referencia}
                        onChange={(e) => f('referencia', e.target.value)}
                        placeholder="No. de contrato o referencia"
                      />
                    </div>
                    <div />
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Fecha</Label>
                      <Input variant="l-border"
                        type="date"
                        value={form.fecha}
                        onChange={(e) => setForm((prev) => ({ ...prev, fecha: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="col-span-2 grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Cliente <RequiredMark /></Label>
                    <ClienteCombobox
                      clientes={clientesFiltrados}
                      value={form.cliente}
                      onChange={(v) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, cliente: v })) }}
                      id="cliente"
                      invalid={campoInvalido?.id === 'cliente'}
                      placeholder="Selecciona cliente..."
                    />
                    <MensajeCampo id="cliente" campo={campoInvalido} />
                  </div>
                  <div className="col-span-2 grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Vendedor</Label>
                    <Select value={String(form.vendedor)} onValueChange={(v) => setForm((prev) => ({ ...prev, vendedor: Number(v) }))}>
                      <SelectTrigger variant="l-border" className="w-full">
                        <SelectValue placeholder="Selecciona vendedor">
                          {(v: string) => v && v !== '0' ? (vendedorMap.get(`${form.empresa}-${form.proyecto}-${Number(v)}`) ?? v) : null}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {vendedoresFiltrados.map((ven) => <SelectItem key={ven.codigo} value={String(ven.codigo)}>{ven.nombre}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2 flex items-center gap-2 pt-1">
                    <Checkbox
                      id="es-venta"
                      checked={form.venta === 1}
                      onCheckedChange={(checked) => setForm((prev) => ({ ...prev, venta: checked === true ? 1 : 0 }))}
                    />
                    <Label htmlFor="es-venta" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Es Venta</Label>
                  </div>
                  </SegmentCard>
                  <SegmentCard label="LOTE">
                  <div className="col-span-2 grid grid-cols-4 gap-2">
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="fase" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Fase <RequiredMark /></Label>
                      <Select value={String(form.fase)} onValueChange={(v) => f('fase', Number(v))}>
                        <SelectTrigger variant="l-border" id="fase" aria-invalid={campoInvalido?.id === 'fase' || undefined} className="w-full">
                          <SelectValue placeholder="Selecciona fase">
                            {(v: string) => v && v !== '0' ? (faseMap.get(`${form.empresa}-${form.proyecto}-${Number(v)}`) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {fasesFiltradas.map((fa) => <SelectItem key={fa.codigo} value={String(fa.codigo)}>{fa.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="fase" campo={campoInvalido} />
                    </div>
                    <div className="grid gap-1"> {/* Manzana â€” 1/4 */}
                      <Label htmlFor="manzana" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Manzana <RequiredMark /></Label>
                      <Select value={form.manzana} onValueChange={(v) => f('manzana', v)}>
                        <SelectTrigger variant="l-border" id="manzana" aria-invalid={campoInvalido?.id === 'manzana' || undefined} className="w-full">
                          <SelectValue placeholder="Selecciona manzana">
                            {(v: string) => v || null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {manzanasFiltradas.map((m) => <SelectItem key={m.codigo} value={m.codigo}>{m.codigo}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="manzana" campo={campoInvalido} />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="lote" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Lote <RequiredMark /></Label>
                      <Select value={form.lote} onValueChange={(v) => f('lote', v)}>
                        <SelectTrigger variant="l-border" id="lote" aria-invalid={campoInvalido?.id === 'lote' || undefined} className="w-full">
                          <SelectValue placeholder="Selecciona lote">
                            {(v: string) => v || null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {lotesFiltrados.map((l) => <SelectItem key={l.codigo} value={l.codigo}>{l.codigo}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="lote" campo={campoInvalido} />
                    </div>
                  </div>
                  <LockedField label="Extension"       value={loteActivoForm ? `${loteActivoForm.extension} ${medidaForm}`.trim() : ''} />
                  <LockedField label="Precio Venta" value={form.moneda ? `${form.moneda} ${fmtNum(form.valor_lote)}` : ''} />
                  <div className="grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Arras</Label>
                    <Input variant="l-border"
                      id="arras"
                      aria-invalid={campoInvalido?.id === 'arras' || undefined}
                      type="number" min={0} step={0.01}
                      value={form.arras || ''}
                      onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, arras: Number(e.target.value) || 0 })) }}
                      placeholder="0.00"
                    />
                    <MensajeCampo id="arras" campo={campoInvalido} />
                  </div>
                  <div className="grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Subsidio</Label>
                    <Input variant="l-border"
                      id="subsidio"
                      aria-invalid={campoInvalido?.id === 'subsidio' || undefined}
                      type="number" min={0} step={0.01}
                      value={form.subsidio || ''}
                      onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, subsidio: Number(e.target.value) || 0 })) }}
                      placeholder="0.00"
                    />
                    <MensajeCampo id="subsidio" campo={campoInvalido} />
                  </div>
                  </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="ENGANCHE">
                    <div className="col-span-2 grid grid-cols-2 gap-2">
                      <div className="grid gap-1">
                        <Label htmlFor="monto_enganche" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Monto</Label>
                        <Input variant="l-border"
                          id="monto_enganche"
                          aria-invalid={campoInvalido?.id === 'monto_enganche' || undefined}
                          type="number" min={0} step={0.01}
                          value={form.monto_enganche || ''}
                          onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, monto_enganche: Number(e.target.value) || 0 })) }}
                          placeholder="0.00"
                        />
                        <MensajeCampo id="monto_enganche" campo={campoInvalido} />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="plazo_enganche" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Plazo {form.monto_enganche > 0 && <RequiredMark />}</Label>
                        <Input variant="l-border"
                          id="plazo_enganche"
                          aria-invalid={campoInvalido?.id === 'plazo_enganche' || undefined}
                          type="number" min={0} step={1}
                          value={form.plazo_enganche || ''}
                          onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, plazo_enganche: Number(e.target.value) || 0 })) }}
                          placeholder="0"
                        />
                        <MensajeCampo id="plazo_enganche" campo={campoInvalido} />
                      </div>
                    </div>
                    <div className="col-span-2 grid grid-cols-4 gap-2">
                      <div className="grid gap-1">
                        <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>1er Pago</Label>
                        <Input variant="l-border"
                          type="number" min={0} step={0.01}
                          value={form.primer_enganche || ''}
                          onChange={(e) => setForm((prev) => ({ ...prev, primer_enganche: Number(e.target.value) || 0 }))}
                          placeholder="0.00"
                        />
                      </div>
                      <LockedField label="Cuotas"      value={engancheCalcForm.cuotas      ? String(engancheCalcForm.cuotas)     : ''} />
                      <LockedField label="Monto Cuota" value={engancheCalcForm.montoCuota  ? fmtNum(engancheCalcForm.montoCuota)  : ''} />
                      <LockedField label="Ultima Cuota" value={engancheCalcForm.ultimaCuota ? fmtNum(engancheCalcForm.ultimaCuota) : ''} />
                    </div>
                    <div className="col-span-2 flex items-center gap-2">
                      <Checkbox
                        id="mora-enganche"
                        checked={form.mora_enganche === 1}
                        onCheckedChange={(checked) => setForm((prev) => ({ ...prev, mora_enganche: checked === true ? 1 : 0 }))}
                      />
                      <Label htmlFor="mora-enganche" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Mora</Label>
                    </div>
                    </SegmentCard>
                    <SegmentCard label="FINANCIAMIENTO">
                    <div className="col-span-2 grid grid-cols-4 gap-2">
                      <div className="col-span-2 grid gap-1">
                        <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Forma Calculo</Label>
                        <Select value={String(form.forma_financiamiento)} onValueChange={(v) => setForm((prev) => ({ ...prev, forma_financiamiento: Number(v) }))}>
                          <SelectTrigger variant="l-border" className="w-full">
                            <SelectValue placeholder="Selecciona forma de calculo">
                              {(v: string) => v ? (FORMAS_CALCULO[Number(v)] ?? v) : null}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(FORMAS_CALCULO).map(([k, label]) => (
                              <SelectItem key={k} value={k}>{label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-1">
                        <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Interes Anual (%)</Label>
                        <Input variant="l-border"
                          id="interes_anual"
                          aria-invalid={campoInvalido?.id === 'interes_anual' || undefined}
                          type="number" min={0} step={0.01}
                          value={form.interes_anual || ''}
                          onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, interes_anual: Number(e.target.value) || 0 })) }}
                          placeholder="0.00"
                        />
                        <MensajeCampo id="interes_anual" campo={campoInvalido} />
                      </div>
                      <div className="grid gap-1">
                        <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>1era Cuota</Label>
                        <Input variant="l-border"
                          id="fecha_financiamiento"
                          aria-invalid={campoInvalido?.id === 'fecha_financiamiento' || undefined}
                          type="date"
                          value={form.fecha_financiamiento ?? ''}
                          onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, fecha_financiamiento: e.target.value || null })) }}
                        />
                        <MensajeCampo id="fecha_financiamiento" campo={campoInvalido} />
                      </div>
                    </div>
                    <div className="col-span-2 grid grid-cols-2 gap-2">
                      <LockedField label="Monto Financiamiento" value={montoFinancCalc ? `${form.moneda} ${fmtNum(montoFinancCalc)}` : ''} />
                      <div className="grid gap-1">
                        <Label htmlFor="plazo_financiamiento" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Plazo {montoFinancCalc > 0 && <RequiredMark />}</Label>
                        <Input variant="l-border"
                          id="plazo_financiamiento"
                          aria-invalid={campoInvalido?.id === 'plazo_financiamiento' || undefined}
                          type="number" min={0} step={1}
                          value={form.plazo_financiamiento || ''}
                          onChange={(e) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, plazo_financiamiento: Number(e.target.value) || 0 })) }}
                          placeholder="0"
                        />
                        <MensajeCampo id="plazo_financiamiento" campo={campoInvalido} />
                      </div>
                    </div>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <LockedField label="Cuotas"       value={financiamientoCalcForm.cuotas      ? String(financiamientoCalcForm.cuotas)     : ''} />
                      <LockedField label="Monto Cuota"  value={financiamientoCalcForm.montoCuota  ? fmtNum(financiamientoCalcForm.montoCuota)  : ''} />
                      <LockedField label="Ultima Cuota" value={financiamientoCalcForm.ultimaCuota ? fmtNum(financiamientoCalcForm.ultimaCuota) : ''} />
                    </div>
                    </SegmentCard>
                    <SegmentCard label="MORA">
                    <div className="col-span-2 grid grid-cols-4 gap-2">
                      <div className="grid gap-1">
                        <Label className={`font-semibold tracking-wider whitespace-nowrap${!moraEditable ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Forma Calculo</Label>
                        <Select value={String(form.forma_mora)} onValueChange={(v) => setForm((prev) => ({ ...prev, forma_mora: Number(v) }))} disabled={!moraEditable}>
                          <SelectTrigger variant="l-border" className="w-full">
                            <SelectValue>{(v: string) => v === '1' ? 'Diario' : 'Mensual'}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Mensual</SelectItem>
                            <SelectItem value="1">Diario</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="col-span-2 grid grid-cols-4 gap-2 [&>*]:min-w-0">
                      <div className="grid gap-1">
                        <Label className={`font-semibold tracking-wider whitespace-nowrap${!moraEditable ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Tipo Calculo</Label>
                        <Select
                          value={String(tipoCalculo)}
                          onValueChange={(v) => {
                            const next = Number(v)
                            setTipoCalculo(next)
                            if (next === 0) setForm((prev) => ({ ...prev, fijo_mora: 0 }))
                            else setForm((prev) => ({ ...prev, interes_mora: 0 }))
                          }}
                          disabled={!moraEditable}
                        >
                          <SelectTrigger variant="l-border" className="w-full">
                            <SelectValue>{(v: string) => v === '1' ? 'Valor Fijo' : 'Tasa'}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Tasa</SelectItem>
                            <SelectItem value="1">Valor Fijo</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {tipoCalculo === 0 ? (
                        <div className="grid gap-1">
                          <Label className={`font-semibold tracking-wider whitespace-nowrap${!moraEditable ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Tasa (%)</Label>
                          <Input variant="l-border" type="number" step="0.01" value={form.interes_mora || ''} onChange={(e) => setForm((prev) => ({ ...prev, interes_mora: Number(e.target.value) || 0 }))} disabled={!moraEditable} placeholder="0.00" />
                        </div>
                      ) : (
                        <div className="grid gap-1">
                          <Label className={`font-semibold tracking-wider whitespace-nowrap${!moraEditable ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Monto</Label>
                          <Input variant="l-border" type="number" step="0.01" value={form.fijo_mora || ''} onChange={(e) => setForm((prev) => ({ ...prev, fijo_mora: Number(e.target.value) || 0 }))} disabled={!moraEditable} placeholder="0.00" />
                        </div>
                      )}
                      <div className="grid gap-1">
                        <Label className={`font-semibold tracking-wider whitespace-nowrap${!moraEditable ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Dias Gracia</Label>
                        <Input variant="l-border" type="number" value={form.dias_gracia || ''} onChange={(e) => setForm((prev) => ({ ...prev, dias_gracia: Number(e.target.value) || 0 }))} disabled={!moraEditable} placeholder="0" />
                      </div>
                      <div className="grid gap-1">
                        <Label className={`font-semibold tracking-wider whitespace-nowrap${!moraEditable ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Dias Afectos</Label>
                        <Select value={String(form.dias_afectos ?? 0)} onValueChange={(v) => setForm((prev) => ({ ...prev, dias_afectos: Number(v) }))} disabled={!moraEditable}>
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
                    </SegmentCard>
                    <SegmentCard label="OTROS">
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="observacion-create" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Observacion</Label>
                      <textarea
                        id="observacion-create"
                        value={form.observacion ?? ''}
                        onChange={(e) => f('observacion', e.target.value)}
                        placeholder="Observaciones"
                        rows={2}
                        style={{ fontSize: 'var(--ui-input)' }}
                        className="flex min-h-[80px] w-full rounded-lg border border-input bg-transparent px-3 py-2 outline-none placeholder:text-muted-foreground focus-visible:border-ring disabled:cursor-not-allowed resize-none"
                      />
                    </div>
                    </SegmentCard>
                  </div>
                </div>
              )}
            
    </>
    )
  }

  function pasoOtros() {
    return (
    <>
              <div className="flex flex-col gap-3">
                {esAlta && (
                  <SegmentCard label="TIPO INGRESO" icon={Tags} bodyClassName="block">
                    <div className="flex items-end gap-2">
                      <div className="flex-1 grid gap-1">
                        <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Tipo Ingreso</Label>
                        <Select value={otroSeleccion ? String(otroSeleccion) : ''} onValueChange={(v) => setOtroSeleccion(Number(v))}>
                          <SelectTrigger variant="l-border" className="w-full">
                            <SelectValue placeholder={tiposIngresoDisponibles.length === 0 ? 'Sin tipos disponibles' : 'Selecciona tipo de ingreso'}>
                              {(v: string) => v ? (tipoIngresoMap.get(`${form.empresa}-${form.proyecto}-${Number(v)}`)?.nombre ?? v) : null}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {tiposIngresoDisponibles.map((t) => (
                              <SelectItem key={t.codigo} value={String(t.codigo)}>{t.nombre}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <Button type="button" variant="ghost" size="sm" className={`shrink-0 ${CLASE_BOTON_MODAL}`} disabled={!otroSeleccion} onClick={handleAgregarOtro}>
                        <Plus className="mr-1.5 h-3.5 w-3.5" /> Agregar
                      </Button>
                    </div>
                  </SegmentCard>
                )}

                {otrosLoading ? (
                  <p className="text-sm text-muted-foreground py-6 text-center">Cargando otros ingresos...</p>
                ) : esAlta ? (
                  <SegmentCard label="OTROS INGRESOS" icon={Wallet} bodyClassName="block overflow-hidden p-0">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/30">
                            <TableHead className="w-64">Tipo Ingreso</TableHead>
                            <TableHead>Forma Pago</TableHead>
                            <TableHead className="text-right">Monto</TableHead>
                            <TableHead className="text-right">Hasta Monto</TableHead>
                            <TableHead className="text-center">Mora</TableHead>
                            <TableHead className="w-28">Partir</TableHead>
                            <TableHead className="w-28">Aplicar Hasta</TableHead>
                            {esAlta && <TableHead className="sticky right-0 z-20 w-10 bg-muted/30" />}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {otros.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={esAlta ? 8 : 7} className="py-8 text-center text-sm text-muted-foreground">
                                No hay otros ingresos asociados.
                              </TableCell>
                            </TableRow>
                          ) : otros.map((o, idx) => {
                            const tipo = tipoIngresoMap.get(`${o.empresa}-${o.proyecto}-${o.tipo_otros}`)
                            const editableFila = esAlta && tipo?.editable === 1
                            const esPorcentaje = (tipo?.forma_pago ?? 0) !== 1
                            return (
                              <TableRow key={o.tipo_otros}>
                                <TableCell>{tipo?.nombre ?? `#${o.tipo_otros}`}</TableCell>
                                <TableCell className="text-muted-foreground">
                                  {tipo ? (FORMA_CALCULO_OTROS[tipo.forma_pago] ?? `#${tipo.forma_pago}`) : ''}
                                </TableCell>
                                <TableCell className="text-right">
                                  {editableFila ? (
                                    <div className="flex items-center justify-end gap-1">
                                      <Input variant="l-border" type="number" step="0.01" value={o.monto}
                                        className="text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                        onChange={(e) => handleOtroChange(idx, 'monto', Number(e.target.value) || 0)} />
                                      {esPorcentaje && <span className="text-sm text-muted-foreground shrink-0">%</span>}
                                    </div>
                                  ) : `${fmtNum(o.monto)}${esPorcentaje ? ' %' : ''}`}
                                </TableCell>
                                <TableCell className="text-right">
                                  {editableFila ? (
                                    <Input variant="l-border" type="number" step="0.01" value={o.hasta_monto}
                                      className="text-right [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                      onChange={(e) => handleOtroChange(idx, 'hasta_monto', Number(e.target.value) || 0)} />
                                  ) : fmtNum(o.hasta_monto)}
                                </TableCell>
                                <TableCell className="text-center">
                                  {editableFila ? (
                                    <Checkbox checked={!!o.mora} onCheckedChange={(c) => handleOtroChange(idx, 'mora', c ? 1 : 0)} />
                                  ) : (o.mora ? 'Si' : 'No')}
                                </TableCell>
                                <TableCell>
                                  {esAlta ? (
                                    <Input variant="l-border" type="date" value={o.apartir_de} onChange={(e) => handleOtroChange(idx, 'apartir_de', e.target.value)} />
                                  ) : fmtDate(o.apartir_de)}
                                </TableCell>
                                <TableCell>
                                  {esAlta ? (
                                    <Input variant="l-border" type="date" value={o.aplicar_hasta === '1900-01-01' ? '' : o.aplicar_hasta} onChange={(e) => handleOtroChange(idx, 'aplicar_hasta', e.target.value || '1900-01-01')} />
                                  ) : (o.aplicar_hasta && o.aplicar_hasta !== '1900-01-01' ? fmtDate(o.aplicar_hasta) : '—')}
                                </TableCell>
                                {esAlta && (
                                  <TableCell className="sticky right-0 z-20 bg-card">
                                    <button
                                      type="button"
                                      aria-label="Quitar otro ingreso"
                                      onClick={() => handleQuitarOtro(idx)}
                                      className="flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </TableCell>
                                )}
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </div>
                    <p className="px-3 py-2 text-xs text-muted-foreground">
                      {otros.length} registro{otros.length !== 1 ? 's' : ''}
                    </p>
                  </SegmentCard>
                ) : (
                  <>
                    <div className="rounded-xl border border-border/60 bg-card shadow-sm overflow-x-auto outline-none">
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/30">
                            <TableHead className="w-64">Tipo Ingreso</TableHead>
                            <TableHead>Forma Pago</TableHead>
                            <TableHead className="text-right">Monto</TableHead>
                            <TableHead className="text-right">Hasta Monto</TableHead>
                            <TableHead className="text-center">Mora</TableHead>
                            <TableHead className="w-28">Partir</TableHead>
                            <TableHead className="w-28">Aplicar Hasta</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {otros.length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={7} className="py-8 text-center text-sm text-muted-foreground">
                                No hay otros ingresos asociados.
                              </TableCell>
                            </TableRow>
                          ) : otros.map((o) => {
                            const tipo = tipoIngresoMap.get(`${o.empresa}-${o.proyecto}-${o.tipo_otros}`)
                            const esPorcentaje = (tipo?.forma_pago ?? 0) !== 1
                            return (
                              <TableRow key={o.tipo_otros}>
                                <TableCell>{tipo?.nombre ?? `#${o.tipo_otros}`}</TableCell>
                                <TableCell className="text-muted-foreground">
                                  {tipo ? (FORMA_CALCULO_OTROS[tipo.forma_pago] ?? `#${tipo.forma_pago}`) : ''}
                                </TableCell>
                                <TableCell className="text-right">{`${fmtNum(o.monto)}${esPorcentaje ? ' %' : ''}`}</TableCell>
                                <TableCell className="text-right">{fmtNum(o.hasta_monto)}</TableCell>
                                <TableCell className="text-center">{o.mora ? 'Si' : 'No'}</TableCell>
                                <TableCell>{fmtDate(o.apartir_de)}</TableCell>
                                <TableCell>{o.aplicar_hasta && o.aplicar_hasta !== '1900-01-01' ? fmtDate(o.aplicar_hasta) : '—'}</TableCell>
                              </TableRow>
                            )
                          })}
                        </TableBody>
                      </Table>
                    </div>
                    <p className="px-1 text-xs text-muted-foreground">
                      {otros.length} registro{otros.length !== 1 ? 's' : ''}
                    </p>
                  </>
                )}
              </div>
            
    </>
    )
  }

  return (
    <div className={LIST_SHELL}>

      {/* Header */}
      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-zinc-100 p-2.5">
            <FileSignature className="h-5 w-5 text-zinc-600" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Promesas</h1>
        </div>
        {puedeAgregar && (
          <Button onClick={openCreate} className="gap-2 bg-zinc-600 hover:bg-zinc-700 text-white">
            <Plus className="h-4 w-4" />
            Nueva Promesa
          </Button>
        )}
      </div>

      {/* Toolbar */}
      <div className={`${LIST_BLOCK} flex items-center justify-between gap-3 flex-wrap`}>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input variant="l-border"
              placeholder="Buscar promesas..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={() => setColFilters({})} className="gap-1.5 text-muted-foreground">
              <X className="h-3.5 w-3.5" /> Limpiar filtros
            </Button>
          )}
        </div>
        <div className={`${LIST_BLOCK} flex items-center gap-2`}>
          <Button variant="outline" size="sm" onClick={exportCsv} className="gap-1.5">
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </Button>
          <ColumnManager prefs={colPrefs} onToggle={toggleCol} onMove={moveCol} onReset={resetCols} />
        </div>
      </div>

      <div className={`${LIST_BLOCK} flex flex-wrap items-center gap-2`}>
        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="h-8 rounded-md border border-input bg-background px-2 text-xs"
        >
          <option value="">Todos los estados</option>
          <option value="1">Vigente</option>
          <option value="2">Pagada</option>
          <option value="3">Anulada</option>
        </select>
        <Input variant="l-border" value={filtroNumero} onChange={(e) => setFiltroNumero(e.target.value)} placeholder="Numero" className="h-8 w-24 text-xs" />
        <Input variant="l-border" value={filtroReferencia} onChange={(e) => setFiltroReferencia(e.target.value)} placeholder="Referencia" className="h-8 w-36 text-xs" />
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

      {/* Tabla */}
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
              <TableHead className={`${LIST_HEAD_LEFT} w-20`}>
                <span className="text-xs font-medium text-muted-foreground">Numero</span>
              </TableHead>
              {colPrefs.filter((p) => p.visible).map((pref) => {
                const col = ALL_COLUMNS.find((c) => c.key === pref.key)!
                const filterValues =
                  pref.key === 'empresa'  ? uniqueEmpresaNames  :
                  pref.key === 'proyecto' ? uniqueProyectoNames :
                  pref.key === 'fecha'    ? uniqueFechaVals     :
                  pref.key === 'fase'     ? uniqueFaseNames     :
                  pref.key === 'manzana'  ? uniqueManzanaVals   :
                  pref.key === 'lote'     ? uniqueLoteVals      :
                  pref.key === 'cliente'  ? uniqueClienteNames  :
                  pref.key === 'vendedor' ? uniqueVendedorNames : null
                return (
                  <TableHead key={pref.key} className={`${LIST_HEAD} whitespace-nowrap`}>
                    {filterValues ? (
                      <ColumnFilter
                        label={col.label}
                        values={filterValues}
                        active={colFilters[pref.key] ?? new Set()}
                        onChange={(next) => setColFilter(pref.key, next)}
                      />
                    ) : <span className="text-xs font-medium text-muted-foreground">{col.label}</span>}
                  </TableHead>
                )
              })}
              <TableHead className={`${LIST_HEAD_RIGHT} w-12`} />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pagedRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colPrefs.filter((p) => p.visible).length + 2} className="py-16 text-center text-muted-foreground">
                  {search || hasActiveFilters
                    ? 'No se encontraron promesas con ese criterio.'
                    : 'Todavia no hay promesas. Haz clic en "Nueva Promesa" para comenzar.'}
                </TableCell>
              </TableRow>
            ) : (
              pagedRows.map((row, rowIdx) => {
                const globalIdx = page * PAGE_SIZE + rowIdx
                const isActive = cursorIdx === globalIdx
                return (
                  <TableRow
                    key={`${row.empresa}-${row.proyecto}-${row.numero}`}
                    className={`group cursor-pointer transition-colors ${isActive ? 'bg-zinc-50 dark:bg-zinc-950/30' : 'hover:bg-muted/40'}`}
                    onClick={() => setCursorIdx(globalIdx)}
                    onDoubleClick={() => openView(row)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-zinc-50 dark:bg-zinc-950/30 border-l-[3px] border-l-zinc-600 text-zinc-700 dark:text-zinc-400 font-semibold'
                        : 'bg-card text-muted-foreground group-hover:bg-muted/40'
                    }`}>
                      {row.numero}
                    </TableCell>
                    {colPrefs.filter((p) => p.visible).map((pref) => {
                      switch (pref.key) {
                        case 'empresa':
                          return <TableCell key="empresa"  className="whitespace-nowrap">{nombreDeLista(row.empresa_nombre, empresaMap.get(row.empresa) ?? row.empresa)}</TableCell>
                        case 'proyecto':
                          return <TableCell key="proyecto" className="whitespace-nowrap">{nombreDeLista(row.proyecto_nombre, proyectoMap.get(`${row.empresa}-${row.proyecto}`) ?? row.proyecto)}</TableCell>
                        case 'fecha':
                          return <TableCell key="fecha"    className="whitespace-nowrap tabular-nums">{fmtDate(row.fecha)}</TableCell>
                        case 'fase':
                          return <TableCell key="fase"     className="whitespace-nowrap">{nombreDeLista(row.fase_nombre, faseMap.get(`${row.empresa}-${row.proyecto}-${row.fase}`) ?? row.fase)}</TableCell>
                        case 'manzana':
                          return <TableCell key="manzana">{row.manzana}</TableCell>
                        case 'lote':
                          return <TableCell key="lote" className="font-mono text-xs">{row.lote}</TableCell>
                        case 'cliente':
                          return <TableCell key="cliente"  className="whitespace-nowrap">{nombreDeLista(row.cliente_nombre, clienteMap.get(`${row.empresa}-${row.proyecto}-${row.cliente}`) ?? row.cliente)}</TableCell>
                        case 'vendedor':
                          return <TableCell key="vendedor" className="whitespace-nowrap">{nombreDeLista(row.vendedor_nombre, vendedorMap.get(`${row.empresa}-${row.proyecto}-${row.vendedor}`) ?? row.vendedor)}</TableCell>
                        default: {
                          const cellVal = (row as Record<string, unknown>)[pref.key]
                          return <TableCell key={pref.key}>{cellVal != null ? String(cellVal) : '\u2014'}</TableCell>
                        }
                      }
                    })}
                    <TableCell className={`sticky right-0 z-10 transition-colors ${isActive ? 'bg-zinc-50 dark:bg-zinc-950/30' : 'bg-card group-hover:bg-muted/40'}`}>
                      <button
                        type="button"
                        onClick={() => openView(row)}
                        title={puedeModificar ? 'Ver / Editar' : 'Ver'}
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

      {/* Pagination */}
      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <p className="text-xs text-muted-foreground">
          {filtered.length > 0
            ? `${page * PAGE_SIZE + 1}\u2013${Math.min((page + 1) * PAGE_SIZE, filtered.length)} de ${filtered.length} promesa${filtered.length !== 1 ? 's' : ''}`
            : '0 promesas'}
        </p>
        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button type="button" aria-label="PÃ¡gina anterior" disabled={page === 0}
              onClick={() => { setPage((p) => p - 1); setCursorIdx(null) }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/60 text-muted-foreground transition-colors hover:bg-accent disabled:opacity-30 disabled:cursor-not-allowed">
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="text-xs text-muted-foreground tabular-nums px-1">{page + 1} / {totalPages}</span>
            <button type="button" aria-label="PÃ¡gina siguiente" disabled={page >= totalPages - 1}
              onClick={() => { setPage((p) => p + 1); setCursorIdx(null) }}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border/60 text-muted-foreground transition-colors hover:bg-accent disabled:opacity-30 disabled:cursor-not-allowed">
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Dialog crear / ver / editar */}
      <Dialog
        modal={false}
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && (deleteTarget !== null || docDeleteTarget !== null || auditTarget !== null || planPagoTarget !== null || anularTarget !== null)) return  // guard: no cerrar el modal Ver por un dialog anidado (Historial / Plan Pagos / Eliminar / Anular)
          setDialogOpen(open)
          if (!open) {
            setIsEditing(false)
            setDocTipo(0)
            if (hadConflict) { setHadConflict(false); router.refresh() }
          }
        }}
      >
        <DialogContent className={`flex flex-col w-[90vw] sm:max-w-[64rem] h-[700px] max-h-[90vh] overflow-hidden ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-zinc-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${iconBadgeBg}`}>{modalIcon}</div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Promesas
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {esAlta ? (
            <FormWizard
              steps={PASOS_ALTA}
              value={activeTab}
              onValueChange={setActiveTab}
              maxIndice={wizard.maxIndice}
              className="min-h-0 flex-1"
              navClassName={`-mx-4 -mt-4 border-b px-4 py-2 ${FRANJA_BLANCA}`}
              contenidoClassName="pt-3"
            >
              {activeTab === 'general' ? pasoGeneral() : pasoOtros()}
            </FormWizard>
          ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-0.5 flex flex-col flex-1 min-h-0">
            <div className={`-mx-4 -mt-4 shrink-0 border-b px-4 py-2 ${FRANJA_BLANCA}`}><TabsList variant="line" className="bg-transparent">
              <TabsTrigger value="general" className={CLASE_PESTANA_MODAL}>
                <FileSignature className="h-3.5 w-3.5" /> General
              </TabsTrigger>
              <TabsTrigger value="otros" className={CLASE_PESTANA_MODAL}>
                <Wallet className="h-3.5 w-3.5" /> Otros
              </TabsTrigger>
              {viewTarget && (
                <TabsTrigger value="documentos" className={CLASE_PESTANA_MODAL}>
                  <Paperclip className="h-3.5 w-3.5" /> Documentos
                </TabsTrigger>
              )}
            </TabsList></div>

            {/* Tab General */}
            <TabsContent value="general" className="mt-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
{pasoGeneral()}
</TabsContent>

            {/* Tab Otros */}
            <TabsContent value="otros" className="mt-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
{pasoOtros()}
</TabsContent>

            {/* Tab Documentos */}
            {viewTarget && (
              <TabsContent value="documentos" className="mt-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
                <div className="flex gap-4 items-stretch h-full">
                  <div className="flex-1 min-w-0 flex flex-col gap-3">
                    {isEditing && (
                      <div className="rounded-lg border border-border/60 bg-popover p-3">
                        <div className="flex items-end gap-2">
                          <div className="flex-1 grid gap-1">
                            <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Tipo Documento</Label>
                            <Select value={docTipo ? String(docTipo) : ''} onValueChange={(v) => setDocTipo(Number(v))}>
                              <SelectTrigger variant="l-border" className="w-full">
                                <SelectValue placeholder="Selecciona tipo">
                                  {(v: string) => v ? (tiposDocumentoFiltrados.find((t) => String(t.codigo) === v)?.descripcion ?? v) : null}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {tiposDocumentoFiltrados.map((t) => <SelectItem key={t.codigo} value={String(t.codigo)}>{t.descripcion}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </div>
                          <Button type="button" variant="outline" disabled={!docTipo || docUploading}
                            onClick={() => docInputRef.current?.click()} className="shrink-0">
                            <Upload className="mr-2 h-3.5 w-3.5 shrink-0" />
                            {docUploading ? 'Subiendo...' : 'Cargar PDF'}
                          </Button>
                          <input
                            ref={docInputRef}
                            type="file"
                            accept="application/pdf"
                            aria-label="Seleccionar documento PDF"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0]
                              if (f) handleDocFileSelect(f)
                              e.target.value = ''
                            }}
                          />
                        </div>
                        {!docTipo && (
                          <p className="mt-1 text-[11px] text-muted-foreground">Selecciona primero el tipo de documento.</p>
                        )}
                      </div>
                    )}

                    {docsLoading ? (
                      <p className="text-sm text-muted-foreground py-6 text-center">Cargando documentos...</p>
                    ) : documentos.length === 0 ? (
                      <p className="text-sm text-muted-foreground py-6 text-center">No hay documentos cargados.</p>
                    ) : (
                      <div className="rounded-lg border border-border/60 divide-y divide-border/60">
                        {documentos.map((doc) => (
                          <div
                            key={doc.secuencia}
                            onClick={() => handleSelectDocumento(doc)}
                            onDoubleClick={() => handleViewDocumento(doc)}
                            className={`flex items-center gap-3 px-3 py-2 cursor-pointer transition-colors ${
                              previewDoc?.secuencia === doc.secuencia ? 'bg-accent' : 'hover:bg-accent/50'
                            }`}
                            title="Clic para previsualizar · doble clic para abrir"
                          >
                            <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{doc.nombre_archivo}</p>
                              <p className="text-xs text-muted-foreground">
                                {tipoDocumentoMap.get(`${doc.empresa}-${doc.proyecto}-${doc.tipo_documento}`) ?? `#${doc.tipo_documento}`} · {fmtBytes(doc.tamano)}
                              </p>
                            </div>
                            {puedeEliminar && (
                              <Button type="button" variant="ghost" size="sm"
                                onClick={(e) => { e.stopPropagation(); setDocDeleteTarget(doc) }}
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive shrink-0">
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="w-px self-stretch bg-primary/30" />

                  <div className="w-[45%] shrink-0 flex flex-col rounded-lg border border-border/60 bg-muted/10 overflow-hidden">
                    {!previewDoc ? (
                      <div className="flex-1 flex flex-col items-center justify-center gap-2 text-center p-6">
                        <FileText className="h-8 w-8 text-muted-foreground/50" />
                        <p className="text-xs text-muted-foreground">Selecciona un documento para previsualizarlo.</p>
                      </div>
                    ) : previewLoading ? (
                      <div className="flex-1 flex items-center justify-center">
                        <p className="text-xs text-muted-foreground">Cargando vista previa...</p>
                      </div>
                    ) : previewUrl ? (
                      <>
                        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border/60 shrink-0">
                          <p className="truncate text-xs font-medium">{previewDoc.nombre_archivo}</p>
                          <Button type="button" variant="ghost" size="sm" onClick={() => handleViewDocumento(previewDoc)}
                            className="h-6 px-2 text-xs shrink-0">Abrir</Button>
                        </div>
                        <iframe
                          src={previewUrl}
                          title={previewDoc.nombre_archivo}
                          referrerPolicy="no-referrer"
                          className="flex-1 w-full border-0"
                        />
                      </>
                    ) : (
                      <div className="flex-1 flex items-center justify-center p-6">
                        <p className="text-xs text-muted-foreground">No se pudo cargar la vista previa.</p>
                      </div>
                    )}
                  </div>
                </div>
              </TabsContent>
            )}
          </Tabs>
          )}

          <DialogFooter className={esAlta ? `${FRANJA_BLANCA} border-border/60 px-4 py-3` : `mt-4 shrink-0 ${FRANJA_BLANCA}`}>
            {!isEditing ? (
              <div className="flex w-full items-center gap-1">
                <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setAuditTarget(viewTarget)}>
                  <History className="mr-1.5 h-3.5 w-3.5" /> Historial
                </Button>
                <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setPlanPagoTarget(viewTarget)}>
                  <Receipt className="mr-1.5 h-3.5 w-3.5" /> Plan Pagos
                </Button>
                {puedeEliminar && viewTarget?.estado !== 99 && (
                  <Button variant="ghost" size="sm" className={CLASE_BOTON_PELIGRO} onClick={() => setAnularTarget(viewTarget)}>
                    <Ban className="mr-1.5 h-3.5 w-3.5" /> Anular
                  </Button>
                )}
                {puedeEliminar && (
                  <Button variant="ghost" size="sm" className={CLASE_BOTON_PELIGRO} onClick={() => setDeleteTarget(viewTarget)}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Eliminar
                  </Button>
                )}
                {puedeModificar && (
                  <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={startEdit} disabled={lecturaPendiente}>
                    <Pencil className="mr-1.5 h-3.5 w-3.5" /> Editar
                  </Button>
                )}
              </div>
            ) : viewTarget ? (
              <div className="flex w-full justify-end gap-2">
                <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={cancelEdit} disabled={isPending}>
                  <X className="mr-1.5 h-3.5 w-3.5" /> Cancelar
                </Button>
                <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={handleSave} disabled={isPending}>
                  <Check className="mr-1.5 h-3.5 w-3.5" /> {isPending ? 'Guardando...' : 'Guardar'}
                </Button>
              </div>
            ) : (
              <WizardAltaActions
                nav={wizard}
                onSave={handleSave}
                pending={isPending}
                pendingLabel="Guardando..."
                className={CLASE_BOTON_MODAL}
                leading={
                  <Button type="button" variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={cancelEdit} disabled={isPending}>
                    <X className="mr-1.5 h-3.5 w-3.5" /> Cancelar
                  </Button>
                }
              />
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation (requiere comentario obligatorio) */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setEliminarComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Eliminar promesa?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                La promesa <strong className="font-semibold text-foreground">{deleteTarget?.numero ?? ''}</strong> del proyecto <strong className="font-semibold text-foreground">{proyectoMap.get(`${deleteTarget?.empresa}-${deleteTarget?.proyecto}`) ?? ''}</strong> se eliminará.
              </div>
              <div className="mt-3 grid gap-1">
                <Label htmlFor="eliminar-comentario" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Comentario <RequiredMark /></Label>
                <textarea
                  id="eliminar-comentario"
                  value={eliminarComentario}
                  maxLength={255}
                  rows={3}
                  onChange={(e) => {
                    const limpio = e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
                    setEliminarComentario(limpio.slice(0, 255))
                  }}
                  placeholder="Motivo de la eliminacion"
                  className={`flex min-h-[72px] w-full resize-none rounded-none border-0 border-b border-primary/50 bg-transparent px-2 py-1 text-foreground outline-none placeholder:text-muted-foreground ${FOCO_LINEA}`}
                  style={{ fontSize: 'var(--ui-input)' }}
                />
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
              onClick={handleDelete}
              disabled={isPending || !eliminarComentario.trim()}
              className={CLASE_BOTON_PELIGRO}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {isPending ? 'Eliminando…' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirmation - documento */}
      <AlertDialog open={!!docDeleteTarget} onOpenChange={(open) => { if (!open) { setDocDeleteTarget(null); setDocEliminarComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Eliminar documento?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                El documento <strong className="font-semibold text-foreground">{docDeleteTarget?.nombre_archivo ?? ''}</strong> se eliminará.
              </div>
              <div className="mt-3 grid gap-1">
                <Label htmlFor="eliminar-documento-comentario" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Comentario <RequiredMark /></Label>
                <textarea
                  id="eliminar-documento-comentario"
                  value={docEliminarComentario}
                  maxLength={255}
                  rows={3}
                  onChange={(e) => {
                    const limpio = e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
                    setDocEliminarComentario(limpio.slice(0, 255))
                  }}
                  placeholder="Motivo de la eliminacion"
                  className={`flex min-h-[72px] w-full resize-none rounded-none border-0 border-b border-primary/50 bg-transparent px-2 py-1 text-foreground outline-none placeholder:text-muted-foreground ${FOCO_LINEA}`}
                  style={{ fontSize: 'var(--ui-input)' }}
                />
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
              onClick={handleDeleteDocumento}
              disabled={isPending || !docEliminarComentario.trim()}
              className={CLASE_BOTON_PELIGRO}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {isPending ? 'Eliminando…' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Anular confirmation (requiere comentario obligatorio) */}
      <AlertDialog open={!!anularTarget} onOpenChange={(open) => { if (!open) { setAnularTarget(null); setAnularComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Anular promesa?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                La promesa <strong className="font-semibold text-foreground">{anularTarget?.numero ?? ''}</strong> del proyecto <strong className="font-semibold text-foreground">{proyectoMap.get(`${anularTarget?.empresa}-${anularTarget?.proyecto}`) ?? ''}</strong> cambiará a estado <strong className="font-semibold text-foreground">Anulada</strong>.
              </div>
              <div className="mt-3 grid gap-1">
                <Label htmlFor="anular-comentario" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Comentario <RequiredMark /></Label>
                <textarea
                  id="anular-comentario"
                  value={anularComentario}
                  maxLength={255}
                  rows={3}
                  onChange={(e) => {
                    const limpio = e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
                    setAnularComentario(limpio.slice(0, 255))
                  }}
                  placeholder="Motivo de la anulacion"
                  className={`flex min-h-[72px] w-full resize-none rounded-none border-0 border-b border-primary/50 bg-transparent px-2 py-1 text-foreground outline-none placeholder:text-muted-foreground ${FOCO_LINEA}`}
                  style={{ fontSize: 'var(--ui-input)' }}
                />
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
              onClick={handleAnular}
              disabled={isPending || !anularComentario.trim()}
              className={CLASE_BOTON_PELIGRO}
            >
              <Ban className="mr-1.5 h-3.5 w-3.5" /> {isPending ? 'Anulando…' : 'Anular'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Audit log */}
      {auditTarget && (
        <AuditLogDialog
          open={!!auditTarget}
          onOpenChange={(o) => !o && setAuditTarget(null)}
          tabla="t_promesa"
          cuenta={auditTarget.cuenta}
          registroId={{ empresa: auditTarget.empresa, proyecto: auditTarget.proyecto, numero: auditTarget.numero }}
          titulo={String(auditTarget.numero)}
        />
      )}

      {/* Plan de Pagos */}
      {planPagoTarget && (
        <PlanPagoDialog
          open={!!planPagoTarget}
          onOpenChange={(o) => !o && setPlanPagoTarget(null)}
          promesa={planPagoTarget}
          empresaNombre={empresaMap.get(planPagoTarget.empresa)}
          proyectoNombre={proyectoMap.get(`${planPagoTarget.empresa}-${planPagoTarget.proyecto}`)}
          clienteNombre={clienteMap.get(`${planPagoTarget.empresa}-${planPagoTarget.proyecto}-${planPagoTarget.cliente}`)}
          faseNombre={faseMap.get(`${planPagoTarget.empresa}-${planPagoTarget.proyecto}-${planPagoTarget.fase}`)}
          logoUrl={proyectos.find((p) => p.empresa === planPagoTarget.empresa && p.codigo === planPagoTarget.proyecto)?.logo_url}
        />
      )}
    </div>
  )
}
