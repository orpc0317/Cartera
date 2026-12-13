'use client'

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowRight, Home } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { MarcoPortalProvider } from '@/components/layout/marco-portal'
import { irAlModulo, leerPedido, soltarModuloPedido, useModuloPedido } from '@/lib/modulo-pedido'
import {
  estiloItem,
  gruposDe,
  iconoGrupo,
  iconoModulo,
  normalizar,
  type MenuItem,
  type MenuModulo,
} from '@/lib/navigation'

function saludoDe(hora: number): string {
  if (hora < 12) return 'Buenos días'
  if (hora < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

function itemsVisibles(modulo: MenuModulo, consulta: string): MenuItem[] {
  if (!consulta) return modulo.items
  if (normalizar(modulo.nombre).includes(consulta)) return modulo.items
  return modulo.items.filter((item) =>
    normalizar(`${item.nombre} ${item.descripcion} ${item.grupo}`).includes(consulta),
  )
}

function moduloDeRuta(modulos: MenuModulo[], pathname: string): string {
  const encontrado = modulos.find((modulo) =>
    modulo.items.some((item) =>
      !!item.href && (pathname === item.href || pathname.startsWith(`${item.href}/`)),
    ),
  )
  return encontrado?.id ?? ''
}

function esRutaPortada(pathname: string): boolean {
  return pathname === '/dashboard' || pathname === '/dashboard/home'
}

function rectanguloVisible(control: HTMLElement): { left: number, top: number, right: number, bottom: number } | null {
  const rect = control.getBoundingClientRect()
  let left = rect.left
  let top = rect.top
  let right = rect.right
  let bottom = rect.bottom
  let nodo = control.parentElement
  while (nodo) {
    const estilo = getComputedStyle(nodo)
    if (estilo.overflowX !== 'visible' || estilo.overflowY !== 'visible') {
      const limite = nodo.getBoundingClientRect()
      left = Math.max(left, limite.left)
      top = Math.max(top, limite.top)
      right = Math.min(right, limite.right)
      bottom = Math.min(bottom, limite.bottom)
    }
    nodo = nodo.parentElement
  }
  if (right - left < 1 || bottom - top < 1) return null
  return { left, top, right, bottom }
}

function hashActual(): string {
  return window.location.hash.slice(1)
}

function suscribirHash(alCambiar: () => void): () => void {
  const pendientes = new Set<number>()
  const alClick = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    if (!(event.target instanceof Element)) return
    const href = event.target.closest('a[href]')?.getAttribute('href') ?? ''
    if (href !== '/dashboard/home' && !href.startsWith('/dashboard/home#')) return
    const esperado = href.startsWith('/dashboard/home#') ? href.slice('/dashboard/home'.length) : ''
    let intentos = 0
    const id = window.setInterval(() => {
      intentos += 1
      const enPortada = esRutaPortada(window.location.pathname)
      const listo = enPortada && window.location.hash === esperado
      if (listo) window.dispatchEvent(new HashChangeEvent('hashchange'))
      if (listo || !enPortada || intentos >= 60) {
        window.clearInterval(id)
        pendientes.delete(id)
      }
    }, 16)
    pendientes.add(id)
  }
  window.addEventListener('hashchange', alCambiar)
  window.addEventListener('popstate', alCambiar)
  document.addEventListener('click', alClick, true)
  return () => {
    window.removeEventListener('hashchange', alCambiar)
    window.removeEventListener('popstate', alCambiar)
    document.removeEventListener('click', alClick, true)
    for (const id of pendientes) window.clearInterval(id)
  }
}

function horaCliente(): number {
  return new Date().getHours()
}

export function MarcoInicio({
  modulos,
  cuentaNombre,
  children,
}: {
  modulos: MenuModulo[]
  cuentaNombre: string
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const router = useRouter()
  const esPortada = esRutaPortada(pathname)
  const moduloFijo = moduloDeRuta(modulos, pathname)
  const hashId = useSyncExternalStore(suscribirHash, hashActual, () => '')
  const [busqueda, setBusqueda] = useState('')
  const [pestana, setPestana] = useState(moduloFijo)
  const [portal, setPortal] = useState<HTMLElement | null>(null)
  const hora = useSyncExternalStore(() => () => {}, horaCliente, () => -1)
  const saludo = hora < 0 ? 'Hola' : saludoDe(hora)
  const consulta = normalizar(busqueda)
  const visibles = useMemo(
    () => modulos
      .map((modulo) => ({ ...modulo, items: itemsVisibles(modulo, consulta) }))
      .filter((modulo) => modulo.items.length > 0),
    [modulos, consulta],
  )
  const pedido = useModuloPedido()
  const preferida = esPortada
    ? (pedido || hashId)
    : (consulta ? pestana : moduloFijo)
  const activaId = visibles.some((modulo) => modulo.id === preferida)
    ? preferida
    : (visibles[0]?.id ?? '')
  const moduloActivo = visibles.find((modulo) => modulo.id === activaId)
  const mostrarTarjetas = esPortada || !!consulta

  useEffect(() => {
    if (!esPortada) return
    let intentos = 0
    let ultimo = ''
    const id = window.setInterval(() => {
      intentos += 1
      const ahora = window.location.hash
      if (intentos === 1 || ahora !== ultimo) {
        ultimo = ahora
        window.dispatchEvent(new HashChangeEvent('hashchange'))
      }
      if (intentos >= 40) window.clearInterval(id)
    }, 16)
    return () => window.clearInterval(id)
  }, [esPortada, pathname])

  useEffect(() => {
    if (!esPortada || !activaId || !hashId || hashId === activaId) return
    if (visibles.some((modulo) => modulo.id === hashId)) return
    window.history.replaceState(null, '', `#${activaId}`)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
  }, [activaId, esPortada, hashId, visibles])

  const enPortadaPrevia = useRef(esPortada)
  useEffect(() => {
    if (enPortadaPrevia.current && !esPortada) soltarModuloPedido()
    enPortadaPrevia.current = esPortada
  }, [esPortada])

  useEffect(() => {
    if (!esPortada) return
    const id = leerPedido()
    if (!id) return
    const destino = `#${id}`
    const inicio = Date.now()
    const limite = 5000
    const estable = 800
    let intervalo = 0
    let fin = 0
    const soltarSiSigue = () => {
      window.clearInterval(intervalo)
      window.clearTimeout(fin)
      if (leerPedido() === id) soltarModuloPedido()
    }
    const programarFin = () => {
      window.clearTimeout(fin)
      const queda = limite - (Date.now() - inicio)
      if (queda <= 0) {
        soltarSiSigue()
        return
      }
      fin = window.setTimeout(soltarSiSigue, Math.min(estable, queda))
    }
    const escribir = () => {
      if (leerPedido() !== id) {
        window.clearInterval(intervalo)
        window.clearTimeout(fin)
        return
      }
      if (window.location.hash === destino) return
      window.history.replaceState(window.history.state, '', destino)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
      programarFin()
    }
    intervalo = window.setInterval(escribir, 50)
    escribir()
    programarFin()
    return () => {
      window.clearInterval(intervalo)
      window.clearTimeout(fin)
    }
  }, [esPortada, pedido])

  const seleccionarModulo = useCallback((id: string) => {
    if (consulta && !esPortada) {
      setPestana(id)
      return
    }
    irAlModulo(router, id)
  }, [consulta, esPortada, router])

  useEffect(() => {
    let pendiente: { id: string, x: number, y: number } | null = null

    function moduloEn(x: number, y: number): string {
      const controles = document.querySelectorAll<HTMLElement>('[data-ir-modulo]')
      for (const control of controles) {
        const rect = rectanguloVisible(control)
        if (!rect) continue
        if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) continue
        return control.dataset.irModulo ?? ''
      }
      return ''
    }

    function alBajar(event: PointerEvent) {
      pendiente = null
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('[role="listbox"], [role="menu"], [data-slot="select-content"]')) return
      const id = moduloEn(event.clientX, event.clientY)
      if (!id) return
      const control = document.querySelector<HTMLElement>(`[data-ir-modulo="${CSS.escape(id)}"]`)
      if (control && event.target instanceof Node && control.contains(event.target)) return
      pendiente = { id, x: event.clientX, y: event.clientY }
    }

    function alSubir(event: PointerEvent) {
      const guardado = pendiente
      pendiente = null
      if (!guardado) return
      if (Math.hypot(event.clientX - guardado.x, event.clientY - guardado.y) > 8) return
      if (moduloEn(event.clientX, event.clientY) !== guardado.id) return
      seleccionarModulo(guardado.id)
    }

    function alCancelar() {
      pendiente = null
    }

    document.addEventListener('pointerdown', alBajar, true)
    document.addEventListener('pointerup', alSubir, true)
    document.addEventListener('pointercancel', alCancelar, true)
    return () => {
      document.removeEventListener('pointerdown', alBajar, true)
      document.removeEventListener('pointerup', alSubir, true)
      document.removeEventListener('pointercancel', alCancelar, true)
    }
  }, [seleccionarModulo])

  return (
    <MarcoPortalProvider nodo={portal}>
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 px-6 pt-6 md:px-8 md:pt-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-primary/10 p-2.5">
              <Home className="h-5 w-5 text-primary" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">{saludo}</h1>
              <p className="text-sm text-muted-foreground">
                {cuentaNombre ? (
                  <>
                    Bienvenido a <span className="font-medium text-foreground">{cuentaNombre}</span>
                    {' '}— elige una funcionalidad
                  </>
                ) : (
                  'Elige una funcionalidad'
                )}
              </p>
            </div>
          </div>

          <div className="grid w-full max-w-md gap-1">
            <Label
              htmlFor="buscar-funcionalidad"
              className="font-semibold tracking-wider text-muted-foreground"
              style={{ fontSize: 'var(--ui-form-label)' }}
            >
              Buscar funcionalidad
            </Label>
            <Input
              id="buscar-funcionalidad"
              variant="l-border"
              value={busqueda}
              onChange={(event) => setBusqueda(event.target.value)}
              placeholder="Nombre, modulo o grupo"
              autoComplete="off"
            />
          </div>
        </div>
      </div>

      <div className="mt-8 flex min-h-0 flex-1 flex-col overflow-hidden px-6 md:px-8">
        {modulos.length === 0 && esPortada ? (
          <p className="text-sm text-muted-foreground">No tienes funcionalidades asignadas.</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            {visibles.length === 0 ? (
              consulta ? (
                <p className="shrink-0 text-sm text-muted-foreground">Ninguna funcionalidad coincide con la búsqueda.</p>
              ) : null
            ) : (
              <Tabs
                value={activaId}
                onValueChange={(value) => {
                  if (typeof value !== 'string' || !value) return
                  seleccionarModulo(value)
                }}
                className="relative z-[60] shrink-0 gap-0"
              >
                <div className="-mx-1 overflow-x-auto px-1">
                  <TabsList
                    variant="line"
                    className="h-auto w-max min-w-full justify-start gap-0 rounded-none border-b border-border bg-transparent p-0 group-data-horizontal/tabs:h-auto"
                  >
                    {visibles.map((modulo) => {
                      const Icono = iconoModulo(modulo.nombre)
                      return (
                        <TabsTrigger
                          key={modulo.id}
                          value={modulo.id}
                          data-ir-modulo={modulo.id}
                          className="h-auto flex-none gap-2 rounded-none border-b-2 border-transparent bg-transparent px-3 py-2.5 text-sm after:hidden data-active:border-primary data-active:bg-transparent data-active:text-primary data-active:shadow-none"
                          onClick={() => {
                            if (esPortada || consulta || modulo.id !== moduloFijo) return
                            seleccionarModulo(modulo.id)
                          }}
                        >
                          <Icono className="h-4 w-4" />
                          {modulo.nombre}
                        </TabsTrigger>
                      )
                    })}
                  </TabsList>
                </div>
              </Tabs>
            )}

            {!esPortada ? (
              <div
                ref={setPortal}
                className={cn('relative -mx-6 mt-6 flex min-h-0 flex-1 flex-col overflow-hidden md:-mx-8', consulta && 'hidden')}
              >
                {children}
              </div>
            ) : null}
            {mostrarTarjetas && moduloActivo ? (
              <div
                id={esPortada ? moduloActivo.id : undefined}
                className="-mx-6 mt-6 min-h-0 flex-1 overflow-y-auto px-6 pb-6 md:-mx-8 md:px-8 md:pb-8"
              >
                <GruposModulo modulo={moduloActivo} alMismaRuta={() => setBusqueda('')} />
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
    </MarcoPortalProvider>
  )
}

function GruposModulo({ modulo, alMismaRuta }: { modulo: MenuModulo, alMismaRuta: () => void }) {
  const grupos = gruposDe(modulo.items)
  const nombre = normalizar(modulo.nombre)
  const mostrarGrupo = grupos.length > 1 || nombre === 'facturacion' || nombre === 'proyectos'
  return (
    <div className="flex flex-col gap-6">
      {grupos.map((grupo) => {
        const Icono = iconoGrupo(grupo.nombre)
        return (
          <div key={grupo.nombre}>
            {mostrarGrupo && (
              <p className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary">
                <Icono className="h-3.5 w-3.5" aria-hidden="true" />
                {grupo.nombre}
              </p>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {grupo.items.map((item) => (
                <TarjetaFuncion key={item.indice} item={item} alMismaRuta={alMismaRuta} />
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function TarjetaFuncion({ item, alMismaRuta }: { item: MenuItem, alMismaRuta: () => void }) {
  const pathname = usePathname()
  const { icon: Icono, accent } = estiloItem(item.indice)
  const contenido = (
    <Card
      className={cn(
        'h-full border-border/60 shadow-sm',
        item.href && !item.comingSoon
          ? 'transition-all group-hover:-translate-y-0.5 group-hover:shadow-md'
          : 'opacity-60',
      )}
    >
      <CardContent className="flex items-center gap-4 p-5">
        <div className={cn('shrink-0 rounded-xl p-3', accent)}>
          <Icono className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-foreground">{item.nombre}</p>
          {item.descripcion && (
            <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{item.descripcion}</p>
          )}
        </div>
        {item.comingSoon ? (
          <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            Pronto
          </span>
        ) : item.href ? (
          <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-muted-foreground" />
        ) : null}
      </CardContent>
    </Card>
  )

  if (!item.href || item.comingSoon) {
    return <div className="cursor-default">{contenido}</div>
  }

  return (
    <Link
      href={item.href}
      className="group text-left"
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        if (pathname === item.href || pathname.startsWith(`${item.href}/`)) {
          event.preventDefault()
          alMismaRuta()
        }
      }}
    >
      {contenido}
    </Link>
  )
}
