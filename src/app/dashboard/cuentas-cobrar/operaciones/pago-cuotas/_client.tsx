'use client'

import { useMemo, useRef, useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  AlertCircle, Banknote, ChevronDown, CreditCard, FileText, HandCoins, List, Loader2, Receipt, Search, X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { LockedField, ViewField } from '@/components/ui/view-field'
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
import { buscarPromesas, getCuotasPendientes, registrarPagoCuotas } from '@/app/actions/pago-cuotas'
import { FormWizard, useWizardNav, WizardAltaActions, type WizardStep } from '@/components/ui/form-wizard'
import { useCampoInvalido } from '@/lib/campo-invalido'
import { LIST_BLOCK, LIST_SHELL } from '@/lib/list-table'
import { CLASE_BOTON_MODAL, FOCO_LINEA, FRANJA_BLANCA } from '@/lib/modal-look'
import type {
  Banco, Cobrador, CuentaBancaria, Empresa, Proyecto, ProyectoMoneda, SerieRecibo,
} from '@/lib/types/proyectos'
import type { TasaCambio } from '@/lib/types/tasas-cambio'
import type { PlanPagoPendiente, PromesaBusqueda } from '@/lib/types/pago-cuotas'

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

const fmt = (n: number) =>
  n.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const hoy = () => new Date().toISOString().slice(0, 10)

function textoCampo(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
}

function fmtDate(d: string | null | undefined): string {
  if (!d) return ''
  const parts = d.slice(0, 10).split('-')
  if (parts.length !== 3) return d
  return `${parts[2]}/${parts[1]}/${parts[0]}`
}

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
            data-popup-open={open || undefined}
            disabled={disabled}
            className={`${FOCO_LINEA} flex w-full items-center justify-between rounded-none border-0 border-b border-primary/50 bg-transparent px-2 text-left outline-none disabled:cursor-not-allowed data-invalid:border-destructive`}
            style={{ height: 'var(--ui-field-height)', fontSize: 'var(--ui-input)' }}
          >
            <span className={`truncate ${selected ? 'text-foreground' : 'text-muted-foreground'}`}>
              {selected ? `${selected.codigo} - ${selected.nombre}` : (placeholder ?? 'Selecciona cobrador')}
            </span>
            <ChevronDown className="ml-2 size-4 shrink-0 text-muted-foreground" />
          </button>
        } />
        <PopoverContent align="start" className="p-0 overflow-hidden" style={popoverWidth ? { width: popoverWidth } : undefined}>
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

type Props = {
  seriesRecibo:     SerieRecibo[]
  cobradores:       Cobrador[]
  proyectoMonedas:  ProyectoMoneda[]
  tasasCambio:      TasaCambio[]
  empresas:         Empresa[]
  proyectos:        Proyecto[]
  bancos:           Banco[]
  cuentasBancarias: CuentaBancaria[]
  puedeAgregar:     boolean
}

