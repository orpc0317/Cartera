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
import { useState, useTransition, useMemo, useRef, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Pencil, Eye, Plus, FolderKanban, Search, History, ChevronDown, ChevronUp, X, Settings2, Trash2, Upload, ImageIcon, AlertCircle, MapPin, SlidersHorizontal, Download, Coins, Star, Check } from 'lucide-react'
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
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { FormWizard, PASOS_GENERAL, useWizardNav, WizardAltaActions } from '@/components/ui/form-wizard'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import {
  createProyecto, updateProyecto, deleteProyecto, uploadProjectLogo,
  addProyectoMoneda, toggleProyectoMonedaActivo, setProyectoMonedaPredeterminada,
  obtenerProyecto,
  type ProyectoVer,
} from '@/app/actions/proyectos'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import type { Empresa, Proyecto, ProyectoForm, Fase, Moneda, ProyectoMoneda } from '@/lib/types/proyectos'
import type { Pais, Departamento, Municipio } from '@/app/actions/geo'
import { CountrySelect } from '@/components/ui/country-select'
import { Flag } from '@/components/ui/phone-field'
import { jaroWinkler, toDbString } from '@/lib/utils'
import { enfocarCampoInvalido, type CampoInvalido } from '@/lib/campo-invalido'
import { ViewField, LockedField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO, CLASE_SELECT_LINEA, FOCO_LINEA } from '@/lib/modal-look'

// ─── Helpers ───────────────────────────────────────────────────────────────

type ColFilters = Record<string, Set<string>>

