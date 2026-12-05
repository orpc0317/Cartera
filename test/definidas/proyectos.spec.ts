import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { assertSinOverlayDeNext } from '../soporte'

async function guardarAunqueParezca(page: Page, exito: string) {
  const aviso = page.getByRole('alertdialog').filter({ hasText: 'Nombres similares encontrados' })
  const ok = page.getByText(exito)
  await expect(aviso.or(ok)).toBeVisible()
  if (await aviso.isVisible()) {
    await aviso.getByRole('button', { name: 'Si, es diferente — Continuar' }).click()
    await expect(aviso).toBeHidden()
  }
  await expect(ok).toBeVisible()
}

async function crearProyectoDePrueba(page: Page, nombre: string) {
  await page.getByRole('button', { name: 'Nuevo Proyecto' }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Nuevo Proyecto' })
  await dialog.getByLabel('Nombre Proyecto *').fill(nombre)
  await dialog.getByLabel('Direccion *').fill('CALLE LOCK')
  await dialog.locator('#telefono1').fill('5550100')
  const pais = dialog.getByRole('button', { name: 'Seleccionar país' })
  if (await pais.isVisible()) {
    await pais.click()
    await dialog.getByText('GUATEMALA', { exact: true }).click()
  }
  await expect(dialog.locator('#departamento_p')).not.toHaveValue('')
  await expect(dialog.locator('#municipio_p')).not.toHaveValue('')
  await dialog.getByRole('button', { name: 'Guardar' }).click()
  await guardarAunqueParezca(page, 'Proyecto creado exitosamente.')
  await expect(dialog).toBeHidden()
}

async function abrirEdicionDeProyecto(page: Page, nombre: string) {
  await page.getByPlaceholder('Buscar proyectos...').fill(nombre)
  const fila = page.locator('tbody tr').filter({ has: page.getByText(nombre, { exact: true }) })
  await expect(fila).toHaveCount(1)
  await fila.dblclick()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Editar' }).click()
  await expect(dialog.getByRole('heading', { name: 'Editar Proyecto' })).toBeVisible()
  await expect(dialog.getByLabel('Nombre Proyecto *')).toHaveValue(nombre)
  return dialog
}

async function eliminarProyecto(page: Page, nombre: string) {
  await page.getByPlaceholder('Buscar proyectos...').fill(nombre)
  const fila = page.locator('tbody tr').filter({ has: page.getByText(nombre, { exact: true }) })
  await expect(fila).toHaveCount(1)
  await fila.dblclick()
  const dialog = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: nombre, exact: true }) })
  await dialog.getByRole('button', { name: 'Eliminar' }).click()
  const aviso = page.getByRole('alertdialog').filter({ hasText: 'Eliminar proyecto' })
  await aviso.getByPlaceholder('Motivo de la eliminacion').fill('PRUEBA')
  await aviso.getByRole('button', { name: 'Eliminar' }).click()
  const ok = page.getByText('Proyecto eliminado.')
  const fallo = page.locator('[data-sonner-toast][data-type="error"]')
  await expect(ok.or(fallo)).toBeVisible()
  if (!(await ok.isVisible())) {
    throw new Error((await fallo.first().innerText()).replace(/\s+/g, ' ').trim())
  }
  await expect(fila).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Close' }).click({ force: true })
  await expect(dialog).toBeHidden()
}

async function limpiarProyectosDePrueba(page: Page) {
  const busqueda = page.getByPlaceholder('Buscar proyectos...')
  for (const prefijo of ['E2E PROYECTO', 'KILO NORTE', 'VASO SUR']) {
    await busqueda.fill(prefijo)
    for (let i = 0; i < 5; i += 1) {
      const fila = page.locator('tbody tr').filter({ hasText: new RegExp(`${prefijo} \\d+`) })
      if ((await fila.count()) === 0) break
      const nombre = (await fila.first().locator('td.font-medium').innerText()).trim()
      const abierto = page.getByRole('dialog')
      if (await abierto.isVisible().catch(() => false)) {
        await abierto.getByRole('button', { name: 'Close' }).click().catch(() => undefined)
      }
      await eliminarProyecto(page, nombre)
    }
  }
  await busqueda.fill('')
}

