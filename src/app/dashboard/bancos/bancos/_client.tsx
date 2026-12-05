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
  Pencil, Trash2, Plus, Landmark, Search,
  History, Eye, Settings2, ChevronDown, ChevronUp, X, MapPin, Download, Check,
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
import { Checkbox } from '@/components/ui/checkbox'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { FormWizard, PASOS_GENERAL, useWizardNav, WizardAltaActions } from '@/components/ui/form-wizard'
import { createBanco, updateBanco, deleteBanco,
  obtenerBanco,
} from '@/app/actions/bancos'
import type { Banco, BancoForm, Empresa, Proyecto } from '@/lib/types/proyectos'
import { jaroWinkler, toDbString } from '@/lib/utils'
import { enfocarCampoInvalido, type CampoInvalido } from '@/lib/campo-invalido'
import { ViewField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO, FOCO_LINEA } from '@/lib/modal-look'

// ─── Helpers ──────────────────────────────────────────────────────────────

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
// ─── Column manager ────────────────────────────────────────────────────────

type ColDef  = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }

const ALL_COLUMNS: ColDef[] = [
  { key: 'empresa',  label: 'Empresa',  defaultVisible: false },
  { key: 'proyecto', label: 'Proyecto', defaultVisible: true  },
  { key: 'nombre',   label: 'Nombre',   defaultVisible: true  },
]

const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))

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

