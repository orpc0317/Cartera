import { getEmpresasUsuario } from '@/app/actions/empresas'
import { getPermisosDetalle } from '@/app/actions/permisos'
import { getPromesas } from '@/app/actions/promesas'
import { getProyectosUsuario } from '@/app/actions/proyectos'
import { getRenegociaciones } from '@/app/actions/renegociaciones'
import { PERMISOS } from '@/lib/permisos'
import { createClient } from '@/lib/supabase/server'
import { RenegociacionesClient } from './_client'

export default async function RenegociacionesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const [lista, promesas, proyectos, empresas, permisos] = await Promise.all([
    getRenegociaciones().catch((e: Error) => {
      console.error('getRenegociaciones:', e.message)
      return { data: [], limitReached: false } as Awaited<ReturnType<typeof getRenegociaciones>>
    }),
    getPromesas().catch((e: Error) => {
      console.error('getPromesas:', e.message)
      return { data: [], limitReached: false } as Awaited<ReturnType<typeof getPromesas>>
    }),
    getProyectosUsuario().catch((e: Error) => {
      console.error('getProyectosUsuario:', e.message)
      return [] as Awaited<ReturnType<typeof getProyectosUsuario>>
    }),
    getEmpresasUsuario().catch((e: Error) => {
      console.error('getEmpresasUsuario:', e.message)
      return [] as Awaited<ReturnType<typeof getEmpresasUsuario>>
    }),
    getPermisosDetalle(PERMISOS.REN_OPE),
  ])

  return (
    <RenegociacionesClient
      iniciales={lista.data}
      initialLimitReached={lista.limitReached}
      promesas={promesas.data}
      proyectos={proyectos}
      empresas={empresas}
      puedeAgregar={permisos.agregar}
      userId={user?.id ?? ''}
    />
  )
}
