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
import { useState, useTransition, useRef, useCallback, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Pencil, Eye, Plus, Building2, Search,
  History, ChevronDown, ChevronUp, X, Settings2, MapPin, Trash2, Download, Check,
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
import { Badge } from '@/components/ui/badge'
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { createEmpresa, updateEmpresa, deleteEmpresa,
  obtenerEmpresa,
} from '@/app/actions/empresas'
import type { Empresa, EmpresaForm } from '@/lib/types/proyectos'
import { REGIMENES_ISR, validarNIT } from '@/lib/constants'
import { jaroWinkler, toDbString } from '@/lib/utils'
import { enfocarCampoInvalido, type CampoInvalido } from '@/lib/campo-invalido'
import { CountrySelect } from '@/components/ui/country-select'
import { Flag } from '@/components/ui/phone-field'
import { AuditLogDialog } from '@/components/ui/audit-log-dialog'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { FormWizard, PASOS_GENERAL, useWizardNav, WizardAltaActions } from '@/components/ui/form-wizard'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Checkbox } from '@/components/ui/checkbox'
import type { Pais, Departamento, Municipio } from '@/app/actions/geo'
import { ViewField, LockedField } from '@/components/ui/view-field'
import { SegmentCard } from '@/components/ui/segment-card'
import { MensajeCampo } from '@/components/ui/mensaje-campo'
import { FONDO_MODAL, FRANJA_BLANCA, CLASE_PESTANA_MODAL, CLASE_BOTON_MODAL, CLASE_BOTON_PELIGRO, CLASE_SELECT_LINEA, FOCO_LINEA } from '@/lib/modal-look'

// --- Constants -------------------------------------------------------------

const SKIP_KEYS = new Set(['direccion_pais', 'direccion_departamento', 'direccion_municipio'])

// --- Helper components -----------------------------------------------------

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
            <button
              type="button"
              onClick={() => onChange(new Set())}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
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
// --- Column definitions ----------------------------------------------------

type ColDef  = { key: string; label: string; defaultVisible: boolean }
type ColPref = { key: string; visible: boolean }

const ALL_COLUMNS: ColDef[] = [
  { key: 'nombre',                   label: 'Nombre',        defaultVisible: true  },
  { key: 'razon_social',             label: 'Razon Social',  defaultVisible: true  },
  { key: 'identificacion_tributaria', label: 'ID Tributaria', defaultVisible: true  },
  { key: 'direccion',                label: 'Direccion',     defaultVisible: false },
  { key: 'direccion_pais',           label: 'Pais',          defaultVisible: false },
  { key: 'direccion_departamento',   label: 'Departamento',  defaultVisible: false },
  { key: 'direccion_municipio',      label: 'Municipio',     defaultVisible: false },
  { key: 'codigo_postal',            label: 'Codigo Postal', defaultVisible: false },
  { key: '__regimen',                label: 'Regimen ISR',   defaultVisible: false },
]

const DEFAULT_PREFS: ColPref[] = ALL_COLUMNS.map((c) => ({ key: c.key, visible: c.defaultVisible }))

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
                  title="Subir columna"
                  className="text-muted-foreground hover:text-foreground disabled:opacity-25">
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" disabled={i === prefs.length - 1} onClick={() => onMove(pref.key, 1)}
                  title="Bajar columna"
                  className="text-muted-foreground hover:text-foreground disabled:opacity-25">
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

// --- Form defaults ---------------------------------------------------------

const EMPTY_FORM: EmpresaForm = {
  codigo: 0,
  nombre: '',
  razon_social: '',
  identificacion_tributaria: '',
  direccion_pais: '',
  direccion_departamento: '',
  direccion_municipio: '',
  direccion: '',
  codigo_postal: '',
  regimen_isr: 0,
}

// --- Props -----------------------------------------------------------------

interface Props {
  initialData: (Empresa & NombresVer)[]
  paises: Pais[]
  departamentos: Departamento[]
  municipios: Municipio[]
  puedeAgregar: boolean
  puedeModificar: boolean
  puedeEliminar: boolean
  userId: string
}

// --- Main component --------------------------------------------------------