export function PagoCuotasClient({
  seriesRecibo, cobradores, proyectoMonedas, tasasCambio,
  empresas, proyectos, bancos, cuentasBancarias, puedeAgregar,
}: Props) {
  const router = useRouter()
  const empresaInicial = empresas[0]?.codigo ?? 0
  const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido('promesa')
  const wizard = useWizardNav(PASOS_PAGO, activeTab, setActiveTab, true)

  const [empresa, setEmpresa] = useState(empresaInicial)
  const [proyecto, setProyecto] = useState(proyectos.find((p) => p.empresa === empresaInicial)?.codigo ?? 0)
  const [fecha, setFecha] = useState(hoy)
  const [filtroPromesa, setFiltroPromesa] = useState('')
  const [filtroReferencia, setFiltroReferencia] = useState('')
  const [filtroCliente, setFiltroCliente] = useState('')
  const [resultados, setResultados] = useState<PromesaBusqueda[]>([])
  const [busquedaHecha, setBusquedaHecha] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [elegida, setElegida] = useState<PromesaBusqueda | null>(null)
  const [planPago, setPlanPago] = useState<PlanPagoPendiente | null>(null)
  const [planClave, setPlanClave] = useState('')
  const [cargandoPlan, setCargandoPlan] = useState(false)
  const [guardando, setGuardando] = useState(false)

  const [serie, setSerie] = useState('')
  const [numero, setNumero] = useState('')
  const [cobrador, setCobrador] = useState(0)
  const [formaPago, setFormaPago] = useState(0)
  const [banco, setBanco] = useState(0)
  const [cuentaBancaria, setCuentaBancaria] = useState(0)
  const [numCuenta, setNumCuenta] = useState('')
  const [numDocumento, setNumDocumento] = useState('')
  const [moneda, setMoneda] = useState('')
  const [monto, setMonto] = useState('')

  const busquedaRef = useRef(0)
  const cargaRef = useRef(0)

  const empresaMap = useMemo(() => new Map(empresas.map((e) => [e.codigo, e.nombre])), [empresas])
  const proyectoMap = useMemo(() => new Map(proyectos.map((p) => [`${p.empresa}-${p.codigo}`, p.nombre])), [proyectos])
  const bancoMap = useMemo(() => new Map(bancos.map((b) => [b.codigo, b.nombre])), [bancos])
  const cuentaBancariaMap = useMemo(() => new Map(cuentasBancarias.map((c) => [c.codigo, `${bancoMap.get(c.banco) ?? c.banco}: ${c.numero}`])), [cuentasBancarias, bancoMap])
  const proyectosFiltrados = useMemo(() => proyectos.filter((p) => p.empresa === empresa), [proyectos, empresa])

  const seriesDisponibles = useMemo(
    () => elegida ? seriesRecibo.filter((s) => s.activo === 1 && s.empresa === elegida.empresa && s.proyecto === elegida.proyecto) : [],
    [seriesRecibo, elegida],
  )
  const serieSeleccionada = useMemo(() => seriesDisponibles.find((s) => s.serie === serie) ?? null, [seriesDisponibles, serie])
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
    if (!elegida || !moneda || moneda === monedaBase) return 1
    const candidatos = tasasCambio
      .filter((t) => t.empresa === elegida.empresa && t.proyecto === elegida.proyecto && t.moneda === moneda && t.fecha <= fecha)
      .sort((a, b) => (a.fecha < b.fecha ? 1 : -1))
    return candidatos[0]?.tasa_cambio ?? null
  }, [tasasCambio, elegida, moneda, monedaBase, fecha])
  const montoNum = useMemo(() => {
    const n = parseFloat(monto)
    return isNaN(n) ? 0 : n
  }, [monto])
  const montoBase = useMemo(() => {
    if (moneda === monedaBase) return montoNum
    if (!tasaCambio) return 0
    return montoNum * tasaCambio
  }, [montoNum, moneda, monedaBase, tasaCambio])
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
  const claveElegida = elegida ? `${elegida.empresa}-${elegida.proyecto}-${elegida.numero}` : ''

  function promesaMarcada() {
    return Boolean(elegida && empresa && proyecto && fecha)
  }

  function promesaIdentificada() {
    return promesaMarcada() && planClave === claveElegida && Boolean(planPago) && !cargandoPlan
  }

  function resetPago() {
    setSerie('')
    setNumero('')
    setCobrador(0)
    setFormaPago(0)
    setBanco(0)
    setCuentaBancaria(0)
    setNumCuenta('')
    setNumDocumento('')
    setMoneda('')
    setMonto('')
  }

  function limpiarEleccion() {
    cargaRef.current += 1
    setElegida(null)
    setPlanPago(null)
    setPlanClave('')
    setCargandoPlan(false)
    resetPago()
  }

  function abandonarBusqueda() {
    busquedaRef.current += 1
    setBuscando(false)
    setResultados([])
    setBusquedaHecha(false)
  }

  function prepararPago(p: PromesaBusqueda) {
    const seriesDisp = seriesRecibo.filter((s) => s.activo === 1 && s.empresa === p.empresa && s.proyecto === p.proyecto)
    const defSerie = seriesDisp.find((s) => s.predeterminado === 1) ?? seriesDisp[0]
    const monBase = proyectoMonedas.find((m) => m.activo === 1 && m.empresa === p.empresa && m.proyecto === p.proyecto && m.predeterminado === 1)?.moneda ?? p.moneda
    setSerie(defSerie?.serie ?? '')
    setNumero('')
    setCobrador(0)
    setFormaPago(0)
    setBanco(0)
    setCuentaBancaria(0)
    setNumCuenta('')
    setNumDocumento('')
    setMoneda(monBase)
    setMonto('')
  }

  async function buscarVigentes() {
    limpiarCampoInvalido()
    if (!empresa) { rechazar('empresa', 'Selecciona una empresa.', 'promesa'); return }
    if (!proyecto) { rechazar('proyecto', 'Selecciona un proyecto.', 'promesa'); return }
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
    cargaRef.current += 1
    setPlanPago(null)
    setPlanClave('')
    setCargandoPlan(false)
    resetPago()
    if (!marcada) {
      setElegida(null)
      return
    }
    setElegida(row)
    setEmpresa(row.empresa)
    setProyecto(row.proyecto)
  }

  function irAPaso(id: string) {
    if (id === activeTab) return
    if (id === 'promesa') {
      setActiveTab('promesa')
      return
    }
    if (!promesaIdentificada()) return
    setActiveTab(id)
  }

  async function irSiguiente() {
    if (activeTab !== 'promesa') {
      wizard.siguiente()
      return
    }
    if (cargandoPlan) return
    if (!empresa) { rechazar('empresa', 'Selecciona una empresa.', 'promesa'); return }
    if (!proyecto) { rechazar('proyecto', 'Selecciona un proyecto.', 'promesa'); return }
    if (!elegida) { rechazar('filtro_promesa', 'Selecciona una promesa de la lista.', 'promesa'); return }
    if (!fecha) { rechazar('fecha', 'La fecha es requerida.', 'promesa'); return }
    if (planClave === claveElegida && planPago) {
      wizard.siguiente()
      return
    }
    const ticket = ++cargaRef.current
    const promesa = elegida
    setCargandoPlan(true)
    try {
      const data = await getCuotasPendientes(promesa.empresa, promesa.proyecto, promesa.numero)
      if (ticket !== cargaRef.current) return
      prepararPago(promesa)
      setPlanPago(data)
      setPlanClave(`${promesa.empresa}-${promesa.proyecto}-${promesa.numero}`)
      wizard.siguiente()
    } catch (e) {
      if (ticket !== cargaRef.current) return
      toast.error(e instanceof Error ? e.message : 'No se pudieron cargar las cuotas.')
    } finally {
      if (ticket === cargaRef.current) setCargandoPlan(false)
    }
  }

  function onFormaPagoChange(v: string | null) {
    limpiarCampoInvalido()
    const fp = Number(v ?? 0)
    setFormaPago(fp)
    setNumCuenta('')
    setNumDocumento('')
    setBanco(fp === 2 ? (bancosDisponibles[0]?.codigo ?? 0) : 0)
    setCuentaBancaria((fp === 3 || fp === 4) ? (cuentasDisponibles[0]?.codigo ?? 0) : 0)
  }

  async function handleGuardar() {
    if (!elegida || !planPago) return
    if (!fecha) { rechazar('fecha', 'La fecha es requerida.', 'promesa'); return }
    if (!serie) { rechazar('pc-serie', 'Selecciona la serie de recibo.', 'pago'); return }
    if (!reciboAutomatico && !numero.trim()) { rechazar('pc-numero', 'Ingresa el numero de recibo.', 'pago'); return }
    if (!cobrador) { rechazar('pc-cobrador', 'Selecciona el cobrador.', 'pago'); return }
    if (!formaPago) { rechazar('pc-forma-pago', 'Selecciona la forma de pago.', 'pago'); return }
    if (formaPago === 2 && !banco) { rechazar('pc-banco', 'Completa los datos del cheque.', 'pago'); return }
    if (formaPago === 2 && !numDocumento.trim()) { rechazar('pc-num-documento', 'Completa los datos del cheque.', 'pago'); return }
    if ((formaPago === 3 || formaPago === 4) && !cuentaBancaria) { rechazar('pc-cuenta', 'Completa los datos de la cuenta bancaria.', 'pago'); return }
    if ((formaPago === 3 || formaPago === 4) && !numDocumento.trim()) { rechazar('pc-num-documento', 'Completa los datos de la cuenta bancaria.', 'pago'); return }
    if (!moneda) { rechazar('pc-moneda', 'Selecciona la moneda.', 'pago'); return }
    if (montoNum <= 0) { rechazar('pc-monto', 'El monto a pagar debe ser mayor a cero.', 'pago'); return }
    if (moneda !== monedaBase && !tasaCambio) { rechazar('pc-moneda', 'No hay tasa de cambio registrada para esa moneda en esta fecha.', 'pago'); return }

    setGuardando(true)
    const result = await registrarPagoCuotas({
      empresa:          elegida.empresa,
      proyecto:         elegida.proyecto,
      promesa:          elegida.numero,
      serie,
      numero:           reciboAutomatico ? 0 : Number(numero),
      fecha,
      cobrador,
      forma_pago:       formaPago,
      banco,
      numero_cuenta:    numCuenta,
      numero_documento: numDocumento,
      cuenta_bancaria:  cuentaBancaria,
      moneda,
      tasa_cambio:      tasaCambio ?? 1,
      monto:            montoNum,
      cliente_nombre:   elegida.cliente_nombre,
      cuotas: planPago.cuotas.map((c) => ({
        tipo_cuota:     c.tipo_cuota,
        cuota:          c.cuota,
        modifico_fecha: c.modifico_fecha,
      })),
    })
    setGuardando(false)
    if (result.error) {
      toast.error(result.error)
      return
    }
    toast.success(
      `Recibo ${serie}-${result.numero_recibo} registrado.` +
      (result.promesa_pagada ? ' La promesa quedo totalmente pagada.' : '')
    )
    router.refresh()
    handleLimpiar()
  }

  function handleLimpiar() {
    limpiarCampoInvalido()
    busquedaRef.current += 1
    cargaRef.current += 1
    setFiltroPromesa('')
    setFiltroReferencia('')
    setFiltroCliente('')
    setResultados([])
    setBusquedaHecha(false)
    setBuscando(false)
    setElegida(null)
    setPlanPago(null)
    setPlanClave('')
    setCargandoPlan(false)
    setFecha(hoy())
    resetPago()
    wizard.reiniciar()
  }

  function tarjetaPromesa() {
    if (!elegida) return null
    const cliente = elegida.cliente_codigo ? `${elegida.cliente_codigo} - ${elegida.cliente_nombre}` : elegida.cliente_nombre
    return (
      <SegmentCard label="PROMESA" icon={FileText} bodyClassName="grid-cols-6">
        <div className="col-span-1">
          <ViewField label="Promesa" value={String(elegida.numero)} />
        </div>
        <div className="col-span-3">
          <ViewField label="Cliente" value={cliente} />
        </div>
        <div className="col-span-2">
          <ViewField label="Fecha" value={fmtDate(fecha)} />
        </div>
        <div className="col-span-2">
          <ViewField label="Referencia" value={elegida.referencia} />
        </div>
        <div className="col-span-2">
          <ViewField label="Fase" value={elegida.fase_nombre} />
        </div>
        <div className="col-span-1">
          <ViewField label="Manzana" value={elegida.manzana} />
        </div>
        <div className="col-span-1">
          <ViewField label="Lote" value={elegida.lote} />
        </div>
      </SegmentCard>
    )
  }

  return (
    <div className={LIST_SHELL}>
      <div className={`${LIST_BLOCK} flex items-center`}>
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-red-100 p-2.5">
            <HandCoins className="h-5 w-5 text-red-600" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Pago Cuotas</h1>
        </div>
      </div>

      <FormWizard
        steps={PASOS_PAGO}
        value={activeTab}
        onValueChange={irAPaso}
        maxIndice={activeTab === 'promesa' && !promesaIdentificada() ? 0 : wizard.maxIndice}
        className="min-h-0 flex-1"
        navClassName="border-b border-border/60"
        contenidoClassName="flex flex-col overflow-hidden pt-3"
      >
        {activeTab === 'promesa' && (
          <div className="flex min-h-0 flex-1 items-stretch gap-6">
            <div className="flex w-[28rem] shrink-0 flex-col gap-3 overflow-y-auto pr-1">
              <SegmentCard label="PROMESA" icon={Search} bodyClassName="grid-cols-6">
                <div className="col-span-6 grid gap-1">
                  <Label htmlFor="empresa" className={labelCls} style={labelStyle}>Empresa <RequiredMark /></Label>
                  <Select value={String(empresa || '')} onValueChange={(v) => {
                    limpiarCampoInvalido()
                    const next = Number(v)
                    const proy = proyectos.find((p) => p.empresa === next)?.codigo ?? 0
                    abandonarBusqueda()
                    limpiarEleccion()
                    setEmpresa(next)
                    setProyecto(proy)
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
                  <Select value={String(proyecto || '')} onValueChange={(v) => {
                    limpiarCampoInvalido()
                    abandonarBusqueda()
                    limpiarEleccion()
                    setProyecto(Number(v))
                  }}>
                    <SelectTrigger id="proyecto" variant="l-border" className="w-full" aria-invalid={campoInvalido?.id === 'proyecto' || undefined}>
                      <SelectValue placeholder="Selecciona proyecto">{(v: string) => v ? (proyectoMap.get(`${empresa}-${Number(v)}`) ?? v) : null}</SelectValue>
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
                    value={fecha}
                    aria-invalid={campoInvalido?.id === 'fecha' || undefined}
                    onChange={(e) => {
                      limpiarCampoInvalido()
                      setFecha(e.target.value)
                    }}
                  />
                  <MensajeCampo id="fecha" campo={campoInvalido} />
                </div>
                <div className="col-span-6 min-h-5">
                  <MensajeCampo id="filtro_criterio" campo={campoInvalido} />
                </div>
                <div className="col-span-6 flex items-end pb-1">
                  <Button type="button" variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={() => void buscarVigentes()} disabled={buscando || proyecto === 0}>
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
                    <Table scrollable={false} className="table-fixed">
                      <TableHeader className="sticky top-0 z-10 bg-popover">
                        <TableRow className="bg-muted/30">
                          <TableHead className="w-[9%]">Promesa</TableHead>
                          <TableHead className="w-[20%]">Cliente</TableHead>
                          <TableHead className="w-[12%]">Referencia</TableHead>
                          <TableHead className="w-[13%]">Fecha</TableHead>
                          <TableHead className="w-[13%]">Fase</TableHead>
                          <TableHead className="w-[11%]">Manzana</TableHead>
                          <TableHead className="w-[8%]">Lote</TableHead>
                          <TableHead className="w-[14%] text-center">Seleccionar</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {resultados.map((row) => {
                          const activa = elegida?.empresa === row.empresa && elegida?.proyecto === row.proyecto && elegida?.numero === row.numero
                          const cliente = `${row.cliente_codigo} - ${row.cliente_nombre}`
                          return (
                            <TableRow key={row.numero} className={activa ? 'bg-red-50 dark:bg-red-950/30' : undefined}>
                              <TableCell className="font-mono text-xs">{row.numero}</TableCell>
                              <TableCell className="max-w-0 truncate" title={cliente}>{cliente}</TableCell>
                              <TableCell className="truncate" title={row.referencia}>{row.referencia}</TableCell>
                              <TableCell>{fmtDate(row.fecha)}</TableCell>
                              <TableCell className="truncate" title={row.fase_nombre}>{row.fase_nombre}</TableCell>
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
          <div className="flex min-h-0 flex-1 items-stretch gap-6">
            <div className="flex w-[28rem] shrink-0 flex-col gap-3 overflow-y-auto pr-1">
              {tarjetaPromesa()}
              <SegmentCard label="RECIBO" icon={Receipt} bodyClassName="grid-cols-6">
                <div className="col-span-3 grid gap-1">
                  <Label htmlFor="pc-serie" className={labelCls} style={labelStyle}>Serie <RequiredMark /></Label>
                  <Select value={serie} onValueChange={(v) => { limpiarCampoInvalido(); setSerie(v ?? '') }}>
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
                {reciboAutomatico ? (
                  <div className="col-span-3">
                    <LockedField label="Numero" value="Automatico" />
                  </div>
                ) : (
                  <div className="col-span-3 grid gap-1">
                    <Label htmlFor="pc-numero" className={labelCls} style={labelStyle}>Numero <RequiredMark /></Label>
                    <Input variant="l-border" id="pc-numero" aria-invalid={campoInvalido?.id === 'pc-numero' || undefined} value={numero} onChange={(e) => { limpiarCampoInvalido(); setNumero(e.target.value) }} placeholder="No. recibo" />
                    <MensajeCampo id="pc-numero" campo={campoInvalido} />
                  </div>
                )}
                <div className="col-span-6 grid gap-1">
                  <Label htmlFor="pc-cobrador" className={labelCls} style={labelStyle}>Cobrador <RequiredMark /></Label>
                  <CobradorCombobox
                    cobradores={cobradoresDisponibles}
                    value={cobrador}
                    onChange={(v) => { limpiarCampoInvalido(); setCobrador(v) }}
                    id="pc-cobrador"
                    invalid={campoInvalido?.id === 'pc-cobrador'}
                    placeholder="Selecciona cobrador"
                  />
                  <MensajeCampo id="pc-cobrador" campo={campoInvalido} />
                </div>
              </SegmentCard>

              <SegmentCard label="FORMA PAGO" icon={CreditCard} bodyClassName="grid-cols-6">
                <div className="col-span-6 grid gap-1">
                  <Label htmlFor="pc-forma-pago" className={labelCls} style={labelStyle}>Forma Pago <RequiredMark /></Label>
                  <Select value={formaPago ? String(formaPago) : ''} onValueChange={onFormaPagoChange}>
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
                {formaPago === 2 && (
                  <>
                    <div className="col-span-6 grid gap-1">
                      <Label htmlFor="pc-banco" className={labelCls} style={labelStyle}>Banco <RequiredMark /></Label>
                      <Select value={banco ? String(banco) : ''} onValueChange={(v) => { limpiarCampoInvalido(); setBanco(Number(v)) }}>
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
                    <div className="col-span-3 grid gap-1">
                      <Label className={labelCls} style={labelStyle}>No. Cuenta <RequiredMark /></Label>
                      <Input variant="l-border" value={numCuenta} onChange={(e) => setNumCuenta(e.target.value)} placeholder="Numero de cuenta" />
                    </div>
                    <div className="col-span-3 grid gap-1">
                      <Label htmlFor="pc-num-documento" className={labelCls} style={labelStyle}>No. Documento <RequiredMark /></Label>
                      <Input variant="l-border" id="pc-num-documento" aria-invalid={campoInvalido?.id === 'pc-num-documento' || undefined} value={numDocumento} onChange={(e) => { limpiarCampoInvalido(); setNumDocumento(e.target.value) }} placeholder="Numero de cheque" />
                      <MensajeCampo id="pc-num-documento" campo={campoInvalido} />
                    </div>
                  </>
                )}
                {(formaPago === 3 || formaPago === 4) && (
                  <>
                    <div className="col-span-6 grid gap-1">
                      <Label htmlFor="pc-cuenta" className={labelCls} style={labelStyle}>Cuenta Bancaria <RequiredMark /></Label>
                      <Select value={cuentaBancaria ? String(cuentaBancaria) : ''} onValueChange={(v) => { limpiarCampoInvalido(); setCuentaBancaria(Number(v)) }}>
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
                    <div className="col-span-6 grid gap-1">
                      <Label htmlFor="pc-num-documento" className={labelCls} style={labelStyle}>No. Documento <RequiredMark /></Label>
                      <Input variant="l-border" id="pc-num-documento" aria-invalid={campoInvalido?.id === 'pc-num-documento' || undefined} value={numDocumento} onChange={(e) => { limpiarCampoInvalido(); setNumDocumento(e.target.value) }} placeholder="Numero de documento" />
                      <MensajeCampo id="pc-num-documento" campo={campoInvalido} />
                    </div>
                  </>
                )}
              </SegmentCard>

              <SegmentCard label="MONTO" icon={Banknote} bodyClassName="grid-cols-6">
                <div className="col-span-3 grid gap-1">
                  <Label htmlFor="pc-moneda" className={labelCls} style={labelStyle}>Moneda <RequiredMark /></Label>
                  <Select value={moneda} onValueChange={(v) => { limpiarCampoInvalido(); setMoneda(v ?? '') }}>
                    <SelectTrigger variant="l-border" id="pc-moneda" aria-invalid={campoInvalido?.id === 'pc-moneda' || undefined} className="w-full">
                      <SelectValue placeholder={monedasDisponibles.length === 0 ? 'Sin monedas' : 'Selecciona moneda'}>
                        {(v: string) => {
                          if (!v) return null
                          const flag = CURRENCY_FLAG_MAP.get(v)
                          return (
                            <span className="flex items-center gap-1.5">
                              {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt={v} className="shrink-0 rounded-sm object-cover" />}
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
                              {flag && <img src={`https://flagcdn.com/w20/${flag}.png`} width={20} height={14} alt={m.moneda} className="shrink-0 rounded-sm object-cover" />}
                              {m.moneda}
                            </span>
                          </SelectItem>
                        )
                      })}
                    </SelectContent>
                  </Select>
                  <MensajeCampo id="pc-moneda" campo={campoInvalido} />
                </div>
                <div className="col-span-3 grid gap-1">
                  <Label htmlFor="pc-monto" className={labelCls} style={labelStyle}>Monto Pagar <RequiredMark /></Label>
                  <Input
                    variant="l-border"
                    id="pc-monto"
                    aria-invalid={campoInvalido?.id === 'pc-monto' || undefined}
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={monto}
                    onChange={(e) => { limpiarCampoInvalido(); setMonto(e.target.value) }}
                    className="[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <MensajeCampo id="pc-monto" campo={campoInvalido} />
                </div>
                {moneda && moneda !== monedaBase && (
                  <div className="col-span-6">
                    <ViewField label={`Tasa Cambio (${moneda} > ${monedaBase})`} value={tasaCambio ? tasaCambio.toFixed(4) : undefined} />
                    {!tasaCambio && (
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-destructive">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>No hay tasa de cambio registrada para {moneda} en o antes de esta fecha.</span>
                      </div>
                    )}
                  </div>
                )}
              </SegmentCard>
            </div>

            <div className="w-px self-stretch bg-primary/30" />

            <div className="relative min-w-0 flex-1">
              <div className="absolute inset-0 flex min-h-0 flex-col">
                <SegmentCard label="CUOTAS" icon={List} className="flex h-full min-h-0 flex-col" bodyClassName="block min-h-0 flex-1 overflow-auto p-0">
                  {cargandoPlan ? (
                    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> Cargando cuotas...
                    </div>
                  ) : (
                    <Table scrollable={false}>
                      <TableHeader className="sticky top-0 z-10 bg-popover">
                        <TableRow className="bg-muted/30">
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
              </div>
            </div>
          </div>
        )}
      </FormWizard>

      <div className={`${LIST_BLOCK} border-t border-border/60 pt-3 ${FRANJA_BLANCA}`}>
        <WizardAltaActions
          nav={{ esPrimero: wizard.esPrimero, esUltimo: wizard.esUltimo, anterior: wizard.anterior, siguiente: () => { void irSiguiente() } }}
          onSave={() => { void handleGuardar() }}
          pending={guardando || cargandoPlan}
          pendingLabel="Guardando..."
          saveLabel="Guardar"
          mostrarGuardar={puedeAgregar}
          className={CLASE_BOTON_MODAL}
          siguienteDeshabilitado={(activeTab === 'promesa' && !promesaMarcada()) || cargandoPlan}
          leading={
            <>
              {activeTab === 'pago' && (
                <div className="mr-auto flex flex-wrap items-center gap-6">
                  <div className="text-right">
                    <span className="block text-[11px] uppercase tracking-wider text-muted-foreground">Monto Pagar</span>
                    <span className="font-mono text-sm font-semibold">{moneda} {fmt(montoNum)}</span>
                  </div>
                  {moneda !== monedaBase && (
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
              )}
              <Button type="button" variant="ghost" size="sm" className={CLASE_BOTON_MODAL} onClick={handleLimpiar} disabled={guardando}>
                <X className="h-4 w-4" /> Limpiar
              </Button>
            </>
          }
        />
      </div>
    </div>
  )
}
