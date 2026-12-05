'use client'

import { useState, useEffect, useTransition } from 'react'
import { History, Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { getAuditLog, type AuditEntry } from '@/app/actions/audit'
import { camposCambiados, etiquetaCampo, type NombresAuditoria } from '@/lib/audit-codigos'
import { FONDO_MODAL } from '@/lib/modal-look'

const FMT = new Intl.DateTimeFormat('es-GT', {
  day: '2-digit', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
  timeZone: typeof window !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC',
  timeZoneName: 'short',
})

function textoMostrado(
  nombres: NombresAuditoria,
  campo: string,
  lado: 'antes' | 'despues',
  crudo: unknown,
): string {
  const nombre = nombres[campo]?.[lado]
  if (nombre != null) return nombre
  if (crudo == null || crudo === '') return '—'
  return String(crudo)
}

function ChangedFields({ tabla, antes, despues, nombres }: {
  tabla: string
  antes: Record<string, unknown> | null
  despues: Record<string, unknown> | null
  nombres: NombresAuditoria
}) {
  if (!antes || !despues) return null

  const changed = camposCambiados(antes, despues)

  if (changed.length === 0) {
    return <span className="text-xs text-muted-foreground italic">Sin cambios en campos visibles</span>
  }

  return (
    <div className="mt-1.5 space-y-1">
      {changed.map((k) => (
        <div key={k} className="text-xs break-words">
          <span className="font-medium text-foreground">{etiquetaCampo(tabla, k)}:</span>{' '}
          <span className="text-muted-foreground line-through">{textoMostrado(nombres, k, 'antes', antes[k])}</span>
          {' → '}
          <span className="text-foreground font-medium">{textoMostrado(nombres, k, 'despues', despues[k])}</span>
        </div>
      ))}
    </div>
  )
}

const OP_CONFIG = {
  INSERT: { label: 'Creado',     variant: 'default'     as const },
  UPDATE: { label: 'Modificado', variant: 'secondary'   as const },
  DELETE: { label: 'Eliminado',  variant: 'destructive' as const },
}

interface AuditLogDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tabla: string
  cuenta: string
  registroId: Record<string, unknown>
  titulo: string
}

export function AuditLogDialog({ open, onOpenChange, tabla, cuenta, registroId, titulo }: AuditLogDialogProps) {
  const [entries, setEntries] = useState<AuditEntry[]>([])
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    if (!open) return
    startTransition(async () => {
      const data = await getAuditLog(tabla, cuenta, registroId)
      setEntries(data)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`max-w-xl max-h-[80vh] flex flex-col ${FONDO_MODAL}`}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-4 w-4" />
            Historial — {titulo}
          </DialogTitle>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 pr-1">
          {isPending ? (
            <div className="flex items-center justify-center py-10 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Cargando historial…
            </div>
          ) : entries.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No hay registros de auditoría.
            </p>
          ) : (
            <ol className="relative border-l border-border ml-3">
              {entries.map((e) => {
                const cfg = OP_CONFIG[e.operacion]
                return (
                  <li key={e.id} className="mb-6 ml-4">
                    <div className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border border-background bg-border" />
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={cfg.variant} className="text-xs">{cfg.label}</Badge>
                      <time className="text-xs text-muted-foreground">
                        {FMT.format(new Date(e.fecha))}
                      </time>
                      {(e.usuario_nombre || e.usuario_email) && (
                        <span className="text-xs text-muted-foreground">
                          — {e.usuario_nombre || e.usuario_email}
                        </span>
                      )}
                    </div>
                    {e.operacion === 'UPDATE' && (
                      <ChangedFields
                        tabla={e.tabla}
                        antes={e.datos_antes}
                        despues={e.datos_despues}
                        nombres={e.nombres ?? {}}
                      />
                    )}
                    {e.operacion === 'INSERT' && (
                      <p className="mt-1 text-xs text-muted-foreground">Registro creado.</p>
                    )}
                    {e.operacion === 'DELETE' && (
                      <div className="mt-1">
                        <p className="text-xs text-destructive">Registro eliminado.</p>
                        {typeof e.datos_despues?.comentario === 'string' && e.datos_despues.comentario.trim() !== '' && (
                          <p className="mt-1 text-xs break-words">
                            <span className="font-medium text-foreground">Comentario:</span>{' '}
                            <span className="text-foreground">{e.datos_despues.comentario}</span>
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
