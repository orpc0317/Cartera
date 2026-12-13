'use client'

import { useSyncExternalStore } from 'react'

let pedido = ''
const oyentes = new Set<() => void>()

function avisar() {
  for (const oyente of oyentes) oyente()
}

export function pedirModulo(id: string) {
  if (pedido === id) return
  pedido = id
  avisar()
}

export function soltarModuloPedido() {
  if (!pedido) return
  pedido = ''
  avisar()
}

export function leerPedido(): string {
  return pedido
}

export function useModuloPedido(): string {
  return useSyncExternalStore(
    (alCambiar) => {
      oyentes.add(alCambiar)
      return () => {
        oyentes.delete(alCambiar)
      }
    },
    () => pedido,
    () => '',
  )
}

let ultimoId = ''
let ultimoMomento = 0

export function irAlModulo(router: { push: (href: string) => void }, id: string) {
  const ahora = Date.now()
  if (ultimoId === id && ahora - ultimoMomento < 400) return
  ultimoId = id
  ultimoMomento = ahora
  const enPortada = window.location.pathname === '/dashboard' || window.location.pathname === '/dashboard/home'
  if (enPortada) {
    soltarModuloPedido()
    const destino = `#${id}`
    if (window.location.hash === destino) return
    window.history.pushState(window.history.state, '', destino)
    window.dispatchEvent(new HashChangeEvent('hashchange'))
    return
  }
  pedirModulo(id)
  router.push('/dashboard/home')
}
