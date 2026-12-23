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
import {
  Pencil, Trash2, Plus, Search, Eye,
  History, Settings2, ChevronDown, ChevronUp, X, Tags, Download, MapPin, Check,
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
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { FormWizard, PASOS_GENERAL, useWizardNav, WizardAltaActions } from '@/components/ui/form-wizard'
import { createTipoIngreso, updateTipoIngreso, deleteTipoIngreso,
  obtenerTipoIngreso,
} from '@/app/actions/tipos-ingresos'
import type { TipoIngreso, TipoIngresoForm } from '@/lib/types/tipos-ingresos'
import type { Empresa, Proyecto, Moneda, ProyectoMoneda } from '@/lib/types/proyectos'
import { jaroWinkler, toDbString } from '@/lib/utils'
import { useCampoInvalido } from '@/lib/campo-invalido'
import { ViewField, LockedField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO, FOCO_LINEA } from '@/lib/modal-look'

// ─── Constants ─────────────────────────────────────────────────────────────

const FORMA_CALCULO_OTROS: Record<number, string> = {
  1: 'Monto Mensual Fijo',
  2: '% (Anual) Precio Lote',
  3: '% (Anual) Precio Lote - Enganche',
  4: '% (Anual) Saldo Capital',
  5: '% Capital Cuota',
}

const CURRENCY_FLAG_MAP = new Map<string, string>([
  ['ARS', 'ar'], ['BOB', 'bo'], ['BRL', 'br'], ['CAD', 'ca'],
  ['CLP', 'cl'], ['COP', 'co'], ['CRC', 'cr'], ['CUP', 'cu'],
  ['DOP', 'do'], ['EUR', 'eu'], ['GBP', 'gb'], ['GTQ', 'gt'],
  ['HNL', 'hn'], ['MXN', 'mx'], ['NIO', 'ni'], ['PAB', 'pa'],
  ['PEN', 'pe'], ['PYG', 'py'], ['SVC', 'sv'], ['USD', 'us'],
  ['UYU', 'uy'], ['VES', 've'],
])

const NEVER_EXPORT = new Set(['cuenta', 'agrego_usuario', 'modifico_usuario'])

const fmt = (n: number) =>
  n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// ─── Helpers ───────────────────────────────────────────────────────────────

type ColFilters = Record<string, Set<string>>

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
          {isFiltered && <button type="button" onClick={() => onChange(new Set())} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><X className="h-3 w-3" /> Limpiar</button>}
        </div>
        <div className="max-h-48 overflow-y-auto space-y-1">
          {values.map((v) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-accent">
              <Checkbox checked={active.has(v)} onCheckedChange={(checked: boolean) => { const next = new Set(active); checked ? next.add(v) : next.delete(v); onChange(next) }} />
              <span className="truncate">{v || '(vacio)'}</span>
            </label>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
// ─── Column definitions ────────────────────────────────────────────────────

type ColDef  = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }

const ALL_COLUMNS: ColDef[] = [
  { key: 'empresa',  label: 'Empresa',  defaultVisible: false },
  { key: 'proyecto', label: 'Proyecto', defaultVisible: true  },
  { key: 'moneda',   label: 'Moneda',   defaultVisible: true  },
  { key: 'nombre',   label: 'Nombre',   defaultVisible: true  },
  { key: 'activo',   label: 'Activo',   defaultVisible: true  },
]

const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))

const COL_LABELS: Record<string, string> = Object.fromEntries(
  [{ key: 'codigo', label: 'Codigo' }, ...ALL_COLUMNS].map((c) => [c.key, c.label])
)

function formatCsvCell(value: unknown): string {
  const str = value == null ? '' : String(value)
  return str.includes(',') || str.includes('\n') || str.includes('"')
    ? `"${str.replace(/"/g, '""')}"` : str
}

