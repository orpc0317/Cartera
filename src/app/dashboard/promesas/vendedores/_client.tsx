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
  Pencil, Eye, Plus, UserCheck, Search,
  History, ChevronDown, ChevronUp, X, Settings2, MapPin, Trash2, Download, Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RequiredMark } from '@/components/ui/required-mark'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { FormWizard, PASOS_GENERAL, useWizardNav, WizardAltaActions } from '@/components/ui/form-wizard'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import {
  createVendedor, updateVendedor, deleteVendedor,
  obtenerVendedor,
} from '@/app/actions/vendedores'
import type { Empresa, Proyecto, Coordinador, Vendedor, VendedorForm } from '@/lib/types/proyectos'
import { useCampoInvalido } from '@/lib/campo-invalido'
import { jaroWinkler, toDbString } from '@/lib/utils'
import { ViewField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO, FOCO_LINEA } from '@/lib/modal-look'

// ─── Hardcoded maps ────────────────────────────────────────────────────────

const ACTIVO_LABELS: Record<number, string> = { 0: 'Inactivo', 1: 'Activo' }

// ─── Columnas ──────────────────────────────────────────────────────────────

type ColDef  = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }
type ColFilters = Record<string, Set<string>>

const ALL_COLUMNS: ColDef[] = [
  { key: '__empresa',     label: 'Empresa',     defaultVisible: false },
  { key: '__proyecto',    label: 'Proyecto',    defaultVisible: true  },
  { key: 'nombre',        label: 'Nombre',      defaultVisible: true  },
  { key: '__coordinador', label: 'Coordinador', defaultVisible: false },
  { key: '__activo',      label: 'Activo',      defaultVisible: true  },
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

function exportCsv(
  rows: (Vendedor & NombresVer)[], colPrefs: ColPref[],
  empresaMap: Map<number, string>, proyectoMap: Map<string, string>,
  coordinadorMap: Map<string, string>
) {
  const keys = ['codigo', ...colPrefs.filter((c) => c.visible).map((c) => c.key)]
    .filter((k) => !NEVER_EXPORT.has(k))
  const headers = keys.map((k) => COL_LABELS[k] ?? k)
  const lines = [
    headers.join(','),
    ...rows.map((r) => keys.map((k) => {
      if (k === '__empresa')     return formatCsvCell(nombreDeLista(r.empresa_nombre, empresaMap.get(r.empresa) ?? r.empresa))
      if (k === '__proyecto')    return formatCsvCell(nombreDeLista(r.proyecto_nombre, proyectoMap.get(`${r.empresa}-${r.proyecto}`) ?? r.proyecto))
      if (k === '__coordinador') return formatCsvCell(r.coordinador ? nombreDeLista(r.coordinador_nombre, coordinadorMap.get(`${r.empresa}-${r.proyecto}-${r.coordinador}`) ?? r.coordinador) : '')
      if (k === '__activo')      return formatCsvCell(r.activo === 1 ? 'Activo' : 'Inactivo')
      return formatCsvCell(r[k as keyof Vendedor])
    }).join(',')),
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `vendedores-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// ─── Formulario vacio ──────────────────────────────────────────────────────

const EMPTY_FORM: VendedorForm = {
  empresa: 0,
  proyecto: 0,
  nombre: '',
  coordinador: 0,
  activo: 1,
}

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
            if (!col) return null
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

// ─── Props ─────────────────────────────────────────────────────────────────

interface Props {
  initialData: (Vendedor & NombresVer)[]
  empresas: Empresa[]
  proyectos: Proyecto[]
  coordinadores: Coordinador[]
  puedeAgregar: boolean
  puedeModificar: boolean
  puedeEliminar: boolean
  userId: string
}

// ─── Componente principal ──────────────────────────────────────────────────

export function VendedoresClient({
  initialData, empresas, proyectos, coordinadores,
  puedeAgregar, puedeModificar, puedeEliminar, userId,
}: Props) {
  const [filas, setFilas] = useFilas(initialData)

  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido()

  // ── Estado de tabla ───────────────────────────────────────────────────
  const [search, setSearch]             = useState('')
  const [colFilters, setColFilters]     = useState<ColFilters>({})
  const [deleteTarget, setDeleteTarget] = useState<Vendedor | null>(null)
  const [eliminarComentario, setEliminarComentario] = useState('')
  const [auditTarget, setAuditTarget]   = useState<Vendedor | null>(null)

  // ── Estado de modal ───────────────────────────────────────────────────
  const [dialogOpen, setDialogOpen]     = useState(false)
  const [viewTarget, setViewTarget]     = useState<(Vendedor & NombresVer) | null>(null)
  const [isEditing, setIsEditing]       = useState(false)
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_GENERAL, activeTab, setActiveTab, esAlta)
  const [hadConflict, setHadConflict]   = useState(false)
  const [form, setForm]                 = useState<VendedorForm>(EMPTY_FORM)
  const [similarWarning, setSimilarWarning] = useState<Vendedor[] | null>(null)

  // ── Mapas derivados ───────────────────────────────────────────────────
  const empresaMap  = useMemo(() => new Map(empresas.map((e) => [e.codigo, e.nombre])), [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`, p.nombre])), [proyectos])
  const proyectosPorEmpresa = useMemo(
    () => proyectos.filter((p) => p.empresa === form.empresa),
    [proyectos, form.empresa],
  )

  const coordinadorMap = useMemo(
    () => new Map(coordinadores.map((c) => [`${c.empresa}-${c.proyecto}-${c.codigo}`, c.nombre])),
    [coordinadores],
  )

  const coordinadoresFiltrados = useMemo(
    () => coordinadores.filter((c) =>
      c.empresa === form.empresa &&
      c.proyecto === form.proyecto &&
      (c.activo === 1 || (form.coordinador > 0 && c.codigo === form.coordinador))
    ),
    [coordinadores, form.empresa, form.proyecto, form.coordinador],
  )

  const exigeCoordinador = useMemo(
    () => coordinadores.some((c) => c.empresa === form.empresa && c.proyecto === form.proyecto && c.activo === 1),
    [coordinadores, form.empresa, form.proyecto],
  )

  function primerCoordinador(empresa: number, proyecto: number) {
    return coordinadores.find((c) => c.empresa === empresa && c.proyecto === proyecto && c.activo === 1)?.codigo ?? 0
  }

  // ── Filtrado ──────────────────────────────────────────────────────────
  const afterSearch = useMemo(() => {
    const q = search.toLowerCase()
    if (!q) return filas
    return filas.filter((v) =>
      v.nombre.toLowerCase().includes(q) ||
      nombreDeLista(v.empresa_nombre, empresaMap.get(v.empresa) ?? '').toLowerCase().includes(q) ||
      nombreDeLista(v.proyecto_nombre, proyectoMap.get(`${v.empresa}-${v.proyecto}`) ?? '').toLowerCase().includes(q) ||
      (v.coordinador ? nombreDeLista(v.coordinador_nombre, coordinadorMap.get(`${v.empresa}-${v.proyecto}-${v.coordinador}`) ?? '') : '').toLowerCase().includes(q)
    )
  }, [filas, search, empresaMap, proyectoMap, coordinadorMap])

  const filtered = useMemo(() => afterSearch.filter((v) =>
    Object.entries(colFilters).every(([col, vals]) => {
      if (vals.size === 0) return true
      if (col === '__activo')      return vals.has(String(v.activo))
      if (col === '__empresa')     return vals.has(String(v.empresa))
      if (col === '__proyecto')    return vals.has(`${v.empresa}-${v.proyecto}`)
      if (col === '__coordinador') return vals.has(v.coordinador ? `${v.empresa}-${v.proyecto}-${v.coordinador}` : '')
      return vals.has(String(v[col as keyof Vendedor] ?? ''))
    })
  ), [afterSearch, colFilters])

  const hasActiveFilters = Object.keys(colFilters).length > 0

  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => {
      const copy = { ...prev }
      if (next.size === 0) delete copy[col]
      else copy[col] = next
      return copy
    })
  }

  // ── Preferencias de columnas ──────────────────────────────────────────
  const STORAGE_KEY = `vendedores_cols_v1_${userId}`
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
  const visibleCols = colPrefs.filter((p) => p.visible && ALL_COLUMNS.some((c) => c.key === p.key))

  // ── Cursor de teclado ─────────────────────────────────────────────────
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

  // ── Helpers de formulario ─────────────────────────────────────────────
  function f(key: keyof VendedorForm, value: string | number) {
    limpiarCampoInvalido()
    const v = typeof value === 'string'
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((prev) => {
      const next = { ...prev, [key]: v }
      if (key === 'empresa') {
        const fp = proyectos.find((p) => p.empresa === Number(value))
        next.proyecto = fp?.codigo ?? 0
        next.coordinador = primerCoordinador(Number(value), next.proyecto)
      }
      if (key === 'proyecto') {
        next.coordinador = primerCoordinador(prev.empresa, Number(value))
      }
      return next
    })
  }

  function buildFormFromVendedor(v: Vendedor): VendedorForm {
    return {
      empresa: v.empresa,
      proyecto: v.proyecto,
      nombre: v.nombre,
      coordinador: v.coordinador ?? 0,
      activo: v.activo,
    }
  }

  function openCreate() {
    limpiarCampoInvalido()
    setActiveTab('general')
    setViewTarget(null)
    setIsEditing(true)
    const firstEmpresa = empresas[0]?.codigo ?? 0
    const firstProyecto = proyectos.find((p) => p.empresa === firstEmpresa)
    const proyecto = firstProyecto?.codigo ?? 0
    setForm({
      ...EMPTY_FORM,
      empresa: firstEmpresa,
      proyecto,
      coordinador: primerCoordinador(firstEmpresa, proyecto),
    })
    setDialogOpen(true)
  }

  function startEdit() {
    if (!viewTarget) return
    limpiarCampoInvalido()
    setActiveTab('general')
    setForm(buildFormFromVendedor(viewTarget))
    setIsEditing(true)
  }


  const claveVer = dialogOpen && viewTarget ? `${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.codigo}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerVendedor(viewTarget.empresa, viewTarget.proyecto, viewTarget.codigo)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      setFilas((prev) => reemplazarFila(prev, (r) => `${r.empresa}-${r.proyecto}-${r.codigo}`, row))
      if (editando) {
        setViewTarget((prev) => prev ? { ...prev, modifico_fecha: row.modifico_fecha } : row)
        return
      }
      setViewTarget(row)
      setForm(buildFormFromVendedor(row))
    },
  })

  function openView(vendedor: Vendedor) {
    limpiarCampoInvalido()
    setActiveTab('general')
    setViewTarget(vendedor)
    setIsEditing(false)
    setHadConflict(false)
    setForm(buildFormFromVendedor(vendedor))
    setDialogOpen(true)
  }

  function cancelEdit() {
    limpiarCampoInvalido()
    setActiveTab('general')
    if (viewTarget) {
      setIsEditing(false)
      setForm(buildFormFromVendedor(viewTarget))
    } else {
      setDialogOpen(false)
    }
  }

  // ── Guardar ───────────────────────────────────────────────────────────
  function handleSave() {
    if (!form.empresa)        { rechazar('empresa', 'La empresa es requerida.'); return }
    if (!form.proyecto)       { rechazar('proyecto', 'El proyecto es requerido.'); return }
    if (exigeCoordinador && !form.coordinador) { rechazar('coordinador', 'El coordinador es requerido.'); return }
    if (!form.nombre.trim())  { rechazar('nombre', 'El nombre es requerido.'); return }

    // Sin cambios: no ir a la base de datos
    if (viewTarget && JSON.stringify(form) === JSON.stringify(buildFormFromVendedor(viewTarget))) {
      cancelEdit(); return
    }

    // Verificar similitud de nombre (umbral 0.85) contra vendedores del mismo proyecto
    const normalizedInput = toDbString(form.nombre)
    const candidates = filas.filter((v) =>
      v.empresa === form.empresa && v.proyecto === form.proyecto &&
      (viewTarget ? v.codigo !== viewTarget.codigo : true)
    )
    const similar = candidates.filter(
      (v) => v.nombre && jaroWinkler(normalizedInput, toDbString(v.nombre)) >= 0.85
    )
    if (similar.length > 0) { setSimilarWarning(similar); return }

    doSave()
  }

  function doSave() {
    const editing = viewTarget
    const lastModified = editing?.modifico_fecha ?? undefined
    startTransition(async () => {
      if (editing) {
        const result = await updateVendedor(editing.empresa, editing.proyecto, editing.codigo, form, lastModified)
        if (result.error) {
          toast.error(result.error)
          if (result.error.includes('modificado')) setHadConflict(true)
          return
        }
        if (!result.row) { toast.error('No se pudo recargar el registro.'); return }
        setHadConflict(false)
        setViewTarget(result.row)
        setForm(buildFormFromVendedor(result.row))
        setIsEditing(false)
        toast.success('Vendedor actualizado.')
        router.refresh()
        return
      }
      const result = await createVendedor(form)
      if (result.error) {
        toast.error(result.error)
        return
      }
      setHadConflict(false)
      toast.success('Vendedor creado.')
      setDialogOpen(false)
      router.refresh()
    })
  }

  // ── Eliminar ──────────────────────────────────────────────────────────
  function handleDelete() {
    if (!deleteTarget || !eliminarComentario.trim()) return
    startTransition(async () => {
      const result = await deleteVendedor(deleteTarget.empresa, deleteTarget.proyecto, deleteTarget.codigo, eliminarComentario, deleteTarget.modifico_fecha)
      if (result.error) {
        toast.error(result.error)
      } else {
        toast.success('Vendedor eliminado.')
        setDeleteTarget(null)
      setEliminarComentario('')
        router.refresh()
      }
    })
  }

  // ── Render ────────────────────────────────────────────────────────────
  function pasoGeneral() {
    return (
    <>
              {!isEditing && viewTarget ? (
                <div className="grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                    <div className="col-span-2"><ViewField label="Empresa" value={nombreLeido(viewTarget.empresa_nombre, empresaMap.get(viewTarget.empresa) ?? `#${viewTarget.empresa}`)} /></div>
                    <div className="col-span-2"><ViewField label="Proyecto" value={nombreLeido(viewTarget.proyecto_nombre, proyectoMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}`) ?? `#${viewTarget.proyecto}`)} /></div>
                    <div className="col-span-2"><ViewField label="Codigo" value={String(viewTarget.codigo)} /></div>
                  </SegmentCard>
                  <SegmentCard label="GENERAL">
                    <div className="col-span-2"><ViewField label="Coordinador" value={viewTarget.coordinador ? nombreLeido(viewTarget.coordinador_nombre, coordinadorMap.get(`${viewTarget.empresa}-${viewTarget.proyecto}-${viewTarget.coordinador}`) ?? '') : ''} /></div>
                    <div className="col-span-2"><ViewField label="Nombre" value={viewTarget.nombre} /></div>
                    <div className="col-span-2 flex items-center gap-2 py-1">
                      <Checkbox checked={viewTarget.activo === 1} disabled />
                      <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Activo</span>
                    </div>
                  </SegmentCard>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <SegmentCard label="IDENTIFICACION">
                    <div className="col-span-2 grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Empresa <RequiredMark /></Label>
                      <Select value={String(form.empresa)} onValueChange={(v) => f('empresa', Number(v))} disabled={!!viewTarget}>
                        <SelectTrigger variant="l-border" id="empresa" aria-invalid={campoInvalido?.id === 'empresa' || undefined} className="w-full">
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
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Proyecto <RequiredMark /></Label>
                      <Select value={String(form.proyecto)} onValueChange={(v) => f('proyecto', Number(v))} disabled={!!viewTarget || !form.empresa}>
                        <SelectTrigger variant="l-border" id="proyecto" aria-invalid={campoInvalido?.id === 'proyecto' || undefined} className="w-full">
                          <SelectValue placeholder="Selecciona proyecto">
                            {(v: string) => v && v !== '0' ? (proyectoMap.get(`${form.empresa}-${Number(v)}`) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {proyectosPorEmpresa.map((p) => <SelectItem key={p.codigo} value={String(p.codigo)}>{p.nombre}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="proyecto" campo={campoInvalido} />
                    </div>
                  </SegmentCard>

                  <SegmentCard label="GENERAL">
                    <div className="col-span-2 grid gap-1">
                      <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Coordinador {exigeCoordinador && <RequiredMark />}</Label>
                      <Select value={String(form.coordinador)} onValueChange={(v) => f('coordinador', Number(v))} disabled={!form.proyecto}>
                        <SelectTrigger variant="l-border" id="coordinador" aria-invalid={campoInvalido?.id === 'coordinador' || undefined} className="w-full">
                          <SelectValue placeholder="Selecciona coordinador">
                            {(v: string) => v && v !== '0' ? (coordinadorMap.get(`${form.empresa}-${form.proyecto}-${Number(v)}`) ?? v) : null}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {coordinadoresFiltrados.map((c) => (
                            <SelectItem key={c.codigo} value={String(c.codigo)}>{c.nombre}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <MensajeCampo id="coordinador" campo={campoInvalido} />
                    </div>

                    <div className="col-span-2 grid gap-1">
                      <Label htmlFor="nombre" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Nombre <RequiredMark /></Label>
                      <Input variant="l-border" id="nombre" aria-invalid={campoInvalido?.id === 'nombre' || undefined} value={form.nombre} onChange={(e) => f('nombre', e.target.value)} placeholder="Nombre del vendedor" />
                      <MensajeCampo id="nombre" campo={campoInvalido} />
                    </div>

                    <div className="col-span-2 flex items-center gap-2 py-1">
                      <Checkbox
                        id="activo"
                        checked={form.activo === 1}
                        onCheckedChange={(checked) => f('activo', checked ? 1 : 0)}
                      />
                      <Label htmlFor="activo" className="font-semibold tracking-wider text-muted-foreground cursor-pointer" style={{ fontSize: 'var(--ui-form-label)' }}>Activo</Label>
                    </div>
                  </SegmentCard>
                </div>
              )}
    </>
    )
  }

  return (
    <div className={LIST_SHELL}>

      {/* ── Header ── */}
      <div className={`${LIST_BLOCK} flex items-start justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-lime-100 p-2.5">
            <UserCheck className="h-5 w-5 text-lime-700" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Vendedores</h1>
            <p className="text-sm text-muted-foreground">Administra los vendedores por proyecto</p>
          </div>
        </div>
        {puedeAgregar && (
          <Button onClick={openCreate} className="gap-2" disabled={proyectos.length === 0}>
            <Plus className="h-4 w-4" />
            Nuevo Vendedor
          </Button>
        )}
      </div>

      {proyectos.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Primero crea proyectos antes de agregar vendedores.
        </div>
      )}

      {/* ── Busqueda + ColumnManager ── */}
      <div className={`${LIST_BLOCK} flex items-center gap-2`}>
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input variant="l-border"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar vendedor…"
            className="pl-8"
          />
          {search && (
            <button type="button" title="Limpiar busqueda" onClick={() => setSearch('')} className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={() => setColFilters({})} className="gap-1.5 text-muted-foreground">
            <X className="h-3.5 w-3.5" /> Limpiar filtros
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => exportCsv(filtered, colPrefs, empresaMap, proyectoMap, coordinadorMap)} className="gap-1.5">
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

      {/* ── Tabla ── */}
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
              {visibleCols.map((col) => {
                if (col.key === '__empresa') {
                  return (
                    <TableHead key="__empresa" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Empresa"
                        values={[...new Set(filas.map((v) => nombreDeLista(v.empresa_nombre, empresaMap.get(v.empresa) ?? `#${v.empresa}`)))].sort()}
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
                        values={[...new Set(filas.map((v) => nombreDeLista(v.proyecto_nombre, proyectoMap.get(`${v.empresa}-${v.proyecto}`) ?? `#${v.proyecto}`)))].sort()}
                        active={new Set([...(colFilters['__proyecto'] ?? new Set())].map((k) => proyectoMap.get(k) ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = new Map(proyectos.map((p) => [p.nombre, `${p.empresa}-${p.codigo}`]))
                          setColFilter('__proyecto', new Set([...labels].map((l) => byLabel.get(l) ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__coordinador') {
                  return (
                    <TableHead key="__coordinador" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Coordinador"
                        values={[...new Set(filas.map((v) => v.coordinador ? nombreDeLista(v.coordinador_nombre, coordinadorMap.get(`${v.empresa}-${v.proyecto}-${v.coordinador}`) ?? `#${v.coordinador}`) : '(Sin coordinador)'))].sort()}
                        active={new Set([...(colFilters['__coordinador'] ?? new Set())].map((k) => k === '' ? '(Sin coordinador)' : (coordinadorMap.get(k) ?? `#${k}`)))}
                        onChange={(labels) => {
                          const byLabel = new Map(coordinadores.map((c) => [c.nombre, `${c.empresa}-${c.proyecto}-${c.codigo}`]))
                          setColFilter('__coordinador', new Set([...labels].map((l) => l === '(Sin coordinador)' ? '' : (byLabel.get(l) ?? l))))
                        }}
                      />
                    </TableHead>
                  )
                }
                if (col.key === '__activo') {
                  return (
                    <TableHead key="__activo" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Activo"
                        values={Object.values(ACTIVO_LABELS)}
                        active={new Set([...(colFilters['__activo'] ?? new Set())].map((k) => ACTIVO_LABELS[Number(k)] ?? `#${k}`))}
                        onChange={(labels) => {
                          const byLabel = Object.fromEntries(Object.entries(ACTIVO_LABELS).map(([k, v]) => [v, k]))
                          setColFilter('__activo', new Set([...labels].map((l) => byLabel[l] ?? l)))
                        }}
                      />
                    </TableHead>
                  )
                }
                return (
                  <TableHead key={col.key} className={LIST_HEAD}>
                    <ColumnFilter
                      label={ALL_COLUMNS.find((c) => c.key === col.key)!.label}
                      values={[...new Set(filas.map((v) => String(v[col.key as keyof Vendedor] ?? '')))].sort()}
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
            {filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={visibleCols.length + 2} className="py-16 text-center text-muted-foreground">
                  {search || hasActiveFilters
                    ? 'No se encontraron vendedores con ese criterio.'
                    : 'Todavia no hay vendedores. Haz clic en "Nuevo Vendedor" para comenzar.'}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((vendedor, rowIdx) => {
                const isActive = cursorIdx === rowIdx
                return (
                  <TableRow
                    key={`${vendedor.empresa}-${vendedor.proyecto}-${vendedor.codigo}`}
                    className={`group cursor-pointer transition-colors ${
                      isActive ? 'bg-lime-50 dark:bg-lime-950/30' : 'hover:bg-muted/40'
                    }`}
                    onClick={() => setCursorIdx(rowIdx)}
                    onDoubleClick={() => openView(vendedor)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs transition-colors ${
                      isActive
                        ? 'bg-lime-50 dark:bg-lime-950/30 border-l-[3px] border-l-lime-600 text-lime-700 dark:text-lime-400 font-semibold'
                        : 'bg-card text-muted-foreground group-hover:bg-muted/40'
                    }`}>
                      {vendedor.codigo}
                    </TableCell>

                    {visibleCols.map((col) => {
                      switch (col.key) {
                        case '__empresa':
                          return (
                            <TableCell key="__empresa" className="text-muted-foreground">
                              {nombreDeLista(vendedor.empresa_nombre, empresaMap.get(vendedor.empresa) ?? `#${vendedor.empresa}`)}
                            </TableCell>
                          )

                        case '__proyecto':
                          return (
                            <TableCell key="__proyecto" className="text-muted-foreground">
                              {nombreDeLista(vendedor.proyecto_nombre, proyectoMap.get(`${vendedor.empresa}-${vendedor.proyecto}`) ?? `#${vendedor.proyecto}`)}
                            </TableCell>
                          )

                        case 'nombre':
                          return <TableCell key="nombre" className="font-medium">{vendedor.nombre}</TableCell>

                        case '__coordinador':
                          return (
                            <TableCell key="__coordinador" className="text-muted-foreground">
                              {vendedor.coordinador ? nombreDeLista(vendedor.coordinador_nombre, coordinadorMap.get(`${vendedor.empresa}-${vendedor.proyecto}-${vendedor.coordinador}`) ?? `#${vendedor.coordinador}`) : '—'}
                            </TableCell>
                          )

                        case '__activo':
                          return (
                            <TableCell key="__activo">
                              <Badge
                                variant="secondary"
                                className={vendedor.activo === 1
                                  ? 'font-normal bg-emerald-100 text-emerald-700'
                                  : 'font-normal bg-muted text-muted-foreground'
                                }
                              >
                                {ACTIVO_LABELS[vendedor.activo] ?? `#${vendedor.activo}`}
                              </Badge>
                            </TableCell>
                          )

                        default:
                          return (
                            <TableCell key={col.key} className="text-muted-foreground">
                              {(vendedor[col.key as keyof Vendedor] as string) || '—'}
                            </TableCell>
                          )
                      }
                    })}

                    <TableCell className={`sticky right-0 z-10 transition-colors ${
                      isActive ? 'bg-lime-50 dark:bg-lime-950/30' : 'bg-card group-hover:bg-muted/40'
                    }`}>
                      <button
                        type="button"
                        onClick={() => openView(vendedor)}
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

      <p className={`${LIST_BLOCK} text-xs text-muted-foreground`}>{filtered.length} vendedor{filtered.length !== 1 ? 'es' : ''}</p>

      {/* ── Dialogo Ver / Crear / Editar ── */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(open) => {
          if (!open && (similarWarning !== null || deleteTarget !== null || auditTarget !== null)) return
          setDialogOpen(open)
          if (!open) {
            setIsEditing(false)
            if (hadConflict) { setHadConflict(false); router.refresh() }
          }
        }}
        modal={false}
      >
        <DialogContent className={`flex flex-col w-[90vw] sm:max-w-[36rem] h-[700px] max-h-[90vh] overflow-hidden ${FONDO_MODAL}`}>

          {/* Header */}
          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-lime-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${isEditing && !viewTarget ? 'bg-lime-100' : isEditing ? 'bg-amber-100' : 'bg-lime-100'}`}>
                {isEditing && !viewTarget
                  ? <Plus className="h-5 w-5 text-lime-600" />
                  : isEditing
                  ? <Pencil className="h-5 w-5 text-amber-600" />
                  : <UserCheck className="h-5 w-5 text-lime-600" />}
              </div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Vendedores
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {/* Tabs */}
          {esAlta ? (
            <FormWizard steps={PASOS_GENERAL} value={activeTab} onValueChange={setActiveTab} maxIndice={wizard.maxIndice} className="mt-0.5 flex flex-col flex-1 min-h-0" contenidoClassName="mt-0 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-1">
              {pasoGeneral()}
            </FormWizard>
          ) : (
          <Tabs value={activeTab} onValueChange={setActiveTab} className="mt-0.5 flex flex-col flex-1 min-h-0">
            <div className={`-mx-4 -mt-4 shrink-0 border-b px-4 py-2 ${FRANJA_BLANCA}`}><TabsList variant="line" className="bg-transparent">
              <TabsTrigger value="general" className={CLASE_PESTANA_MODAL}>
                <MapPin className="h-3.5 w-3.5" /> General
              </TabsTrigger>
            </TabsList></div>

            <TabsContent value="general" className="mt-0 flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-1">
{pasoGeneral()}
</TabsContent>
          </Tabs>
          )}

          {/* Footer */}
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
                Ya existe{similarWarning && similarWarning.length > 1 ? 'n' : ''} {similarWarning?.length} vendedor
                {similarWarning && similarWarning.length > 1 ? 'es' : ''} con un nombre muy parecido:
              </div>
              <ul className="mb-3 space-y-1 rounded-md border bg-muted/50 px-3 py-2 text-sm font-medium">
                {similarWarning?.map((v) => (
                  <li key={v.codigo}>{v.nombre}</li>
                ))}
              </ul>
              <div>¿Es realmente un vendedor diferente y desea continuar?</div>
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

      {/* ── Eliminar ── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) { setDeleteTarget(null); setEliminarComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Eliminar vendedor?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                El vendedor <strong className="font-semibold text-foreground">{deleteTarget?.nombre}</strong> se eliminará.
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

      {/* ── Historial ── */}
      {auditTarget && (
        <AuditLogDialog
          open={!!auditTarget}
          onOpenChange={(o) => !o && setAuditTarget(null)}
          tabla="t_vendedor"
          cuenta={auditTarget.cuenta}
          registroId={{ empresa: auditTarget.empresa, proyecto: auditTarget.proyecto, codigo: auditTarget.codigo }}
          titulo={auditTarget.nombre}
        />
      )}
    </div>
  )
}