test.beforeEach(async ({ page }) => {
  const response = await page.goto('/dashboard/proyectos/proyectos')
  expect(response?.status() ?? 0).toBeLessThan(400)
  await expect(page).not.toHaveURL(/\/login/)
  await expect(page.getByRole('heading', { level: 1, name: 'Proyectos' })).toBeVisible()
  await assertSinOverlayDeNext(page)
})

test('una búsqueda sin coincidencias vacía la lista y se puede deshacer', async ({ page }) => {
  const contador = page.getByText(/^\d+ proyectos?$/)
  await expect(contador).toBeVisible()
  const antes = (await contador.innerText()).trim()

  const busqueda = page.getByPlaceholder('Buscar proyectos...')
  await busqueda.fill('___sin_coincidencias___')
  await expect(page.getByText('0 proyectos')).toBeVisible()
  await expect(page.getByText('No se encontraron proyectos con ese criterio.')).toBeVisible()

  await busqueda.fill('')
  await expect(page.getByText(antes, { exact: true })).toBeVisible()
  await expect(page.getByText('No se encontraron proyectos con ese criterio.')).toHaveCount(0)
})

test('exportar CSV usa las columnas visibles y no toca la base', async ({ page }) => {
  const descarga = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar CSV' }).click()
  const archivo = await descarga
  expect(archivo.suggestedFilename()).toBe(`proyectos-${new Date().toISOString().slice(0, 10)}.csv`)

  const ruta = await archivo.path()
  expect(ruta).toBeTruthy()
  const csv = await readFile(ruta as string, 'utf8')
  const encabezado = csv.split('\n')[0] ?? ''
  expect(encabezado).toContain('Codigo')
  expect(encabezado).toContain('Empresa')
  expect(encabezado).toContain('Nombre')
  expect(encabezado).toContain('Pais')
  expect(encabezado).not.toContain('cuenta')
  expect(encabezado).not.toContain('Departamento')
  expect(encabezado).not.toContain('Telefono')
})

test('ver un proyecto y cancelar la edición no guarda cambios', async ({ page }) => {
  const vacio = page.getByText('Todavia no hay proyectos. Haz clic en "Nuevo Proyecto" para comenzar.')
  test.skip(await vacio.isVisible(), 'La cuenta de prueba no tiene proyectos.')

  const fila = page.locator('tbody tr').first()
  const nombre = (await fila.locator('td.font-medium').innerText()).trim()
  expect(nombre.length).toBeGreaterThan(0)
  await fila.dblclick()

  const dialog = page.getByRole('dialog')
  const titulo = dialog.getByRole('heading', { name: nombre, exact: true })
  await expect(titulo).toBeVisible()
  await expect(dialog.getByText('Identificacion')).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Historial' })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Editar' })).toBeVisible()

  await dialog.getByRole('button', { name: 'Editar' }).click()
  await expect(dialog.getByRole('heading', { name: 'Editar Proyecto' })).toBeVisible()
  const campo = dialog.getByLabel('Nombre Proyecto *')
  await expect(campo).toHaveValue(nombre)
  await campo.fill(`${nombre} CAMBIO QUE NO SE GUARDA`)

  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(titulo).toBeVisible()
  await expect(dialog.getByRole('heading', { name: 'Editar Proyecto' })).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
  await expect(fila.locator('td.font-medium')).toHaveText(nombre)
})

