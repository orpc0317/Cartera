import { getCobradores }                             from '@/app/actions/cobradores'
import { getProyectoMonedas, getProyectosUsuario }   from '@/app/actions/proyectos'
import { getTasasCambio }                            from '@/app/actions/tasas-cambio'
import { getEmpresasUsuario }                        from '@/app/actions/empresas'
import { getFases }                                  from '@/app/actions/fases'
import { getPermisosDetalle }                        from '@/app/actions/permisos'
import { PERMISOS, PERMISOS_CERRADOS }            from '@/lib/permisos'
import { NotaAbonoCapitalClient }                    from './_client'

export default async function NotaAbonoCapitalPage() {
  const [
    cobradores, proyectoMonedas, tasasCambio,
    empresas, proyectos, fases, permisos,
  ] = await Promise.all([
    getCobradores().catch((e: Error)        => { console.error('getCobradores:', e.message);        return [] as Awaited<ReturnType<typeof getCobradores>> }),
    getProyectoMonedas().catch((e: Error)   => { console.error('getProyectoMonedas:', e.message);   return [] as Awaited<ReturnType<typeof getProyectoMonedas>> }),
    getTasasCambio().catch((e: Error)       => { console.error('getTasasCambio:', e.message);       return [] as Awaited<ReturnType<typeof getTasasCambio>> }),
    getEmpresasUsuario().catch((e: Error)   => { console.error('getEmpresasUsuario:', e.message);   return [] as Awaited<ReturnType<typeof getEmpresasUsuario>> }),
    getProyectosUsuario().catch((e: Error)  => { console.error('getProyectosUsuario:', e.message);  return [] as Awaited<ReturnType<typeof getProyectosUsuario>> }),
    getFases().catch((e: Error)             => { console.error('getFases:', e.message);             return [] as Awaited<ReturnType<typeof getFases>> }),
    getPermisosDetalle(PERMISOS.NOT_ABC).catch((e: Error) => { console.error('getPermisosDetalle:', e.message); return PERMISOS_CERRADOS }),
  ])

  return (
    <NotaAbonoCapitalClient
      cobradores={cobradores}
      proyectoMonedas={proyectoMonedas}
      tasasCambio={tasasCambio}
      empresas={empresas}
      proyectos={proyectos}
      fases={fases}
      puedeAgregar={permisos.agregar}
    />
  )
}
