import { getLotes } from '@/app/actions/lotes'
import { getManzanas } from '@/app/actions/manzanas'
import { getFases } from '@/app/actions/fases'
import { getProyectosUsuario, getProyectoMonedas } from '@/app/actions/proyectos'
import { getEmpresasUsuario } from '@/app/actions/empresas'
import { getMonedas } from '@/app/actions/geo'
import { getCuentaActiva, getPermisosDetalle } from '@/app/actions/permisos'
import { getCuentasDelUsuario } from '@/app/actions/auth'
import { getMenuPrincipal } from '@/app/actions/menu'
import { PERMISOS } from '@/lib/permisos'
import type { MenuModulo } from '@/lib/navigation'
import { createClient } from '@/lib/supabase/server'
import { MarcoInicio } from '@/components/layout/marco-inicio'
import { LotesClient } from './_client'

export default async function LotesPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const [data, manzanas, fases, proyectos, empresas, monedas, proyectoMonedas, permisos, menu, cuenta, cuentas] = await Promise.all([
    getLotes().catch((e: Error)              => { console.error('getLotes:', e.message);              return [] as Awaited<ReturnType<typeof getLotes>>              }),
    getManzanas().catch((e: Error)           => { console.error('getManzanas:', e.message);           return [] as Awaited<ReturnType<typeof getManzanas>>           }),
    getFases().catch((e: Error)              => { console.error('getFases:', e.message);              return [] as Awaited<ReturnType<typeof getFases>>              }),
    getProyectosUsuario().catch((e: Error) => { console.error('getProyectosUsuario:', e.message); return [] as Awaited<ReturnType<typeof getProyectosUsuario>> }),
    getEmpresasUsuario().catch((e: Error) => { console.error('getEmpresasUsuario:', e.message); return [] as Awaited<ReturnType<typeof getEmpresasUsuario>> }),
    getMonedas().catch((e: Error)            => { console.error('getMonedas:', e.message);            return [] as Awaited<ReturnType<typeof getMonedas>>            }),
    getProyectoMonedas().catch((e: Error)    => { console.error('getProyectoMonedas:', e.message);    return [] as Awaited<ReturnType<typeof getProyectoMonedas>>    }),
    getPermisosDetalle(PERMISOS.LOT_CAT),
    getMenuPrincipal().catch((e: Error) => {
      console.error('getMenuPrincipal:', e.message)
      return [] as MenuModulo[]
    }),
    getCuentaActiva().catch((e: Error) => {
      console.error('getCuentaActiva:', e.message)
      return ''
    }),
    user
      ? getCuentasDelUsuario().catch((e: Error) => {
          console.error('getCuentasDelUsuario:', e.message)
          return [] as Awaited<ReturnType<typeof getCuentasDelUsuario>>
        })
      : Promise.resolve([] as Awaited<ReturnType<typeof getCuentasDelUsuario>>),
  ])

  const cuentaNombre = cuentas.find((item) => item.cuenta === cuenta)?.nombre || cuenta

  return (
    <MarcoInicio modulos={menu} cuentaNombre={cuentaNombre}>
      <LotesClient
        embebido
        initialData={data}
        manzanas={manzanas}
        fases={fases}
        proyectos={proyectos}
        empresas={empresas}
        monedas={monedas}
        proyectoMonedas={proyectoMonedas}
        puedeAgregar={permisos.agregar}
        puedeModificar={permisos.modificar}
        puedeEliminar={permisos.eliminar}
        userId={user?.id ?? ''}
      />
    </MarcoInicio>
  )
}