function exportCsv(rows: (TipoIngreso & NombresVer)[], colPrefs: ColPref[], empresaMap: Map<number, string>, proyectoMap: Map<string, string>) {
  const keys = ['codigo', ...colPrefs.filter((c) => c.visible).map((c) => c.key)]
    .filter((k) => !NEVER_EXPORT.has(k))
  const headers = keys.map((k) => COL_LABELS[k] ?? k)
  const lines = [
    headers.join(','),
    ...rows.map((r) => keys.map((k) => {
      if (k === 'empresa') return formatCsvCell(nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? r.empresa))
      if (k === 'proyecto') return formatCsvCell(nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? r.proyecto))
      return formatCsvCell(r[k as keyof TipoIngreso])
    }).join(',')),
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `tipos-ingresos-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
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

// ─── Defaults ──────────────────────────────────────────────────────────────

const EMPTY_FORM: TipoIngresoForm = {
  empresa: 0,
  proyecto: 0,
  nombre: '',
  etiqueta: '',
  forma_pago: 0,
  moneda: '',
  monto: 0,
  hasta_monto: 0,
  facturacion_item: '',
  facturacion_descripcion: '',
  mora: 0,
  impuesto: 0,
  editable: 0,
  activo: 1,
}

// SKIP_KEYS: campos de texto que NO deben convertirse a mayusculas.
// etiqueta: spec dice NO uppercase, SI quitar tildes (ver handler especifico abajo).
const SKIP_KEYS = new Set<keyof TipoIngresoForm>(['etiqueta', 'moneda'])

// ─── Client component ──────────────────────────────────────────────────────

export function TiposIngresosClient({
  initialData,
  empresas,
  proyectos,
  monedas,
  proyectoMonedas,
  puedeAgregar,
  puedeModificar,
  puedeEliminar,
  userId,
}: {
  initialData: (TipoIngreso & NombresVer)[]
  empresas: Empresa[]
  proyectos: Proyecto[]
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
  const tableRef = useRef<HTMLDivElement>(null)
  const STORAGE_KEY = `tipos_ingresos_cols_v1_${userId}`

  // ── Table state ──────────────────────────────────────────────────────────
  const [search, setSearch]       = useState('')
  const [cursorIdx, setCursorIdx] = useState<number | null>(null)
  const [colFilters, setColFilters] = useState<ColFilters>({})
  const [colPrefs, setColPrefs] = useState<ColPref[]>(DEFAULT_PREFS)

  // ── Dialog state ─────────────────────────────────────────────────────────
  const [dialogOpen, setDialogOpen]     = useState(false)
  const [isEditing, setIsEditing]       = useState(false)
  const [hadConflict, setHadConflict]   = useState(false)
  const [viewTarget, setViewTarget]     = useState<(TipoIngreso & NombresVer) | null>(null)
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_GENERAL, activeTab, setActiveTab, esAlta)
  const [deleteTarget, setDeleteTarget] = useState<TipoIngreso | null>(null)
  const [eliminarComentario, setEliminarComentario] = useState('')
  const [auditTarget, setAuditTarget]   = useState<TipoIngreso | null>(null)
  const [similarWarning, setSimilarWarning] = useState<string[]>([])
  const [form, setForm]                 = useState<TipoIngresoForm>(EMPTY_FORM)

  // Actualiza un campo del form. Para campos string: elimina tildes y convierte
  // a mayusculas, excepto las keys en SKIP_KEYS.
  function f(key: keyof TipoIngresoForm, value: string | number) {
    limpiarCampoInvalido()
    const v = typeof value === 'string' && !SKIP_KEYS.has(key)
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((p) => ({ ...p, [key]: v }))
  }

  // ── Virtual form state (forma pago) ──────────────────────────────────────
  const [modo, setModo] = useState<'eventual' | 'estado_cuenta'>('eventual')
  const [eventualMoneda, setEventualMoneda]         = useState('')
  const [eventualMonto, setEventualMonto]           = useState(0)
  const [estadoCuentaMoneda, setEstadoCuentaMoneda] = useState('')
  const [estadoCuentaMonto, setEstadoCuentaMonto]   = useState(0)
  const [formaCalculo, setFormaCalculo]             = useState(1)
  const [hastaMonto, setHastaMonto]                 = useState(0)

  // ── Derived ──────────────────────────────────────────────────────────────
  const empresaMap  = useMemo(() => new Map(empresas.map((e) => [e.codigo, e.nombre])), [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`, p.nombre])), [proyectos])
  const proyectoDefaultMoneda = useCallback((empresaCodigo: number, proyectoCodigo: number) => {
    return proyectoMonedas.find((pm) => pm.empresa === empresaCodigo && pm.proyecto === proyectoCodigo && pm.predeterminado === 1)?.moneda
      ?? proyectoMonedas.find((pm) => pm.empresa === empresaCodigo && pm.proyecto === proyectoCodigo && pm.activo === 1)?.moneda
      ?? (monedas[0]?.codigo ?? '')
  }, [proyectoMonedas, monedas])

  const proyectosFiltrados = useMemo(
    () => proyectos.filter((p) => p.empresa === form.empresa),
    [proyectos, form.empresa],
  )

  const montoLabel = formaCalculo === 1 ? 'Monto' : 'Porcentaje (%)'

  // ── Column prefs persistence ──────────────────────────────────────────────
  // Cargar preferencias guardadas al montar (solo client-side, evita hydration mismatch)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored) as ColPref[]
        const allKeys = ALL_COLUMNS.map((c) => c.key)
        const hasAll = allKeys.every((k) => parsed.some((p) => p.key === k))
        if (hasAll) setColPrefs(parsed)
      }
    } catch { /* ignore */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(colPrefs)) } catch { /* ignore */ }
  }, [colPrefs, STORAGE_KEY])

  function toggleColPref(key: string) {
    setColPrefs((prev) => prev.map((p) => p.key === key ? { ...p, visible: !p.visible } : p))
  }
  function moveColPref(key: string, dir: -1 | 1) {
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
  function resetColPrefs() { setColPrefs(DEFAULT_PREFS) }

  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => { const u = { ...prev }; if (next.size === 0) delete u[col]; else u[col] = next; return u })
  }

  const hasActiveFilters = Object.keys(colFilters).length > 0

  // ── Unique filter values ──────────────────────────────────────────────────
  const uniqueEmpresaNames  = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? '')))].sort(), [filas, empresaMap])
  const uniqueProyectoNames = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? '')))].sort(), [filas, proyectoMap])
  const uniqueNombreValues  = useMemo(() => [...new Set(filas.map((r) => r.nombre))].sort(), [filas])
  const uniqueMonedaValues  = useMemo(() => [...new Set(filas.map((r) => r.moneda))].sort(), [filas])

  // ── Filtering pipeline ────────────────────────────────────────────────────
  const visibleCols = useMemo(() => colPrefs.filter((p) => p.visible), [colPrefs])

  const afterSearch = useMemo(() => {
    const q = search.toLowerCase()
    if (!q) return filas
    return filas.filter((r) =>
      r.nombre.toLowerCase().includes(q) ||
      r.etiqueta.toLowerCase().includes(q) ||
      String(r.codigo).includes(q)
    )
  }, [filas, search])

  const filtered = useMemo(() => {
    let rows = afterSearch
    for (const [col, active] of Object.entries(colFilters)) {
      if (active.size === 0) continue
      rows = rows.filter((r) => {
        if (col === 'empresa')  return active.has(nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? ''))
        if (col === 'proyecto') return active.has(nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? ''))
        if (col === 'moneda')   return active.has(r.moneda)
        if (col === 'nombre')   return active.has(r.nombre)
        return active.has(String(r[col as keyof TipoIngreso]))
      })
    }
    return rows
  }, [afterSearch, colFilters, empresaMap, proyectoMap])

  // ── Keyboard navigation ───────────────────────────────────────────────────
  const handleTableKeyDown = useCallback((e: React.KeyboardEvent) => {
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
    }
  }, [filtered, cursorIdx])

  // ── Dialog helpers ────────────────────────────────────────────────────────

  const claveVer = dialogOpen && viewTarget ? `${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.codigo}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerTipoIngreso(viewTarget.empresa, viewTarget.proyecto, viewTarget.codigo)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      setFilas((prev) => reemplazarFila(prev, (r) => `${r.empresa}-${r.proyecto}-${r.codigo}`, row))
      if (editando) {
        setViewTarget((prev) => prev ? { ...prev, modifico_fecha: row.modifico_fecha } : row)
        return
      }
      setViewTarget(row)
    },
  })

  function openView(row: TipoIngreso) {
    limpiarCampoInvalido()
    setActiveTab('general')
    setViewTarget(row)
    setIsEditing(false)
    setHadConflict(false)
    setDialogOpen(true)
  }

  function openCreate() {
    limpiarCampoInvalido()
    setActiveTab('general')
    const firstEmpresa = empresas[0]?.codigo ?? 0
    const firstProyecto = proyectos.find((p) => p.empresa === firstEmpresa)?.codigo ?? 0
    const defaultMoneda = proyectoDefaultMoneda(firstEmpresa, firstProyecto)
    setViewTarget(null)
    setIsEditing(true)
    setHadConflict(false)
    setForm({ ...EMPTY_FORM, empresa: firstEmpresa, proyecto: firstProyecto })
    setModo('eventual')
    setEventualMoneda(defaultMoneda)
    setEventualMonto(0)
    setEstadoCuentaMoneda(defaultMoneda)
    setEstadoCuentaMonto(0)
    setFormaCalculo(1)
    setHastaMonto(0)
    setDialogOpen(true)
  }

  function startEdit() {
    limpiarCampoInvalido()
    setActiveTab('general')
    if (!viewTarget) return
    setIsEditing(true)
    setForm({
      empresa: viewTarget.empresa,
      proyecto: viewTarget.proyecto,
      nombre: viewTarget.nombre,
      etiqueta: viewTarget.etiqueta,
      forma_pago: viewTarget.forma_pago,
      moneda: viewTarget.moneda,
      monto: viewTarget.monto,
      hasta_monto: viewTarget.hasta_monto,
      facturacion_item: viewTarget.facturacion_item ?? '',
      facturacion_descripcion: viewTarget.facturacion_descripcion ?? '',
      mora: viewTarget.mora,
      impuesto: viewTarget.impuesto,
      editable: viewTarget.editable,
      activo: viewTarget.activo,
    })
    // Reconstruct virtual state from forma_pago
    if (viewTarget.forma_pago === 0) {
      setModo('eventual')
      setEventualMoneda(viewTarget.moneda)
      setEventualMonto(viewTarget.monto)
      setEstadoCuentaMoneda(proyectoDefaultMoneda(viewTarget.empresa, viewTarget.proyecto))
      setEstadoCuentaMonto(0)
      setFormaCalculo(1)
      setHastaMonto(0)
    } else {
      setModo('estado_cuenta')
      setFormaCalculo(viewTarget.forma_pago)
      setEstadoCuentaMoneda(viewTarget.moneda)
      setEstadoCuentaMonto(viewTarget.monto)
      setHastaMonto(viewTarget.hasta_monto)
      setEventualMoneda(proyectoDefaultMoneda(viewTarget.empresa, viewTarget.proyecto))
      setEventualMonto(0)
    }
  }

  function cancelEdit() {
    limpiarCampoInvalido()
    if (viewTarget) {
      setIsEditing(false)
    } else {
      setDialogOpen(false)
    }
  }

  // ── Save ─────────────────────────────────────────────────────────────────
  function doSave() {
    // Map virtual → DB fields
    const finalForm: TipoIngresoForm = {
      ...form,
      forma_pago: modo === 'eventual' ? 0 : formaCalculo,
      monto:      modo === 'eventual' ? eventualMonto : estadoCuentaMonto,
      moneda:     modo === 'eventual' ? eventualMoneda : estadoCuentaMoneda,
      hasta_monto: modo === 'eventual' ? 0 : hastaMonto,
    }

    // Sin cambios: no ir a la base de datos
    if (viewTarget) {
      const sinCambios =
        finalForm.nombre              === viewTarget.nombre              &&
        finalForm.etiqueta            === viewTarget.etiqueta            &&
        finalForm.forma_pago          === viewTarget.forma_pago          &&
        finalForm.moneda              === viewTarget.moneda              &&
        finalForm.monto               === viewTarget.monto               &&
        finalForm.hasta_monto         === viewTarget.hasta_monto         &&
        finalForm.facturacion_item        === (viewTarget.facturacion_item        ?? '') &&
        finalForm.facturacion_descripcion === (viewTarget.facturacion_descripcion ?? '') &&
        finalForm.mora                === viewTarget.mora                &&
        finalForm.impuesto            === viewTarget.impuesto            &&
        finalForm.editable            === viewTarget.editable            &&
        finalForm.activo              === viewTarget.activo
      if (sinCambios) { cancelEdit(); return }
    }

    const editing = viewTarget
    startTransition(async () => {
      const lastModified = editing?.modifico_fecha ?? undefined
      if (editing) {
        const result = await updateTipoIngreso(editing.empresa, editing.proyecto, editing.codigo, finalForm, lastModified)
        if (result.error) {
          toast.error(result.error)
          if (result.error.includes('modificado')) setHadConflict(true)
          return
        }
        if (!result.row) { toast.error('No se pudo recargar el registro.'); return }
        setHadConflict(false)
        setViewTarget(result.row)
        setIsEditing(false)
        toast.success('Tipo ingreso actualizado.')
        router.refresh()
        return
      }
      const result = await createTipoIngreso(finalForm)
      if (result.error) {
        toast.error(result.error)
        return
      }
      setHadConflict(false)
      toast.success('Tipo ingreso creado.')
      setDialogOpen(false)
      router.refresh()
    })
  }

  function handleSave() {
    if (!form.nombre.trim()) { rechazar('nombre', 'El nombre es requerido.'); return }
    if (!form.etiqueta.trim()) { rechazar('etiqueta', 'La etiqueta es requerida.'); return }
    if (modo === 'eventual') {
      if (!eventualMoneda) { rechazar('eventual_moneda', 'Selecciona una moneda para el modo Eventual.'); return }
    } else {
      if (!estadoCuentaMoneda) { rechazar('ec_moneda', 'Selecciona una moneda para el modo Estado Cuenta.'); return }
    }
    if (form.impuesto === 1) {
      if (!form.facturacion_item.trim()) { rechazar('facturacion_item', 'El campo Item es requerido cuando Impuestos esta activo.'); return }
      if (!form.facturacion_descripcion.trim()) { rechazar('facturacion_descripcion', 'El campo Descripcion es requerido cuando Impuestos esta activo.'); return }
    }

    // Jaro-Winkler similarity check
    const relevantRows = filas.filter(
      (x) => x.empresa === form.empresa && x.proyecto === form.proyecto &&
      (viewTarget ? x.codigo !== viewTarget.codigo : true)
    )
    const similar = relevantRows.filter(
      (x) => jaroWinkler(toDbString(form.nombre), toDbString(x.nombre)) >= 0.85
    ).map((x) => x.nombre)

    if (similar.length > 0) {
      setSimilarWarning(similar)
      return
    }

    doSave()
  }

  function handleDeleteConfirm() {
    if (!deleteTarget || !eliminarComentario.trim()) return
    startTransition(async () => {
      const result = await deleteTipoIngreso(deleteTarget.empresa, deleteTarget.proyecto, deleteTarget.codigo, eliminarComentario, deleteTarget.modifico_fecha)
      if (result.error) {
        toast.error(result.error)
      } else {
        toast.success('Tipo ingreso eliminado.')
        setDeleteTarget(null)
        setEliminarComentario('')
        router.refresh()
      }
    })
  }

  // ── Mode change helpers ───────────────────────────────────────────────────
  function switchModo(next: 'eventual' | 'estado_cuenta') {
    if (next === 'eventual') {
      setModo('eventual')
    } else {
      setModo('estado_cuenta')
      setFormaCalculo(Number(Object.keys(FORMA_CALCULO_OTROS)[0]))
    }
  }

  // ── Proyecto change ───────────────────────────────────────────────────────
  function handleProyectoChange(proyectoCodigo: number) {
    limpiarCampoInvalido()
    const moneda = proyectoDefaultMoneda(form.empresa, proyectoCodigo)
    setForm((prev) => ({ ...prev, proyecto: proyectoCodigo }))
    setEventualMoneda(moneda)
    setEstadoCuentaMoneda(moneda)
  }

  // ── Empresa change ────────────────────────────────────────────────────────
  function handleEmpresaChange(empresaCodigo: number) {
    limpiarCampoInvalido()
    const firstProyecto = proyectos.find((p) => p.empresa === empresaCodigo)?.codigo ?? 0
    setForm((prev) => ({ ...prev, empresa: empresaCodigo, proyecto: firstProyecto }))
    const moneda = proyectoDefaultMoneda(empresaCodigo, firstProyecto)
    setEventualMoneda(moneda)
    setEstadoCuentaMoneda(moneda)
  }

  // ── Selection button style ────────────────────────────────────────────────
  const selBtnCls = (active: boolean) =>
    `inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
      active
        ? 'bg-yellow-100 border-yellow-400 text-yellow-700'
        : 'bg-muted/40 border-border text-muted-foreground hover:bg-muted/70'
    }`

  // ── View mode ─────────────────────────────────────────────────────────────
  const viewMoneda = viewTarget
    ? (viewTarget.forma_pago === 0 ? viewTarget.moneda : viewTarget.moneda)
    : ''
  const viewFlag = CURRENCY_FLAG_MAP.get(viewMoneda)

  // ── Render ────────────────────────────────────────────────────────────────
  function pasoGeneral() {
    return (
    <>
              {!isEditing && viewTarget ? (
                // ── View mode ──────────────────────────────────────────────
                <div className="flex gap-6 items-start">
                  {/* Columna izquierda: IDENTIFICACION + GENERAL */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                  <div className="col-span-2"><ViewField locked label="Empresa" value={nombreLeido(viewTarget.empresa_nombre, empresaMap.get(viewTarget.empresa))} /></div>
                  <div className="col-span-2"><ViewField locked label="Proyecto" value={nombreLeido(viewTarget.proyecto_nombre, proyectoMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}`))} /></div>
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <ViewField locked label="Codigo" value={String(viewTarget.codigo)} />
                    <div /><div />
                  </div>
                  </SegmentCard>

                  <SegmentCard label="GENERAL">
                  <div className="col-span-2"><ViewField label="Nombre" value={viewTarget.nombre} /></div>
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <ViewField label="Etiqueta" value={viewTarget.etiqueta} />
                    <div /><div />
                  </div>
                  </SegmentCard>
                  </div>
                  {/* Separador + columna derecha: FORMA PAGO, FACTURACION, OTROS PARAMETROS */}
                  <div className="w-px self-stretch bg-primary/30" />
                  <div className="flex-1 grid grid-cols-2 gap-2">

                  <SegmentCard label="FORMA PAGO">
                  {/* Selection Buttons — view mode always disabled */}
                  <div className="col-span-2 flex gap-3">
                    <button type="button" className={selBtnCls(viewTarget.forma_pago === 0)} disabled>
                      Eventual
                    </button>
                    <button type="button" className={selBtnCls(viewTarget.forma_pago !== 0)} disabled>
                      Estado Cuenta
                    </button>
                  </div>

                  {viewTarget.forma_pago === 0 ? (
                    // Eventual view
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <div>
                        {viewTarget.moneda && (
                          <div className="grid gap-1">
                            <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda</span>
                            <div className="flex items-center rounded-none bg-transparent border-0 border-b border-primary/50 px-2" style={{ height: 'var(--ui-field-height)' }}>
                              <span className="flex items-center gap-1.5 font-medium text-foreground leading-none" style={{ fontSize: 'var(--ui-viewfield-value)' }}>
                                {CURRENCY_FLAG_MAP.get(viewTarget.moneda) && (
                                  <img src={`https://flagcdn.com/w20/${CURRENCY_FLAG_MAP.get(viewTarget.moneda)}.png`} width={20} height={14} alt="" className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />
                                )}
                                {viewTarget.moneda}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                      <ViewField label="Monto" value={viewTarget.monto ? fmt(viewTarget.monto) : ''} />
                      <div />
                    </div>
                  ) : (
                    // Estado Cuenta view
                    <>
                      <div className="col-span-2">
                        <ViewField label="Forma Calculo" value={FORMA_CALCULO_OTROS[viewTarget.forma_pago]} />
                      </div>
                      <div className="col-span-2 grid grid-cols-3 gap-2">
                        <div>
                          {viewTarget.moneda && (
                            <div className="grid gap-1">
                              <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda</span>
                              <div className="flex items-center rounded-none bg-transparent border-0 border-b border-primary/50 px-2" style={{ height: 'var(--ui-field-height)' }}>
                                <span className="flex items-center gap-1.5 font-medium text-foreground leading-none" style={{ fontSize: 'var(--ui-viewfield-value)' }}>
                                  {CURRENCY_FLAG_MAP.get(viewTarget.moneda) && (
                                    <img src={`https://flagcdn.com/w20/${CURRENCY_FLAG_MAP.get(viewTarget.moneda)}.png`} width={20} height={14} alt="" className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />
                                  )}
                                  {viewTarget.moneda}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        <ViewField
                          label={viewTarget.forma_pago === 1 ? 'Monto' : 'Porcentaje (%)'}
                          value={viewTarget.monto ? fmt(viewTarget.monto) : ''}
                        />
                        <ViewField label="Hasta Monto" value={viewTarget.hasta_monto ? fmt(viewTarget.hasta_monto) : ''} />
                      </div>
                    </>
                  )}
                  </SegmentCard>

                  <SegmentCard label="FACTURACION">
                  <ViewField label="Item" value={viewTarget.facturacion_item} />
                  <ViewField label="Descripcion" value={viewTarget.facturacion_descripcion} />
                  </SegmentCard>

                  <SegmentCard label="OTROS PARAMETROS">
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <div className="flex items-center gap-2 py-1">
                      <Checkbox checked={!!viewTarget.fijo} disabled />
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Fijo</span>
                    </div>
                    <div className="flex items-center gap-2 py-1">
                      <Checkbox checked={!!viewTarget.editable} disabled />
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Editable</span>
                    </div>
                    <div className="flex items-center gap-2 py-1">
                      <Checkbox checked={!!viewTarget.impuesto} disabled />
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Impuestos</span>
                    </div>
                    <div className="flex items-center gap-2 py-1">
                      <Checkbox checked={!!viewTarget.mora} disabled />
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora</span>
                    </div>
                    <div className="flex items-center gap-2 py-1">
                      <Checkbox checked={!!viewTarget.activo} disabled />
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Activo</span>
                    </div>
                    <div />
                  </div>
                  </SegmentCard>
                  </div>
                </div>
              ) : (
                // ── Edit / Create mode ─────────────────────────────────────
                <div className="flex gap-6 items-start">
                  {/* Columna izquierda: IDENTIFICACION + GENERAL */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">

                  {/* Empresa */}
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="empresa" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Empresa <RequiredMark /></Label>
                    {viewTarget ? (
                      <LockedField value={empresaMap.get(form.empresa)} />
                    ) : (
                      <Select value={String(form.empresa)} onValueChange={(v) => handleEmpresaChange(Number(v))}>
                        <SelectTrigger variant="l-border" id="empresa" className="w-full"><SelectValue>{(v: string) => v && v !== '0' ? (empresaMap.get(Number(v)) ?? v) : null}</SelectValue></SelectTrigger>
                        <SelectContent>
                          {empresas.map((e) => <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  {/* Proyecto */}
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="proyecto" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Proyecto <RequiredMark /></Label>
                    {viewTarget ? (
                      <LockedField value={proyectoMap.get(`${form.empresa}-${form.proyecto}`)} />
                    ) : (
                      <Select value={String(form.proyecto)} onValueChange={(v) => handleProyectoChange(Number(v))}>
                        <SelectTrigger variant="l-border" id="proyecto" className="w-full"><SelectValue>{(v: string) => v && v !== '0' ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}</SelectValue></SelectTrigger>
                        <SelectContent>
                          {proyectosFiltrados.map((p) => <SelectItem key={p.codigo} value={String(p.codigo)}>{p.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  </div>

                  {/* Codigo (solo edicion) */}
                  {viewTarget && (
                    <div className="col-span-2 grid grid-cols-3 gap-2">
                      <LockedField label="Codigo" value={String(viewTarget.codigo)} />
                      <div /><div />
                    </div>
                  )}
                  </SegmentCard>

                  <SegmentCard label="GENERAL">

                  {/* Nombre */}
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="nombre" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Nombre <RequiredMark /></Label>
                    <Input variant="l-border" id="nombre" aria-invalid={campoInvalido?.id === 'nombre' || undefined} value={form.nombre} onChange={(e) => f('nombre', e.target.value)} placeholder="Nombre del tipo ingreso" />
                    <MensajeCampo id="nombre" campo={campoInvalido} />
                  </div>

                  {/* Etiqueta */}
                  <div className="col-span-2 grid grid-cols-3 gap-2">
                    <div className="grid gap-1">
                      <Label htmlFor="etiqueta" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Etiqueta <RequiredMark /></Label>
                      <Input variant="l-border" id="etiqueta" aria-invalid={campoInvalido?.id === 'etiqueta' || undefined} maxLength={10} value={form.etiqueta} onChange={(e) => f('etiqueta', e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))} placeholder="Ej: cuota" />
                      <MensajeCampo id="etiqueta" campo={campoInvalido} />
                    </div>
                    <div /><div />
                  </div>
                  </SegmentCard>
                  </div>
                  {/* Separador + columna derecha: FORMA PAGO, FACTURACION, OTROS PARAMETROS */}
                  <div className="w-px self-stretch bg-primary/30" />
                  <div className="flex-1 grid grid-cols-2 gap-2">

                  <SegmentCard label="FORMA PAGO">

                  {/* Selection Buttons */}
                  <div className="col-span-2 flex gap-3">
                    <button type="button" className={selBtnCls(modo === 'eventual')}
                      onClick={() => switchModo('eventual')}
                      disabled={!isEditing}>
                      Eventual
                    </button>
                    <button type="button" className={selBtnCls(modo === 'estado_cuenta')}
                      onClick={() => switchModo('estado_cuenta')}
                      disabled={!isEditing}>
                      Estado Cuenta
                    </button>
                  </div>

                  {/* Eventual fields */}
                  {modo === 'eventual' && (
                    <div className="col-span-2 grid grid-cols-3 gap-2 items-end">
                      <div className="grid gap-1">
                        <Label htmlFor="eventual_moneda" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda <RequiredMark /></Label>
                        <Select value={eventualMoneda} onValueChange={(v) => { limpiarCampoInvalido(); setEventualMoneda(v ?? '') }}>
                          <SelectTrigger variant="l-border" id="eventual_moneda" aria-invalid={campoInvalido?.id === 'eventual_moneda' || undefined} className="w-full">
                            <SelectValue>
                              {(v: string) => {
                                const flag = CURRENCY_FLAG_MAP.get(v)
                                return v ? (
                                  <span className="flex items-center gap-1.5 leading-none">
                                    {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt="" className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                                    {v}
                                  </span>
                                ) : null
                              }}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {monedas.map((m) => {
                              const flag = CURRENCY_FLAG_MAP.get(m.codigo)
                              return (
                                <SelectItem key={m.codigo} value={m.codigo}>
                                  <span className="flex items-center gap-1.5 leading-none">
                                    {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt="" className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                                    {m.codigo}
                                  </span>
                                </SelectItem>
                              )
                            })}
                          </SelectContent>
                        </Select>
                        <MensajeCampo id="eventual_moneda" campo={campoInvalido} />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="eventual_monto" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Monto <RequiredMark /></Label>
                        <Input variant="l-border" id="eventual_monto" type="number" min={0} value={eventualMonto || ''} onChange={(e) => setEventualMonto(Number(e.target.value))} style={{ MozAppearance: 'textfield' }} className="[&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" placeholder="0.00" />
                      </div>
                      <div />
                    </div>
                  )}

                  {/* Estado Cuenta fields */}
                  {modo === 'estado_cuenta' && (
                    <>
                      <div className="col-span-2 grid grid-cols-2 gap-2">
                        <div className="grid gap-1">
                          <Label htmlFor="forma_calculo" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Forma Calculo <RequiredMark /></Label>
                          <Select value={String(formaCalculo)} onValueChange={(v) => setFormaCalculo(Number(v))}>
                            <SelectTrigger variant="l-border" id="forma_calculo" className="w-full"><SelectValue>{(v: string) => v ? (FORMA_CALCULO_OTROS[Number(v)] ?? v) : null}</SelectValue></SelectTrigger>
                            <SelectContent>
                              {Object.entries(FORMA_CALCULO_OTROS).map(([k, v]) => (
                                <SelectItem key={k} value={k}>{v}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div />
                      </div>
                      <div className="col-span-2 grid grid-cols-3 gap-2 items-end">
                        <div className="grid gap-1">
                          <Label htmlFor="ec_moneda" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Moneda <RequiredMark /></Label>
                          <Select value={estadoCuentaMoneda} onValueChange={(v) => { limpiarCampoInvalido(); setEstadoCuentaMoneda(v ?? '') }}>
                            <SelectTrigger variant="l-border" id="ec_moneda" aria-invalid={campoInvalido?.id === 'ec_moneda' || undefined} className="w-full">
                              <SelectValue>
                                {(v: string) => {
                                  const flag = CURRENCY_FLAG_MAP.get(v)
                                  return v ? (
                                    <span className="flex items-center gap-1.5 leading-none">
                                      {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt="" className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                                      {v}
                                    </span>
                                  ) : null
                                }}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {monedas.map((m) => {
                                const flag = CURRENCY_FLAG_MAP.get(m.codigo)
                                return (
                                  <SelectItem key={m.codigo} value={m.codigo}>
                                    <span className="flex items-center gap-1.5 leading-none">
                                      {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt="" className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                                      {m.codigo}
                                    </span>
                                  </SelectItem>
                                )
                              })}
                            </SelectContent>
                          </Select>
                          <MensajeCampo id="ec_moneda" campo={campoInvalido} />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="ec_monto" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>{montoLabel} <RequiredMark /></Label>
                          <Input variant="l-border" id="ec_monto" type="number" min={0} value={estadoCuentaMonto || ''} onChange={(e) => setEstadoCuentaMonto(Number(e.target.value))} style={{ MozAppearance: 'textfield' }} className="[&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" placeholder="0.00" />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="hasta_monto" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Hasta Monto</Label>
                          <Input variant="l-border" id="hasta_monto" type="number" min={0} value={hastaMonto || ''} onChange={(e) => setHastaMonto(Number(e.target.value))} style={{ MozAppearance: 'textfield' }} className="[&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" placeholder="0.00" />
                        </div>
                      </div>
                    </>
                  )}
                  </SegmentCard>

                  <SegmentCard label="FACTURACION">
                  <div className="grid gap-1">
                    <Label htmlFor="facturacion_item" className={`font-semibold tracking-wider text-muted-foreground${form.impuesto === 1 ? '' : ' opacity-50'}`} style={{ fontSize: 'var(--ui-form-label)' }}>
                      Item {form.impuesto === 1 && '*'}
                    </Label>
                    <Input variant="l-border"
                      id="facturacion_item"
                      aria-invalid={campoInvalido?.id === 'facturacion_item' || undefined}
                      value={form.facturacion_item}
                      onChange={(e) => f('facturacion_item', e.target.value)}
                      disabled={form.impuesto !== 1}
                      placeholder="Item de factura"
                    />
                    <MensajeCampo id="facturacion_item" campo={campoInvalido} />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor="facturacion_descripcion" className={`font-semibold tracking-wider text-muted-foreground${form.impuesto === 1 ? '' : ' opacity-50'}`} style={{ fontSize: 'var(--ui-form-label)' }}>
                      Descripcion {form.impuesto === 1 && '*'}
                    </Label>
                    <Input variant="l-border"
                      id="facturacion_descripcion"
                      aria-invalid={campoInvalido?.id === 'facturacion_descripcion' || undefined}
                      value={form.facturacion_descripcion}
                      onChange={(e) => f('facturacion_descripcion', e.target.value)}
                      disabled={form.impuesto !== 1}
                      placeholder="Descripcion de factura"
                    />
                    <MensajeCampo id="facturacion_descripcion" campo={campoInvalido} />
                  </div>
                  </SegmentCard>

                  <SegmentCard label="OTROS PARAMETROS">
                  <div className="col-span-2 grid grid-cols-3 gap-2 items-end">
                    <div className="flex items-center gap-2 pb-1">
                      <Checkbox id="fijo" checked={false} disabled />
                      <Label htmlFor="fijo" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Fijo</Label>
                    </div>
                    <div className="flex items-center gap-2 pb-1">
                      <Checkbox id="editable" checked={!!form.editable} onCheckedChange={(v) => setForm((p) => ({ ...p, editable: v ? 1 : 0 }))} />
                      <Label htmlFor="editable" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Editable</Label>
                    </div>
                    <div className="flex items-center gap-2 pb-1">
                      <Checkbox
                        id="impuesto"
                        checked={!!form.impuesto}
                        onCheckedChange={(v) => {
                          limpiarCampoInvalido()
                          const val = v ? 1 : 0
                          setForm((p) => ({
                            ...p,
                            impuesto: val,
                            facturacion_item: val ? p.facturacion_item : '',
                            facturacion_descripcion: val ? p.facturacion_descripcion : '',
                          }))
                        }}
                      />
                      <Label htmlFor="impuesto" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Impuestos</Label>
                    </div>
                    <div className="flex items-center gap-2 pb-1">
                      <Checkbox id="mora" checked={!!form.mora} onCheckedChange={(v) => setForm((p) => ({ ...p, mora: v ? 1 : 0 }))} />
                      <Label htmlFor="mora" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Mora</Label>
                    </div>
                    <div className="flex items-center gap-2 pb-1">
                      <Checkbox id="activo" checked={!!form.activo} onCheckedChange={(v) => setForm((p) => ({ ...p, activo: v ? 1 : 0 }))} />
                      <Label htmlFor="activo" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Activo</Label>
                    </div>
                    <div />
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

      {/* ── Header ── */}
      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-yellow-100 p-2.5">
            <Tags className="h-5 w-5 text-yellow-600" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Tipos Ingresos</h1>
        </div>
        {puedeAgregar && (
          <Button
            onClick={openCreate}
            disabled={proyectos.length === 0}
            className="gap-2 bg-yellow-600 hover:bg-yellow-700 text-white"
          >
            <Plus className="h-4 w-4" />
            Nuevo Tipo Ingreso
          </Button>
        )}
      </div>

      {proyectos.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No hay proyectos disponibles. Crea un proyecto antes de agregar tipos de ingresos.
        </div>
      )}

      {/* ── Toolbar ── */}
      <div className={`${LIST_BLOCK} flex items-center gap-2`}>
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input variant="l-border" placeholder="Buscar tipos de ingresos..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-8 h-8" style={{ fontSize: 'var(--ui-input)' }} />
        </div>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={() => setColFilters({})} className="gap-1.5 text-muted-foreground">
            <X className="h-3.5 w-3.5" /> Limpiar filtros
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => exportCsv(filtered, colPrefs, empresaMap, proyectoMap)}>
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </Button>
          <ColumnManager prefs={colPrefs} onToggle={toggleColPref} onMove={moveColPref} onReset={resetColPrefs} />
        </div>
      </div>

      {/* ── Table ── */}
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
              <TableHead className={`${LIST_HEAD_LEFT} w-20`}>
                <span className="text-xs font-medium text-muted-foreground">Codigo</span>
              </TableHead>
              {visibleCols.map((col) => (
                <TableHead key={col.key} className={LIST_HEAD}>
                  <ColumnFilter
                    label={ALL_COLUMNS.find((c) => c.key === col.key)!.label}
                    values={
                      col.key === 'empresa'  ? uniqueEmpresaNames  :
                      col.key === 'proyecto' ? uniqueProyectoNames :
                      col.key === 'moneda'   ? uniqueMonedaValues  :
                      col.key === 'nombre'   ? uniqueNombreValues  : []
                    }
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
                    ? 'No se encontraron tipos de ingresos con ese criterio.'
                    : 'Todavia no hay tipos de ingresos. Haz clic en "Nuevo Tipo Ingreso" para comenzar.'}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((row, rowIdx) => {
                const isActive = cursorIdx === rowIdx
                return (
                  <TableRow
                    key={`${row.empresa}-${row.proyecto}-${row.codigo}`}
                    className={`group cursor-pointer transition-colors ${isActive ? 'bg-yellow-50 dark:bg-yellow-950/30' : 'hover:bg-muted/40'}`}
                    onClick={() => setCursorIdx(rowIdx)}
                    onDoubleClick={() => openView(row)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs ${isActive ? 'bg-yellow-50 dark:bg-yellow-950/30 border-l-[3px] border-l-yellow-600 text-yellow-700 dark:text-yellow-400 font-semibold' : 'bg-card text-muted-foreground group-hover:bg-muted/40'}`}>
                      {row.codigo}
                    </TableCell>
                    {visibleCols.map((col) => {
                      switch (col.key) {
                        case 'empresa':
                          return <TableCell key={col.key} className="text-muted-foreground">{nombreDeLista(row.empresa_nombre, empresaMap.get(row.empresa) ?? row.empresa)}</TableCell>
                        case 'proyecto':
                          return <TableCell key={col.key} className="text-muted-foreground">{nombreDeLista(row.proyecto_nombre, proyectoMap.get(`${row.empresa}-${row.proyecto}`) ?? row.proyecto)}</TableCell>
                        case 'moneda': {
                          const flag = CURRENCY_FLAG_MAP.get(row.moneda)
                          return (
                            <TableCell key={col.key}>
                              <span className="flex items-center gap-1.5 text-sm leading-none">
                                {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt="" className="block h-3.5 w-5 shrink-0 rounded-[2px] object-cover" />}
                                {row.moneda}
                              </span>
                            </TableCell>
                          )
                        }
                        case 'nombre':
                          return <TableCell key={col.key} className="font-medium">{row.nombre}</TableCell>
                        case 'activo':
                          return (
                            <TableCell key={col.key}>
                              {row.activo === 1
                                ? <Badge variant="secondary" className="font-normal bg-emerald-100 text-emerald-700">Activo</Badge>
                                : <Badge variant="secondary" className="font-normal bg-muted text-muted-foreground">Inactivo</Badge>}
                            </TableCell>
                          )
                        default:
                          return <TableCell key={col.key} className="text-muted-foreground">{String(row[col.key as keyof TipoIngreso] ?? '')}</TableCell>
                      }
                    })}
                    <TableCell className={`sticky right-0 z-10 ${isActive ? 'bg-yellow-50 dark:bg-yellow-950/30' : 'bg-card group-hover:bg-muted/40'}`}>
                      <button
                        type="button"
                        onClick={() => openView(row)}
                        title={puedeModificar ? 'Ver / Editar' : 'Ver'}
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md text-sm font-medium transition-opacity hover:bg-accent hover:text-accent-foreground focus-visible:outline-none ${isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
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

      <p className={`${LIST_BLOCK} text-xs text-muted-foreground`}>{filtered.length} tipo{filtered.length !== 1 ? 's' : ''} de ingreso</p>

      {/* ── Main dialog ── */}
      <Dialog modal={false} open={dialogOpen} onOpenChange={(open) => {
        if (!open && (similarWarning.length > 0 || deleteTarget !== null || auditTarget !== null)) return
        setDialogOpen(open)
        if (!open) { setIsEditing(false); if (hadConflict) { setHadConflict(false); router.refresh() } }
      }}>
        <DialogContent className={`flex flex-col w-[90vw] sm:max-w-[64rem] h-[700px] max-h-[90vh] overflow-hidden ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-yellow-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${
                isEditing && !viewTarget ? 'bg-yellow-100' :
                isEditing ? 'bg-amber-100' : 'bg-yellow-100'
              }`}>
                {isEditing && !viewTarget
                  ? <Plus className={`h-4 w-4 ${isEditing && !viewTarget ? 'text-yellow-600' : 'text-amber-600'}`} />
                  : isEditing
                  ? <Pencil className="h-4 w-4 text-amber-600" />
                  : <Tags className="h-4 w-4 text-yellow-600" />
                }
              </div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Tipos Ingresos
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
            </TabsList></div>
            <TabsContent value="general" className="mt-0 flex-1 overflow-y-auto overflow-x-hidden pr-1">
{pasoGeneral()}
</TabsContent>
          </Tabs>
          )}

          <DialogFooter className={`mt-4 shrink-0 ${FRANJA_BLANCA}`}>
            {!isEditing && viewTarget ? (
              <div className="flex w-full items-center gap-1">
                <Button variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setAuditTarget(viewTarget)}>
                  <History className="mr-1.5 h-3.5 w-3.5" /> Historial
                </Button>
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

      {/* ── Delete confirmation ── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) { setDeleteTarget(null); setEliminarComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Eliminar tipo ingreso?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                El tipo ingreso <strong className="font-semibold text-foreground">{deleteTarget?.nombre}</strong> se eliminará.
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
              onClick={handleDeleteConfirm}
              disabled={isPending || !eliminarComentario.trim()}
              className={CLASE_BOTON_PELIGRO}
            >
              <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {isPending ? 'Eliminando…' : 'Eliminar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Similar name warning ── */}
      <AlertDialog open={similarWarning.length > 0} onOpenChange={(open) => { if (!open) setSimilarWarning([]) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Nombre similar encontrado</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              <p className="mb-2">Se encontraron tipos de ingresos con nombres similares en este proyecto:</p>
              <ul className="list-disc pl-5 space-y-1">
                {similarWarning.map((n) => <li key={n} className="font-medium">{n}</li>)}
              </ul>
              <p className="mt-2">¿Deseas continuar de todas formas?</p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSimilarWarning([])}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setSimilarWarning([]); doSave() }}>
              Si, es diferente — Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Audit log ── */}
      {auditTarget && (
        <AuditLogDialog
          open={!!auditTarget}
          onOpenChange={(open) => { if (!open) setAuditTarget(null) }}
          tabla="t_tipo_ingreso"
          cuenta={auditTarget.cuenta}
          registroId={{ empresa: auditTarget.empresa, proyecto: auditTarget.proyecto, codigo: auditTarget.codigo }}
          titulo={auditTarget.nombre}
        />
      )}
    </div>
  )
}
