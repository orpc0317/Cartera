'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  Banknote, ChevronDown, FileText, HandCoins, List, Loader2, Plus, Receipt, Search, User, X,
} from 'lucide-react'
import { buscarPromesas, getCuotasPendientes, registrarPagoCuotas } from '@/app/actions/pago-cuotas'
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
import { LIST_BLOCK, LIST_SHELL } from '@/lib/list-table'
import { CLASE_BOTON_MODAL, FONDO_MODAL, FRANJA_BLANCA } from '@/lib/modal-look'
import type {
  Empresa, Proyecto, Fase, Banco, CuentaBancaria, Cobrador, SerieRecibo, ProyectoMoneda,
} from '@/lib/types/proyectos'
import type { TasaCambio } from '@/lib/types/tasas-cambio'
import type { PromesaBusqueda, PlanPagoPendiente } from '@/lib/types/pago-cuotas'

const PASOS_PAGO: readonly WizardStep[] = [
  { id: 'promesa', label: 'Seleccionar', icon: Search },
  { id: 'pago', label: 'Pago', icon: HandCoins },
]

const FORMAS_PAGO: Record<number, string> = {
  1: 'Efectivo',
  2: 'Cheque',
  3: 'Deposito',
  4: 'Transferencia',
}

const CURRENCY_FLAG_MAP = new Map<string, string>([
  ['ARS', 'ar'], ['BOB', 'bo'], ['BRL', 'br'], ['CAD', 'ca'],
  ['CLP', 'cl'], ['COP', 'co'], ['CRC', 'cr'], ['CUP', 'cu'],
  ['DOP', 'do'], ['EUR', 'eu'], ['GBP', 'gb'], ['GTQ', 'gt'],
  ['HNL', 'hn'], ['MXN', 'mx'], ['NIO', 'ni'], ['PAB', 'pa'],
  ['PEN', 'pe'], ['PYG', 'py'], ['SVC', 'sv'], ['USD', 'us'],
  ['UYU', 'uy'], ['VES', 've'],
])

const SKIP_KEYS = new Set(['moneda', 'fecha', 'monto'])

const fmt = (n: number) =>
  Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

