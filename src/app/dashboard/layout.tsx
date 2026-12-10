import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { AppSidebar } from '@/components/layout/app-sidebar'
import { CuentaChangeListener } from '@/components/layout/cuenta-change-listener'
import { MarcoInicio } from '@/components/layout/marco-inicio'
import { getCuentaActiva } from '@/app/actions/permisos'
import { getCuentasDelUsuario } from '@/app/actions/auth'
import { getMenuPrincipal } from '@/app/actions/menu'
import type { MenuModulo } from '@/lib/navigation'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const userEmail = user.email
  const [cuentaActiva, cuentas, menu] = await Promise.all([
    getCuentaActiva(),
    getCuentasDelUsuario(),
    getMenuPrincipal().catch((e: Error) => {
      console.error('getMenuPrincipal:', e.message)
      return [] as MenuModulo[]
    }),
  ])

  const cuentaNombre = cuentas.find((item) => item.cuenta === cuentaActiva)?.nombre || cuentaActiva

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <CuentaChangeListener />
      <AppSidebar
        cuentaActiva={cuentaActiva}
        cuentas={cuentas}
        userEmail={userEmail}
        menu={menu}
      />

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <MarcoInicio modulos={menu} cuentaNombre={cuentaNombre}>
          {children}
        </MarcoInicio>
      </main>
    </div>
  )
}
