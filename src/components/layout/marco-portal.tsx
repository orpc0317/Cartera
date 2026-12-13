'use client'

import { createContext, useContext } from 'react'

const MarcoPortalContext = createContext<HTMLElement | null>(null)

export function MarcoPortalProvider({
  nodo,
  children,
}: {
  nodo: HTMLElement | null
  children: React.ReactNode
}) {
  return <MarcoPortalContext.Provider value={nodo}>{children}</MarcoPortalContext.Provider>
}

export function useMarcoPortal() {
  return useContext(MarcoPortalContext)
}

export function estiloEnPantalla(nodo: HTMLElement | null): React.CSSProperties | undefined {
  if (!nodo) return undefined
  return {
    width: 'calc(100% - 1.5rem)',
    maxHeight: 'calc(100% - 1.5rem)',
  }
}