function textoCampo(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

function fmtDate(d: string): string {
  if (!d) return ''
  const parts = d.split('-')
  if (parts.length !== 3) return d
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

const hoy = () => new Date().toISOString().slice(0, 10)

function etiquetaCampo(className = '') {
  return `font-semibold tracking-wider text-muted-foreground ${className}`
}

function CobradorCombobox({
  cobradores, value, onChange, disabled, placeholder, id, invalid,
}: {
  cobradores: Cobrador[]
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
    if (!q) return cobradores
    return cobradores.filter((c) => c.nombre.toLowerCase().includes(q) || String(c.codigo).includes(q))
  }, [cobradores, query])

  const selected = cobradores.find((c) => c.codigo === value)

  useEffect(() => {
    if (open) {
      if (wrapperRef.current) setPopoverWidth(wrapperRef.current.offsetWidth)
      const t = setTimeout(() => inputRef.current?.focus(), 50)
      return () => clearTimeout(t)
    }
    setQuery('')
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
            className="flex h-[var(--ui-field-height)] w-full items-center justify-between rounded-none border-0 border-b border-border bg-transparent px-0 py-0 text-left shadow-none outline-none foco-linea disabled:cursor-not-allowed data-invalid:border-destructive"
            style={{ fontSize: 'var(--ui-input)' }}
          >
            <span className={`truncate ${!selected ? 'text-muted-foreground' : ''}`}>
              {selected ? `${selected.codigo} - ${selected.nombre}` : (placeholder ?? 'Selecciona...')}
            </span>
            <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </button>
        } />
        <PopoverContent align="start" className="overflow-hidden p-0" style={popoverWidth ? { width: popoverWidth } : undefined}>
          <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              ref={inputRef}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              placeholder="Buscar por codigo o nombre..."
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
                  <span className="flex-1 truncate text-left">{c.codigo} - {c.nombre}</span>
                  {c.codigo === value && <span className="ml-2 shrink-0 text-red-600">✓</span>}
                </button>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}

type FormState = {
  empresa: number
  proyecto: number
  serie: string
  numero: string
  fecha: string
  cobrador: number
  formaPago: number
  banco: number
  cuentaBancaria: number
  numCuenta: string
  numDocumento: string
  moneda: string
  monto: string
}

const EMPTY_FORM: FormState = {
  empresa: 0,
  proyecto: 0,
  serie: '',
  numero: '',
  fecha: '',
  cobrador: 0,
  formaPago: 1,
  banco: 0,
  cuentaBancaria: 0,
  numCuenta: '',
  numDocumento: '',
  moneda: '',
  monto: '',
}

type Props = {
  seriesRecibo: SerieRecibo[]
  cobradores: Cobrador[]
  proyectoMonedas: ProyectoMoneda[]
  tasasCambio: TasaCambio[]
  empresas: Empresa[]
  proyectos: Proyecto[]
  fases: Fase[]
  bancos: Banco[]
  cuentasBancarias: CuentaBancaria[]
  puedeAgregar: boolean
}

export function PagoCuotasClient({
  seriesRecibo, cobradores, proyectoMonedas, tasasCambio,
  empresas, proyectos, fases, bancos, cuentasBancarias, puedeAgregar,
}: Props) {
  const router = useRouter()
  const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido('promesa')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [filtroPromesa, setFiltroPromesa] = useState('')
  const [filtroReferencia, setFiltroReferencia] = useState('')
  const [filtroCliente, setFiltroCliente] = useState('')
  const [resultados, setResultados] = useState<PromesaBusqueda[]>([])
  const [busquedaHecha, setBusquedaHecha] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [elegida, setElegida] = useState<PromesaBusqueda | null>(null)
  const [planPago, setPlanPago] = useState<PlanPagoPendiente | null>(null)
  const [cargandoPlan, setCargandoPlan] = useState(false)
  const [saving, setSaving] = useState(false)
  const wizard = useWizardNav(PASOS_PAGO, activeTab, setActiveTab, dialogOpen)
  const busquedaRef = useRef(0)
  const planRef = useRef(0)

  const empresaMap = useMemo(() => new Map(empresas.map((e) => [e.codigo, e.nombre])), [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`, p.nombre])), [proyectos])
  const faseMap = useMemo(() => new Map(fases.map((f) => [`${f.empresa}-${f.proyecto}-${f.codigo}`, f.nombre])), [fases])
  const bancoMap = useMemo(() => new Map(bancos.map((b) => [b.codigo, b.nombre])), [bancos])
  const cuentaBancariaMap = useMemo(
    () => new Map(cuentasBancarias.map((c) => [c.codigo, `${bancoMap.get(c.banco) ?? c.banco}: ${c.numero}`])),
    [cuentasBancarias, bancoMap],
  )
  const proyectosFiltrados = useMemo(() => proyectos.filter((p) => p.empresa === form.empresa), [proyectos, form.empresa])

  const seriesDisponibles = useMemo(
    () => elegida ? seriesRecibo.filter((s) => s.activo === 1 && s.empresa === elegida.empresa && s.proyecto === elegida.proyecto) : [],
    [seriesRecibo, elegida],
  )
  const serieSeleccionada = useMemo(() => seriesDisponibles.find((s) => s.serie === form.serie) ?? null, [seriesDisponibles, form.serie])
  const reciboAutomatico = serieSeleccionada?.recibo_automatico === 1
  const cobradoresDisponibles = useMemo(
    () => elegida ? cobradores.filter((c) => c.activo === 1 && c.empresa === elegida.empresa && c.proyecto === elegida.proyecto) : [],
    [cobradores, elegida],
  )
  const bancosDisponibles = useMemo(
    () => elegida ? bancos.filter((b) => b.empresa === elegida.empresa && b.proyecto === elegida.proyecto) : [],
    [bancos, elegida],
  )
  const cuentasDisponibles = useMemo(
    () => elegida ? cuentasBancarias.filter((cb) => cb.activo === 1 && cb.empresa === elegida.empresa && cb.proyecto === elegida.proyecto) : [],
    [cuentasBancarias, elegida],
  )
  const monedasDisponibles = useMemo(
    () => elegida ? proyectoMonedas.filter((m) => m.activo === 1 && m.empresa === elegida.empresa && m.proyecto === elegida.proyecto) : [],
    [proyectoMonedas, elegida],
  )
  const monedaBase = useMemo(() => {
    if (!elegida) return ''
    return proyectoMonedas.find((m) => m.activo === 1 && m.empresa === elegida.empresa && m.proyecto === elegida.proyecto && m.predeterminado === 1)?.moneda ?? elegida.moneda
  }, [proyectoMonedas, elegida])

  const tasaCambio = useMemo(() => {
    if (!elegida || !form.moneda || form.moneda === monedaBase) return 1
    const candidatos = tasasCambio
      .filter((t) => t.empresa === elegida.empresa && t.proyecto === elegida.proyecto && t.moneda === form.moneda && t.fecha <= form.fecha)
      .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
    return candidatos[0]?.tasa_cambio ?? null
  }, [tasasCambio, elegida, form.moneda, monedaBase, form.fecha])

  const montoNum = useMemo(() => {
    const n = parseFloat(form.monto)
    return Number.isNaN(n) ? 0 : n
  }, [form.monto])

  const montoBase = useMemo(() => {
    if (form.moneda === monedaBase) return montoNum
    if (!tasaCambio) return 0
    return montoNum * tasaCambio
  }, [montoNum, form.moneda, monedaBase, tasaCambio])

  const pagosPorCuota = useMemo(() => {
    const map = new Map<string, number>()
    if (!planPago) return map
    let restante = montoBase
    for (const c of planPago.cuotas) {
      if (restante <= 0) break
      const aplicar = Math.min(restante, c.saldo_total)
      if (aplicar > 0) {
        map.set(`${c.tipo_cuota}-${c.cuota}`, aplicar)
        restante -= aplicar
      }
    }
    return map
  }, [planPago, montoBase])

  const totalPendiente = useMemo(() => planPago ? planPago.cuotas.reduce((s, c) => s + c.saldo_total, 0) : 0, [planPago])
  const totalMora = useMemo(() => planPago ? planPago.cuotas.reduce((s, c) => s + c.saldo_mora, 0) : 0, [planPago])
  const totalAplicado = useMemo(() => { let s = 0; pagosPorCuota.forEach((v) => { s += v }); return s }, [pagosPorCuota])
  const sobrante = Math.max(0, montoBase - totalPendiente)

  const labelCls = etiquetaCampo()
  const labelStyle = { fontSize: 'var(--ui-form-label)' }

  function f(key: keyof FormState, value: string | number) {
    limpiarCampoInvalido()
    const v = typeof value === 'string' && !SKIP_KEYS.has(key)
      ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      : value
    setForm((prev) => ({ ...prev, [key]: v }))
  }

  function promesaMarcada() {
    return Boolean(elegida && form.empresa && form.proyecto)
  }

  function promesaLista() {
    return promesaMarcada() && Boolean(planPago && !cargandoPlan)
  }

  function limpiarEleccion() {
    planRef.current += 1
    setElegida(null)
    setPlanPago(null)
    setCargandoPlan(false)
  }

  function abandonarBusqueda() {
    busquedaRef.current += 1
    setBuscando(false)
    setResultados([])
    setBusquedaHecha(false)
  }

  function prefillPago(promesa: PromesaBusqueda) {
    const seriesDisp = seriesRecibo.filter((s) => s.activo === 1 && s.empresa === promesa.empresa && s.proyecto === promesa.proyecto)
    const defSerie = seriesDisp.find((s) => s.predeterminado === 1) ?? seriesDisp[0]
    const monBase = proyectoMonedas.find((m) => m.activo === 1 && m.empresa === promesa.empresa && m.proyecto === promesa.proyecto && m.predeterminado === 1)?.moneda ?? promesa.moneda
    const cobradorPrimero = cobradores.find((c) => c.activo === 1 && c.empresa === promesa.empresa && c.proyecto === promesa.proyecto)?.codigo ?? 0
    setForm((prev) => ({
      ...prev,
      empresa: promesa.empresa,
      proyecto: promesa.proyecto,
      serie: defSerie?.serie ?? '',
      numero: '',
      fecha: prev.fecha || hoy(),
      cobrador: cobradorPrimero,
      formaPago: 1,
      banco: 0,
      cuentaBancaria: 0,
      numCuenta: '',
      numDocumento: '',
      moneda: monBase,
      monto: '',
    }))
  }

  async function cargarPlan(promesa: PromesaBusqueda) {
    const ticket = ++planRef.current
    setCargandoPlan(true)
    try {
      const res = await getCuotasPendientes(promesa.empresa, promesa.proyecto, promesa.numero)
      if (ticket !== planRef.current) return null
      if (res.error || !res.plan) {
        setPlanPago(null)
        toast.error(res.error ?? 'No se pudieron cargar las cuotas.')
        return null
      }
      setPlanPago(res.plan)
      return res.plan
    } finally {
      if (ticket === planRef.current) setCargandoPlan(false)
    }
  }

  function openCreate() {
    const empresa = empresas[0]?.codigo ?? 0
    const proyecto = proyectos.find((p) => p.empresa === empresa)?.codigo ?? 0
    limpiarCampoInvalido()
    planRef.current += 1
    busquedaRef.current += 1
    setFiltroPromesa('')
    setFiltroReferencia('')
    setFiltroCliente('')
    setResultados([])
    setBusquedaHecha(false)
    setBuscando(false)
    setElegida(null)
    setPlanPago(null)
    setCargandoPlan(false)
    setForm({ ...EMPTY_FORM, empresa, proyecto, fecha: hoy() })
    wizard.reiniciar()
    setDialogOpen(true)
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
    const res = await buscarPromesas(empresa, proyecto, numero, cliente, referencia)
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

  function marcarPromesa(row: PromesaBusqueda, marcada: boolean) {
    limpiarCampoInvalido()
    planRef.current += 1
    setPlanPago(null)
    setCargandoPlan(false)
    if (!marcada) {
      setElegida(null)
      return
    }
    setElegida(row)
    setForm((prev) => ({ ...prev, empresa: row.empresa, proyecto: row.proyecto }))
  }

  function irAPaso(id: string) {
    if (id === activeTab) return
    if (id === 'promesa') {
      setActiveTab('promesa')
      return
    }
    if (!promesaLista()) return
    setActiveTab(id)
  }

  async function irSiguiente() {
    if (activeTab !== 'promesa') {
      wizard.siguiente()
      return
    }
    if (cargandoPlan) return
    if (!form.empresa) { rechazar('empresa', 'Selecciona una empresa.', 'promesa'); return }
    if (!form.proyecto) { rechazar('proyecto', 'Selecciona un proyecto.', 'promesa'); return }
    if (!elegida) { rechazar('filtro_promesa', 'Selecciona una promesa de la lista.', 'promesa'); return }
    if (!planPago) {
      const plan = await cargarPlan(elegida)
      if (!plan) return
      if (plan.cuotas.length === 0) {
        rechazar('filtro_promesa', 'No hay cuotas pendientes para esta promesa.', 'promesa')
        return
      }
      prefillPago(elegida)
    }
    wizard.siguiente()
  }

  function onFormaPagoChange(v: string | null) {
    limpiarCampoInvalido()
    const fp = Number(v ?? 0)
    setForm((prev) => ({
      ...prev,
      formaPago: fp,
      numCuenta: '',
      numDocumento: '',
      banco: fp === 2 ? (bancosDisponibles[0]?.codigo ?? 0) : 0,
      cuentaBancaria: (fp === 3 || fp === 4) ? (cuentasDisponibles[0]?.codigo ?? 0) : 0,
    }))
  }

  async function handleSave() {
    if (!elegida || !planPago) { rechazar('filtro_promesa', 'Selecciona una promesa de la lista.', 'promesa'); return }
    if (!form.serie) { rechazar('pc-serie', 'Selecciona la serie de recibo.', 'pago'); return }
    if (!reciboAutomatico && !form.numero.trim()) { rechazar('pc-numero', 'Ingresa el numero de recibo.', 'pago'); return }
    if (!form.fecha) { rechazar('pc-fecha', 'La fecha es requerida.', 'pago'); return }
    if (!form.formaPago) { rechazar('pc-forma-pago', 'Selecciona la forma de pago.', 'pago'); return }
    if (form.formaPago === 2 && !form.banco) { rechazar('pc-banco', 'Completa los datos del cheque.', 'pago'); return }
    if (form.formaPago === 2 && !form.numDocumento.trim()) { rechazar('pc-num-documento', 'Completa los datos del cheque.', 'pago'); return }
    if ((form.formaPago === 3 || form.formaPago === 4) && !form.cuentaBancaria) { rechazar('pc-cuenta', 'Completa los datos de la cuenta bancaria.', 'pago'); return }
    if ((form.formaPago === 3 || form.formaPago === 4) && !form.numDocumento.trim()) { rechazar('pc-num-documento', 'Completa los datos de la cuenta bancaria.', 'pago'); return }
    if (!form.moneda) { rechazar('pc-moneda', 'Selecciona la moneda.', 'pago'); return }
    if (montoNum <= 0) { rechazar('pc-monto', 'El monto a pagar debe ser mayor a cero.', 'pago'); return }
    if (form.moneda !== monedaBase && !tasaCambio) { rechazar('pc-moneda', 'No hay tasa de cambio registrada para esa moneda en esta fecha.', 'pago'); return }
    if (!form.cobrador) { rechazar('pc-cobrador', 'Selecciona el cobrador.', 'pago'); return }
    if (planPago.cuotas.length === 0) { rechazar('pc-monto', 'No hay cuotas pendientes para esta promesa.', 'pago'); return }

    setSaving(true)
    const result = await registrarPagoCuotas({
      empresa: elegida.empresa,
      proyecto: elegida.proyecto,
      promesa: elegida.numero,
      serie: form.serie,
      numero: reciboAutomatico ? 0 : Number(form.numero),
      fecha: form.fecha,
      cobrador: form.cobrador,
      forma_pago: form.formaPago,
      banco: form.banco,
      numero_cuenta: form.numCuenta,
      numero_documento: form.numDocumento,
      cuenta_bancaria: form.cuentaBancaria,
      moneda: form.moneda,
      tasa_cambio: tasaCambio ?? 1,
      monto: montoNum,
      cliente_nombre: elegida.cliente_nombre,
      cuotas: planPago.cuotas.map((c) => ({
        tipo_cuota: c.tipo_cuota,
        cuota: c.cuota,
        modifico_fecha: c.modifico_fecha,
      })),
    })
    setSaving(false)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success(
      `Recibo ${form.serie}-${result.numero_recibo} registrado.` +
      (result.promesa_pagada ? ' La promesa quedo totalmente pagada.' : ''),
    )
    setDialogOpen(false)
    router.refresh()
  }

  const tarjetaPromesa = useCallback(() => {
    if (!elegida) return null
    return (
      <SegmentCard label="PROMESA" icon={FileText} bodyClassName="grid-cols-6">
        <div className="col-span-6">
          <ViewField label="Empresa" value={empresaMap.get(elegida.empresa) ?? ''} />
        </div>
        <div className="col-span-6">
          <ViewField label="Proyecto" value={proyectoMap.get(`${elegida.empresa}-${elegida.proyecto}`) ?? ''} />
        </div>
        <div className="col-span-2">
          <ViewField label="Promesa" value={String(elegida.numero)} />
        </div>
        <div className="col-span-2">
          <ViewField label="Referencia" value={elegida.referencia} />
        </div>
        <div className="col-span-2">
          <ViewField label="Fecha" value={fmtDate(elegida.fecha)} />
        </div>
      </SegmentCard>
    )
  }, [elegida, empresaMap, proyectoMap])

  const tarjetaCliente = useCallback(() => {
    if (!elegida) return null
    return (
      <SegmentCard label="CLIENTE / LOTE" icon={User} bodyClassName="grid-cols-6">
        <div className="col-span-6">
          <ViewField label="Cliente" value={elegida.cliente_codigo ? `${elegida.cliente_codigo} - ${elegida.cliente_nombre}` : elegida.cliente_nombre} />
        </div>
        <div className="col-span-2">
          <ViewField label="Fase" value={elegida.fase_nombre || faseMap.get(`${elegida.empresa}-${elegida.proyecto}-${elegida.fase}`) || ''} />
        </div>
        <div className="col-span-2">
          <ViewField label="Manzana" value={elegida.manzana} />
        </div>
        <div className="col-span-2">
          <ViewField label="Lote" value={elegida.lote} />
        </div>
      </SegmentCard>
    )
  }, [elegida, faseMap])

  return (
    <div className={LIST_SHELL}>
      <div className={`${LIST_BLOCK} flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-red-100 p-2.5">
            <HandCoins className="h-5 w-5 text-red-600" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Pago Cuotas</h1>
        </div>
        {puedeAgregar && (
          <Button onClick={openCreate} className="gap-2 bg-red-600 text-white hover:bg-red-700">
            <Plus className="h-4 w-4" />
            Nuevo Pago
          </Button>
        )}
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center rounded-xl border border-border/60 bg-card">
        <p className="px-6 text-center text-sm text-muted-foreground">
          {puedeAgregar
            ? 'Haz clic en "Nuevo Pago" para registrar el cobro de una promesa.'
            : 'No tienes permiso para registrar pagos.'}
        </p>
      </div>

      <Dialog modal={false} open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className={`flex max-h-[90vh] w-[92vw] flex-col overflow-hidden sm:max-w-7xl ${FONDO_MODAL}`}>
          <DialogHeader className="-mx-4 -mt-4 shrink-0 border-b border-border/50 bg-gradient-to-br from-red-50/70 to-transparent px-5 pb-2 pt-4">
            <div className="flex items-center gap-3 pr-8">
              <div className="shrink-0 rounded-xl bg-red-100 p-2 text-red-600"><HandCoins className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <DialogTitle className="truncate text-base font-semibold leading-tight">
                  Pago Cuotas
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden py-2">
            <FormWizard
              steps={PASOS_PAGO}
              value={activeTab}
              onValueChange={irAPaso}
              maxIndice={activeTab === 'promesa' && !promesaMarcada() ? 0 : wizard.maxIndice}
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
                          limpiarEleccion()
                          setForm((prev) => ({ ...prev, empresa, proyecto }))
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
                          abandonarBusqueda()
                          limpiarEleccion()
                          setForm((prev) => ({ ...prev, proyecto: Number(v) }))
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
                      <div className="col-span-2" />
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
                      {cargandoPlan && (
                        <>
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                          Cargando cuotas...
                        </>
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
                                    key={`${row.empresa}-${row.proyecto}-${row.numero}`}
                                    className={activa ? 'bg-red-50 dark:bg-red-950/30' : undefined}
                                  >
                                    <TableCell className="font-mono text-xs">{row.numero}</TableCell>
                                    <TableCell>{row.cliente_codigo} - {row.cliente_nombre}</TableCell>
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

              {activeTab === 'pago' && elegida && (
                <div className="flex items-start gap-6">
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                    {tarjetaPromesa()}
                    {tarjetaCliente()}
                    <SegmentCard label="RECIBO CAJA" icon={Receipt}>
                      <div className="grid gap-1">
                        <Label htmlFor="pc-serie" className={labelCls} style={labelStyle}>Serie <RequiredMark /></Label>
                        <Select value={form.serie} onValueChange={(v) => f('serie', v ?? '')}>
                          <SelectTrigger variant="l-border" id="pc-serie" aria-invalid={campoInvalido?.id === 'pc-serie' || undefined} className="w-full">
                            <SelectValue placeholder={seriesDisponibles.length === 0 ? 'Sin series' : 'Serie'} />
                          </SelectTrigger>
                          <SelectContent>
                            {seriesDisponibles.map((s) => (
                              <SelectItem key={s.serie} value={s.serie}>{s.serie}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <MensajeCampo id="pc-serie" campo={campoInvalido} />
                      </div>
                      {!reciboAutomatico ? (
                        <div className="grid gap-1">
                          <Label htmlFor="pc-numero" className={labelCls} style={labelStyle}>Numero <RequiredMark /></Label>
                          <Input variant="l-border" id="pc-numero" aria-invalid={campoInvalido?.id === 'pc-numero' || undefined} value={form.numero} onChange={(e) => f('numero', e.target.value)} placeholder="No. recibo" />
                          <MensajeCampo id="pc-numero" campo={campoInvalido} />
                        </div>
                      ) : (
                        <ViewField label="Numero" value="Automatico" />
                      )}
                      <div className="col-span-2 grid gap-1">
                        <Label htmlFor="pc-fecha" className={labelCls} style={labelStyle}>Fecha <RequiredMark /></Label>
                        <Input variant="l-border" id="pc-fecha" type="date" value={form.fecha} aria-invalid={campoInvalido?.id === 'pc-fecha' || undefined} onChange={(e) => f('fecha', e.target.value)} />
                        <MensajeCampo id="pc-fecha" campo={campoInvalido} />
                      </div>
                    </SegmentCard>

                    <SegmentCard label="MONTO" icon={Banknote}>
                      <div className="grid gap-1">
                        <Label htmlFor="pc-moneda" className={labelCls} style={labelStyle}>Moneda <RequiredMark /></Label>
                        <Select value={form.moneda} onValueChange={(v) => f('moneda', v ?? '')}>
                          <SelectTrigger variant="l-border" id="pc-moneda" aria-invalid={campoInvalido?.id === 'pc-moneda' || undefined} className="w-full">
                            <SelectValue placeholder={monedasDisponibles.length === 0 ? 'Sin monedas' : 'Selecciona moneda'}>
                              {(v: string) => {
                                if (!v) return null
                                const flag = CURRENCY_FLAG_MAP.get(v)
                                return (
                                  <span className="flex items-center gap-1.5">
                                    {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt={v} className="rounded-[2px] shrink-0" />}
                                    {v}
                                  </span>
                                )
                              }}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {monedasDisponibles.map((m) => {
                              const flag = CURRENCY_FLAG_MAP.get(m.moneda)
                              return (
                                <SelectItem key={m.moneda} value={m.moneda}>
                                  <span className="flex items-center gap-1.5">
                                    {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt={m.moneda} className="rounded-[2px]" />}
                                    {m.moneda}
                                  </span>
                                </SelectItem>
                              )
                            })}
                          </SelectContent>
                        </Select>
                        <MensajeCampo id="pc-moneda" campo={campoInvalido} />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="pc-monto" className={labelCls} style={labelStyle}>Monto Pagar <RequiredMark /></Label>
                        <Input
                          variant="l-border"
                          id="pc-monto"
                          aria-invalid={campoInvalido?.id === 'pc-monto' || undefined}
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={form.monto}
                          onChange={(e) => f('monto', e.target.value)}
                          className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <MensajeCampo id="pc-monto" campo={campoInvalido} />
                      </div>
                      {form.moneda && form.moneda !== monedaBase && (
                        <div className="col-span-2">
                          <ViewField label={`Tasa Cambio (${form.moneda} > ${monedaBase})`} value={tasaCambio ? tasaCambio.toFixed(4) : undefined} />
                          {!tasaCambio && (
                            <p className="mt-1 text-xs font-medium text-red-600">
                              No hay tasa de cambio registrada para {form.moneda} en o antes de esta fecha.
                            </p>
                          )}
                        </div>
                      )}
                      <div className="col-span-2 grid gap-1">
                        <Label htmlFor="pc-forma-pago" className={labelCls} style={labelStyle}>Forma Pago <RequiredMark /></Label>
                        <Select value={form.formaPago ? String(form.formaPago) : ''} onValueChange={onFormaPagoChange}>
                          <SelectTrigger variant="l-border" id="pc-forma-pago" aria-invalid={campoInvalido?.id === 'pc-forma-pago' || undefined} className="w-full">
                            <SelectValue placeholder="Selecciona forma de pago">{(v: string) => v ? (FORMAS_PAGO[Number(v)] ?? v) : null}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(FORMAS_PAGO).map(([k, label]) => (
                              <SelectItem key={k} value={k}>{label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <MensajeCampo id="pc-forma-pago" campo={campoInvalido} />
                      </div>
                      {form.formaPago === 2 && (
                        <>
                          <div className="col-span-2 grid gap-1">
                            <Label htmlFor="pc-banco" className={labelCls} style={labelStyle}>Banco <RequiredMark /></Label>
                            <Select value={form.banco ? String(form.banco) : ''} onValueChange={(v) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, banco: Number(v) })) }}>
                              <SelectTrigger variant="l-border" id="pc-banco" aria-invalid={campoInvalido?.id === 'pc-banco' || undefined} className="w-full">
                                <SelectValue placeholder={bancosDisponibles.length === 0 ? 'Sin bancos registrados' : 'Selecciona banco'}>{(v: string) => v ? (bancoMap.get(Number(v)) ?? v) : null}</SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {bancosDisponibles.map((b) => (
                                  <SelectItem key={b.codigo} value={String(b.codigo)}>{b.nombre}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <MensajeCampo id="pc-banco" campo={campoInvalido} />
                          </div>
                          <div className="grid gap-1">
                            <Label htmlFor="pc-num-cuenta" className={labelCls} style={labelStyle}>No. Cuenta <RequiredMark /></Label>
                            <Input variant="l-border" id="pc-num-cuenta" value={form.numCuenta} onChange={(e) => f('numCuenta', e.target.value)} placeholder="Numero de cuenta" />
                          </div>
                          <div className="grid gap-1">
                            <Label htmlFor="pc-num-documento" className={labelCls} style={labelStyle}>No. Documento <RequiredMark /></Label>
                            <Input variant="l-border" id="pc-num-documento" aria-invalid={campoInvalido?.id === 'pc-num-documento' || undefined} value={form.numDocumento} onChange={(e) => f('numDocumento', e.target.value)} placeholder="Numero de cheque" />
                            <MensajeCampo id="pc-num-documento" campo={campoInvalido} />
                          </div>
                        </>
                      )}
                      {(form.formaPago === 3 || form.formaPago === 4) && (
                        <>
                          <div className="col-span-2 grid gap-1">
                            <Label htmlFor="pc-cuenta" className={labelCls} style={labelStyle}>Cuenta Bancaria <RequiredMark /></Label>
                            <Select value={form.cuentaBancaria ? String(form.cuentaBancaria) : ''} onValueChange={(v) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, cuentaBancaria: Number(v) })) }}>
                              <SelectTrigger variant="l-border" id="pc-cuenta" aria-invalid={campoInvalido?.id === 'pc-cuenta' || undefined} className="w-full">
                                <SelectValue placeholder={cuentasDisponibles.length === 0 ? 'Sin cuentas activas' : 'Selecciona cuenta bancaria'}>{(v: string) => v ? (cuentaBancariaMap.get(Number(v)) ?? v) : null}</SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {cuentasDisponibles.map((cb) => (
                                  <SelectItem key={cb.codigo} value={String(cb.codigo)}>{bancoMap.get(cb.banco) ?? cb.banco}: {cb.numero}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <MensajeCampo id="pc-cuenta" campo={campoInvalido} />
                          </div>
                          <div className="col-span-2 grid gap-1">
                            <Label htmlFor="pc-num-documento" className={labelCls} style={labelStyle}>No. Documento <RequiredMark /></Label>
                            <Input variant="l-border" id="pc-num-documento" aria-invalid={campoInvalido?.id === 'pc-num-documento' || undefined} value={form.numDocumento} onChange={(e) => f('numDocumento', e.target.value)} placeholder="Numero de documento" />
                            <MensajeCampo id="pc-num-documento" campo={campoInvalido} />
                          </div>
                        </>
                      )}
                    </SegmentCard>

                    <SegmentCard label="OTROS">
                      <div className="col-span-2 grid gap-1">
                        <Label htmlFor="pc-cobrador" className={labelCls} style={labelStyle}>Cobrador <RequiredMark /></Label>
                        <CobradorCombobox
                          cobradores={cobradoresDisponibles}
                          value={form.cobrador}
                          onChange={(v) => { limpiarCampoInvalido(); setForm((prev) => ({ ...prev, cobrador: v })) }}
                          id="pc-cobrador"
                          invalid={campoInvalido?.id === 'pc-cobrador'}
                          placeholder="Selecciona cobrador..."
                        />
                        <MensajeCampo id="pc-cobrador" campo={campoInvalido} />
                      </div>
                    </SegmentCard>
                  </div>

                  <div className="w-px self-stretch bg-primary/30" />

                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <SegmentCard label="CUOTAS PENDIENTES" icon={List} bodyClassName="block overflow-hidden p-0">
                      {cargandoPlan ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                          <Loader2 className="h-4 w-4 animate-spin" /> Cargando cuotas...
                        </div>
                      ) : (
                        <Table scrollable={false}>
                          <TableHeader>
                            <TableRow className="bg-muted/30 hover:bg-muted/30">
                              <TableHead>Tipo</TableHead>
                              <TableHead>No.</TableHead>
                              <TableHead>Fecha</TableHead>
                              <TableHead className="text-right">Cuota</TableHead>
                              {planPago?.otrosColumnas.map((col) => (
                                <TableHead key={col.codigo} className="text-right">{col.etiqueta}</TableHead>
                              ))}
                              <TableHead className="text-right">Mora</TableHead>
                              <TableHead className="text-right">Saldo</TableHead>
                              <TableHead className="text-right">Pagar</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {!planPago || planPago.cuotas.length === 0 ? (
                              <TableRow>
                                <TableCell colSpan={7 + (planPago?.otrosColumnas.length ?? 0)} className="py-8 text-center text-sm text-muted-foreground">
                                  No hay cuotas pendientes para esta promesa.
                                </TableCell>
                              </TableRow>
                            ) : (
                              <>
                                {planPago.cuotas.map((c) => {
                                  const key = `${c.tipo_cuota}-${c.cuota}`
                                  const pagar = pagosPorCuota.get(key) ?? 0
                                  return (
                                    <TableRow key={key}>
                                      <TableCell className="text-xs">{c.tipo_cuota === 1 ? 'Enganche' : 'Financiamiento'}</TableCell>
                                      <TableCell>{c.cuota}</TableCell>
                                      <TableCell className="text-xs">{fmtDate(c.fecha)}</TableCell>
                                      <TableCell className="text-right font-mono text-sm">{fmt(c.saldo_cuota)}</TableCell>
                                      {planPago.otrosColumnas.map((col) => {
                                        const o = c.otros.find((x) => x.codigo === col.codigo)
                                        return <TableCell key={col.codigo} className="text-right font-mono text-sm">{fmt(o?.saldo ?? 0)}</TableCell>
                                      })}
                                      <TableCell className="text-right font-mono text-sm">{fmt(c.saldo_mora)}</TableCell>
                                      <TableCell className="text-right font-mono text-sm font-medium">{fmt(c.saldo_total)}</TableCell>
                                      <TableCell className={`text-right font-mono text-sm ${pagar > 0 ? 'font-semibold text-red-600' : 'text-muted-foreground'}`}>
                                        {pagar > 0 ? fmt(pagar) : '—'}
                                      </TableCell>
                                    </TableRow>
                                  )
                                })}
                                <TableRow className="border-t-2 border-border bg-muted/30 font-semibold">
                                  <TableCell colSpan={4 + planPago.otrosColumnas.length} className="text-sm text-muted-foreground">
                                    Total ({planPago.cuotas.length} cuota{planPago.cuotas.length !== 1 ? 's' : ''})
                                  </TableCell>
                                  <TableCell className="text-right font-mono text-sm">{fmt(totalMora)}</TableCell>
                                  <TableCell className="text-right font-mono text-sm">{fmt(totalPendiente)}</TableCell>
                                  <TableCell className="text-right font-mono text-sm text-red-600">{fmt(totalAplicado)}</TableCell>
                                </TableRow>
                              </>
                            )}
                          </TableBody>
                        </Table>
                      )}
                    </SegmentCard>
                    <p className="px-1 text-xs text-muted-foreground">
                      El monto se aplica de la cuota mas antigua a la mas reciente. Si cambias el monto, la distribucion se actualiza.
                    </p>
                    <div className="flex flex-wrap justify-end gap-6 px-1">
                      <div className="text-right">
                        <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">Monto Pagar</span>
                        <span className="font-mono text-sm font-semibold">{form.moneda} {fmt(montoNum)}</span>
                      </div>
                      {form.moneda !== monedaBase && (
                        <div className="text-right">
                          <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">Equivalente ({monedaBase})</span>
                          <span className="font-mono text-sm font-semibold">{monedaBase} {fmt(montoBase)}</span>
                        </div>
                      )}
                      <div className="text-right">
                        <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">Aplicado</span>
                        <span className="font-mono text-sm font-semibold text-red-600">{monedaBase} {fmt(totalAplicado)}</span>
                      </div>
                      {sobrante > 0 && (
                        <div className="text-right">
                          <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">Sobrante</span>
                          <span className="font-mono text-sm font-semibold text-amber-600">{monedaBase} {fmt(sobrante)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </FormWizard>
          </div>

          <DialogFooter className={`${FRANJA_BLANCA} -mx-4 -mb-4 border-t border-border/60 px-4 py-3`}>
            <WizardAltaActions
              nav={{ esPrimero: wizard.esPrimero, esUltimo: wizard.esUltimo, anterior: wizard.anterior, siguiente: irSiguiente }}
              onSave={() => void handleSave()}
              pending={saving}
              pendingLabel="Guardando..."
              saveLabel="Guardar Recibo"
              className={CLASE_BOTON_MODAL}
              siguienteDeshabilitado={(activeTab === 'promesa' && !promesaMarcada()) || cargandoPlan}
              leading={
                <Button type="button" variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => setDialogOpen(false)} disabled={saving}>
                  <X className="h-4 w-4" /> Cancelar
                </Button>
              }
            />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
