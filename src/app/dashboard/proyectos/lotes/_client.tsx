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
  Pencil, Trash2, Plus, MapPin, Search, History, Eye,
  Settings2, ChevronDown, ChevronUp, X, Receipt, ClipboardList, ChevronLeft, ChevronRight, Ban, Check,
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
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FormWizard, PASOS_GENERAL, useWizardNav, WizardAltaActions } from '@/components/ui/form-wizard'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import { createLote, updateLote, deleteLote, getLoteReservaInfo, desistirReserva, type LoteReservaInfo,
  obtenerLote,
} from '@/app/actions/lotes'
import { useCampoInvalido } from '@/lib/campo-invalido'
import { getLoteEstado, LOTE_ESTADO_BADGE } from '@/lib/constants'
import type { Empresa, Proyecto, Fase, Manzana, Lote, LoteForm, Moneda, ProyectoMoneda } from '@/lib/types/proyectos'
import { ViewField, LockedField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO, CLASE_BOTON_CONFIRMAR } from '@/lib/modal-look'

// --- Constantes ---

const CURRENCY_FLAG_MAP = new Map<string, string>([
  ['ARS', 'ar'], ['BOB', 'bo'], ['BRL', 'br'], ['CAD', 'ca'],
  ['CLP', 'cl'], ['COP', 'co'], ['CRC', 'cr'], ['CUP', 'cu'],
  ['DOP', 'do'], ['EUR', 'eu'], ['GBP', 'gb'], ['GTQ', 'gt'],
  ['HNL', 'hn'], ['MXN', 'mx'], ['NIO', 'ni'], ['PAB', 'pa'],
  ['PEN', 'pe'], ['PYG', 'py'], ['SVC', 'sv'], ['USD', 'us'],
  ['UYU', 'uy'], ['VES', 've'],
])

const SKIP_KEYS = new Set(['moneda', 'manzana'])

const fmt = (n: number) =>
  n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function textoRecibo(serie: string | null | undefined, numero: number) {
  if (!(numero > 0)) return ''
  const s = (serie ?? '').trim()
  return s ? `${s} - ${numero}` : String(numero)
}

function textoMontoRecibo(moneda: string, monto: number) {
  const total = fmt(monto)
  return moneda ? `${moneda} ${total}` : total
}

type ColDef = { key: string; label: string; defaultVisible: boolean; numeric?: boolean }
type ColPref = { key: string; visible: boolean }

const ALL_COLUMNS: ColDef[] = [
  { key: 'empresa',   label: 'Empresa',   defaultVisible: false },
  { key: 'proyecto',  label: 'Proyecto',  defaultVisible: true  },
  { key: 'fase',      label: 'Fase',      defaultVisible: true  },
  { key: 'manzana',   label: 'Manzana',   defaultVisible: true  },
  { key: 'moneda',    label: 'Moneda',    defaultVisible: true  },
  { key: 'valor',     label: 'Precio Venta', defaultVisible: true,  numeric: true },
  { key: 'finca',     label: 'Finca',     defaultVisible: false },
  { key: 'libro',     label: 'Libro',     defaultVisible: false },
  { key: 'folio',     label: 'Folio',     defaultVisible: false },
  { key: 'extension', label: 'Extension', defaultVisible: true,  numeric: true },
  { key: 'norte',     label: 'Norte',     defaultVisible: false },
  { key: 'sur',       label: 'Sur',       defaultVisible: false },
  { key: 'este',      label: 'Este',      defaultVisible: false },
  { key: 'oeste',     label: 'Oeste',     defaultVisible: false },
  { key: 'otro',      label: 'Otro',      defaultVisible: false },
  { key: '__estado',  label: 'Estado',    defaultVisible: true  },
]

const EMPTY_FORM: LoteForm = {
  empresa: 0,
  proyecto: 0,
  fase: 0,
  manzana: '',
  codigo: '',
  moneda: '',
  valor: 0,
  extension: 0,
  finca: '',
  folio: '',
  libro: '',
  norte: '',
  sur: '',
  este: '',
  oeste: '',
  otro: '',
}

type ColFilters = Record<string, Set<string>>

// --- Helpers UI ---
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
  const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))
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

// --- Componente Principal ---