test('un nombre parecido avisa y cancelar no guarda', async ({ page }) => {
  const vacio = page.getByText('Todavia no hay proyectos. Haz clic en "Nuevo Proyecto" para comenzar.')
  test.skip(await vacio.isVisible(), 'La cuenta de prueba no tiene proyectos.')

  const contador = page.getByText(/^\d+ proyectos?$/)
  const antes = (await contador.innerText()).trim()
  const fila = page.locator('tbody tr').first()
  const empresa = (await fila.locator('td').nth(1).innerText()).replace(/\s+/g, ' ').trim()
  const nombre = (await fila.locator('td.font-medium').innerText()).trim()
  expect(nombre.length).toBeGreaterThan(0)

  await page.getByRole('button', { name: 'Nuevo Proyecto' }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Nuevo Proyecto' })
  const empresaTrigger = dialog.locator('#empresa')
  const empresaActual = (await empresaTrigger.innerText()).replace(/\s+/g, ' ').trim()
  if (empresaActual !== empresa) {
    await empresaTrigger.click()
    await page.getByRole('option', { name: empresa, exact: true }).click()
  }
  if ((await dialog.locator('#departamento_p').inputValue()) === '') {
    const pais = dialog.getByRole('button', { name: 'Seleccionar país' })
    if (await pais.isVisible()) {
      await pais.click()
      await dialog.getByText('GUATEMALA', { exact: true }).click()
    } else {
      await dialog.locator('#departamento_p').selectOption({ index: 1 })
    }
  }
  await expect(dialog.locator('#departamento_p')).not.toHaveValue('')
  await expect(dialog.locator('#municipio_p')).not.toHaveValue('')
  await dialog.getByLabel('Nombre Proyecto *').fill(nombre)
  await dialog.getByLabel('Direccion *').fill('CALLE PARECIDA')
  await dialog.locator('#telefono1').fill('5550100')
  await dialog.getByRole('button', { name: 'Guardar' }).click()

  const aviso = page.getByRole('alertdialog')
  await expect(aviso.getByRole('heading', { name: 'Nombres similares encontrados' })).toBeVisible()
  await aviso.getByRole('button', { name: 'Cancelar' }).click()
  await expect(aviso).toBeHidden()
  await expect(page.getByText('Proyecto creado exitosamente.')).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByText(antes, { exact: true })).toBeVisible()
})

test('nuevo proyecto marca el nombre vacío en la pestaña General', async ({ page }) => {
  await page.getByRole('button', { name: 'Nuevo Proyecto' }).click()
  const dialog = page.getByRole('dialog').filter({ hasText: 'Nuevo Proyecto' })
  await expect(dialog.getByRole('tab', { name: 'Monedas' })).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('El nombre del proyecto es requerido.')).toBeVisible()
  await expect(dialog.getByRole('listitem', { name: 'General' })).toHaveAttribute('aria-current', 'step')
  const campo = dialog.getByLabel('Nombre Proyecto *')
  await expect(campo).toBeVisible()
  await expect(campo).toHaveAttribute('aria-invalid', 'true')
  await expect(campo).toBeFocused()
  await expect(page.getByText('Proyecto creado exitosamente.')).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
})

test('editar desde otra pestaña vuelve al campo obligatorio vacío', async ({ page }) => {
  const vacio = page.getByText('Todavia no hay proyectos. Haz clic en "Nuevo Proyecto" para comenzar.')
  test.skip(await vacio.isVisible(), 'La cuenta de prueba no tiene proyectos.')

  const fila = page.locator('tbody tr').first()
  const nombre = (await fila.locator('td.font-medium').innerText()).trim()
  expect(nombre.length).toBeGreaterThan(0)
  await fila.dblclick()

  const dialog = page.getByRole('dialog')
  await dialog.getByRole('heading', { name: nombre, exact: true }).waitFor()
  await dialog.getByRole('button', { name: 'Editar' }).click()
  await expect(dialog.getByRole('heading', { name: 'Editar Proyecto' })).toBeVisible()
  await dialog.getByLabel('Nombre Proyecto *').fill('')
  await dialog.getByRole('tab', { name: 'Monedas' }).click()
  await expect(dialog.getByRole('tab', { name: 'Monedas', selected: true })).toBeVisible()

  await dialog.getByRole('button', { name: 'Guardar' }).click()
  await expect(page.getByText('El nombre del proyecto es requerido.')).toBeVisible()
  await expect(dialog.getByRole('tab', { name: 'General', selected: true })).toBeVisible()
  const campo = dialog.getByLabel('Nombre Proyecto *')
  await expect(campo).toBeVisible()
  await expect(campo).toHaveAttribute('aria-invalid', 'true')
  await expect(campo).toBeFocused()
  await expect(page.getByText('Proyecto actualizado.')).toHaveCount(0)

  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
  await expect(fila.locator('td.font-medium')).toHaveText(nombre)
})