export function EmpresasClient({
  initialData, paises, departamentos, municipios,
  puedeAgregar, puedeModificar, puedeEliminar, userId,
}: Props) {
  const [filas, setFilas] = useFilas(initialData)

  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const [search, setSearch]           = useState('')
  const [dialogOpen, setDialogOpen]   = useState(false)
  const [isEditing, setIsEditing]     = useState(false)
  const [hadConflict, setHadConflict] = useState(false)
  const [auditTarget, setAuditTarget] = useState<Empresa | null>(null)
  const [viewTarget, setViewTarget]   = useState<(Empresa & NombresVer) | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Empresa | null>(null)
  const [eliminarComentario, setEliminarComentario] = useState('')
  const [form, setForm]               = useState<EmpresaForm>(EMPTY_FORM)
  const [similarWarning, setSimilarWarning] = useState<Empresa[] | null>(null)
  const [colFilters, setColFilters]   = useState<ColFilters>({})
  const [activeTab, setActiveTab]     = useState('general')
  const esAlta = isEditing && !viewTarget
  const wizard = useWizardNav(PASOS_GENERAL, activeTab, setActiveTab, esAlta)
  const [campoInvalido, setCampoInvalido] = useState<CampoInvalido | null>(null)

  useEffect(() => {
    if (!campoInvalido) return
    enfocarCampoInvalido(campoInvalido.id)
  }, [campoInvalido, activeTab])

  // Cascada geo
  const [paisCodigo, setPaisCodigo]   = useState('')
  const [deptoCodigo, setDeptoCodigo] = useState('')

  const deptosFiltrados     = departamentos.filter((d) => d.pais === paisCodigo)
  const municipiosFiltrados = municipios.filter(
    (m) => m.pais === paisCodigo && m.departamento === deptoCodigo,
  )

  // - Filters --------------------------------------------------------------

  function setColFilter(col: string, next: Set<string>) {
    setColFilters((prev) => {
      const updated = { ...prev }
      if (next.size === 0) delete updated[col]
      else updated[col] = next
      return updated
    })
  }

  const uniqueVals = (key: keyof Empresa) =>
    [...new Set(filas.map((e) => String(e[key] ?? '')))].sort()

  const afterSearch = filas.filter((e) => {
    const q = search.toLowerCase()
    return !q ||
      e.nombre?.toLowerCase().includes(q) ||
      e.razon_social?.toLowerCase().includes(q) ||
      e.identificacion_tributaria?.toLowerCase().includes(q) ||
      nombreDeLista(e.pais_nombre, e.direccion_pais).toLowerCase().includes(q) ||
      nombreDeLista(e.departamento_nombre, e.direccion_departamento).toLowerCase().includes(q) ||
      nombreDeLista(e.municipio_nombre, e.direccion_municipio).toLowerCase().includes(q) ||
      e.direccion?.toLowerCase().includes(q) ||
      String(e.codigo).includes(q)
  })

  const filtered = afterSearch.filter((e) =>
    Object.entries(colFilters).every(([col, vals]) => {
      if (col === '__regimen') return vals.has(String(e.regimen_isr))
      if (col === 'direccion_pais') return vals.has(nombreDeLista(e.pais_nombre, paises.find((p) => p.codigo === e.direccion_pais)?.nombre ?? e.direccion_pais))
      if (col === 'direccion_departamento') return vals.has(nombreDeLista(e.departamento_nombre, departamentos.find((d) => d.pais === e.direccion_pais && d.codigo === e.direccion_departamento)?.nombre ?? e.direccion_departamento))
      if (col === 'direccion_municipio') return vals.has(nombreDeLista(e.municipio_nombre, municipios.find((m) => m.pais === e.direccion_pais && m.departamento === e.direccion_departamento && m.codigo === e.direccion_municipio)?.nombre ?? e.direccion_municipio))
      return vals.has(String(e[col as keyof Empresa] ?? ''))
    }),
  )

  const hasActiveFilters = Object.keys(colFilters).length > 0

  // - Column prefs (localStorage) ------------------------------------------

  const STORAGE_KEY = `empresas_cols_v1_${userId}`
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

  // - Keyboard navigation --------------------------------------------------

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
  }, [filtered, cursorIdx])

  useEffect(() => { setCursorIdx(null) }, [search, colFilters])

  // - Form helpers ---------------------------------------------------------

  function buildFormFromEmpresa(empresa: Empresa) {
    const pCode = empresa.direccion_pais ?? ''
    const dCode = empresa.direccion_departamento ?? ''
    return {
      paisCodigo: pCode,
      deptoCodigo: dCode,
      form: {
        codigo:                    empresa.codigo,
        nombre:                    empresa.nombre,
        razon_social:              empresa.razon_social ?? '',
        identificacion_tributaria:  empresa.identificacion_tributaria ?? '',
        direccion_pais:            pCode,
        direccion_departamento:    dCode,
        direccion_municipio:       empresa.direccion_municipio ?? '',
        direccion:                 empresa.direccion ?? '',
        codigo_postal:             empresa.codigo_postal ?? '',
        regimen_isr:               empresa.regimen_isr ?? 0,
      } satisfies EmpresaForm,
    }
  }

  function openCreate() {
    setCampoInvalido(null)
    setActiveTab('general')
    setViewTarget(null)
    setIsEditing(true)
    setForm(EMPTY_FORM)
    setPaisCodigo('')
    setDeptoCodigo('')
    setDialogOpen(true)
  }


  const claveVer = dialogOpen && viewTarget ? `${viewTarget.codigo}` : null
  const { lecturaPendiente } = useRegistroVer({
    activo: dialogOpen && viewTarget != null,
    clave: claveVer,
    editando: isEditing,
    leer: () => viewTarget
      ? obtenerEmpresa(viewTarget.codigo)
      : Promise.resolve({ error: 'Registro no encontrado.' }),
    alLlegar: (row, editando) => {
      setFilas((prev) => reemplazarFila(prev, (r) => String(r.codigo), row))
      if (editando) {
        setViewTarget((prev) => prev ? { ...prev, modifico_fecha: row.modifico_fecha } : row)
        return
      }
      setViewTarget(row)
      const built = buildFormFromEmpresa(row)
      setForm(built.form)
      setPaisCodigo(built.paisCodigo)
      setDeptoCodigo(built.deptoCodigo)
    },
  })

  function openView(empresa: Empresa) {
    setCampoInvalido(null)
    setActiveTab('general')
    const { form: f, paisCodigo: pc, deptoCodigo: dc } = buildFormFromEmpresa(empresa)
    setViewTarget(empresa)
    setForm(f)
    setPaisCodigo(pc)
    setDeptoCodigo(dc)
    setIsEditing(false)
    setDialogOpen(true)
  }

  function startEdit() { setIsEditing(true) }

  function cancelEdit() {
    setCampoInvalido(null)
    if (viewTarget) {
      const { form: f, paisCodigo: pc, deptoCodigo: dc } = buildFormFromEmpresa(viewTarget)
      setForm(f)
      setPaisCodigo(pc)
      setDeptoCodigo(dc)
      setIsEditing(false)
    } else {
      setDialogOpen(false)
    }
  }

  function rechazar(id: string, message: string) {
    setCampoInvalido({ id, tab: 'general', mensaje: message })
    setActiveTab('general')
  }

  function f(key: keyof EmpresaForm, value: string | number) {
    setCampoInvalido(null)
    const v = typeof value === 'string' && !SKIP_KEYS.has(key)
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((prev) => ({ ...prev, [key]: v }))
  }

  // - Actions --------------------------------------------------------------

  function handleDelete() {
    if (!deleteTarget || !eliminarComentario.trim()) return
    startTransition(async () => {
      const result = await deleteEmpresa(deleteTarget.codigo, eliminarComentario, deleteTarget.modifico_fecha)
      if (result.error) {
        toast.error(result.error)
      } else {
        toast.success('Empresa eliminada.')
        router.refresh()
      }
      setDeleteTarget(null)
      setEliminarComentario('')
    })
  }

  function handleSave() {
    if (!form.nombre.trim()) { rechazar('nombre', 'El nombre es requerido.'); return }
    if (!form.razon_social.trim()) { rechazar('razon_social', 'La razon social es requerida.'); return }
    if (!form.identificacion_tributaria.trim()) { rechazar('id_trib', 'La identificacion tributaria es requerida.'); return }
    if (form.direccion_pais === 'GT' && form.identificacion_tributaria && !validarNIT(form.identificacion_tributaria)) {
      rechazar('id_trib', 'El NIT no tiene una estructura valida.')
      return
    }
    if (!form.direccion.trim()) { rechazar('direccion', 'La direccion es requerida.'); return }
    if (!form.direccion_pais) { rechazar('direccion_pais', 'El pais es requerido.'); return }
    if (!form.direccion_departamento) { rechazar('departamento', 'El departamento es requerido.'); return }
    if (!form.direccion_municipio) { rechazar('municipio', 'El municipio es requerido.'); return }

    // Sin cambios: no ir a la base de datos
    if (viewTarget && JSON.stringify(form) === JSON.stringify(buildFormFromEmpresa(viewTarget).form)) {
      cancelEdit(); return
    }

    const normalizedInput = toDbString(form.nombre)
    const candidates = filas.filter((e) => viewTarget ? e.codigo !== viewTarget.codigo : true)
    const similar = candidates.filter(
      (e) => e.nombre && jaroWinkler(normalizedInput, toDbString(e.nombre)) >= 0.85,
    )
    if (similar.length > 0) {
      setSimilarWarning(similar)
      return
    }

    doSave()
  }

  function doSave() {
    const editing = viewTarget
    startTransition(async () => {
      if (editing) {
        const result = await updateEmpresa(editing.codigo, form, editing.modifico_fecha ?? undefined)
        if (result.error) {
          toast.error(result.error)
          if (result.error.includes('modificado')) setHadConflict(true)
          return
        }
        if (!result.row) { toast.error('No se pudo recargar el registro.'); return }
        const { form: f, paisCodigo: pc, deptoCodigo: dc } = buildFormFromEmpresa(result.row)
        setHadConflict(false)
        setViewTarget(result.row)
        setForm(f)
        setPaisCodigo(pc)
        setDeptoCodigo(dc)
        setIsEditing(false)
        toast.success('Empresa actualizada.')
        router.refresh()
        return
      }
      const result = await createEmpresa(form)
      if (result.error) {
        toast.error(result.error)
        return
      }
      setHadConflict(false)
      toast.success('Empresa creada.')
      setDialogOpen(false)
      router.refresh()
    })
  }

  function exportCSV() {
    const date = new Date().toISOString().slice(0, 10)
    const headers = ['Codigo', 'Nombre', 'Razon Social', 'ID Tributaria', 'Direccion', 'Pais', 'Departamento', 'Municipio', 'Codigo Postal', 'Regimen ISR']
    const rows = filas.map((e) => [
      e.codigo,
      e.nombre,
      e.razon_social,
      e.identificacion_tributaria,
      e.direccion,
      nombreDeLista(e.pais_nombre, paises.find((p) => p.codigo === e.direccion_pais)?.nombre ?? e.direccion_pais),
      nombreDeLista(e.departamento_nombre, departamentos.find((d) => d.pais === e.direccion_pais && d.codigo === e.direccion_departamento)?.nombre ?? e.direccion_departamento),
      nombreDeLista(e.municipio_nombre, municipios.find((m) => m.pais === e.direccion_pais && m.departamento === e.direccion_departamento && m.codigo === e.direccion_municipio)?.nombre ?? e.direccion_municipio),
      e.codigo_postal,
      REGIMENES_ISR[e.regimen_isr] ?? String(e.regimen_isr),
    ])
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url  = URL.createObjectURL(blob)
    const a    = document.createElement('a')
    a.href     = url
    a.download = `empresas-${date}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  // - Icon badge -----------------------------------------------------------

  const iconBadgeBg = isEditing && viewTarget ? 'bg-amber-100' : 'bg-emerald-100'
  const iconEl = isEditing && !viewTarget
    ? <Plus className="h-5 w-5 text-emerald-600" />
    : isEditing
    ? <Pencil className="h-5 w-5 text-amber-600" />
    : <Building2 className="h-5 w-5 text-emerald-600" />

  // - Render ----------------------------------------------------------------

  function pasoGeneral() {
    return (
    <>

              {/* -- Modo Vista -- */}
              {!isEditing && viewTarget ? (
                <div className="flex gap-6 items-start">
                  {/* Columna izquierda — IDENTIFICACION + GENERAL */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="IDENTIFICACION">
                      <div className="col-span-2">
                        <ViewField locked label="Codigo" value={String(viewTarget.codigo)} />
                      </div>
                    </SegmentCard>
                    <SegmentCard label="GENERAL">
                      <div className="col-span-2">
                        <ViewField label="Nombre" value={viewTarget.nombre} />
                      </div>
                      <div className="col-span-2">
                        <ViewField label="Razon Social" value={viewTarget.razon_social} />
                      </div>
                      <div className="col-span-2">
                        <ViewField label="ID Tributaria" value={viewTarget.identificacion_tributaria} />
                      </div>
                    </SegmentCard>
                  </div>
                  {/* Separador vertical */}
                  <div className="w-px self-stretch bg-primary/30" />
                  {/* Columna derecha — DIRECCION + OTROS */}
                  <div className="flex-1 grid grid-cols-2 gap-2">
                    <SegmentCard label="DIRECCION">
                      <div className="col-span-2">
                        <ViewField label="Direccion" value={viewTarget.direccion} />
                      </div>
                      <div className="col-span-2 grid gap-1">
                        <span className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Pais</span>
                        <div className="flex items-center rounded-none bg-transparent border-0 border-b border-primary/50 px-2" style={{ height: 'var(--ui-field-height)' }}>
                          {viewTarget.direccion_pais ? (() => {
                            const p = paises.find((x) => x.codigo === viewTarget.direccion_pais)
                            return (
                              <span className="flex items-center gap-1.5 font-medium text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}>
                                <Flag iso={viewTarget.direccion_pais} />
                                {nombreLeido(viewTarget.pais_nombre, p?.nombre ?? viewTarget.direccion_pais)}
                              </span>
                            )
                          })() : <span className="block font-medium text-foreground" style={{ fontSize: 'var(--ui-viewfield-value)' }}></span>}
                        </div>
                      </div>
                      <div className="col-span-2">
                      <ViewField
                        label="Departamento"
                        value={nombreLeido(viewTarget.departamento_nombre, departamentos.find((d) => d.pais === viewTarget.direccion_pais && d.codigo === viewTarget.direccion_departamento)?.nombre ?? viewTarget.direccion_departamento)}
                      />
                      </div>
                      <div className="col-span-2">
                      <ViewField
                        label="Municipio"
                        value={nombreLeido(viewTarget.municipio_nombre, municipios.find((m) => m.pais === viewTarget.direccion_pais && m.departamento === viewTarget.direccion_departamento && m.codigo === viewTarget.direccion_municipio)?.nombre ?? viewTarget.direccion_municipio)}
                      />
                      </div>
                      <ViewField label="Codigo Postal" value={viewTarget.codigo_postal} />
                    </SegmentCard>
                    <SegmentCard label="OTROS">
                      <div className="col-span-2">
                        <ViewField label="Regimen ISR" value={REGIMENES_ISR[viewTarget.regimen_isr] ?? String(viewTarget.regimen_isr)} />
                      </div>
                    </SegmentCard>
                  </div>
                </div>

              ) : (

              /* -- Modo Edicion / Creacion -- */
              <div className="flex gap-6 items-start">
                {/* Columna izquierda — IDENTIFICACION + GENERAL */}
                <div className="flex-1 grid grid-cols-2 gap-2">
                  {viewTarget && (
                    <SegmentCard label="IDENTIFICACION">
                      <div className="col-span-2">
                        <LockedField label="Codigo" value={String(viewTarget.codigo)} />
                      </div>
                    </SegmentCard>
                  )}
                  <SegmentCard label="GENERAL">

                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="nombre" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Nombre <RequiredMark /></Label>
                    <Input variant="l-border"
                      id="nombre"
                      aria-invalid={campoInvalido?.id === 'nombre' || undefined}
                      value={form.nombre}
                      onChange={(e) => f('nombre', e.target.value)}
                      placeholder="Nombre comercial"
                    />
                    <MensajeCampo id="nombre" campo={campoInvalido} />
                  </div>

                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="razon_social" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Razon Social <RequiredMark /></Label>
                    <Input variant="l-border"
                      id="razon_social"
                      aria-invalid={campoInvalido?.id === 'razon_social' || undefined}
                      value={form.razon_social}
                      onChange={(e) => f('razon_social', e.target.value)}
                      placeholder="Razon social legal"
                    />
                    <MensajeCampo id="razon_social" campo={campoInvalido} />
                  </div>

                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="id_trib" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>ID Tributaria <RequiredMark /></Label>
                    <Input variant="l-border"
                      id="id_trib"
                      aria-invalid={campoInvalido?.id === 'id_trib' || undefined}
                      value={form.identificacion_tributaria}
                      onChange={(e) => f('identificacion_tributaria', e.target.value)}
                      placeholder="NIT o equivalente"
                    />
                    <MensajeCampo id="id_trib" campo={campoInvalido} />
                  </div>
                  </SegmentCard>
                </div>

                {/* Separador vertical */}
                <div className="w-px self-stretch bg-primary/30" />

                {/* Columna derecha — DIRECCION + OTROS */}
                <div className="flex-1 grid grid-cols-2 gap-2">
                  <SegmentCard label="DIRECCION">

                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="direccion" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Direccion <RequiredMark /></Label>
                    <Input variant="l-border"
                      id="direccion"
                      aria-invalid={campoInvalido?.id === 'direccion' || undefined}
                      value={form.direccion}
                      onChange={(e) => f('direccion', e.target.value)}
                      placeholder="Direccion completa"
                    />
                    <MensajeCampo id="direccion" campo={campoInvalido} />
                  </div>

                  <div className="col-span-2 grid gap-1">
                    <Label className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Pais <RequiredMark /></Label>
                    <CountrySelect
                      paises={paises}
                      value={paisCodigo}
                      variant="l-border"
                      id="direccion_pais"
                      invalid={campoInvalido?.id === 'direccion_pais'}
                      onChange={(codigo) => {
                        setCampoInvalido(null)
                        const firstDepto = departamentos.filter((d) => d.pais === codigo)[0]
                        const firstMuni  = firstDepto
                          ? municipios.filter((m) => m.pais === codigo && m.departamento === firstDepto.codigo)[0]
                          : undefined
                        setPaisCodigo(codigo)
                        setDeptoCodigo(firstDepto?.codigo ?? '')
                        setForm((prev) => ({
                          ...prev,
                          direccion_pais:          codigo,
                          direccion_departamento:   firstDepto?.codigo ?? '',
                          direccion_municipio:      firstMuni?.codigo ?? '',
                        }))
                      }}
                    />
                    <MensajeCampo id="direccion_pais" campo={campoInvalido} />
                  </div>

                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="departamento" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Departamento</Label>
                    <select
                      id="departamento"
                      title="Departamento"
                      value={deptoCodigo}
                      disabled={!paisCodigo}
                      aria-invalid={campoInvalido?.id === 'departamento' || undefined}
                      onChange={(e) => {
                        setCampoInvalido(null)
                        const v = e.target.value
                        const firstMuni = municipios.filter((m) => m.pais === paisCodigo && m.departamento === v)[0]
                        setDeptoCodigo(v)
                        setForm((prev) => ({ ...prev, direccion_departamento: v, direccion_municipio: firstMuni?.codigo ?? '' }))
                      }}
                      style={{ height: 'var(--ui-field-height)', fontSize: 'var(--ui-input)' }}
                      className={CLASE_SELECT_LINEA}
                    >
                      <option value="">{paisCodigo ? 'Selecciona departamento' : 'Primero selecciona un pais'}</option>
                      {deptosFiltrados.map((d) => (
                        <option key={d.codigo} value={d.codigo}>{d.nombre}</option>
                      ))}
                    </select>
                    <MensajeCampo id="departamento" campo={campoInvalido} />
                  </div>

                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="municipio" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Municipio</Label>
                    <select
                      id="municipio"
                      title="Municipio"
                      value={form.direccion_municipio}
                      disabled={!deptoCodigo}
                      aria-invalid={campoInvalido?.id === 'municipio' || undefined}
                      onChange={(e) => {
                        setCampoInvalido(null)
                        setForm((prev) => ({ ...prev, direccion_municipio: e.target.value }))
                      }}
                      style={{ height: 'var(--ui-field-height)', fontSize: 'var(--ui-input)' }}
                      className={CLASE_SELECT_LINEA}
                    >
                      <option value="">{deptoCodigo ? 'Selecciona municipio' : 'Primero selecciona un departamento'}</option>
                      {municipiosFiltrados.map((m) => (
                        <option key={m.codigo} value={m.codigo}>{m.nombre}</option>
                      ))}
                    </select>
                    <MensajeCampo id="municipio" campo={campoInvalido} />
                  </div>

                  <div className="grid gap-1">
                    <Label htmlFor="codigo_postal" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Codigo Postal</Label>
                    <Input variant="l-border"
                      id="codigo_postal"
                      value={form.codigo_postal}
                      onChange={(e) => f('codigo_postal', e.target.value)}
                      placeholder="Ej: 01001"
                    />
                  </div>
                  </SegmentCard>

                  <SegmentCard label="OTROS">
                  <div className="col-span-2 grid gap-1">
                    <Label htmlFor="regimen_isr" className="font-semibold tracking-wider text-muted-foreground" style={{ fontSize: 'var(--ui-form-label)' }}>Regimen ISR</Label>
                    <Select
                      value={String(form.regimen_isr)}
                      onValueChange={(v) => f('regimen_isr', Number(v))}
                    >
                      <SelectTrigger variant="l-border" id="regimen_isr" className="w-full">
                        <SelectValue>
                          {(v: string) => v !== '' ? (REGIMENES_ISR[Number(v)] ?? v) : null}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(REGIMENES_ISR).map(([k, v]) => (
                          <SelectItem key={k} value={k}>{v}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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

      {/* - Header ------------------------------------------------------------ */}
      <div className={`${LIST_BLOCK} flex items-start justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-100 p-2.5">
            <Building2 className="h-5 w-5 text-emerald-700" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">Empresas</h1>
            <p className="text-sm text-muted-foreground">Administra las empresas lotificadoras</p>
          </div>
        </div>
        {puedeAgregar && (
          <Button onClick={openCreate} className="gap-2">
            <Plus className="h-4 w-4" /> Nueva Empresa
          </Button>
        )}
      </div>

      {/* - Search + toolbar ----------------------------------------------- */}
      <div className={`${LIST_BLOCK} flex items-center gap-2`}>
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input variant="l-border"
            placeholder="Buscar empresas..."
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
          <Button variant="outline" size="sm" onClick={exportCSV} className="gap-1.5">
            <Download className="h-3.5 w-3.5" /> Exportar CSV
          </Button>
          <ColumnManager
            prefs={colPrefs}
            onToggle={toggleCol}
            onMove={moveCol}
            onReset={() => saveColPrefs(DEFAULT_PREFS)}
          />
        </div>
      </div>

      {/* - Tabla ---------------------------------------------------------- */}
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
                if (col.key === '__regimen') {
                  return (
                    <TableHead key="__regimen" className={LIST_HEAD}>
                      <ColumnFilter
                        label="Regimen ISR"
                        values={[...new Set(filas.map((e) => REGIMENES_ISR[e.regimen_isr] ?? String(e.regimen_isr)))].sort()}
                        active={new Set([...(colFilters['__regimen'] ?? new Set())].map((k) => REGIMENES_ISR[Number(k)] ?? k))}
                        onChange={(labels) => {
                          const byLabel = Object.fromEntries(
                            Object.entries(REGIMENES_ISR).map(([k, v]) => [v, k]),
                          )
                          const ids = new Set([...labels].map((l) => byLabel[l] ?? l))
                          setColFilter('__regimen', ids)
                        }}
                      />
                    </TableHead>
                  )
                }
                return (
                  <TableHead key={col.key} className={LIST_HEAD}>
                    <ColumnFilter
                      label={ALL_COLUMNS.find((c) => c.key === col.key)!.label}
                      values={
                        col.key === 'direccion_pais'
                          ? [...new Set(filas.map((e) => nombreDeLista(e.pais_nombre, paises.find((p) => p.codigo === e.direccion_pais)?.nombre ?? e.direccion_pais)))].sort()
                          : col.key === 'direccion_departamento'
                          ? [...new Set(filas.map((e) => nombreDeLista(e.departamento_nombre, departamentos.find((d) => d.pais === e.direccion_pais && d.codigo === e.direccion_departamento)?.nombre ?? e.direccion_departamento)))].sort()
                          : col.key === 'direccion_municipio'
                          ? [...new Set(filas.map((e) => nombreDeLista(e.municipio_nombre, municipios.find((m) => m.pais === e.direccion_pais && m.departamento === e.direccion_departamento && m.codigo === e.direccion_municipio)?.nombre ?? e.direccion_municipio)))].sort()
                          : uniqueVals(col.key as keyof Empresa)
                      }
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
                    ? 'No se encontraron empresas con ese criterio.'
                    : 'Todavia no hay empresas. Haz clic en "Nueva Empresa" para comenzar.'}
                </TableCell>
              </TableRow>
            ) : (
              filtered.map((empresa, rowIdx) => {
                const isActive = cursorIdx === rowIdx
                return (
                  <TableRow
                    key={empresa.codigo}
                    className={`group cursor-pointer transition-colors ${
                      isActive ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'hover:bg-muted/40'
                    }`}
                    onClick={() => setCursorIdx(rowIdx)}
                    onDoubleClick={() => openView(empresa)}
                  >
                    <TableCell className={`sticky left-0 z-10 font-mono text-xs transition-colors ${
                      isActive
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-l-[3px] border-l-emerald-600 text-emerald-700 dark:text-emerald-400 font-semibold'
                        : 'bg-card text-muted-foreground group-hover:bg-muted/40'
                    }`}>
                      {empresa.codigo}
                    </TableCell>
                    {visibleCols.map((col) => {
                      switch (col.key) {
                        case 'nombre':
                          return <TableCell key="nombre" className="font-medium">{empresa.nombre}</TableCell>
                        case 'razon_social':
                          return <TableCell key="razon_social" className="text-muted-foreground">{empresa.razon_social || '—'}</TableCell>
                        case 'identificacion_tributaria':
                          return <TableCell key="identificacion_tributaria" className="font-mono text-xs text-muted-foreground">{empresa.identificacion_tributaria || '—'}</TableCell>
                        case 'direccion':
                          return <TableCell key="direccion" className="text-muted-foreground">{empresa.direccion || '—'}</TableCell>
                        case 'direccion_pais': {
                          const pais = nombreDeLista(empresa.pais_nombre, paises.find((x) => x.codigo === empresa.direccion_pais)?.nombre ?? empresa.direccion_pais)
                          return (
                            <TableCell key="direccion_pais" className="text-muted-foreground">
                              {empresa.direccion_pais ? (
                                <span className="flex items-center gap-1.5">
                                  <img
                                    src={`https://flagcdn.com/w20/${empresa.direccion_pais.toLowerCase()}.png`}
                                    alt={empresa.direccion_pais}
                                    width={20}
                                    height={14}
                                    className="object-cover rounded-sm shrink-0"
                                  />
                                  {pais}
                                </span>
                              ) : '—'}
                            </TableCell>
                          )
                        }
                        case 'direccion_departamento':
                          return <TableCell key="direccion_departamento" className="text-muted-foreground">{nombreDeLista(empresa.departamento_nombre, departamentos.find((x) => x.pais === empresa.direccion_pais && x.codigo === empresa.direccion_departamento)?.nombre ?? empresa.direccion_departamento) || '—'}</TableCell>
                        case 'direccion_municipio':
                          return <TableCell key="direccion_municipio" className="text-muted-foreground">{nombreDeLista(empresa.municipio_nombre, municipios.find((x) => x.pais === empresa.direccion_pais && x.departamento === empresa.direccion_departamento && x.codigo === empresa.direccion_municipio)?.nombre ?? empresa.direccion_municipio) || '—'}</TableCell>
                        case 'codigo_postal':
                          return <TableCell key="codigo_postal" className="text-muted-foreground">{empresa.codigo_postal || '—'}</TableCell>
                        case '__regimen':
                          return (
                            <TableCell key="__regimen">
                              <Badge variant="secondary" className="font-normal">
                                {REGIMENES_ISR[empresa.regimen_isr] ?? String(empresa.regimen_isr)}
                              </Badge>
                            </TableCell>
                          )
                        default:
                          return <TableCell key={col.key} className="text-muted-foreground">{(empresa[col.key as keyof Empresa] as string) || '—'}</TableCell>
                      }
                    })}
                    <TableCell className={`sticky right-0 z-10 transition-colors ${
                      isActive ? 'bg-emerald-50 dark:bg-emerald-950/30' : 'bg-card group-hover:bg-muted/40'
                    }`}>
                      <button
                        type="button"
                        onClick={() => openView(empresa)}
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

      <p className={`${LIST_BLOCK} text-xs text-muted-foreground`}>{filtered.length} empresa{filtered.length !== 1 ? 's' : ''}</p>

      {/* - Ver / Crear / Editar Dialog ------------------------------------ */}
      <Dialog
        modal={false}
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
      >
        <DialogContent className={`flex flex-col w-[90vw] sm:max-w-[64rem] h-[700px] max-h-[90vh] overflow-hidden ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 px-5 pt-4 pb-2 bg-gradient-to-br from-emerald-50/70 to-transparent border-b border-border/50 shrink-0">
            <div className="flex items-center gap-3 pr-8">
              <div className={`shrink-0 rounded-xl p-2 ${iconBadgeBg}`}>{iconEl}</div>
              <div className="flex-1 min-w-0">
                <DialogTitle className="text-base font-semibold leading-tight truncate">
                  Empresas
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

      {/* - Audit Log ------------------------------------------------------ */}
      {auditTarget && (
        <AuditLogDialog
          open={!!auditTarget}
          onOpenChange={(o) => !o && setAuditTarget(null)}
          tabla="t_empresa"
          cuenta={auditTarget.cuenta}
          registroId={{ codigo: auditTarget.codigo }}
          titulo={auditTarget.nombre}
        />
      )}

      {/* - Similar names warning ------------------------------------------- */}
      <AlertDialog open={!!similarWarning} onOpenChange={(o) => !o && setSimilarWarning(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Nombres similares encontrados</AlertDialogTitle>
            <AlertDialogDescription render={<div />}>
              <div className="mb-2">
                Ya existe{similarWarning && similarWarning.length > 1 ? 'n' : ''} {similarWarning?.length} empresa
                {similarWarning && similarWarning.length > 1 ? 's' : ''} con un nombre muy parecido:
              </div>
              <ul className="mb-3 space-y-1 rounded-md border bg-muted/50 px-3 py-2 text-sm font-medium">
                {similarWarning?.map((e) => (
                  <li key={e.codigo}>{e.nombre}</li>
                ))}
              </ul>
              <div>¿Es realmente una empresa diferente y desea continuar?</div>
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

      {/* - Delete confirmation --------------------------------------------- */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) { setDeleteTarget(null); setEliminarComentario('') } }}>
        <AlertDialogContent className={`sm:max-w-md ${FONDO_MODAL}`}>
          <AlertDialogHeader className="w-full">
            <AlertDialogTitle>¿Eliminar empresa?</AlertDialogTitle>
            <AlertDialogDescription
              render={<div />}
              className={`w-full rounded-lg border border-border/60 p-3 text-left ${FRANJA_BLANCA}`}
            >
              <div>
                La empresa <strong className="font-semibold text-foreground">{deleteTarget?.nombre}</strong> se eliminará.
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

    </div>
  )
}