export function LotesClient({
  initialData,
  empresas,
  proyectos,
  fases,
  manzanas,
  monedas,
  proyectoMonedas,
  puedeAgregar,
  puedeModificar,
  puedeEliminar,
  userId,
}: {
  initialData: (Lote & NombresVer)[]
  empresas: Empresa[]
  proyectos: Proyecto[]
  fases: Fase[]
  manzanas: Manzana[]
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
  const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido()

  const [search, setSearch] = useState('')
  const [reservaInfo, setReservaInfo] = useState<LoteReservaInfo | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [hadConflict, setHadConflict] = useState(false)
  const [viewTarget, setViewTarget] = useState<(Lote & NombresVer) | null>(null)
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_GENERAL, activeTab, setActiveTab, esAlta)
  const [deleteTarget, setDeleteTarget] = useState<Lote | null>(null)
  const [auditTarget, setAuditTarget] = useState<Lote | null>(null)
  const [form, setForm] = useState<LoteForm>(EMPTY_FORM)
  const [valorStr, setValorStr] = useState('')
  const [extensionStr, setExtensionStr] = useState('')
  const [colFilters, setColFilters] = useState<ColFilters>({})
  const [desistirConfirmOpen, setDesistirConfirmOpen] = useState(false)

  const STORAGE_KEY = `lotes_cols_v1_${userId}`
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

  // Maps
  const empresaMap  = useMemo(() => new Map(empresas.map((e)  => [e.codigo,  e.nombre])),  [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`,  p.nombre])),  [proyectos])
  const faseMap     = useMemo(() => new Map(fases.map((f)     => [`${f.empresa}-${f.proyecto}-${f.codigo}`,  f.nombre])),  [fases])

  // Cascada en formulario
  const proyectosFiltrados = useMemo(
    () => proyectos.filter((p) => p.empresa === form.empresa),
    [proyectos, form.empresa],
  )
  const fasesFiltradas = useMemo(
    () => fases.filter((f) => f.empresa === form.empresa && f.proyecto === form.proyecto),
    [fases, form.empresa, form.proyecto],
  )
  const manzanasFiltradas = useMemo(
    () => manzanas.filter((m) => m.empresa === form.empresa && m.proyecto === form.proyecto && m.fase === form.fase),
    [manzanas, form.empresa, form.proyecto, form.fase],
  )

  const medida = useMemo(
    () => fases.find((f) => f.codigo === form.fase)?.medida ?? '',
    [fases, form.fase],
  )

  const monedasDelProyecto = useMemo(
    () => proyectoMonedas.filter(
      (pm) => pm.empresa === form.empresa && pm.proyecto === form.proyecto && pm.activo === 1
    ),
    [proyectoMonedas, form.empresa, form.proyecto],
  )

  // Filtros tabla
  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => {
      const u = { ...prev }
      if (next.size === 0) delete u[col]
      else u[col] = next
      return u
    })
  }

  const uniqueEmpresaNames  = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? '')))].sort(), [filas, empresaMap])
  const uniqueProyectoNames = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? '')))].sort(), [filas, proyectoMap])
  const uniqueFaseNames     = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.fase_nombre, faseMap.get(`${r.empresa}-${r.proyecto}-${r.fase}`) ?? '')))].sort(), [filas, faseMap])
  const uniqueManzanaVals   = useMemo(() => [...new Set(filas.map((r) => r.manzana))].sort(),                         [filas])
  const uniqueMonedaVals    = useMemo(() => [...new Set(filas.map((r) => r.moneda))].sort(),                          [filas])
  const uniqueEstadoVals    = ['Disponible', 'Reservado', 'Vendido']

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return filas.filter((l) => {
      if (q &&
          !l.codigo.toLowerCase().includes(q) &&
          !l.manzana.toLowerCase().includes(q) &&
          !nombreDeLista(l.proyecto_nombre, proyectoMap.get(`${l.empresa}-${l.proyecto}`) ?? '').toLowerCase().includes(q) &&
          !nombreDeLista(l.fase_nombre, faseMap.get(`${l.empresa}-${l.proyecto}-${l.fase}`) ?? '').toLowerCase().includes(q)) return false
      return Object.entries(colFilters).every(([col, vals]) => {
        if (col === 'empresa')  return vals.has(nombreDeLista(l.empresa_nombre, empresaMap.get(l.empresa) ?? ''))
        if (col === 'proyecto') return vals.has(nombreDeLista(l.proyecto_nombre, proyectoMap.get(`${l.empresa}-${l.proyecto}`) ?? ''))
        if (col === 'fase')     return vals.has(nombreDeLista(l.fase_nombre, faseMap.get(`${l.empresa}-${l.proyecto}-${l.fase}`) ?? ''))
        if (col === 'manzana')  return vals.has(l.manzana)
        if (col === 'moneda')   return vals.has(l.moneda)
        if (col === '__estado') return vals.has(getLoteEstado(l.promesa, l.recibo_numero))
        return vals.has(String((l as Record<string, unknown>)[col] ?? ''))
      })
    })
  }, [filas, search, colFilters, empresaMap, proyectoMap, faseMap])

  const hasActiveFilters = Object.keys(colFilters).length > 0

  // -- Paginacion --------------------------------------------------------
  const PAGE_SIZE = 50
  const [page, setPage] = useState(0)
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const pagedRows = useMemo(
    () => filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [filtered, page],
  )

  // -- Keyboard cursor ----------------------------------------------------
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

  useEffect(() => {
    if (!viewTarget || viewTarget.recibo_numero === 0) { setReservaInfo(null); return }
    getLoteReservaInfo(viewTarget.empresa, viewTarget.proyecto, viewTarget.fase, viewTarget.manzana, viewTarget.codigo)
      .then(setReservaInfo)
      .catch(() => setReservaInfo(null))
  }, [viewTarget])

  // --- form helper ---

  const f = useCallback((key: string, value: unknown) => {
    limpiarCampoInvalido()
    const v = typeof value === 'string' && !SKIP_KEYS.has(key)
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((prev) => {
      const next = { ...prev, [key]: v }
      if (key === 'empresa') {
        const firstPro = proyectos.find((p) => p.empresa === (v as number))
        const pCod = firstPro?.codigo ?? 0
        const firstFa = fases.find((fa) => fa.empresa === (v as number) && fa.proyecto === pCod)
        const fCod = firstFa?.codigo ?? 0
        const firstMz = manzanas.find((m) => m.empresa === (v as number) && m.proyecto === pCod && m.fase === fCod)
        next.proyecto = pCod
        next.fase     = fCod
        next.manzana  = firstMz?.codigo ?? ''
        const predeterminada = proyectoMonedas.find((pm) => pm.empresa === (v as number) && pm.proyecto === pCod && pm.predeterminado === 1)
        next.moneda = predeterminada?.moneda ?? monedas[0]?.codigo ?? ''
      }
      if (key === 'proyecto') {
        const firstFa = fases.find((fa) => fa.empresa === prev.empresa && fa.proyecto === (v as number))
        const fCod = firstFa?.codigo ?? 0
        const firstMz = manzanas.find((m) => m.empresa === prev.empresa && m.proyecto === (v as number) && m.fase === fCod)
        next.fase    = fCod
        next.manzana = firstMz?.codigo ?? ''
        const predeterminada = proyectoMonedas.find((pm) => pm.empresa === prev.empresa && pm.proyecto === (v as number) && pm.predeterminado === 1)
        next.moneda = predeterminada?.moneda ?? monedas[0]?.codigo ?? ''
      }
      if (key === 'fase') {
        const firstMz = manzanas.find((m) => m.empresa === prev.empresa && m.proyecto === prev.proyecto && m.fase === (v as number))
        next.manzana = firstMz?.codigo ?? ''
      }
      return next
    })
  }, [proyectos, fases, manzanas, proyectoMonedas, monedas, limpiarCampoInvalido])

  // --- Abrir dialog ---


  const claveVer = dialogOpen && viewTarget ? `${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.fase}-${viewTarget.manzana}-${viewTarget.codigo}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerLote(viewTarget.empresa, viewTarget.proyecto, viewTarget.fase, viewTarget.manzana, viewTarget.codigo)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      setFilas((prev) => reemplazarFila(prev, (r) => `${r.empresa}-${r.proyecto}-${r.fase}-${r.manzana}-${r.codigo}`, row))
      if (editando) {
        setViewTarget((prev) => prev ? { ...prev, modifico_fecha: row.modifico_fecha } : row)
        return
      }
      setViewTarget(row)
    },
  })

  function openView(lote: Lote) {
    limpiarCampoInvalido()
    setActiveTab('general')
    setViewTarget(lote)
    setIsEditing(false)
    setDialogOpen(true)
  }

  function openCreate() {
    limpiarCampoInvalido()
    setActiveTab('general')
    const firstEmpresa = empresas[0]
    const empCod = firstEmpresa?.codigo ?? 0
    const firstProyecto = proyectos.find((p) => p.empresa === empCod)
    const proCod = firstProyecto?.codigo ?? 0
    const firstFase = fases.find((fa) => fa.empresa === empCod && fa.proyecto === proCod)
    const faCod = firstFase?.codigo ?? 0
    const firstManzana = manzanas.find((m) => m.empresa === empCod && m.proyecto === proCod && m.fase === faCod)

    const predeterminada = proyectoMonedas.find(
      (pm) => pm.empresa === empCod && pm.proyecto === proCod && pm.predeterminado === 1
    )
    const monedaDefault = predeterminada?.moneda ?? monedas[0]?.codigo ?? ''

    setForm({
      ...EMPTY_FORM,
      empresa:  empCod,
      proyecto: proCod,
      fase:     faCod,
      manzana:  firstManzana?.codigo ?? '',
      moneda:   monedaDefault,
    })
    setValorStr('')
    setExtensionStr('')
    setViewTarget(null)
    setIsEditing(true)
    setDialogOpen(true)
  }

  function startEdit() {
    if (!viewTarget) return
    limpiarCampoInvalido()
    setActiveTab('general')
    setForm({
      empresa:   viewTarget.empresa,
      proyecto:  viewTarget.proyecto,
      fase:      viewTarget.fase,
      manzana:   viewTarget.manzana,
      codigo:    viewTarget.codigo,
      moneda:    viewTarget.moneda,
      valor:     viewTarget.valor,
      extension: viewTarget.extension,
      finca:     viewTarget.finca  ?? '',
      folio:     viewTarget.folio  ?? '',
      libro:     viewTarget.libro  ?? '',
      norte:     viewTarget.norte  ?? '',
      sur:       viewTarget.sur    ?? '',
      este:      viewTarget.este   ?? '',
      oeste:     viewTarget.oeste  ?? '',
      otro:      viewTarget.otro   ?? '',
    })
    setValorStr(String(viewTarget.valor))
    setExtensionStr(String(viewTarget.extension))
    setIsEditing(true)
  }

  function cancelEdit() {
    limpiarCampoInvalido()
    if (viewTarget) setIsEditing(false)
    else setDialogOpen(false)
  }

  // --- Guardar ---

  function handleSave() {
    if (!form.empresa) { rechazar('empresa', 'Selecciona la empresa.'); return }
    if (!form.proyecto) { rechazar('proyecto', 'Selecciona el proyecto.'); return }
    if (!form.fase) { rechazar('fase', 'Selecciona la fase.'); return }
    if (!form.manzana.trim()) { rechazar('manzana', 'Selecciona la manzana.'); return }
    if (!viewTarget && !form.codigo.trim()) {
      rechazar('codigo', 'El codigo es requerido.')
      return
    }
    if (!form.moneda.trim()) { rechazar('moneda', 'Selecciona la moneda.'); return }
    const valorNum = parseFloat(valorStr)
    if (valorStr.trim() === '' || !Number.isFinite(valorNum)) {
      rechazar('valor', 'El precio de venta es requerido.')
      return
    }
    const extensionNum = parseFloat(extensionStr)
    if (extensionStr.trim() === '' || !Number.isFinite(extensionNum)) {
      rechazar('extension', 'La extension es requerida.')
      return
    }

    const valor     = valorNum
    const extension = extensionNum

    // Sin cambios: no ir a la base de datos
    if (viewTarget) {
      const sinCambios =
        form.moneda  === viewTarget.moneda        &&
        valor        === viewTarget.valor         &&
        extension    === viewTarget.extension     &&
        form.finca   === (viewTarget.finca  ?? '') &&
        form.folio   === (viewTarget.folio  ?? '') &&
        form.libro   === (viewTarget.libro  ?? '') &&
        form.norte   === (viewTarget.norte  ?? '') &&
        form.sur     === (viewTarget.sur    ?? '') &&
        form.este    === (viewTarget.este   ?? '') &&
        form.oeste   === (viewTarget.oeste  ?? '') &&
        form.otro    === (viewTarget.otro   ?? '')
      if (sinCambios) { setIsEditing(false); return }
    }

    const editing = viewTarget
    startTransition(async () => {
      if (editing) {
        const res = await updateLote(
          editing.empresa, editing.proyecto, editing.fase, editing.manzana, editing.codigo,
          { moneda: form.moneda, valor, finca: form.finca, folio: form.folio, libro: form.libro,
            extension, norte: form.norte, sur: form.sur, este: form.este, oeste: form.oeste, otro: form.otro },
          editing.modifico_fecha,
        )
        if (res.error) {
          if (res.error.includes('modificado por otro usuario')) setHadConflict(true)
          toast.error(res.error)
          return
        }
        if (!res.row) { toast.error('No se pudo recargar el registro.'); return }
        toast.success('Lote actualizado.')
        setViewTarget(res.row)
        setIsEditing(false)
        router.refresh()
      } else {
        const res = await createLote({ ...form, valor, extension })
        if (res.error) {
          if (res.error === 'Ya existe un lote con ese codigo.') rechazar('codigo', res.error)
          else toast.error(res.error)
          return
        }
        toast.success('Lote creado.')
        setDialogOpen(false)
        router.refresh()
      }
    })
  }

  // --- Desistir Reserva ---

  function handleDesistir() {
    if (!puedeModificar || !viewTarget || !reservaInfo?.reserva_numero) return
    startTransition(async () => {
      const res = await desistirReserva(
        viewTarget.empresa, viewTarget.proyecto, viewTarget.fase,
        viewTarget.manzana, viewTarget.codigo, reservaInfo.reserva_numero,
      )
      if (res.error) { toast.error(res.error); return }
      toast.success('Reserva desistida. El lote queda disponible.')
      setDesistirConfirmOpen(false)
      setDialogOpen(false)
      router.refresh()
    })
  }

  // --- Eliminar ---

  function handleDelete() {
    if (!deleteTarget) return
    startTransition(async () => {
      const res = await deleteLote(deleteTarget.empresa, deleteTarget.proyecto, deleteTarget.fase, deleteTarget.manzana, deleteTarget.codigo)
      if (res.error) { toast.error(res.error); return }
      toast.success('Lote eliminado.')
      setDeleteTarget(null)
      router.refresh()
    })
  }

  // --- Export CSV ---

  function exportCsv() {
    const SKIP_EXPORT = new Set(['cuenta', 'agrego_usuario', 'modifico_usuario'])
    const colsToExport = ['codigo', ...colPrefs
      .filter((p) => p.visible && p.key !== '__estado' && !SKIP_EXPORT.has(p.key) && p.key !== 'codigo')
      .map((p) => p.key)]
    const headers = colsToExport.map((k) => k === 'codigo' ? 'Codigo' : (ALL_COLUMNS.find((c) => c.key === k)?.label ?? k))
    const rows = filtered.map((l) =>
      colsToExport.map((k) => {
        if (k === 'empresa')  return nombreDeLista(l.empresa_nombre, empresaMap.get(l.empresa) ?? '')
        if (k === 'proyecto') return nombreDeLista(l.proyecto_nombre, proyectoMap.get(`${l.empresa}-${l.proyecto}`) ?? '')
        if (k === 'fase')     return nombreDeLista(l.fase_nombre, faseMap.get(`${l.empresa}-${l.proyecto}-${l.fase}`) ?? '')
        const v = (l as Record<string, unknown>)[k]
        return v ?? ''
      }),
    )
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const date = new Date().toISOString().slice(0, 10)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `lotes-${date}.csv`
    a.click()
  }

  // --- Column manager ---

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

  // --- Icon badge ---

  const iconBadgeBg = isEditing && viewTarget ? 'bg-amber-100' : 'bg-rose-100'
  const iconColor   = isEditing && viewTarget ? 'text-amber-600' : 'text-rose-600'
  const modalIcon   = isEditing && !viewTarget
    ? <Plus  className={`h-4 w-4 ${iconColor}`} />
    : isEditing
    ? <Pencil className={`h-4 w-4 ${iconColor}`} />
    : <MapPin className={`h-4 w-4 ${iconColor}`} />

  function getMedida(faseCode: number) {
    return fases.find((f) => f.codigo === faseCode)?.medida ?? ''
  }

  // --- Render ---

  function pasoGeneral() {
    return (
    <>
              {!isEditing && viewTarget ? (
                <div className="flex gap-6 items-start">
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="IDENTIFICACION">
                      <div className="col-span-2"><ViewField locked label="Empresa"  value={nombreLeido(viewTarget.empresa_nombre, empresaMap.get(viewTarget.empresa)   ?? '')} /></div>
                      <div className="col-span-2"><ViewField locked label="Proyecto" value={nombreLeido(viewTarget.proyecto_nombre, proyectoMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}`) ?? '')} /></div>
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <div className="col-span-2"><ViewField locked label="Fase" value={nombreLeido(viewTarget.fase_nombre, faseMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.fase}`) ?? '')} /></div>
                        <ViewField locked label="Manzana" value={viewTarget.manzana} />
                        <ViewField locked label="Lote" value={viewTarget.codigo} />
                      </div>
                    </SegmentCard>
                    <SegmentCard label="GENERAL">
                      <div className="grid gap-1">
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda</span>
                        <div className="flex items-center rounded-none bg-transparent border-0 border-b border-primary/50 px-2" style={{ height: 'var(--ui-field-height)' }}>
                          {(() => {
                            const flag = CURRENCY_FLAG_MAP.get(viewTarget.moneda)
                            return flag ? (
                              <span className="flex items-center gap-1.5 font-medium text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}>
                                <img src={`https://flagcdn.com/w20/${flag}.png`} alt={flag} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                {viewTarget.moneda}
                              </span>
                            ) : <span className="block font-medium text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}>{viewTarget.moneda}</span>
                          })()}
                        </div>
                      </div>
                      <ViewField label="Precio Venta" value={viewTarget.valor ? fmt(viewTarget.valor) : ''} />
                      <ViewField label="Extension" value={viewTarget.extension ? `${fmt(viewTarget.extension)} ${getMedida(viewTarget.fase)}` : ''} />
                    </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="REGISTRO">
                      <ViewField label="Finca" value={viewTarget.finca} />
                      <ViewField label="Folio" value={viewTarget.folio} />
                      <ViewField label="Libro" value={viewTarget.libro} />
                    </SegmentCard>
                    <SegmentCard label="COLINDANCIAS">
                      <ViewField label="Norte" value={viewTarget.norte} />
                      <ViewField label="Sur"   value={viewTarget.sur}   />
                      <ViewField label="Este"  value={viewTarget.este}  />
                      <ViewField label="Oeste" value={viewTarget.oeste} />
                      <ViewField label="Otros" value={viewTarget.otro}  />
                    </SegmentCard>
                  </div>
                </div>
              ) : (
                <div className="flex gap-6 items-start">
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="IDENTIFICACION">
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="empresa" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Empresa <RequiredMark /></Label>
                      <Select value={String(form.empresa)} onValueChange={(v) => f('empresa', Number(v))} disabled={!!viewTarget}>
                        <SelectTrigger id="empresa" aria-invalid={campoInvalido?.id === 'empresa' || undefined} variant="l-border" className="w-full">
                          <SelectValue placeholder="Selecciona empresa">
                            {(v: string) => v && v !== '0' ? (empresaMap.get(Number(v)) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {empresas.map((e) => <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="empresa" campo={campoInvalido} />
                    </div>
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="proyecto" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Proyecto <RequiredMark /></Label>
                      <Select value={String(form.proyecto)} onValueChange={(v) => f('proyecto', Number(v))} disabled={!!viewTarget}>
                        <SelectTrigger id="proyecto" aria-invalid={campoInvalido?.id === 'proyecto' || undefined} variant="l-border" className="w-full">
                          <SelectValue placeholder="Selecciona proyecto">
                            {(v: string) => v && v !== '0' ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {proyectosFiltrados.map((p) => <SelectItem key={p.codigo} value={String(p.codigo)}>{p.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="proyecto" campo={campoInvalido} />
                    </div>
                    <div className="col-span-2 grid grid-cols-4 gap-2 [&>*]:min-w-0">
                    <div className="col-span-2 grid min-w-0 gap-1">
                      <Label htmlFor="fase" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Fase <RequiredMark /></Label>
                      <Select value={String(form.fase)} onValueChange={(v) => f('fase', Number(v))} disabled={!!viewTarget}>
                        <SelectTrigger id="fase" aria-invalid={campoInvalido?.id === 'fase' || undefined} variant="l-border" className="w-full">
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
                    <div className="grid min-w-0 gap-1">
                      <Label htmlFor="manzana" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Manzana <RequiredMark /></Label>
                      <Select value={form.manzana} onValueChange={(v) => f('manzana', v)} disabled={!!viewTarget}>
                        <SelectTrigger id="manzana" aria-invalid={campoInvalido?.id === 'manzana' || undefined} variant="l-border" className="w-full">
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
                    {!viewTarget ? (
                      <div className="grid min-w-0 gap-1">
                        <Label htmlFor="codigo" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Lote <RequiredMark /></Label>
                        <Input variant="l-border" id="codigo" aria-invalid={campoInvalido?.id === 'codigo' || undefined} value={form.codigo} onChange={(e) => f('codigo', e.target.value)} placeholder="Ej: L-001" />
                        <MensajeCampo id="codigo" campo={campoInvalido} />
                      </div>
                    ) : (
                      <LockedField label="Lote" value={viewTarget.codigo} />
                    )}
                    </div>
                    </SegmentCard>
                    <SegmentCard label="GENERAL">
                    <div className="grid gap-1">
                      <Label htmlFor="moneda" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda <RequiredMark /></Label>
                      <Select value={form.moneda} onValueChange={(v) => f('moneda', v)}>
                        <SelectTrigger id="moneda" aria-invalid={campoInvalido?.id === 'moneda' || undefined} variant="l-border" className="w-full">
                          <SelectValue placeholder="Selecciona moneda">
                            {(v: string) => {
                              const flag = CURRENCY_FLAG_MAP.get(v)
                              return flag ? (
                                <span className="flex items-center gap-1.5">
                                  <img src={`https://flagcdn.com/w20/${flag}.png`} alt={flag} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                  {v}
                                </span>
                              ) : v || null
                            }}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {monedasDelProyecto.map((pm) => {
                            const flag = CURRENCY_FLAG_MAP.get(pm.moneda)
                            return (
                              <SelectItem key={pm.moneda} value={pm.moneda}>
                                {flag ? (
                                  <span className="flex items-center gap-2">
                                    <img src={`https://flagcdn.com/w20/${flag}.png`} alt={flag} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                    {pm.moneda}
                                  </span>
                                ) : pm.moneda}
                              </SelectItem>
                            )
                          })}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="moneda" campo={campoInvalido} />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="valor" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Precio Venta <RequiredMark /></Label>
                      <Input variant="l-border" id="valor" aria-invalid={campoInvalido?.id === 'valor' || undefined} type="number" min={0} step="0.01" value={valorStr} onChange={(e) => { limpiarCampoInvalido(); setValorStr(e.target.value) }} placeholder="0.00" />
                      <MensajeCampo id="valor" campo={campoInvalido} />
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor="extension" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Extension <RequiredMark /></Label>
                      <div className="flex gap-2 items-center">
                        <Input variant="l-border" id="extension" aria-invalid={campoInvalido?.id === 'extension' || undefined} type="number" min={0} step="0.01" value={extensionStr} onChange={(e) => { limpiarCampoInvalido(); setExtensionStr(e.target.value) }} placeholder="0.00" className="flex-1" />
                        {medida && <span className="text-sm text-muted-foreground whitespace-nowrap shrink-0">{medida}</span>}
                      </div>
                      <MensajeCampo id="extension" campo={campoInvalido} />
                    </div>
                    </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="REGISTRO">
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Finca</Label>
                      <Input variant="l-border" value={form.finca ?? ''} onChange={(e) => f('finca', e.target.value)} placeholder="No. de finca" />
                    </div>
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Folio</Label>
                      <Input variant="l-border" value={form.folio ?? ''} onChange={(e) => f('folio', e.target.value)} placeholder="No. de folio" />
                    </div>
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Libro</Label>
                      <Input variant="l-border" value={form.libro ?? ''} onChange={(e) => f('libro', e.target.value)} placeholder="No. de libro" />
                    </div>
                    </SegmentCard>
                    <SegmentCard label="COLINDANCIAS">
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Norte</Label>
                      <Input variant="l-border" value={form.norte ?? ''} onChange={(e) => f('norte', e.target.value)} placeholder="Colindancia norte" />
                    </div>
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Sur</Label>
                      <Input variant="l-border" value={form.sur ?? ''} onChange={(e) => f('sur', e.target.value)} placeholder="Colindancia sur" />
                    </div>
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Este</Label>
                      <Input variant="l-border" value={form.este ?? ''} onChange={(e) => f('este', e.target.value)} placeholder="Colindancia este" />
                    </div>
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Oeste</Label>
                      <Input variant="l-border" value={form.oeste ?? ''} onChange={(e) => f('oeste', e.target.value)} placeholder="Colindancia oeste" />
                    </div>
                    <div className="grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Otros</Label>
                      <Input variant="l-border" value={form.otro ?? ''} onChange={(e) => f('otro', e.target.value)} placeholder="Otras colindancias" />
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

      {/* -- Header -- */}
      <div className={`${LIST_BLOCK} flex items-start justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-rose-100 p-2.5">
            <MapPin className="h-5 w-5 text-rose-600" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Lotes</h1>
            <p className="text-sm text-muted-foreground">Administra los lotes dentro de las manzanas de cada proyecto</p>
          </div>
        </div>
        {puedeAgregar && (
          <Button onClick={openCreate} className="gap-2 bg-rose-600 hover:bg-rose-700 text-white">
            <Plus className="h-4 w-4" />
            Nuevo Lote
          </Button>
        )}
      </div>

      {/* -- Toolbar -- */}
      <div className={`${LIST_BLOCK} flex items-center justify-between gap-3 flex-wrap`}>
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <div className="relative max-w-sm">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input variant="l-border"
              placeholder="Buscar lotes..."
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
          <Button variant="outline" size="sm" onClick={exportCsv}>Exportar CSV</Button>
          <ColumnManager prefs={colPrefs} onToggle={toggleCol} onMove={moveCol} onReset={resetCols} />
        </div>
      </div>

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
                <span className="text-xs font-medium text-muted-foreground">Codigo</span>
              </TableHead>
              {colPrefs.filter((p) => p.visible).map((pref) => {
                const col = ALL_COLUMNS.find((c) => c.key === pref.key)!
                const filterValues =
                  pref.key === 'empresa'  ? uniqueEmpresaNames  :
                  pref.key === 'proyecto' ? uniqueProyectoNames :
                  pref.key === 'fase'     ? uniqueFaseNames     :
                  pref.key === 'manzana'  ? uniqueManzanaVals   :
                  pref.key === 'moneda'   ? uniqueMonedaVals    :
                  pref.key === '__estado' ? uniqueEstadoVals    : null
                return (
                  <TableHead key={pref.key} className={`${LIST_HEAD} whitespace-nowrap${col.numeric ? ' text-right' : ''}`}>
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
                    ? 'No se encontraron lotes con ese criterio.'
                    : 'Todavia no hay lotes. Haz clic en "Nuevo Lote" para comenzar.'}
                </TableCell>
              </TableRow>
            ) : (
              pagedRows.map((lote, rowIdx) => {
                const globalIdx = page * PAGE_SIZE + rowIdx
                const estado = getLoteEstado(lote.promesa, lote.recibo_numero)
                const estadoBadge = LOTE_ESTADO_BADGE[estado]
                const isActive = cursorIdx === globalIdx
                return (
                  <TableRow
                    key={`${lote.empresa}-${lote.proyecto}-${lote.fase}-${lote.manzana}-${lote.codigo}`}
                    className={`group cursor-pointer transition-colors ${isActive ? 'bg-rose-50 dark:bg-rose-950/30' : 'hover:bg-muted/40'}`}
                    onClick={() => setCursorIdx(globalIdx)}
                    onDoubleClick={() => openView(lote)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-rose-50 dark:bg-rose-950/30 border-l-[3px] border-l-rose-600 text-rose-700 dark:text-rose-400 font-semibold'
                        : 'bg-card text-muted-foreground group-hover:bg-muted/40'
                    }`}>
                      {lote.codigo}
                    </TableCell>
                    {colPrefs.filter((p) => p.visible).map((pref) => {
                      switch (pref.key) {
                        case 'empresa':
                          return <TableCell key="empresa"  className="whitespace-nowrap">{nombreDeLista(lote.empresa_nombre, empresaMap.get(lote.empresa) ?? lote.empresa)}</TableCell>
                        case 'proyecto':
                          return <TableCell key="proyecto" className="whitespace-nowrap">{nombreDeLista(lote.proyecto_nombre, proyectoMap.get(`${lote.empresa}-${lote.proyecto}`) ?? lote.proyecto)}</TableCell>
                        case 'fase':
                          return <TableCell key="fase"     className="whitespace-nowrap">{nombreDeLista(lote.fase_nombre, faseMap.get(`${lote.empresa}-${lote.proyecto}-${lote.fase}`) ?? lote.fase)}</TableCell>
                        case 'manzana':
                          return <TableCell key="manzana">{lote.manzana}</TableCell>
                        case 'moneda': {
                          const flag = CURRENCY_FLAG_MAP.get(lote.moneda)
                          return (
                            <TableCell key="moneda" className="text-muted-foreground">
                              {flag ? (
                                <span className="flex items-center gap-1.5">
                                  <img src={`https://flagcdn.com/w20/${flag}.png`} alt={flag} width={20} height={14} className="object-cover rounded-sm shrink-0" />
                                  {lote.moneda}
                                </span>
                              ) : lote.moneda || '\u2014'}
                            </TableCell>
                          )
                        }
                        case 'valor':
                          return <TableCell key="valor"     className="tabular-nums text-right">{fmt(lote.valor)}</TableCell>
                        case 'extension':
                          return <TableCell key="extension" className="tabular-nums text-right whitespace-nowrap">{fmt(lote.extension)} {getMedida(lote.fase)}</TableCell>
                        case '__estado':
                          return (
                            <TableCell key="__estado">
                              <Badge variant={estadoBadge.variant} className={estadoBadge.className}>{estado}</Badge>
                            </TableCell>
                          )
                        default: {
                          const v = (lote as Record<string, unknown>)[pref.key]
                          return <TableCell key={pref.key}>{v != null ? String(v) : '\u2014'}</TableCell>
                        }
                      }
                    })}
                    <TableCell className={`sticky right-0 z-10 transition-colors ${isActive ? 'bg-rose-50 dark:bg-rose-950/30' : 'bg-card group-hover:bg-muted/40'}`}>
                      <button
                        type="button"
                        onClick={() => openView(lote)}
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

      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <p className="text-xs text-muted-foreground">
          {filtered.length > 0
            ? `${page * PAGE_SIZE + 1}\u2013${Math.min((page + 1) * PAGE_SIZE, filtered.length)} de ${filtered.length} lote${filtered.length !== 1 ? 's' : ''}`
            : '0 lotes'}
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

      {/* Dialog crear / ver / editar */}
      <Dialog
        modal={false}
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && (deleteTarget !== null || auditTarget !== null || desistirConfirmOpen)) return
          setDialogOpen(open)
          if (!open) {
            setIsEditing(false)
            if (hadConflict) { setHadConflict(false); router.refresh() }
          }
        }}
      >
        <DialogContent className={`flex flex-col w-[90vw] sm:max-w-[64rem] h-[700px] max-h-[90vh] overflow-hidden ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-rose-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${iconBadgeBg}`}>{modalIcon}</div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Lotes
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {esAlta ? (
            <FormWizard steps={PASOS_GENERAL} value={activeTab} onValueChange={setActiveTab} maxIndice={wizard.maxIndice} className="mt-0.5 flex flex-col flex-1 min-h-0" contenidoClassName="mt-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
              {pasoGeneral()}
            </FormWizard>
          ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-0.5 flex flex-col flex-1 min-h-0">
            <div className={`-mx-4 -mt-4 shrink-0 border-b px-4 py-2 ${FRANJA_BLANCA}`}><TabsList variant="line" className="bg-transparent">
              <TabsTrigger value="general" className={CLASE_PESTANA_MODAL}>
                <MapPin className="h-3.5 w-3.5" /> General
              </TabsTrigger>
              {!isEditing && viewTarget && (
                <TabsTrigger value="promesas" className={CLASE_PESTANA_MODAL}>
                  <ClipboardList className="h-3.5 w-3.5" /> Promesas
                </TabsTrigger>
              )}
            </TabsList></div>

            {/* Tab General */}
            <TabsContent value="general" className="mt-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
{pasoGeneral()}
</TabsContent>

            {/* Tab Promesas — solo en modo Ver */}
            {!isEditing && viewTarget && (
              <TabsContent value="promesas" className="mt-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
                <div className="flex gap-6 items-start">
                  {/* Columna izquierda — RESERVA */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="RESERVA">
                      <div className="col-span-2 grid grid-cols-4 gap-2">
                        <ViewField locked
                          label="Reserva"
                          value={viewTarget.recibo_numero > 0 ? (reservaInfo?.reserva_numero ? String(reservaInfo.reserva_numero) : '') : ''}
                        />
                        <div className="col-span-3">
                          <ViewField locked
                            label="Nombre"
                            value={viewTarget.recibo_numero > 0 ? (reservaInfo?.cliente_nombre ?? '') : ''}
                          />
                        </div>
                      </div>
                      <div className="col-span-2 grid grid-cols-3 gap-2">
                        <ViewField locked
                          label="Recibo"
                          value={textoRecibo(viewTarget.recibo_serie, viewTarget.recibo_numero)}
                        />
                        <ViewField locked
                          label="Fecha"
                          value={viewTarget.recibo_numero > 0 ? (reservaInfo?.fecha ?? '') : ''}
                        />
                        <ViewField locked
                          label="Monto Recibo"
                          value={viewTarget.recibo_numero > 0 && reservaInfo ? textoMontoRecibo(reservaInfo.moneda, reservaInfo.monto) : ''}
                        />
                      </div>
                    </SegmentCard>
                  </div>
                  <div className="w-px self-stretch bg-primary/30" />
                  {/* Columna derecha — reservada para contenido futuro */}
                  <div className="flex-1" />
                </div>
              </TabsContent>
            )}
          </Tabs>
          )}

          <DialogFooter className={`mt-4 shrink-0 ${FRANJA_BLANCA}`}>
            {!isEditing && viewTarget ? (
              <div className="flex w-full items-center gap-1">
                <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setAuditTarget(viewTarget)}>
                  <History className="mr-1.5 h-3.5 w-3.5" /> Historial
                </Button>
                {viewTarget.recibo_numero > 0 && !!reservaInfo?.reserva_numero && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className={CLASE_BOTON_PELIGRO}
                    onClick={() => setDesistirConfirmOpen(true)}
                    disabled={!puedeModificar || isPending}
                  >
                    <Ban className="mr-1.5 h-3.5 w-3.5" /> Desistir Reserva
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
              />
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog eliminar */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar lote?</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              Esta accion no se puede deshacer. Se eliminara permanentemente el lote{' '}
              <strong>{deleteTarget?.codigo}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className={CLASE_BOTON_CONFIRMAR}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirm desistir */}
      <AlertDialog open={desistirConfirmOpen} onOpenChange={setDesistirConfirmOpen}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Desistir reserva?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                La reserva <strong className="font-semibold text-foreground">{reservaInfo?.reserva_numero ?? ''}</strong> del lote <strong className="font-semibold text-foreground">{viewTarget?.codigo ?? ''}</strong> cambiará a estado <strong className="font-semibold text-foreground">Desistida</strong> y el lote quedará disponible.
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
              disabled={isPending}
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
          tabla="t_lote"
          cuenta={auditTarget.cuenta}
          registroId={{ empresa: auditTarget.empresa, proyecto: auditTarget.proyecto, fase: auditTarget.fase, manzana: auditTarget.manzana, codigo: auditTarget.codigo }}
          titulo={auditTarget.codigo}
        />
      )}
    </div>
  )
}
