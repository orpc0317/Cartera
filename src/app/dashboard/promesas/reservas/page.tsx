import { getLotesDisponibles, getSeriesRecibo, getReservas } from '@/app/actions/lotes'
import { getManzanas } from '@/app/actions/manzanas'
import { getFases } from '@/app/actions/fases'
import { getProyectosUsuario, getProyectoMonedas } from '@/app/actions/proyectos'
import { getEmpresasUsuario } from '@/app/actions/empresas'
import { getClientes } from '@/app/actions/clientes'
import { getBancos } from '@/app/actions/bancos'
import { getCuentasBancarias } from '@/app/actions/cuentas-bancarias'
import { getVendedores } from '@/app/actions/vendedores'
import { getCobradores } from '@/app/actions/cobradores'
import { getTasasCambio } from '@/app/actions/tasas-cambio'
import { getPermisosDetalle } from '@/app/actions/permisos'
import { PERMISOS } from '@/lib/permisos'
import { createClient } from '@/lib/supabase/server'
import { ReservasClient } from './_client'

export default async function ReservasPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  const [reservasIniciales, lotesDisponibles, manzanas, fases, proyectos, empresas, clientes, bancos, cuentasBancarias, vendedores, cobradores, seriesRecibo, proyectoMonedas, tasasCambio, permisos] = await Promise.all([
    getReservas().catch((e: Error)                  => { console.error('getReservas:', e.message);                  return { data: [], limitReached: false } as Awaited<ReturnType<typeof getReservas>> }),
    getLotesDisponibles().catch((e: Error)          => { console.error('getLotesDisponibles:', e.message);          return [] as Awaited<ReturnType<typeof getLotesDisponibles>>          }),
    getManzanas().catch((e: Error)                  => { console.error('getManzanas:', e.message);                  return [] as Awaited<ReturnType<typeof getManzanas>>                  }),
    getFases().catch((e: Error)                     => { console.error('getFases:', e.message);                     return [] as Awaited<ReturnType<typeof getFases>>                     }),
    getProyectosUsuario().catch((e: Error) => { console.error('getProyectosUsuario:', e.message); return [] as Awaited<ReturnType<typeof getProyectosUsuario>> }),
    getEmpresasUsuario().catch((e: Error) => { console.error('getEmpresasUsuario:', e.message); return [] as Awaited<ReturnType<typeof getEmpresasUsuario>> }),
    getClientes().catch((e: Error)                  => { console.error('getClientes:', e.message);                  return [] as Awaited<ReturnType<typeof getClientes>>                  }),
    getBancos().catch((e: Error)                    => { console.error('getBancos:', e.message);                    return [] as Awaited<ReturnType<typeof getBancos>>                    }),
    getCuentasBancarias().catch((e: Error)          => { console.error('getCuentasBancarias:', e.message);          return [] as Awaited<ReturnType<typeof getCuentasBancarias>>          }),
    getVendedores().catch((e: Error)                => { console.error('getVendedores:', e.message);                return [] as Awaited<ReturnType<typeof getVendedores>>                }),
    getCobradores().catch((e: Error)                => { console.error('getCobradores:', e.message);                return [] as Awaited<ReturnType<typeof getCobradores>>                }),
    getSeriesRecibo().catch((e: Error)              => { console.error('getSeriesRecibo:', e.message);              return [] as Awaited<ReturnType<typeof getSeriesRecibo>>              }),
    getProyectoMonedas().catch((e: Error)           => { console.error('getProyectoMonedas:', e.message);           return [] as Awaited<ReturnType<typeof getProyectoMonedas>>           }),
    getTasasCambio().catch((e: Error)               => { console.error('getTasasCambio:', e.message);               return [] as Awaited<ReturnType<typeof getTasasCambio>>               }),
    getPermisosDetalle(PERMISOS.RES_OPE),
  ])

  return (
    <ReservasClient
      reservasIniciales={reservasIniciales.data}
      initialLimitReached={reservasIniciales.limitReached}
      lotesDisponibles={lotesDisponibles}
      manzanas={manzanas}
      fases={fases}
      proyectos={proyectos}
      empresas={empresas}
      clientes={clientes}
      bancos={bancos}
      cuentasBancarias={cuentasBancarias}
      vendedores={vendedores}
      cobradores={cobradores}
      seriesRecibo={seriesRecibo}
      proyectoMonedas={proyectoMonedas}
      tasasCambio={tasasCambio}
      puedeAgregar={permisos.agregar}
      puedeModificar={permisos.modificar}
      userId={user?.id ?? ''}
    />
  )
}