function ColumnFilter({
  label, values, active, onChange,
}: {
  label: string
  values: string[]
  active: Set<string>
  onChange: (next: Set<string>) => void
}) {
  const isFiltered = active.size > 0
  return (
    <Popover>
      <PopoverTrigger render={
        <button
          type="button"
          className={`inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium transition-colors hover:bg-accent ${
            isFiltered ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          {label}
          <ChevronDown className="h-3 w-3" />
          {isFiltered && (
            <span className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] text-primary-foreground">
              {active.size}
            </span>
          )}
        </button>
      } />
      <PopoverContent className="w-52 p-2" align="start">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-foreground">{label}</span>
          {isFiltered && (
            <button type="button" onClick={() => onChange(new Set())}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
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
// ─── Monedas ─────────────────────────────────────────────────────────────
const CURRENCY_FLAG_MAP = new Map<string, string>([
  ['ARS', 'ar'], ['BOB', 'bo'], ['BRL', 'br'], ['CAD', 'ca'],
  ['CLP', 'cl'], ['COP', 'co'], ['CRC', 'cr'], ['CUP', 'cu'],
  ['DOP', 'do'], ['EUR', 'eu'], ['GBP', 'gb'], ['GTQ', 'gt'],
  ['HNL', 'hn'], ['MXN', 'mx'], ['NIO', 'ni'], ['PAB', 'pa'],
  ['PEN', 'pe'], ['PYG', 'py'], ['SVC', 'sv'], ['USD', 'us'],
  ['UYU', 'uy'], ['VES', 've'],
])

// ─── Codigos de marcacion telefonica ─────────────────────────────────────
const PHONE_COUNTRIES: { iso: string; code: string; name: string }[] = [
  { iso: 'AR', code: '54',  name: 'Argentina' },
  { iso: 'BO', code: '591', name: 'Bolivia' },
  { iso: 'BR', code: '55',  name: 'Brasil' },
  { iso: 'CA', code: '1',   name: 'Canada' },
  { iso: 'CL', code: '56',  name: 'Chile' },
  { iso: 'CO', code: '57',  name: 'Colombia' },
  { iso: 'CR', code: '506', name: 'Costa Rica' },
  { iso: 'CU', code: '53',  name: 'Cuba' },
  { iso: 'DE', code: '49',  name: 'Alemania' },
  { iso: 'DO', code: '1',   name: 'Rep. Dominicana' },
  { iso: 'EC', code: '593', name: 'Ecuador' },
  { iso: 'ES', code: '34',  name: 'Espana' },
  { iso: 'FR', code: '33',  name: 'Francia' },
  { iso: 'GB', code: '44',  name: 'Reino Unido' },
  { iso: 'GT', code: '502', name: 'Guatemala' },
  { iso: 'HN', code: '504', name: 'Honduras' },
  { iso: 'IT', code: '39',  name: 'Italia' },
  { iso: 'MX', code: '52',  name: 'Mexico' },
  { iso: 'NI', code: '505', name: 'Nicaragua' },
  { iso: 'PA', code: '507', name: 'Panama' },
  { iso: 'PE', code: '51',  name: 'Peru' },
  { iso: 'PT', code: '351', name: 'Portugal' },
  { iso: 'PY', code: '595', name: 'Paraguay' },
  { iso: 'SV', code: '503', name: 'El Salvador' },
  { iso: 'US', code: '1',   name: 'Estados Unidos' },
  { iso: 'UY', code: '598', name: 'Uruguay' },
  { iso: 'VE', code: '58',  name: 'Venezuela' },
]

const DIAL_CODES: Record<string, string> = Object.fromEntries(PHONE_COUNTRIES.map((c) => [c.iso, c.code]))

function splitPhone(value: string): { iso: string; local: string } {
  if (!value.startsWith('+')) return { iso: '', local: value }
  const sorted = PHONE_COUNTRIES.slice().sort((a, b) => b.code.length - a.code.length)
  for (const { iso, code } of sorted) {
    const prefix = `+${code}`
    if (value === prefix) return { iso, local: '' }
    // Legacy format with space/dash, and E.164 without separator
    if (value.startsWith(`${prefix} `) || value.startsWith(`${prefix}-`)) {
      return { iso, local: value.slice(prefix.length).replace(/^[\s-]/, '') }
    }
    if (value.startsWith(prefix)) {
      return { iso, local: value.slice(prefix.length) }
    }
  }
  return { iso: '', local: value }
}

function PhoneField({
  iso, local, onIsoChange, onLocalChange, placeholder, inputId, invalid,
}: {
  iso: string; local: string
  onIsoChange: (iso: string) => void; onLocalChange: (local: string) => void
  placeholder?: string
  inputId?: string
  invalid?: boolean
}) {
  return (
    <div className="flex gap-2">
      <Select value={iso} onValueChange={(v: string | null) => onIsoChange(v ?? '')}>
        <SelectTrigger variant="l-border" className="w-[110px] shrink-0 px-2">
          <SelectValue placeholder="Pais">
            {(v: string) => v && DIAL_CODES[v] ? (
              <span className="flex items-center gap-1">
                <Flag iso={v} />
                <span>+{DIAL_CODES[v]}</span>
              </span>
            ) : <span className="text-muted-foreground text-xs">Pais</span>}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {PHONE_COUNTRIES.map((c) => (
            <SelectItem key={c.iso} value={c.iso}>
              <span className="flex items-center gap-2">
                <Flag iso={c.iso} />
                +{c.code} — {c.name}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input variant="l-border" id={inputId} aria-invalid={invalid || undefined} className="flex-1" value={local} onChange={(e) => onLocalChange(e.target.value)} placeholder={placeholder} />
    </div>
  )
}

type ColDef = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }

const ALL_COLUMNS: ColDef[] = [
  { key: 'empresa',      label: 'Empresa',     defaultVisible: true  },
  { key: 'nombre',       label: 'Nombre',      defaultVisible: true  },
  { key: 'direccion_pais',         label: 'Pais',        defaultVisible: true  },
  { key: 'direccion_departamento', label: 'Departamento', defaultVisible: false },
  { key: 'direccion_municipio',    label: 'Municipio',   defaultVisible: false },
  { key: 'telefono1',    label: 'Telefono',    defaultVisible: false },
]

const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))

// ─── CSV Export ──────────────────────────────────────────────────────────────
const NEVER_EXPORT = new Set(['cuenta', 'agrego_usuario', 'modifico_usuario'])
const COL_LABELS: Record<string, string> = Object.fromEntries(
  [{ key: 'codigo', label: 'Codigo' }, ...ALL_COLUMNS].map((c) => [c.key, c.label])
)
function formatCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value)
  return str.includes(',') || str.includes('\n') || str.includes('"')
    ? `"${str.replace(/"/g, '""')}"`
    : str
}

function ColumnManager({ prefs, onToggle, onMove, onReset }: {
  prefs: ColPref[]
  onToggle: (key: string) => void
  onMove: (key: string, dir: -1 | 1) => void
  onReset: () => void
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
          <button type="button" onClick={onReset}
            className="text-xs text-muted-foreground hover:text-foreground">
            Restablecer
          </button>
        </div>
        <div className="space-y-0.5">
          {prefs.map((pref, i) => {
            const col = ALL_COLUMNS.find((c) => c.key === pref.key)!
            return (
              <div key={pref.key} className="flex items-center gap-1.5 rounded px-1 py-1 hover:bg-accent">
                <Checkbox checked={pref.visible} onCheckedChange={() => onToggle(pref.key)} />
                <span className="flex-1 text-sm">{col.label}</span>
                <button type="button" disabled={i === 0} onClick={() => onMove(pref.key, -1)}
                  title="Subir columna" className="text-muted-foreground hover:text-foreground disabled:opacity-25">
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" disabled={i === prefs.length - 1} onClick={() => onMove(pref.key, 1)}
                  title="Bajar columna" className="text-muted-foreground hover:text-foreground disabled:opacity-25">
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

const formatMora = (n: number) =>
  n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const EMPTY_FORM: ProyectoForm = {
  empresa: 0,
  codigo: 0,
  nombre: '',
  direccion_pais: '',
  direccion_departamento: '',
  direccion_municipio: '',
  direccion: '',
  codigo_postal: '',
  telefono1: '',
  telefono2: '',
  mora_automatica: 0,
  fijar_parametros_mora: 0,
  forma_mora: 0,
  interes_mora: 0,
  fijo_mora: 0,
  mora_enganche: 0,
  dias_gracia: 0,
  dias_afectos: 0,
  inicio_calculo_mora: '1900-01-01',
  calcular_mora_antes: 0,
  minimo_mora: 0,
  minimo_abono_capital: 0,
  inicio_abono_capital_estricto: '1900-01-01',
  moneda: '',
  promesa_vencida: 0,
  promesa_correlativo: 0,
  visibilidad_ventas: 0,
  visibilidad_cobros: 0,
  logo_url: '',
}

// ─── Logo helpers ──────────────────────────────────────────────────────────

const LOGO_ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml'
const LOGO_MAX_BYTES = 5 * 1024 * 1024
const LOGO_MIN_DIM = 200
const LOGO_MAX_DIM = 4000

async function validateLogoFile(file: File): Promise<string | null> {
  const allowed = LOGO_ACCEPT.split(',')
  if (!allowed.includes(file.type)) return 'Formato no permitido. Use PNG, JPG, WebP o SVG.'
  if (file.size > LOGO_MAX_BYTES) return `El archivo supera el tamano maximo de 5 MB.`
  if (file.type === 'image/svg+xml') return null // SVG: skip dimension check
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      if (img.width < LOGO_MIN_DIM || img.height < LOGO_MIN_DIM)
        resolve(`Dimensiones minimas ${LOGO_MIN_DIM}×${LOGO_MIN_DIM}px. La imagen tiene ${img.width}×${img.height}px.`)
      else if (img.width > LOGO_MAX_DIM || img.height > LOGO_MAX_DIM)
        resolve(`Dimensiones maximas ${LOGO_MAX_DIM}×${LOGO_MAX_DIM}px. La imagen tiene ${img.width}×${img.height}px.`)
      else resolve(null)
    }
    img.onerror = () => { URL.revokeObjectURL(url); resolve('No se pudo leer la imagen.') }
    img.src = url
  })
}

function LogoUploadField({
  displayUrl, fileName, onFileSelect, onRemove, error, disabled,
}: {
  displayUrl: string
  fileName: string
  onFileSelect: (file: File) => void
  onRemove: () => void
  error: string
  disabled?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) onFileSelect(file)
  }, [onFileSelect])

  return (
    <div id="logo" tabIndex={-1} className="grid gap-1 outline-none">
      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Logo</Label>
      {displayUrl ? (
        <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/30 p-2.5">
          <img src={displayUrl} alt="Logo" className="h-14 w-14 shrink-0 rounded object-contain bg-white border border-border" />
          <div className="min-w-0 flex-1">
            {fileName && <p className="truncate text-xs font-medium">{fileName}</p>}
            <p className="text-xs text-muted-foreground">PNG, JPG, WebP o SVG · max. 5 MB · min. {LOGO_MIN_DIM}×{LOGO_MIN_DIM}px</p>
          </div>
          {!disabled && (
            <div className="flex gap-1 shrink-0">
              <Button type="button" variant="outline" size="sm" onClick={() => inputRef.current?.click()}
                className="h-7 px-2 text-xs">Cambiar</Button>
              <Button type="button" variant="ghost" size="sm" onClick={onRemove}
                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive">
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`flex w-full flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-6 text-sm transition-colors ${
            dragging ? 'border-primary bg-primary/5' : 'border-border hover:border-primary/50 hover:bg-muted/30'
          } disabled:cursor-not-allowed`}
        >
          <ImageIcon className="h-8 w-8 text-muted-foreground" />
          <span className="text-muted-foreground">Haz clic o arrastra una imagen</span>
          <span className="text-xs text-muted-foreground">PNG, JPG, WebP o SVG · max. 5 MB · min. {LOGO_MIN_DIM}×{LOGO_MIN_DIM}px</span>
        </button>
      )}
      <input ref={inputRef} type="file" accept={LOGO_ACCEPT} aria-label="Seleccionar logo" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onFileSelect(f); e.target.value = '' }} />
      {error && (
        <p className="flex items-center gap-1 text-xs text-destructive">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />{error}
        </p>
      )}
    </div>
  )
}

// ─── Componente principal ──────────────────────────────────────────────────

export function ProyectosClient({
  initialData,
  empresas,
  fases,
  paises,
  departamentos,
  municipios,
  monedas,
  proyectoMonedas,
  puedeAgregar,
  puedeModificar,
  puedeEliminar,
  userId,
}: {
  initialData: (Proyecto & NombresVer)[]
  empresas: Empresa[]
  fases: Fase[]
  paises: Pais[]
  departamentos: Departamento[]
  municipios: Municipio[]
  monedas: Moneda[]
  proyectoMonedas: ProyectoMoneda[]
  puedeAgregar: boolean
  puedeModificar: boolean
  puedeEliminar: boolean
  userId: string
}) {
  const [filas, setFilas] = useFilas(initialData)

  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [hadConflict, setHadConflict] = useState(false)
  const [viewTarget, setViewTarget] = useState<ProyectoVer | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Proyecto | null>(null)
  const [eliminarComentario, setEliminarComentario] = useState('')
  const [auditTarget, setAuditTarget] = useState<Proyecto | null>(null)
  const [form, setForm] = useState<ProyectoForm>(EMPTY_FORM)
  const [similarWarning, setSimilarWarning] = useState<Proyecto[] | null>(null)
  const [colFilters, setColFilters] = useState<ColFilters>({})

  // Codigos para cascada (no van al form, solo filtran)
  const [paisCodigo, setPaisCodigo] = useState('')
  const [deptoCodigo, setDeptoCodigo] = useState('')

  // Tipo de calculo de mora (0=Tasa, 1=Valor Fijo) — solo UI, no va a BD
  const [tipoCalculo, setTipoCalculo] = useState(0)
  // Cadena de visualizacion para Mora Minima (miles + 2 decimales)
  const [minMoraStr, setMinMoraStr] = useState('0.00')

  // Estado para los campos de telefono (separados en pais + numero local)
  const [tel1Iso, setTel1Iso] = useState('')
  const [tel1Local, setTel1Local] = useState('')
  const [tel2Iso, setTel2Iso] = useState('')
  const [tel2Local, setTel2Local] = useState('')

  // Estado para el logo del proyecto
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState('')
  const [logoError, setLogoError] = useState('')

  // Estado para gestión de monedas del proyecto
  const [addMonedaValue, setAddMonedaValue] = useState('')
  const [isMonedaPending, startMonedaTransition] = useTransition()

  // Estado para la pestaña activa del modal y advertencia de monedas
  const [activeTab, setActiveTab] = useState('general')
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_GENERAL, activeTab, setActiveTab, esAlta)
  const [campoInvalido, setCampoInvalido] = useState<CampoInvalido | null>(null)
  const [warnNoMonedas, setWarnNoMonedas] = useState(false)

  useEffect(() => {
    if (!campoInvalido) return
    enfocarCampoInvalido(campoInvalido.id)
  }, [campoInvalido, activeTab])

  const deptosFiltrados = departamentos.filter((d) => d.pais === paisCodigo)
  const municipiosFiltrados = municipios.filter(
    (m) => m.pais === paisCodigo && m.departamento === deptoCodigo
  )

  // Monedas del proyecto actualmente en vista
  const proyectoMonedasActuales = useMemo(() => {
    if (!viewTarget) return []
    if (Array.isArray(viewTarget.monedas_del_proyecto)) return viewTarget.monedas_del_proyecto
    return proyectoMonedas.filter((m) => m.empresa === viewTarget.empresa && m.proyecto === viewTarget.codigo)
  }, [proyectoMonedas, viewTarget])

  // Monedas del catálogo aún no agregadas al proyecto
  const monedasDisponibles = useMemo(
    () => monedas.filter((m) => !proyectoMonedasActuales.some((pm) => pm.moneda === m.codigo)),
    [monedas, proyectoMonedasActuales],
  )

  const empresaMap = useMemo(
    () => new Map(empresas.map((e) => [e.codigo, e.nombre])),
    [empresas]
  )

  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => {
      const updated = { ...prev }
      if (next.size === 0) delete updated[col]
      else updated[col] = next
      return updated
    })
  }

  const uniqueEmpresaNames = useMemo(
    () => [...new Set(filas.map((p) => nombreDeLista(p.empresa_nombre, empresaMap.get(p.empresa) ?? '')))].sort(),
    [filas, empresaMap]
  )

  const uniqueVals = (key: keyof Proyecto) =>
    [...new Set(filas.map((p) => String(p[key] ?? '')))].sort()

  const afterSearch = filas.filter((p) => {
    const q = search.toLowerCase()
    return !q ||
      p.nombre?.toLowerCase().includes(q) ||
      nombreDeLista(p.empresa_nombre, empresaMap.get(p.empresa) ?? '').toLowerCase().includes(q) ||
      nombreDeLista(p.pais_nombre, p.direccion_pais).toLowerCase().includes(q) ||
      p.direccion_departamento?.toLowerCase().includes(q) ||
      String(p.codigo).includes(q)
  })

  const filtered = afterSearch.filter((p) =>
    Object.entries(colFilters).every(([col, vals]) => {
      if (col === 'empresa') return vals.has(nombreDeLista(p.empresa_nombre, empresaMap.get(p.empresa) ?? ''))
      return vals.has(String(p[col as keyof Proyecto] ?? ''))
    })
  )

  const hasActiveFilters = Object.keys(colFilters).length > 0

  // Column prefs (localStorage)
  const STORAGE_KEY = `proyectos_cols_v1_${userId}`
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

  function toggleCol(key: string) {
    saveColPrefs(colPrefs.map((p) => p.key === key ? { ...p, visible: !p.visible } : p))
  }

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

  // Keyboard navigation
  const tableRef = useRef<HTMLDivElement>(null)
  const [cursorIdx, setCursorIdx] = useState<number | null>(null)

  const handleTableKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (filtered.length === 0) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setCursorIdx((prev) => prev === null ? 0 : Math.min(prev + 1, filtered.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setCursorIdx((prev) => prev === null ? 0 : Math.max(prev - 1, 0))
    } else if (e.key === 'Enter' && cursorIdx !== null) {
      e.preventDefault()
      openView(filtered[cursorIdx])
    } else if (e.key === 'Escape') {
      setCursorIdx(null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, cursorIdx])

  useEffect(() => { setCursorIdx(null) }, [search, colFilters])

  function buildFormFromProyecto(proyecto: Proyecto) {
    const pCode = proyecto.direccion_pais ?? ''
    const dCode = proyecto.direccion_departamento ?? ''
    return {
      paisCodigo: pCode,
      deptoCodigo: dCode,
      form: {
        empresa: proyecto.empresa,
        codigo: proyecto.codigo,
        nombre: proyecto.nombre,
        direccion_pais: pCode,
        direccion_departamento: dCode,
        direccion_municipio: proyecto.direccion_municipio ?? '',
        direccion: proyecto.direccion ?? '',
        codigo_postal: proyecto.codigo_postal ?? '',
        telefono1: proyecto.telefono1 ?? '',
        telefono2: proyecto.telefono2 ?? '',
        mora_automatica: proyecto.mora_automatica ?? 0,
        fijar_parametros_mora: proyecto.fijar_parametros_mora ?? 0,
        forma_mora: proyecto.forma_mora ?? 0,
        interes_mora: proyecto.interes_mora ?? 0,
        fijo_mora: proyecto.fijo_mora ?? 0,
        mora_enganche: proyecto.mora_enganche ?? 0,
        dias_gracia: proyecto.dias_gracia ?? 0,
        dias_afectos: proyecto.dias_afectos ?? 0,
        inicio_calculo_mora: proyecto.inicio_calculo_mora ?? '',
        calcular_mora_antes: proyecto.calcular_mora_antes ?? 0,
        minimo_mora: proyecto.minimo_mora ?? 0,
        minimo_abono_capital: proyecto.minimo_abono_capital ?? 0,
        inicio_abono_capital_estricto: proyecto.inicio_abono_capital_estricto ?? '',
        moneda: proyecto.moneda ?? '',
        promesa_vencida: proyecto.promesa_vencida ?? 0,
        promesa_correlativo: proyecto.promesa_correlativo ?? 0,
        visibilidad_ventas: proyecto.visibilidad_ventas ?? 0,
        visibilidad_cobros: proyecto.visibilidad_cobros ?? 0,
        logo_url: proyecto.logo_url ?? '',
      } satisfies ProyectoForm,
    }
  }

  function openCreate() {
    setCampoInvalido(null)
    setActiveTab('general')
    setViewTarget(null)
    setIsEditing(true)
    const defIso = empresas[0]?.direccion_pais ?? ''
    const defDepto = departamentos.find((d) => d.pais === defIso)?.codigo ?? ''
    const defMunicipio = municipios.find((m) => m.pais === defIso && m.departamento === defDepto)?.codigo ?? ''
    setForm({ ...EMPTY_FORM, empresa: empresas[0]?.codigo ?? 0, direccion_pais: defIso, direccion_departamento: defDepto, direccion_municipio: defMunicipio, moneda: monedas[0]?.codigo ?? '' })
    setPaisCodigo(defIso)
    setDeptoCodigo(defDepto)
    setTel1Iso(defIso); setTel1Local('')
    setTel2Iso(defIso); setTel2Local('')
    setTipoCalculo(0)
    setMinMoraStr('0.00')
    setLogoFile(null); setLogoPreviewUrl(''); setLogoError('')
    setAddMonedaValue('')
    setDialogOpen(true)
  }


  const claveVer = dialogOpen && viewTarget ? `${viewTarget.empresa}-${viewTarget.codigo}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerProyecto(viewTarget.empresa, viewTarget.codigo)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      setFilas((prev) => reemplazarFila(prev, (r) => `${r.empresa}-${r.codigo}`, row))
      if (editando) {
        setViewTarget((prev) => prev ? { ...prev, modifico_fecha: row.modifico_fecha, monedas_del_proyecto: row.monedas_del_proyecto } : row)
        return
      }
      setViewTarget(row)
      const built = buildFormFromProyecto(row)
      const phones1 = splitPhone(row.telefono1 ?? '')
      const phones2 = splitPhone(row.telefono2 ?? '')
      const fallbackIso = built.paisCodigo || (paises.find((p) => p.nombre === (empresas.find((e) => e.codigo === row.empresa)?.direccion_pais ?? ''))?.codigo ?? '')
      setTel1Iso(phones1.iso || fallbackIso); setTel1Local(phones1.local)
      setTel2Iso(phones2.iso || fallbackIso); setTel2Local(phones2.local)
      setForm(built.form)
      setPaisCodigo(built.paisCodigo)
      setDeptoCodigo(built.deptoCodigo)
      setTipoCalculo((row.fijo_mora ?? 0) > 0 ? 1 : 0)
      setMinMoraStr(formatMora(row.minimo_mora ?? 0))
      setLogoFile(null); setLogoPreviewUrl(''); setLogoError('')
    },
  })

  function openView(proyecto: Proyecto) {
    setCampoInvalido(null)
    setActiveTab('general')
    const { form: f, paisCodigo: pc, deptoCodigo: dc } = buildFormFromProyecto(proyecto)
    const { iso: iso1, local: local1 } = splitPhone(proyecto.telefono1 ?? '')
    const { iso: iso2, local: local2 } = splitPhone(proyecto.telefono2 ?? '')
    const fallbackIso = pc || (paises.find((p) => p.nombre === (empresas.find((e) => e.codigo === proyecto.empresa)?.direccion_pais ?? ''))?.codigo ?? '')
    setTel1Iso(iso1 || fallbackIso); setTel1Local(local1)
    setTel2Iso(iso2 || fallbackIso); setTel2Local(local2)
    setViewTarget(proyecto)
    setForm(f)
    setPaisCodigo(pc)
    setDeptoCodigo(dc)
    setTipoCalculo((proyecto.fijo_mora ?? 0) > 0 ? 1 : 0)
    setMinMoraStr(formatMora(proyecto.minimo_mora ?? 0))
    setLogoFile(null); setLogoPreviewUrl(''); setLogoError('')
    setAddMonedaValue('')
    setIsEditing(false)
    setDialogOpen(true)
  }

  function startEdit() { setIsEditing(true) }

  function cancelEdit() {
    setCampoInvalido(null)
    if (viewTarget && proyectoMonedasActuales.length === 0) {
      setWarnNoMonedas(true)
      return
    }
    if (viewTarget) {
      const { form: f, paisCodigo: pc, deptoCodigo: dc } = buildFormFromProyecto(viewTarget)
      const { iso: iso1, local: local1 } = splitPhone(viewTarget.telefono1 ?? '')
      const { iso: iso2, local: local2 } = splitPhone(viewTarget.telefono2 ?? '')
      const fallbackIso = pc || (paises.find((p) => p.nombre === (empresas.find((e) => e.codigo === viewTarget.empresa)?.direccion_pais ?? ''))?.codigo ?? '')
      setTel1Iso(iso1 || fallbackIso); setTel1Local(local1)
      setTel2Iso(iso2 || fallbackIso); setTel2Local(local2)
      setForm(f)
      setPaisCodigo(pc)
      setDeptoCodigo(dc)
      setTipoCalculo((viewTarget.fijo_mora ?? 0) > 0 ? 1 : 0)
      setMinMoraStr(formatMora(viewTarget.minimo_mora ?? 0))
      setLogoFile(null); setLogoPreviewUrl(''); setLogoError('')
      setAddMonedaValue('')
      setIsEditing(false)
    } else {
      setDialogOpen(false)
    }
  }

  function rechazar(id: string, message: string) {
    setCampoInvalido({ id, tab: 'general', mensaje: message })
    setActiveTab('general')
  }

  function f(key: keyof ProyectoForm, value: string | number) {
    setCampoInvalido(null)
    const v = typeof value === 'string' && key !== 'direccion_pais' && key !== 'direccion_departamento' && key !== 'direccion_municipio'
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((prev) => {
      const next = { ...prev, [key]: v }
      if (key === 'empresa') {
        const emp = empresas.find((e) => e.codigo === Number(value))
        const iso = emp?.direccion_pais ?? ''
        next.direccion_pais = iso; next.direccion_departamento = ''; next.direccion_municipio = ''
        setPaisCodigo(iso); setDeptoCodigo('')
        if (!next.telefono1) { setTel1Iso(iso); setTel1Local('') }
        if (!next.telefono2) { setTel2Iso(iso); setTel2Local('') }
      }
      return next
    })
  }

  const handleLogoSelect = useCallback(async (file: File) => {
    const err = await validateLogoFile(file)
    if (err) { setLogoError(err); return }
    setLogoError('')
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl)
    const url = URL.createObjectURL(file)
    setLogoFile(file)
    setLogoPreviewUrl(url)
  }, [logoPreviewUrl])

  const handleLogoRemove = useCallback(() => {
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl)
    setLogoFile(null); setLogoPreviewUrl('')
    setLogoError('')
    setForm((prev) => ({ ...prev, logo_url: '' }))
  }, [logoPreviewUrl])

  function handleAddMoneda() {
    if (!viewTarget || !addMonedaValue) return
    startMonedaTransition(async () => {
      const result = await addProyectoMoneda(viewTarget.empresa, viewTarget.codigo, addMonedaValue)
      if (result.error) {
        toast.error(result.error)
      } else {
        toast.success('Moneda agregada al proyecto.')
        setAddMonedaValue('')
        const fresco = await obtenerProyecto(viewTarget.empresa, viewTarget.codigo)
        if (fresco.row) {
          setViewTarget((prev) => prev ? { ...prev, monedas_del_proyecto: fresco.row!.monedas_del_proyecto } : prev)
        }
        router.refresh()
      }
    })
  }

  function handleToggleMonedaActivo(moneda: string, nuevoActivo: number) {
    if (!viewTarget) return
    startMonedaTransition(async () => {
      const result = await toggleProyectoMonedaActivo(viewTarget.empresa, viewTarget.codigo, moneda, nuevoActivo)
      if (result.error) {
        toast.error(result.error)
      } else {
        toast.success(nuevoActivo === 1 ? 'Moneda activada.' : 'Moneda desactivada.')
        const fresco = await obtenerProyecto(viewTarget.empresa, viewTarget.codigo)
        if (fresco.row) {
          setViewTarget((prev) => prev ? { ...prev, monedas_del_proyecto: fresco.row!.monedas_del_proyecto } : prev)
        }
        router.refresh()
      }
    })
  }

  function handleSetPredeterminada(moneda: string) {
    if (!viewTarget) return
    startMonedaTransition(async () => {
      const result = await setProyectoMonedaPredeterminada(viewTarget.empresa, viewTarget.codigo, moneda)
      if (result.error) {
        toast.error(result.error)
      } else {
        toast.success('Moneda predeterminada actualizada.')
        const fresco = await obtenerProyecto(viewTarget.empresa, viewTarget.codigo)
        if (fresco.row) {
          setViewTarget((prev) => prev ? { ...prev, monedas_del_proyecto: fresco.row!.monedas_del_proyecto } : prev)
        }
        router.refresh()
      }
    })
  }

  function handleSave() {
    if (!form.empresa) { rechazar('empresa', 'Debes seleccionar una empresa.'); return }
    if (!form.nombre.trim()) { rechazar('nombre', 'El nombre del proyecto es requerido.'); return }
    if (!tel1Local.trim()) { rechazar('telefono1', 'El telefono 1 es requerido.'); return }
    if (!form.direccion.trim()) { rechazar('direccion_p', 'La direccion es requerida.'); return }
    if (!form.direccion_pais.trim()) { rechazar('direccion_pais', 'El pais es requerido.'); return }
    if (!form.direccion_departamento.trim()) { rechazar('departamento_p', 'El departamento es requerido.'); return }
    if (!form.direccion_municipio.trim()) { rechazar('municipio_p', 'El municipio es requerido.'); return }
    if (!viewTarget && !form.moneda) { rechazar('moneda', 'La moneda es requerida.'); return }
    if (form.mora_automatica === 1) {
      if (tipoCalculo === 0 && !form.interes_mora) { rechazar('interes_mora', 'El porcentaje de mora es requerido.'); return }
      if (tipoCalculo === 1 && !form.fijo_mora) { rechazar('fijo_mora', 'El monto de mora es requerido.'); return }
      if (form.dias_gracia < 0) { rechazar('dias_gracia', 'Los dias de gracia deben ser 0 o mayor.'); return }
    }
    if (logoError) { rechazar('logo', 'Corrige el error en el logo antes de guardar.'); return }

    // Sin cambios: no ir a la base de datos
    if (viewTarget && !logoFile && JSON.stringify(form) === JSON.stringify(buildFormFromProyecto(viewTarget).form)) {
      cancelEdit(); return
    }

    // Verificar similitud de nombre (umbral 0.85) contra proyectos de la misma empresa
    const normalizedInput = toDbString(form.nombre)
    const candidates = filas.filter((p) =>
      p.empresa === form.empresa && (viewTarget ? p.codigo !== viewTarget.codigo : true)
    )
    const similar = candidates.filter(
      (p) => p.nombre && jaroWinkler(normalizedInput, toDbString(p.nombre)) >= 0.85
    )
    if (similar.length > 0) {
      setSimilarWarning(similar)
      return
    }

    doSave()
  }

  function aplicarProyecto(proyecto: Proyecto) {
    const { form: f, paisCodigo: pc, deptoCodigo: dc } = buildFormFromProyecto(proyecto)
    const { iso: iso1, local: local1 } = splitPhone(proyecto.telefono1 ?? '')
    const { iso: iso2, local: local2 } = splitPhone(proyecto.telefono2 ?? '')
    const fallbackIso = pc || (paises.find((p) => p.nombre === (empresas.find((e) => e.codigo === proyecto.empresa)?.direccion_pais ?? ''))?.codigo ?? '')
    setTel1Iso(iso1 || fallbackIso); setTel1Local(local1)
    setTel2Iso(iso2 || fallbackIso); setTel2Local(local2)
    setViewTarget(proyecto)
    setForm(f)
    setPaisCodigo(pc)
    setDeptoCodigo(dc)
    setTipoCalculo((proyecto.fijo_mora ?? 0) > 0 ? 1 : 0)
    setMinMoraStr(formatMora(proyecto.minimo_mora ?? 0))
    setLogoFile(null); setLogoPreviewUrl(''); setLogoError('')
    setAddMonedaValue('')
    setIsEditing(false)
  }

  function doSave() {
    const editing = viewTarget
    startTransition(async () => {
      let payload = { ...form }
      if (logoFile) {
        const fd = new FormData()
        fd.append('file', logoFile)
        const up = await uploadProjectLogo(fd, editing?.logo_url ?? undefined)
        if (up.error) { toast.error(up.error); return }
        payload = { ...payload, logo_url: up.url ?? '' }
      }
      if (editing) {
        const result = await updateProyecto(editing.empresa, editing.codigo, payload, editing.modifico_fecha ?? undefined)
        if (result.error) {
          toast.error(result.error)
          if (result.error.includes('modificado')) setHadConflict(true)
          return
        }
        if (!result.row) { toast.error('No se pudo recargar el registro.'); return }
        setHadConflict(false)
        aplicarProyecto(result.row)
        toast.success('Proyecto actualizado.')
        router.refresh()
        return
      }
      const result = await createProyecto(payload)
      if (result.error) {
        toast.error(result.error)
        return
      }
      setHadConflict(false)
      toast.success('Proyecto creado exitosamente.')
      setDialogOpen(false)
      router.refresh()
    })
  }

  function handleDelete() {
    if (!deleteTarget || !eliminarComentario.trim()) return
    startTransition(async () => {
      const result = await deleteProyecto(deleteTarget.empresa, deleteTarget.codigo, eliminarComentario, deleteTarget.modifico_fecha)
      if (result.error) {
        toast.error(result.error)
      } else {
        toast.success('Proyecto eliminado.')
        router.refresh()
      }
      setDeleteTarget(null)
      setEliminarComentario('')
    })
  }

  function exportCsv() {
    const keys = ['codigo', ...colPrefs.filter((c) => c.visible).map((c) => c.key)]
      .filter((k) => !NEVER_EXPORT.has(k))
    const headers = keys.map((k) => COL_LABELS[k] ?? k)
    const lines = [
      headers.join(','),
      ...filtered.map((p) => keys.map((k) => {
        switch (k) {
          case 'empresa': return formatCsvCell(nombreDeLista(p.empresa_nombre, empresaMap.get(p.empresa) ?? ''))
          case 'direccion_pais': return formatCsvCell(nombreDeLista(p.pais_nombre, paises.find((x) => x.codigo === p.direccion_pais)?.nombre ?? p.direccion_pais))
          case 'direccion_departamento': return formatCsvCell(nombreDeLista(p.departamento_nombre, departamentos.find((d) => d.codigo === p.direccion_departamento)?.nombre ?? p.direccion_departamento))
          case 'direccion_municipio': return formatCsvCell(nombreDeLista(p.municipio_nombre, municipios.find((m) => m.codigo === p.direccion_municipio)?.nombre ?? p.direccion_municipio))
          default: return formatCsvCell(p[k as keyof Proyecto])
        }
      }).join(',')),
    ]
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `proyectos-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  function pasoGeneral() {
    return (
    <>
              {!isEditing && viewTarget ? (
                <div className="flex gap-6 items-start">
                  {/* Left column — IDENTIFICACION + GENERAL + DIRECCION */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="Identificacion">
                    <div className="col-span-2"><ViewField locked label="Empresa" value={nombreLeido(viewTarget.empresa_nombre, empresaMap.get(viewTarget.empresa) ?? `#${viewTarget.empresa}`)} /></div>
                    <div className="col-span-1"><ViewField locked label="Codigo" value={String(viewTarget.codigo)} /></div>
                    </SegmentCard>
                    <SegmentCard label="General">
                    <div className="col-span-2"><ViewField label="Nombre Proyecto" value={viewTarget.nombre} /></div>
                    <ViewField label="Telefono 1" value={viewTarget.telefono1} />
                    <ViewField label="Telefono 2" value={viewTarget.telefono2} />
                    </SegmentCard>
                    <SegmentCard label="Direccion">
                    <div className="col-span-2"><ViewField label="Direccion" value={viewTarget.direccion} /></div>
                    {(() => {
                      const p = paises.find((x) => x.codigo === viewTarget.direccion_pais)
                      return (
                        <div className="col-span-2 grid gap-1">
                          <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Pais</span>
                          <div className="flex items-center rounded-none bg-transparent border-0 border-b border-primary/50 px-2" style={{ height: 'var(--ui-field-height)' }}>
                            {p ? (
                              <span className="flex items-center gap-1.5 font-medium text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}>
                                <Flag iso={p.codigo} />
                                {nombreLeido(viewTarget.pais_nombre, p.nombre)}
                              </span>
                            ) : <span className="block font-medium text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}>{viewTarget.direccion_pais ?? ''}</span>}
                          </div>
                        </div>
                      )
                    })()}
                    <div className="col-span-2"><ViewField label="Departamento" value={nombreLeido(viewTarget.departamento_nombre, departamentos.find((d) => d.codigo === viewTarget.direccion_departamento)?.nombre ?? viewTarget.direccion_departamento)} /></div>
                    <div className="col-span-2"><ViewField label="Municipio" value={nombreLeido(viewTarget.municipio_nombre, municipios.find((m) => m.codigo === viewTarget.direccion_municipio)?.nombre ?? viewTarget.direccion_municipio)} /></div>
                    <ViewField label="Codigo postal" value={viewTarget.codigo_postal} />
                    </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  {/* Right column — MORA + ABONO CAPITAL + OTROS PARAMETROS */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="Mora">
                    <div className="col-span-2 flex items-center gap-2 py-1">
                      <Checkbox checked={!!viewTarget.mora_automatica} disabled />
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora Automatica</span>
                    </div>
                    <div className="col-span-2 grid grid-cols-4 gap-2">
                      <ViewField label="Forma Calculo" value={viewTarget.forma_mora === 1 ? 'Diario' : 'Mensual'} />
                      <ViewField label="Tipo Calculo" value={tipoCalculo === 1 ? 'Valor Fijo' : 'Tasa'} />
                      {tipoCalculo === 0
                        ? <ViewField label="% Mora" value={formatMora(viewTarget.interes_mora ?? 0)} />
                        : <ViewField label="Monto Mora" value={formatMora(viewTarget.fijo_mora ?? 0)} />}
                      <ViewField label="Dias Gracia" value={String(viewTarget.dias_gracia ?? 0)} />
                    </div>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <ViewField label="Dias Afectos" value={(viewTarget.dias_afectos ?? 0) === 1 ? 'Un Mes' : 'Todos Los Dias'} />
                      <ViewField label="Mora Minima" value={formatMora(viewTarget.minimo_mora ?? 0)} />
                    </div>
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <div className="flex items-center gap-2 py-1">
                        <Checkbox checked={!!viewTarget.mora_enganche} disabled />
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora Enganche</span>
                      </div>
                      <div className="flex items-center gap-2 py-1">
                        <Checkbox checked={!!viewTarget.fijar_parametros_mora} disabled />
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Parametros Editables</span>
                      </div>
                    </div>
                    </SegmentCard>
                    <SegmentCard label="Abono Capital">
                    <ViewField label="Minimo Abono Capital" value={formatMora(viewTarget.minimo_abono_capital ?? 0)} />
                    </SegmentCard>
                    <SegmentCard label="Otros Parametros">
                    <div className="col-span-2 grid grid-cols-2 gap-2">
                      <div className="flex items-center gap-2 py-1">
                        <Checkbox checked={!!viewTarget.promesa_vencida} disabled />
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Promesa Vencida</span>
                      </div>
                      <div className="flex items-center gap-2 py-1">
                        <Checkbox checked={!!viewTarget.promesa_correlativo} disabled />
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Promesa Correlativo</span>
                      </div>
                    </div>
                    {viewTarget.logo_url ? (
                      <div className="col-span-2 rounded-none bg-transparent border-0 border-b border-primary/50 px-3 py-2.5 space-y-2">
                        <span className="block font-semibold tracking-wide text-muted-foreground/70" style={{ fontSize: 'var(--ui-form-label)' }}>Logo</span>
                        <img src={viewTarget.logo_url} alt="Logo del proyecto"
                          className="max-h-20 max-w-[200px] rounded border border-border object-contain bg-white p-1" />
                      </div>
                    ) : (
                      <ViewField label="Logo" value="Sin logo" />
                    )}
                    </SegmentCard>
                  </div>
                </div>
              ) : (
                <div className="flex gap-6 items-start">
                  {/* Left column — IDENTIFICACION + GENERAL + DIRECCION */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="Identificacion">
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="empresa" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Empresa <RequiredMark /></Label>
                      <Select value={String(form.empresa)} onValueChange={(v) => f('empresa', Number(v))} disabled={!!viewTarget}>
                        <SelectTrigger variant="l-border" id="empresa" aria-invalid={campoInvalido?.id === 'empresa' || undefined} className="w-full">
                          <SelectValue placeholder="Selecciona una empresa">
                            {(v: string) => v && v !== '0' ? (empresaMap.get(Number(v)) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {empresas.map((e) => <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="empresa" campo={campoInvalido} />
                    </div>
                    {viewTarget && (
                      <div className="col-span-1"><LockedField label="Codigo" value={String(viewTarget.codigo)} /></div>
                    )}
                    </SegmentCard>
                    <SegmentCard label="General">
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="nombre" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Nombre Proyecto <RequiredMark /></Label>
                      <Input variant="l-border" id="nombre" aria-invalid={campoInvalido?.id === 'nombre' || undefined} value={form.nombre} onChange={(e) => f('nombre', e.target.value)} placeholder="Nombre del proyecto" />
                      <MensajeCampo id="nombre" campo={campoInvalido} />
                    </div>
                    <div className="grid min-w-0 gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Telefono 1 <RequiredMark /></Label>
                      <PhoneField
                        iso={tel1Iso}
                        local={tel1Local}
                        inputId="telefono1"
                        invalid={campoInvalido?.id === 'telefono1'}
                        onIsoChange={(v) => { setTel1Iso(v); f('telefono1', v && DIAL_CODES[v] ? `+${DIAL_CODES[v]}${tel1Local}` : tel1Local) }}
                        onLocalChange={(v) => { setTel1Local(v); f('telefono1', tel1Iso && DIAL_CODES[tel1Iso] ? `+${DIAL_CODES[tel1Iso]}${v}` : v) }}
                        placeholder="Numero local"
                      />
                      <MensajeCampo id="telefono1" campo={campoInvalido} className="pl-[118px]" />
                    </div>
                    <div className="grid min-w-0 gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Telefono 2</Label>
                      <PhoneField
                        iso={tel2Iso}
                        local={tel2Local}
                        onIsoChange={(v) => { setTel2Iso(v); f('telefono2', v && DIAL_CODES[v] ? `+${DIAL_CODES[v]}${tel2Local}` : tel2Local) }}
                        onLocalChange={(v) => { setTel2Local(v); f('telefono2', tel2Iso && DIAL_CODES[tel2Iso] ? `+${DIAL_CODES[tel2Iso]}${v}` : v) }}
                        placeholder="Numero local"
                      />
                    </div>
                    </SegmentCard>
                    <SegmentCard label="Direccion">
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="direccion_p" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Direccion <RequiredMark /></Label>
                      <Input variant="l-border" id="direccion_p" aria-invalid={campoInvalido?.id === 'direccion_p' || undefined} value={form.direccion} onChange={(e) => f('direccion', e.target.value)} placeholder="Direccion del proyecto" />
                      <MensajeCampo id="direccion_p" campo={campoInvalido} />
                    </div>
                    <div className="col-span-2 grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Pais <RequiredMark /></Label>
                      <CountrySelect paises={paises} value={paisCodigo} variant="l-border" id="direccion_pais" invalid={campoInvalido?.id === 'direccion_pais'}
                        onChange={(codigo, _nombre) => {
                          setCampoInvalido(null)
                          const firstDepto = departamentos.find((d) => d.pais === codigo)?.codigo ?? ''
                          const firstMunicipio = municipios.find((m) => m.pais === codigo && m.departamento === firstDepto)?.codigo ?? ''
                          setPaisCodigo(codigo); setDeptoCodigo(firstDepto)
                          setForm((prev) => ({ ...prev, direccion_pais: codigo, direccion_departamento: firstDepto, direccion_municipio: firstMunicipio }))
                        }}
                      />
                      <MensajeCampo id="direccion_pais" campo={campoInvalido} />
                    </div>
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="departamento_p" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Departamento <RequiredMark /></Label>
                      <select id="departamento_p" title="Departamento" value={deptoCodigo} disabled={!paisCodigo} aria-invalid={campoInvalido?.id === 'departamento_p' || undefined}
                        onChange={(e) => { setCampoInvalido(null); const v = e.target.value; const firstMun = municipios.find((m) => m.pais === paisCodigo && m.departamento === v)?.codigo ?? ''; setDeptoCodigo(v); setForm((prev) => ({ ...prev, direccion_departamento: v, direccion_municipio: firstMun })) }}
                        className={CLASE_SELECT_LINEA}
                        style={{ height: 'var(--ui-field-height)', fontSize: 'var(--ui-input)' }}>
                        <option value="">{paisCodigo ? 'Seleccionar departamento' : 'Primero selecciona un pais'}</option>
                        {deptosFiltrados.map((d) => <option key={d.codigo} value={d.codigo}>{d.nombre}</option>)}
                      </select>
                      <MensajeCampo id="departamento_p" campo={campoInvalido} />
                    </div>
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="municipio_p" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Municipio <RequiredMark /></Label>
                      <select id="municipio_p" title="Municipio"
                        aria-invalid={campoInvalido?.id === 'municipio_p' || undefined}
                        value={form.direccion_municipio}
                        disabled={!deptoCodigo}
                        onChange={(e) => { setCampoInvalido(null); const v = e.target.value; setForm((prev) => ({ ...prev, direccion_municipio: v })) }}
                        className={CLASE_SELECT_LINEA}
                        style={{ height: 'var(--ui-field-height)', fontSize: 'var(--ui-input)' }}>
                        <option value="">{deptoCodigo ? 'Seleccionar municipio' : 'Primero selecciona un departamento'}</option>
                        {municipiosFiltrados.map((m) => <option key={m.codigo} value={m.codigo}>{m.nombre}</option>)}
                      </select>
                      <MensajeCampo id="municipio_p" campo={campoInvalido} />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="codigo_postal_p" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Codigo postal</Label>
                      <Input variant="l-border" id="codigo_postal_p" value={form.codigo_postal} onChange={(e) => f('codigo_postal', e.target.value)} placeholder="Ej: 01001" />
                    </div>
                    </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  {/* Right column — MORA + ABONO CAPITAL + OTROS PARAMETROS */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="Mora">
                    <div className="col-span-2 flex items-center gap-2 py-1">
                      <Checkbox
                        id="mora_automatica"
                        checked={form.mora_automatica === 1}
                        onCheckedChange={(checked: boolean) => f('mora_automatica', checked ? 1 : 0)}
                      />
                      <Label htmlFor="mora_automatica" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Mora Automatica</Label>
                    </div>
                    <div className="col-span-2 grid grid-cols-[1fr_minmax(10rem,1fr)_1fr_1fr] gap-6">
                      <div className="grid gap-1">
                        <Label htmlFor="forma_mora" className={`font-semibold tracking-wider whitespace-nowrap${form.mora_automatica !== 1 ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Forma Calculo</Label>
                        <div className="w-full">
                          <Select
                            value={String(form.forma_mora)}
                            onValueChange={(v) => f('forma_mora', Number(v))}
                            disabled={form.mora_automatica !== 1}
                          >
                            <SelectTrigger variant="l-border" id="forma_mora" className="w-full">
                              <SelectValue>
                                {(v: string) => v === '1' ? 'Diario' : 'Mensual'}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="0">Mensual</SelectItem>
                              <SelectItem value="1">Diario</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="tipo_calculo" className={`font-semibold tracking-wider whitespace-nowrap${form.mora_automatica !== 1 ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>Tipo Calculo</Label>
                        <div className="w-full">
                          <Select
                            value={String(tipoCalculo)}
                            onValueChange={(v) => {
                              const next = Number(v)
                              setTipoCalculo(next)
                              if (next === 0) f('fijo_mora', 0)
                              else f('interes_mora', 0)
                            }}
                            disabled={form.mora_automatica !== 1}
                          >
                            <SelectTrigger variant="l-border" id="tipo_calculo" className="w-full">
                              <SelectValue>
                                {(v: string) => v === '1' ? 'Valor Fijo' : 'Tasa'}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="0">Tasa</SelectItem>
                              <SelectItem value="1">Valor Fijo</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                      {tipoCalculo === 0 ? (
                        <div className="grid gap-1">
                          <Label htmlFor="interes_mora" className={`font-semibold tracking-wider whitespace-nowrap${form.mora_automatica !== 1 ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>{form.mora_automatica === 1 ? <>% Mora <RequiredMark /></> : '% Mora'}</Label>
                          <Input variant="l-border" id="interes_mora" aria-invalid={campoInvalido?.id === 'interes_mora' || undefined} type="number" step="0.01" value={form.interes_mora} onChange={(e) => f('interes_mora', Number(e.target.value))} disabled={form.mora_automatica !== 1} />
                          <MensajeCampo id="interes_mora" campo={campoInvalido} />
                        </div>
                      ) : (
                        <div className="grid gap-1">
                          <Label htmlFor="fijo_mora" className={`font-semibold tracking-wider whitespace-nowrap${form.mora_automatica !== 1 ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>{form.mora_automatica === 1 ? <>Monto Mora <RequiredMark /></> : 'Monto Mora'}</Label>
                          <Input variant="l-border" id="fijo_mora" aria-invalid={campoInvalido?.id === 'fijo_mora' || undefined} type="number" step="0.01" value={form.fijo_mora} onChange={(e) => f('fijo_mora', Number(e.target.value))} disabled={form.mora_automatica !== 1} />
                          <MensajeCampo id="fijo_mora" campo={campoInvalido} />
                        </div>
                      )}
                      <div className="grid gap-1">
                        <Label htmlFor="dias_gracia" className={`font-semibold tracking-wider whitespace-nowrap${form.mora_automatica !== 1 ? ' text-muted-foreground' : ''}`} style={{ fontSize: 'var(--ui-form-label)' }}>{form.mora_automatica === 1 ? <>Dias Gracia <RequiredMark /></> : 'Dias Gracia'}</Label>
                        <Input variant="l-border" id="dias_gracia" aria-invalid={campoInvalido?.id === 'dias_gracia' || undefined} type="number" value={form.dias_gracia} onChange={(e) => f('dias_gracia', Number(e.target.value))} disabled={form.mora_automatica !== 1} />
                        <MensajeCampo id="dias_gracia" campo={campoInvalido} />
                      </div>
                    </div>
                    <div className="col-span-2 grid grid-cols-3 gap-2 items-end">
                      <div className="grid gap-1">
                        <Label htmlFor="dias_afectos" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Dias Afectos</Label>
                        <Select value={String(form.dias_afectos ?? 0)} onValueChange={(v) => f('dias_afectos', Number(v))}>
                          <SelectTrigger variant="l-border" id="dias_afectos" className="w-full"><SelectValue>{(v: string) => v === '1' ? 'Un Mes' : 'Todos Los Dias'}</SelectValue></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="0">Todos Los Dias</SelectItem>
                            <SelectItem value="1">Un Mes</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="minimo_mora" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora Minima</Label>
                        <Input variant="l-border"
                          id="minimo_mora"
                          type="text"
                          inputMode="decimal"
                          value={minMoraStr}
                          onChange={(e) => {
                            setMinMoraStr(e.target.value)
                            const parsed = parseFloat(e.target.value.replace(/,/g, ''))
                            if (!isNaN(parsed)) f('minimo_mora', parsed)
                          }}
                          onBlur={() => setMinMoraStr(formatMora(form.minimo_mora))}
                        />
                      </div>
                    </div>
                    <div className="col-span-2 grid grid-cols-3 gap-2 items-center">
                      <div className="flex items-center gap-2 pb-1">
                        <Checkbox
                          id="mora_enganche"
                          checked={form.mora_enganche === 1}
                          onCheckedChange={(checked: boolean) => f('mora_enganche', checked ? 1 : 0)}
                        />
                        <Label htmlFor="mora_enganche" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Mora Enganche</Label>
                      </div>
                      <div className="flex items-center gap-2 pb-1">
                        <Checkbox
                          id="fijar_parametros_mora"
                          checked={form.fijar_parametros_mora === 1}
                          onCheckedChange={(checked: boolean) => f('fijar_parametros_mora', checked ? 1 : 0)}
                        />
                        <Label htmlFor="fijar_parametros_mora" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Parametros Editables</Label>
                      </div>
                    </div>
                    </SegmentCard>
                    <SegmentCard label="Abono Capital">
                    <div className="grid gap-1 w-3/4"><Label htmlFor="minimo_abono" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Minimo Abono Capital</Label><Input variant="l-border" id="minimo_abono" type="number" step="0.01" value={form.minimo_abono_capital} onChange={(e) => f('minimo_abono_capital', Number(e.target.value))} /></div>
                    </SegmentCard>
                    <SegmentCard label="Otros Parametros">
                    <div className="col-span-2 grid grid-cols-3 gap-2 items-end">
                      <div className="flex items-center gap-2 pb-1">
                        <Checkbox
                          id="promesa_vencida"
                          checked={form.promesa_vencida === 1}
                          onCheckedChange={(checked: boolean) => f('promesa_vencida', checked ? 1 : 0)}
                        />
                        <Label htmlFor="promesa_vencida" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Promesa Vencida</Label>
                      </div>
                      <div className="flex items-center gap-2 pb-1">
                        <Checkbox
                          id="promesa_correlativo"
                          checked={form.promesa_correlativo === 1}
                          onCheckedChange={(checked: boolean) => f('promesa_correlativo', checked ? 1 : 0)}
                          disabled={!!viewTarget}
                        />
                        <Label htmlFor="promesa_correlativo" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Promesa Correlativo</Label>
                      </div>
                      {!viewTarget && (
                        <div className="grid gap-1">
                          <Label htmlFor="moneda" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda</Label>
                          <Select value={form.moneda} onValueChange={(v: string | null) => { setCampoInvalido(null); setForm((prev) => ({ ...prev, moneda: v ?? '' })) }}>
                            <SelectTrigger variant="l-border" id="moneda" aria-invalid={campoInvalido?.id === 'moneda' || undefined} className="w-full">
                              <SelectValue placeholder="Selecciona moneda">
                                {(v: string) => v ? (
                                  <span className="flex items-center gap-1.5">
                                    {CURRENCY_FLAG_MAP.get(v) && (
                                      <img src={`https://flagcdn.com/w20/${CURRENCY_FLAG_MAP.get(v)}.png`} alt={v} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                    )}
                                    <span>{v}</span>
                                  </span>
                                ) : null}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {monedas.map((m) => (
                                <SelectItem key={m.codigo} value={m.codigo}>
                                  <span className="flex items-center gap-2">
                                    {CURRENCY_FLAG_MAP.get(m.codigo) && (
                                      <img src={`https://flagcdn.com/w20/${CURRENCY_FLAG_MAP.get(m.codigo)}.png`} alt={m.codigo} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                    )}
                                    {m.codigo}
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <MensajeCampo id="moneda" campo={campoInvalido} />
                        </div>
                      )}
                    </div>
                    <div className="col-span-2">
                      <LogoUploadField
                        displayUrl={logoPreviewUrl || form.logo_url || ''}
                        fileName={logoFile?.name ?? ''}
                        onFileSelect={handleLogoSelect}
                        onRemove={handleLogoRemove}
                        error={logoError}
                      />
                      <MensajeCampo id="logo" campo={campoInvalido} />
                    </div>
                    </SegmentCard>
                  </div>
                </div>
              )}
            
    </>
    )
  }

  return (
    <div className={LIST_SHELL}>
      {/* Header */}
      <div className={`${LIST_BLOCK} flex items-start justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-sky-100 p-2.5">
            <FolderKanban className="h-5 w-5 text-sky-700" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Proyectos</h1>
            <p className="text-sm text-muted-foreground">
              Administra los proyectos de lotificacion
            </p>
          </div>
        </div>
        <Button onClick={openCreate} className="gap-2" disabled={empresas.length === 0 || !puedeAgregar}>
          <Plus className="h-4 w-4" />
          Nuevo Proyecto
        </Button>
      </div>

      {empresas.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Primero debes crear al menos una empresa antes de agregar proyectos.
        </div>
      )}

      {/* Search + Filters */}
      <div className={`${LIST_BLOCK} flex items-center gap-2`}>
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input variant="l-border"
            placeholder="Buscar proyectos..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={() => setColFilters({})} className="gap-1.5 text-muted-foreground">
            <X className="h-3.5 w-3.5" />
            Limpiar filtros
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={exportCsv} className="gap-1.5">
            <Download className="h-3.5 w-3.5" />
            Exportar CSV
          </Button>
          <ColumnManager
            prefs={colPrefs}
            onToggle={toggleCol}
            onMove={moveCol}
            onReset={() => saveColPrefs(DEFAULT_PREFS)}
          />
        </div>
      </div>

      {/* Table */}
      <div
        ref={tableRef}
        className={LIST_SCROLLPORT}
        tabIndex={0}
        onKeyDown={handleTableKeyDown}
        onFocus={() => { if (cursorIdx === null && filtered.length > 0) setCursorIdx(0) }}
      >
        <Table scrollable={false}>
          <TableHeader className={LIST_THEAD}>
            <TableRow className={LIST_HEAD_BG}>
              <TableHead className={`${LIST_HEAD_LEFT} w-20`}><span className="text-xs font-medium text-muted-foreground">Codigo</span></TableHead>
              {visibleCols.map((col) => (
                <TableHead key={col.key} className={LIST_HEAD}>
                  <ColumnFilter
                    label={ALL_COLUMNS.find((c) => c.key === col.key)!.label}
                    values={col.key === 'empresa' ? uniqueEmpresaNames : uniqueVals(col.key as keyof Proyecto)}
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
                    ? 'No se encontraron proyectos con ese criterio.'
                    : 'Todavia no hay proyectos. Haz clic en "Nuevo Proyecto" para comenzar.'}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((proyecto, rowIdx) => {
                const isActive = cursorIdx === rowIdx
                return (
                  <TableRow
                    key={`${proyecto.empresa}-${proyecto.codigo}`}
                    className={`group cursor-pointer transition-colors ${
                      isActive ? 'bg-sky-50 dark:bg-sky-950/30' : 'hover:bg-muted/40'
                    }`}
                    onClick={() => setCursorIdx(rowIdx)}
                    onDoubleClick={() => openView(proyecto)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs transition-colors ${
                      isActive
                        ? 'bg-sky-50 dark:bg-sky-950/30 border-l-[3px] border-l-sky-600 text-sky-700 dark:text-sky-400 font-semibold'
                        : 'bg-card text-muted-foreground group-hover:bg-muted/40'
                    }`}>
                      {proyecto.codigo}
                    </TableCell>
                    {visibleCols.map((col) => {
                      switch (col.key) {
                        case 'nombre':
                          return <TableCell key="nombre" className="font-medium">{proyecto.nombre}</TableCell>
                        case 'empresa':
                          return <TableCell key="empresa" className="text-muted-foreground">{nombreDeLista(proyecto.empresa_nombre, empresaMap.get(proyecto.empresa) ?? `#${proyecto.empresa}`)}</TableCell>
                        case 'direccion_pais': {
                          const iso = proyecto.direccion_pais
                          const pais = nombreDeLista(proyecto.pais_nombre, paises.find((x) => x.codigo === iso)?.nombre ?? iso)
                          return (
                            <TableCell key="direccion_pais" className="text-muted-foreground">
                              {iso ? (
                                <span className="flex items-center gap-1.5">
                                  <img src={`https://flagcdn.com/w20/${iso.toLowerCase()}.png`} alt={iso} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                  {pais}
                                </span>
                              ) : '—'}
                            </TableCell>
                          )
                        }
                        case 'direccion_departamento':
                          return <TableCell key="direccion_departamento" className="text-muted-foreground">{nombreDeLista(proyecto.departamento_nombre, departamentos.find((d) => d.codigo === proyecto.direccion_departamento)?.nombre ?? proyecto.direccion_departamento) || '—'}</TableCell>
                        case 'direccion_municipio':
                          return <TableCell key="direccion_municipio" className="text-muted-foreground">{nombreDeLista(proyecto.municipio_nombre, municipios.find((m) => m.codigo === proyecto.direccion_municipio)?.nombre ?? proyecto.direccion_municipio) || '—'}</TableCell>
                        default:
                          return <TableCell key={col.key} className="text-muted-foreground">{(proyecto[col.key as keyof Proyecto] as string) || '—'}</TableCell>
                      }
                    })}
                    <TableCell className={`sticky right-0 z-10 transition-colors ${
                      isActive ? 'bg-sky-50 dark:bg-sky-950/30' : 'bg-card group-hover:bg-muted/40'
                    }`}>
                      <button
                        type="button"
                        onClick={() => openView(proyecto)}
                        title={puedeModificar ? 'Ver / Editar' : 'Ver'}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-sm font-medium transition-opacity hover:bg-accent hover:text-accent-foreground focus-visible:outline-none ${
                          isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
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

      <p className={`${LIST_BLOCK} text-xs text-muted-foreground`}>{filtered.length} proyecto{filtered.length !== 1 ? 's' : ''}</p>

      {/* Ver / Crear / Editar Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && (similarWarning !== null || deleteTarget !== null || auditTarget !== null)) return   // no cerrar mientras un dialog anidado este activo
          if (!open && isEditing && viewTarget && proyectoMonedasActuales.length === 0) {
            setWarnNoMonedas(true)
            return
          }
          setDialogOpen(open)
          if (!open) {
            setIsEditing(false)
            setCampoInvalido(null)
            setActiveTab('general')
            if (hadConflict) { setHadConflict(false); router.refresh() }
          }
        }}
        modal={false}
      >
        <DialogContent className={`flex flex-col w-[90vw] sm:max-w-[64rem] h-[700px] max-h-[90vh] overflow-hidden ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-sky-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${
                isEditing && !viewTarget ? 'bg-sky-100' : isEditing ? 'bg-amber-100' : 'bg-sky-100'
              }`}>
                {isEditing && !viewTarget
                  ? <Plus className="h-5 w-5 text-sky-600" />
                  : isEditing
                  ? <Pencil className="h-5 w-5 text-amber-600" />
                  : <FolderKanban className="h-5 w-5 text-sky-600" />}
              </div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Proyectos
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {esAlta ? (
            <FormWizard steps={PASOS_GENERAL} value={activeTab} onValueChange={setActiveTab} maxIndice={wizard.maxIndice} className="mt-0.5 flex flex-col flex-1 min-h-0" contenidoClassName="mt-0 flex-1 overflow-y-auto overflow-x-auto pr-1">
              {pasoGeneral()}
            </FormWizard>
          ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-0.5 flex flex-col flex-1 min-h-0">
            <div className={`-mx-4 -mt-4 shrink-0 border-b px-4 py-2 ${FRANJA_BLANCA}`}><TabsList variant="line" className="bg-transparent">
              <TabsTrigger value="general" className={CLASE_PESTANA_MODAL}>
                <MapPin className="h-3.5 w-3.5" />
                General
              </TabsTrigger>
              {viewTarget && (
              <TabsTrigger value="monedas" className={CLASE_PESTANA_MODAL}>
                <Coins className="h-3.5 w-3.5" />
                Monedas
              </TabsTrigger>
              )}
            </TabsList></div>

            {/* ── Tab General ── */}
            <TabsContent value="general" className="mt-0 flex-1 overflow-y-auto overflow-x-auto pr-1">
{pasoGeneral()}
</TabsContent>
            {/* ── Tab Monedas ── */}
            <TabsContent value="monedas" className="mt-0 flex-1 overflow-y-auto overflow-x-auto pr-1">
              <div className="flex gap-6 items-start">
                {/* Left column — MONEDAS */}
                <div className="flex-1 space-y-4">
                <div className="flex items-center gap-2">
                  <div className="h-4 w-0.5 rounded-full bg-primary/40" />
                  <span className="font-semibold uppercase tracking-wider text-primary" style={{ fontSize: 'var(--ui-section-divider)' }}>Monedas</span>
                </div>

                {!viewTarget ? (
                  <div className="flex flex-col items-center justify-center py-10 text-center gap-2">
                    <Coins className="h-8 w-8 text-muted-foreground/30" />
                    <p className="text-sm text-muted-foreground">
                      Guarda el proyecto primero para poder administrar sus monedas.
                    </p>
                  </div>
                ) : (
                  <>
                    {proyectoMonedasActuales.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-8 text-center gap-2 rounded-lg border border-dashed border-border">
                        <Coins className="h-7 w-7 text-muted-foreground/30" />
                        <p className="text-sm text-muted-foreground">No hay monedas registradas.</p>
                        <p className="text-xs text-muted-foreground">Agrega la primera moneda del proyecto abajo.</p>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-border overflow-hidden">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="bg-muted/30 border-b border-border">
                              <th className="px-3 py-2 text-left text-[10px] font-semibold tracking-wider text-muted-foreground">Moneda</th>
                              <th className="px-3 py-2 text-center text-[10px] font-semibold tracking-wider text-muted-foreground">Predeterminada</th>
                              <th className="px-3 py-2 text-center text-[10px] font-semibold tracking-wider text-muted-foreground">Estado</th>
                              {puedeModificar && isEditing && <th className="px-3 py-2 w-24" />}
                            </tr>
                          </thead>
                          <tbody>
                            {proyectoMonedasActuales.map((pm) => {
                              const flag = CURRENCY_FLAG_MAP.get(pm.moneda)
                              return (
                                <tr key={pm.moneda} className="border-b border-border/50 last:border-0 hover:bg-muted/20 transition-colors">
                                  <td className="px-3 py-2.5">
                                    <span className="flex items-center gap-2 font-medium">
                                      {flag && (
                                        <img src={`https://flagcdn.com/w20/${flag}.png`} alt={pm.moneda} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                      )}
                                      {pm.moneda}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    {pm.predeterminado === 1 ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                                        <Star className="h-3 w-3 fill-sky-500" />
                                        Predeterminada
                                      </span>
                                    ) : null}
                                  </td>
                                  <td className="px-3 py-2.5 text-center">
                                    {pm.activo === 1 ? (
                                      <span className="inline-flex items-center rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700">
                                        Activo
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-500">
                                        Inactivo
                                      </span>
                                    )}
                                  </td>
                                  {puedeModificar && isEditing && (
                                    <td className="px-3 py-2.5 text-right">
                                      {pm.predeterminado !== 1 && (
                                        <button
                                          type="button"
                                          disabled={isMonedaPending}
                                          onClick={() => handleToggleMonedaActivo(pm.moneda, pm.activo === 1 ? 0 : 1)}
                                          className={`text-[11px] rounded px-2 py-0.5 font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                            pm.activo === 1
                                              ? 'text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                                              : 'text-muted-foreground hover:bg-green-100 hover:text-green-700'
                                          }`}
                                        >
                                          {pm.activo === 1 ? 'Desactivar' : 'Activar'}
                                        </button>
                                      )}
                                    </td>
                                  )}
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {puedeModificar && isEditing && monedasDisponibles.length > 0 && (
                      <div className="flex items-center gap-2 pt-1">
                        <Select value={addMonedaValue} onValueChange={(v) => setAddMonedaValue(v ?? '')}>
                          <SelectTrigger variant="l-border" className="w-full">
                            <SelectValue placeholder="Seleccionar moneda para agregar...">
                              {(v: string) => {
                                if (!v) return null
                                const flag = CURRENCY_FLAG_MAP.get(v)
                                return (
                                  <span className="flex items-center gap-2">
                                    {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} alt={v} width={20} height={14} className="object-cover rounded-sm shrink-0" />}
                                    {v}
                                  </span>
                                )
                              }}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {monedasDisponibles.map((m) => {
                              const flag = CURRENCY_FLAG_MAP.get(m.codigo)
                              return (
                                <SelectItem key={m.codigo} value={m.codigo}>
                                  <span className="flex items-center gap-2">
                                    {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} alt={m.codigo} width={20} height={14} className="object-cover rounded-sm shrink-0" />}
                                    {m.codigo}
                                  </span>
                                </SelectItem>
                              )
                            })}
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          size="sm"
                          disabled={!addMonedaValue || isMonedaPending}
                          onClick={handleAddMoneda}
                          className="shrink-0 gap-1.5"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Agregar
                        </Button>
                      </div>
                    )}

                    {puedeModificar && isEditing && monedasDisponibles.length === 0 && (
                      <p className="text-xs text-muted-foreground pt-1">
                        {monedas.length === 0
                          ? 'El catálogo de monedas está vacío. Ejecuta el seed de monedas para habilitar esta función.'
                          : 'Todas las monedas del catálogo ya están asignadas a este proyecto.'}
                      </p>
                    )}

                  </>
                )}
                </div>
                <div className="w-px self-stretch bg-primary/30" />
                <div className="flex-1" />
              </div>
            </TabsContent>
          </Tabs>
          )}

          <DialogFooter className={`mt-4 shrink-0 ${FRANJA_BLANCA}`}>
            {!isEditing && viewTarget ? (
              <div className="flex w-full items-center gap-1">
                <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setAuditTarget(viewTarget)}>
                  <History className="mr-1.5 h-3.5 w-3.5" /> Historial
                </Button>
                {puedeEliminar && !fases.some((f) => f.empresa === viewTarget.empresa && f.proyecto === viewTarget.codigo) && (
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
                  <Check className="mr-1.5 h-3.5 w-3.5" /> {isPending ? 'Guardando…' : 'Guardar'}
                </Button>
              </div>
            ) : (
              <WizardAltaActions
                nav={wizard}
                onSave={handleSave}
                pending={isPending}
                pendingLabel="Guardando…"
                className={CLASE_BOTON_MODAL}
              />
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* No-monedas warning */}
      <AlertDialog open={warnNoMonedas} onOpenChange={(o) => !o && setWarnNoMonedas(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Moneda requerida</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              Este proyecto no tiene monedas configuradas. La moneda es obligatoria — agrega al menos una antes de continuar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => { setWarnNoMonedas(false); setDialogOpen(false) }}>
              Cerrar sin agregar
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => { setWarnNoMonedas(false); setActiveTab('monedas') }}>
              Agregar moneda ahora
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Similar name warning */}
      <AlertDialog open={!!similarWarning} onOpenChange={(o) => !o && setSimilarWarning(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Nombres similares encontrados</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              <div className="mb-2">
                Ya existe{similarWarning && similarWarning.length > 1 ? 'n' : ''} {similarWarning?.length} proyecto
                {similarWarning && similarWarning.length > 1 ? 's' : ''} con un nombre muy parecido:
              </div>
              <ul className="mb-3 space-y-1 rounded-md border bg-muted/50 px-3 py-2 text-sm font-medium">
                {similarWarning?.map((p) => (
                  <li key={p.codigo}>{p.nombre}</li>
                ))}
              </ul>
              <div>¿Es realmente un proyecto diferente y desea continuar?</div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { setSimilarWarning(null); doSave() }}
            >
              Si, es diferente — Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) { setDeleteTarget(null); setEliminarComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Eliminar proyecto?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                El proyecto <strong className="font-semibold text-foreground">{deleteTarget?.nombre}</strong> se eliminará.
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

      {/* Audit Log */}
      {auditTarget && (
        <AuditLogDialog
          open={!!auditTarget}
          onOpenChange={(o) => !o && setAuditTarget(null)}
          tabla="t_proyecto"
          cuenta={auditTarget.cuenta}
          registroId={{ empresa: auditTarget.empresa, codigo: auditTarget.codigo }}
          titulo={auditTarget.nombre}
        />
      )}
    </div>
  )
}