test('dos pestañas editan el mismo proyecto y solo la primera grabación vale', async ({ page }) => {
  test.setTimeout(90_000)
  await limpiarProyectosDePrueba(page)
  const marca = Date.now()
  const original = `E2E PROYECTO ${marca}`
  const primero = `KILO NORTE ${marca}`
  const segundo = `VASO SUR ${marca}`
  const conflicto = 'Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.'
  let creado = false
  const otra = await page.context().newPage()

  try {
    await crearProyectoDePrueba(page, original)
    creado = true

    const dialogA = await abrirEdicionDeProyecto(page, original)

    await otra.goto('/dashboard/proyectos/proyectos')
    await expect(otra).not.toHaveURL(/\/login/)
    await expect(otra.getByRole('heading', { level: 1, name: 'Proyectos' })).toBeVisible()
    const dialogB = await abrirEdicionDeProyecto(otra, original)

    await dialogB.getByLabel('Nombre Proyecto *').fill(primero)
    await dialogB.getByRole('button', { name: 'Guardar' }).click()
    await guardarAunqueParezca(otra, 'Proyecto actualizado.')
    await expect(dialogB.getByRole('heading', { name: primero, exact: true })).toBeVisible()
    await dialogB.getByRole('button', { name: 'Close' }).click()
    await expect(dialogB).toBeHidden()

    await dialogA.getByLabel('Nombre Proyecto *').fill(segundo)
    await dialogA.getByRole('button', { name: 'Guardar' }).click()
    const aviso = page.getByRole('alertdialog').filter({ hasText: 'Nombres similares encontrados' })
    const error = page.getByText(conflicto)
    await expect(aviso.or(error)).toBeVisible()
    if (await aviso.isVisible()) {
      await aviso.getByRole('button', { name: 'Si, es diferente — Continuar' }).click()
    }
    await expect(error).toBeVisible()
    await expect(dialogA.getByRole('heading', { name: 'Editar Proyecto' })).toBeVisible()
    await expect(page.getByText('Proyecto actualizado.')).toHaveCount(0)

    await dialogA.getByRole('button', { name: 'Close' }).click()
    await expect(dialogA).toBeHidden()
    await page.getByPlaceholder('Buscar proyectos...').fill(primero)
    await expect(page.locator('tbody td.font-medium').filter({ hasText: primero })).toBeVisible()
    await page.getByPlaceholder('Buscar proyectos...').fill(segundo)
    await expect(page.getByText('No se encontraron proyectos con ese criterio.')).toBeVisible()

    await eliminarProyecto(page, primero)
    creado = false
  } finally {
    await otra.close()
    if (creado) {
      const busqueda = page.getByPlaceholder('Buscar proyectos...')
      await busqueda.fill(String(marca))
      const fila = page.locator('tbody tr').filter({ hasText: String(marca) })
      if ((await fila.count()) > 0) {
        const nombre = (await fila.first().locator('td.font-medium').innerText()).trim()
        const abierto = page.getByRole('dialog')
        if (await abierto.isVisible().catch(() => false)) {
          await abierto.getByRole('button', { name: 'Close' }).click().catch(() => undefined)
        }
        await eliminarProyecto(page, nombre).catch((error: unknown) => {
          const detalle = error instanceof Error ? error.message : String(error)
          throw new Error(`Quedó el proyecto ${nombre}. Bórralo a mano. ${detalle}`)
        })
      }
    }
  }
})