function exportCsv(rows: Banco[], colPrefs: ColPref[]) {
  const keys = ['codigo', ...colPrefs.filter((c) => c.visible).map((c) => c.key)]
    .filter((k) => !NEVER_EXPORT.has(k))
  const headers = keys.map((k) => COL_LABELS[k] ?? k)
  const lines = [
    headers.join(','),
    ...rows.map((r) => keys.map((k) => formatCsvCell(r[k as keyof Banco])).join(',')),
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `bancos-${new Date().toISOString().slice(0, 10)}.csv`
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

// ─── Form default ──────────────────────────────────────────────────────────

const EMPTY_FORM: BancoForm = { empresa: 0, proyecto: 0, nombre: '' }

// ─── Client component ──────────────────────────────────────────────────────

export function BancosClient({
  initialData,
  empresas,
  proyectos,
  puedeAgregar,
  puedeModificar,
  puedeEliminar,
  userId,
}: {
  initialData: (Banco & NombresVer)[]
  empresas: Empresa[]
  proyectos: Proyecto[]
  puedeAgregar: boolean
  puedeModificar: boolean
  puedeEliminar: boolean
  userId: string
}) {
  const [filas, setFilas] = useFilas(initialData)

  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [search, setSearch]           = useState('')
  const [dialogOpen, setDialogOpen]   = useState(false)
  const [isEditing, setIsEditing]     = useState(false)
  const [hadConflict, setHadConflict] = useState(false)
  const [viewTarget, setViewTarget]   = useState<(Banco & NombresVer) | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Banco | null>(null)
  const [eliminarComentario, setEliminarComentario] = useState('')
  const [auditTarget, setAuditTarget]   = useState<Banco | null>(null)
  const [form, setForm]               = useState<BancoForm>(EMPTY_FORM)
  const [similarWarning, setSimilarWarning] = useState<Banco[] | null>(null)
  const [colFilters, setColFilters]   = useState<ColFilters>({})
  const [activeTab, setActiveTab]     = useState('general')
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_GENERAL, activeTab, setActiveTab, esAlta)
  const [campoInvalido, setCampoInvalido] = useState<CampoInvalido | null>(null)

  useEffect(() => {
    if (!campoInvalido) return
    enfocarCampoInvalido(campoInvalido.id)
  }, [campoInvalido, activeTab])

  const empresaMap  = useMemo(() => new Map(empresas.map((e) => [e.codigo, e.nombre])), [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`, p.nombre])), [proyectos])
  const proyectosFiltrados = useMemo(
    () => proyectos.filter((p) => p.empresa === form.empresa),
    [proyectos, form.empresa]
  )

  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => { const u = { ...prev }; if (next.size === 0) delete u[col]; else u[col] = next; return u })
  }

  const uniqueEmpresaNames  = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? '')))].sort(), [filas, empresaMap])
  const uniqueProyectoNames = useMemo(() => [...new Set(filas.map((r) => nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? '')))].sort(), [filas, proyectoMap])

  // ─── Filtering pipeline ──────────────────────────────────────────────────

  const afterSearch = useMemo(() => {
    const q = search.toLowerCase()
    return !q ? filas : filas.filter((r) =>
      r.nombre?.toLowerCase().includes(q) ||
      nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? '').toLowerCase().includes(q) ||
      String(r.codigo).includes(q)
    )
  }, [filas, search, empresaMap])

  const filtered = useMemo(() =>
    afterSearch.filter((r) =>
      Object.entries(colFilters).every(([col, vals]) => {
        if (col === 'empresa')  return vals.has(nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? ''))
        if (col === 'proyecto') return vals.has(nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? ''))
        return vals.has(String(r[col as keyof Banco] ?? ''))
      })
    ),
    [afterSearch, colFilters, empresaMap, proyectoMap]
  )

  const hasActiveFilters = Object.keys(colFilters).length > 0

  // ─── Column prefs ────────────────────────────────────────────────────────

  const STORAGE_KEY = `bancos_cols_v1_${userId}`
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

  // ─── Keyboard navigation ─────────────────────────────────────────────────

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

  // ─── Form helpers ────────────────────────────────────────────────────────

  function rechazar(id: string, message: string) {
    setCampoInvalido({ id, tab: 'general', mensaje: message })
    setActiveTab('general')
  }

  function f(key: keyof BancoForm, value: string | number) {
    setCampoInvalido(null)
    const v = typeof value === 'string'
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((prev) => {
      const next = { ...prev, [key]: v }
      if (key === 'empresa') { const fp = proyectos.find((p) => p.empresa === Number(value)); next.proyecto = fp?.codigo ?? 0 }
      return next
    })
  }

  function openCreate() {
    setCampoInvalido(null)
    setActiveTab('general')
    setViewTarget(null); setIsEditing(true)
    const firstEmpresa  = empresas[0]?.codigo ?? 0
    const firstProyecto = proyectos.find((p) => p.empresa === firstEmpresa)?.codigo ?? 0
    setForm({ empresa: firstEmpresa, proyecto: firstProyecto, nombre: '' })
    setDialogOpen(true)
  }


  const claveVer = dialogOpen && viewTarget ? `${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.codigo}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerBanco(viewTarget.empresa, viewTarget.proyecto, viewTarget.codigo)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      setFilas((prev) => reemplazarFila(prev, (r) => `${r.empresa}-${r.proyecto}-${r.codigo}`, row))
      if (editando) {
        setViewTarget((prev) => prev ? { ...prev, modifico_fecha: row.modifico_fecha } : row)
        return
      }
      setViewTarget(row)
      setForm({ empresa: row.empresa, proyecto: row.proyecto, nombre: row.nombre })
    },
  })

  function openView(banco: Banco) {
    setCampoInvalido(null)
    setActiveTab('general')
    setViewTarget(banco); setIsEditing(false)
    setForm({ empresa: banco.empresa, proyecto: banco.proyecto, nombre: banco.nombre })
    setDialogOpen(true)
  }

  function startEdit() { setIsEditing(true) }

  function cancelEdit() {
    setCampoInvalido(null)
    if (!viewTarget) { setDialogOpen(false); return }
    setIsEditing(false)
    setForm({ empresa: viewTarget.empresa, proyecto: viewTarget.proyecto, nombre: viewTarget.nombre })
  }

  function handleSave() {
    if (!form.nombre.trim()) { rechazar('nombre', 'El nombre es requerido.'); return }
    if (!form.empresa)  { rechazar('empresa', 'Selecciona la empresa.'); return }
    if (!form.proyecto) { rechazar('proyecto', 'Selecciona el proyecto.'); return }

    // Si estamos editando y no hay cambios, cerrar sin ir a la base de datos
    if (viewTarget) {
      const sinCambios =
        form.nombre  === viewTarget.nombre  &&
        form.empresa === viewTarget.empresa &&
        form.proyecto === viewTarget.proyecto
      if (sinCambios) { cancelEdit(); return }
    }

    // Verificar similitud de nombre (umbral 0.85) contra bancos del mismo proyecto
    const normalizedInput = toDbString(form.nombre)
    const candidates = filas.filter((b) =>
      b.empresa === form.empresa && b.proyecto === form.proyecto &&
      (viewTarget ? b.codigo !== viewTarget.codigo : true)
    )
    const similar = candidates.filter(
      (b) => b.nombre && jaroWinkler(normalizedInput, toDbString(b.nombre)) >= 0.85
    )
    if (similar.length > 0) { setSimilarWarning(similar); return }

    doSave()
  }

  function doSave() {
    const editing = viewTarget
    const lastModified = editing?.modifico_fecha ?? undefined
    startTransition(async () => {
      if (editing) {
        const result = await updateBanco(editing.empresa, editing.proyecto, editing.codigo, form, lastModified)
        if (result.error) {
          toast.error(result.error)
          if (result.error.includes('modificado')) setHadConflict(true)
          return
        }
        if (!result.row) { toast.error('No se pudo recargar el registro.'); return }
        const row = result.row
        setHadConflict(false)
        setViewTarget(row)
        setForm({ empresa: row.empresa, proyecto: row.proyecto, nombre: row.nombre })
        setIsEditing(false)
        toast.success('Banco actualizado.')
        router.refresh()
        return
      }
      const result = await createBanco(form)
      if (result.error) {
        toast.error(result.error)
        return
      }
      setHadConflict(false)
      toast.success('Banco creado.')
      setDialogOpen(false)
      router.refresh()
    })
  }

  function handleDelete() {
    if (!deleteTarget || !eliminarComentario.trim()) return
    startTransition(async () => {
      const result = await deleteBanco(deleteTarget.empresa, deleteTarget.proyecto, deleteTarget.codigo, eliminarComentario, deleteTarget.modifico_fecha)
      if (result.error) toast.error(result.error)
      else { toast.success('Banco eliminado.'); router.refresh() }
      setDeleteTarget(null)
      setEliminarComentario('')
    })
  }

  // ─── Render ──────────────────────────────────────────────────────────────

  function pasoGeneral() {
    return (
    <>
              {!isEditing && viewTarget ? (
                /* ── View mode ── */
                <div className="grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                    <div className="col-span-2"><ViewField locked label="Empresa"  value={nombreLeido(viewTarget.empresa_nombre, empresaMap.get(viewTarget.empresa) ?? `#${viewTarget.empresa}`)} /></div>
                    <div className="col-span-2"><ViewField locked label="Proyecto" value={nombreLeido(viewTarget.proyecto_nombre, proyectoMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}`) ?? `#${viewTarget.proyecto}`)} /></div>
                    <div className="col-span-2"><ViewField locked label="Codigo" value={String(viewTarget.codigo)} /></div>
                  </SegmentCard>
                  <SegmentCard label="GENERAL">
                    <div className="col-span-2"><ViewField label="Nombre" value={viewTarget.nombre} /></div>
                  </SegmentCard>
                </div>
              ) : (
                /* ── Edit / Create mode ── */
                <div className="grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                    <div className="col-span-2 grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Empresa <RequiredMark /></Label>
                      <Select value={String(form.empresa)} onValueChange={(v) => f('empresa', Number(v))} disabled={!!viewTarget}>
                        <SelectTrigger variant="l-border" id="empresa" aria-invalid={campoInvalido?.id === 'empresa' || undefined} className="w-full"><SelectValue placeholder="Selecciona empresa">{(v: string) => v && v !== '0' ? (empresaMap.get(Number(v)) ?? v) : null}</SelectValue></SelectTrigger>
                        <SelectContent>{empresas.map((e) => <SelectItem key={e.codigo} value={String(e.codigo)}>{e.nombre}</SelectItem>)}</SelectContent>
                      </Select>
                      <MensajeCampo id="empresa" campo={campoInvalido} />
                    </div>
                    <div className="col-span-2 grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Proyecto <RequiredMark /></Label>
                      <Select value={String(form.proyecto)} onValueChange={(v) => f('proyecto', Number(v))} disabled={!!viewTarget}>
                        <SelectTrigger variant="l-border" id="proyecto" aria-invalid={campoInvalido?.id === 'proyecto' || undefined} className="w-full"><SelectValue placeholder="Selecciona proyecto">{(v: string) => v && v !== '0' ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}</SelectValue></SelectTrigger>
                        <SelectContent>{proyectosFiltrados.map((p) => <SelectItem key={p.codigo} value={String(p.codigo)}>{p.nombre}</SelectItem>)}</SelectContent>
                      </Select>
                      <MensajeCampo id="proyecto" campo={campoInvalido} />
                    </div>
                  </SegmentCard>
                  <SegmentCard label="GENERAL">
                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="nombre" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Nombre <RequiredMark /></Label>
                      <Input variant="l-border"
                        id="nombre"
                        aria-invalid={campoInvalido?.id === 'nombre' || undefined}
                        value={form.nombre}
                        onChange={(e) => f('nombre', e.target.value)}
                        placeholder="Nombre de la institucion financiera"
                        autoComplete="off"
                      />
                      <MensajeCampo id="nombre" campo={campoInvalido} />
                    </div>
                  </SegmentCard>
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
          <div className="rounded-xl bg-teal-100 p-2.5">
            <Landmark className="h-5 w-5 text-teal-700" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Bancos</h1>
            <p className="text-sm text-muted-foreground">Catalogo de bancos por proyecto</p>
          </div>
        </div>
        {puedeAgregar && (
          <Button onClick={openCreate} className="gap-2" disabled={proyectos.length === 0}>
            <Plus className="h-4 w-4" />
            Nuevo Banco
          </Button>
        )}
      </div>

      {proyectos.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Primero crea proyectos antes de agregar bancos.
        </div>
      )}

      {/* Search + Filters */}
      <div className={`${LIST_BLOCK} flex items-center gap-2`}>
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input variant="l-border"
            placeholder="Buscar bancos..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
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
                    values={
                      col.key === 'empresa'  ? uniqueEmpresaNames :
                      col.key === 'proyecto' ? uniqueProyectoNames :
                      [...new Set(filas.map((r) => String(r[col.key as keyof Banco] ?? '')))].sort()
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
                  {search || hasActiveFilters ? 'Sin resultados para esa busqueda.' : 'No hay bancos registrados aun.'}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((banco, rowIdx) => {
                const isActive = cursorIdx === rowIdx
                return (
                  <TableRow
                    key={`${banco.empresa}-${banco.proyecto}-${banco.codigo}`}
                    className={`group cursor-pointer transition-colors ${isActive ? 'bg-teal-50 dark:bg-teal-950/30' : 'hover:bg-muted/40'}`}
                    onClick={() => setCursorIdx(rowIdx)}
                    onDoubleClick={() => openView(banco)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs transition-colors ${
                      isActive
                        ? 'bg-teal-50 dark:bg-teal-950/30 border-l-[3px] border-l-teal-600 text-teal-700 dark:text-teal-400 font-semibold'
                        : 'bg-card text-muted-foreground group-hover:bg-muted/40'
                    }`}>
                      {banco.codigo}
                    </TableCell>
                    {visibleCols.map((col) => {
                      switch (col.key) {
                        case 'nombre':   return <TableCell key="nombre" className="font-medium">{banco.nombre}</TableCell>
                        case 'empresa':  return <TableCell key="empresa" className="text-muted-foreground">{nombreDeLista(banco.empresa_nombre, empresaMap.get(banco.empresa) ?? `#${banco.empresa}`)}</TableCell>
                        case 'proyecto': return <TableCell key="proyecto" className="text-muted-foreground">{nombreDeLista(banco.proyecto_nombre, proyectoMap.get(`${banco.empresa}-${banco.proyecto}`) ?? `#${banco.proyecto}`)}</TableCell>
                        default:         return <TableCell key={col.key} className="text-muted-foreground">{String((banco as Record<string, unknown>)[col.key] ?? '') || '—'}</TableCell>
                      }
                    })}
                    <TableCell className={`sticky right-0 z-10 transition-colors ${isActive ? 'bg-teal-50 dark:bg-teal-950/30' : 'bg-card group-hover:bg-muted/40'}`}>
                      <button
                        type="button"
                        onClick={() => openView(banco)}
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

      <p className={`${LIST_BLOCK} text-xs text-muted-foreground`}>{filtered.length} banco{filtered.length !== 1 ? 's' : ''}</p>

      {/* Ver / Crear / Editar Dialog */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && (similarWarning !== null || deleteTarget !== null || auditTarget !== null)) return   // no cerrar mientras un dialog anidado este activo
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
        <DialogContent className={`flex flex-col w-full max-w-md max-h-[80vh] overflow-hidden ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-teal-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${isEditing && !viewTarget ? 'bg-teal-100' : isEditing ? 'bg-amber-100' : 'bg-teal-100'}`}>
                {isEditing && !viewTarget
                  ? <Plus className="h-5 w-5 text-teal-600" />
                  : isEditing
                  ? <Pencil className="h-5 w-5 text-amber-600" />
                  : <Landmark className="h-5 w-5 text-teal-600" />}
              </div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Bancos
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {esAlta ? (
            <FormWizard steps={PASOS_GENERAL} value={activeTab} onValueChange={setActiveTab} maxIndice={wizard.maxIndice} className="mt-0.5 flex flex-col flex-1 min-h-0" contenidoClassName="mt-0 flex-1 overflow-y-auto pr-1">
              {pasoGeneral()}
            </FormWizard>
          ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-0.5 flex flex-col flex-1 min-h-0">
            <div className={`-mx-4 -mt-4 shrink-0 border-b px-4 py-2 ${FRANJA_BLANCA}`}>
              <TabsList variant="line" className="bg-transparent">
                <TabsTrigger value="general" className={CLASE_PESTANA_MODAL}>
                  <MapPin className="h-3.5 w-3.5" />
                  General
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="general" className="mt-0 flex-1 overflow-y-auto pr-1">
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

      {/* Similar name warning */}
      <AlertDialog open={!!similarWarning} onOpenChange={(o) => !o && setSimilarWarning(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Nombres similares encontrados</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              <div className="mb-2">
                Ya existe{similarWarning && similarWarning.length > 1 ? 'n' : ''} {similarWarning?.length} banco
                {similarWarning && similarWarning.length > 1 ? 's' : ''} con un nombre muy parecido:
              </div>
              <ul className="mb-3 space-y-1 rounded-md border bg-muted/50 px-3 py-2 text-sm font-medium">
                {similarWarning?.map((b) => (
                  <li key={b.codigo}>{b.nombre}</li>
                ))}
              </ul>
              <div>¿Es realmente un banco diferente y desea continuar?</div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setSimilarWarning(null); doSave() }}>
              Si, es diferente — Continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) { setDeleteTarget(null); setEliminarComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Eliminar banco?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                El banco <strong className="font-semibold text-foreground">{deleteTarget?.nombre}</strong> se eliminará.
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
          tabla="t_banco"
          cuenta={auditTarget.cuenta}
          registroId={{ empresa: auditTarget.empresa, proyecto: auditTarget.proyecto, codigo: auditTarget.codigo }}
          titulo={auditTarget.nombre}
        />
      )}
    </div>
  )
}
