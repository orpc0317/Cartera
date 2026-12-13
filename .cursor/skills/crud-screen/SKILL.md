---
name: crud-screen
description: 'Build a complete catalog CRUD screen for the Cartera ERP project. USE FOR: a new catalog CRUD (list, modal, create, update, delete) with Clientes as the required first reference; implementing create/read/update/delete from a request or a prompts/crud-*.md spec. Covers: Clientes structure, the main grid as one read of cartera.v_*_lista, getCuentaActiva, requirePermiso, fn_agregar, fn_actualizar, fn_eliminar, optimistic concurrency with modifico_fecha, re-read of the open record on Ver (obtener* + useRegistroVer), permission-gated UI, campo con error al grabar, and the Playwright file in test/definidas. DO NOT USE FOR: pagos, depósitos, promesas, KPI dashboards, or schema migrations. Do not edit the spec after building or updating the screen.'
---

# CRUD Screen Builder

Builds a catalog CRUD screen for Cartera. The screen layout comes from Clientes. Area rules support widgets and traps that reference does not show.

## When to Use

- The request is a new catalog CRUD (lista, modal, alta, cambio, baja)
- User references a `prompts/crud-*.md` file
- User asks to build, implement, or create a CRUD screen for a catalog entity
- User asks to update or modify an existing catalog screen

Do not use the Clientes layout for pagos, depósitos, promesas, or KPIs.

---

## Procedure

### Step 1 — Read Clientes first

Before writing a new catalog CRUD, read these files:

- `src/app/dashboard/promesas/clientes/page.tsx`
- `src/app/dashboard/promesas/clientes/_client.tsx`
- `src/app/actions/clientes.ts`
- The `Cliente` / `ClienteForm` types in `src/lib/types/proyectos.ts`

Follow that structure: list, modal, create, update, delete. Do not move `Cliente` out of `proyectos.ts`.

The list fills the free height under the menu tabs. Vertical and horizontal scroll stay inside the table, and the column titles stay fixed. Copy that from Clientes and from `.cursor/rules/data-tables.mdc`: `LIST_SHELL`, `LIST_SCROLLPORT`, `<Table scrollable={false}>`, and the `LIST_HEAD*` classes in `src/lib/list-table.ts`. Do not give the page the scroll, and do not pin headers of tables that live inside a modal. The screen does not replace the menu: `.cursor/rules/pantalla-en-menu.mdc`. The modal title is unchanged.

Table, fields, route, permission, and relations come from the request or from a new spec. They do not come from copying Clientes' columns.

If the request includes a widget Clientes does not have (image, geo, currency, combobox), use the snippet in the matching rule and the component in `src/components/ui`. The screen layout stays Clientes.

- Image: `.cursor/rules/image-upload.mdc`
- Geo, currency, or combobox: `.cursor/rules/advanced-components.mdc`

### Step 2 — Open only the file the step needs

Do not read every rule before writing. Cursor already attaches the glob rules when the matching file is in context. Open a reference when the step below names it.

| When | Open |
|------|------|
| Step 3, a `prompts/crud-*.md` spec | `.cursor/rules/spec-field-tokens.mdc`. An unknown field token stops the work |
| Step 6, the server action | `.cursor/rules/server-actions.mdc` |
| Step 8, modal state, save, delete, audit | `.cursor/skills/crud-screen/references/modal.md` |
| Step 8, an input, select, checkbox, or grid | `.cursor/skills/crud-screen/references/fields.md` |
| Step 8, the list, toolbar, or CSV | `.cursor/skills/crud-screen/references/table.md` and `src/lib/list-table.ts` |
| The screen shows a logo | `.cursor/rules/image-upload.mdc` |
| The screen shows moneda, geo, or a searchable combobox | `.cursor/rules/advanced-components.mdc` |
| The screen is maestro-detalle, transacción, reporte, or drawer | `.cursor/rules/patterns.mdc`. The catalog layout stays Clientes |

A fixed catalog (`FORMAS_PAGO`, tipo de identificación, forma de cálculo) is in `.cursor/rules/business-context.mdc`. Accent, labels, and normalization are in `.cursor/rules/ui-conventions.mdc`. Campo con error, permissions, and the delete trap are in `.cursor/rules/crud-screens.mdc`. Base UI traps are in `.cursor/rules/base-ui-gotchas.mdc`. The list checklist is in `.cursor/rules/data-tables.mdc`. Those files attach by glob while editing `_client.tsx`. They are not a second copy of the layout.

### Step 3 — Read the request or the spec

When a `prompts/crud-*.md` file is the request, read it and extract:

| Field | Purpose |
|-------|---------|
| `NOMBRE` | Display name for labels. The menu label comes from `t_menu.nombre` |
| `MODULO` | Module name in `t_menu.menu_array` (Proyectos, Bancos). Not a group inside the sidebar |
| `TABLA_BD` | `cartera.<table>` — used in all queries |
| `RUTA` | Next.js route (e.g. `/dashboard/bancos/bancos`) |
| `PERMISO` | Constant key (e.g. `BAN_CAT`) |
| `COLOR_ACENTO` | Tailwind token pair; if "elegir" → pick the **first row** in the accent-color table in `.cursor/rules/ui-conventions.mdc` whose "En uso" column is empty, reading top-to-bottom |
| `ICONO_LUCIDE` | Lucide icon; if "elegir" → same rule: first row in the icon table whose "En uso" column is empty, reading top-to-bottom |
| `MODO` | `nuevo` or `actualizar` |
| `ENTIDAD` | Type definitions and PK composition |
| `RELACIONES` | FK dependencies, cascade rules, and which action functions to call |
| `CAMPOS_FORMULARIO` | User-editable fields with validation rules |
| `ACCIONES` | Permission gates for each operation |
| `CAMBIOS_PENDIENTES` | (only in `actualizar` mode) list of changes to apply to code |

Scan every field token. A token that is not in `.cursor/rules/spec-field-tokens.mdc` stops the work. Do not invent a widget for it.

**MODO guard:**

- `nuevo` → check if `src/app/dashboard/<ruta>/page.tsx` already exists. If it does, **STOP — do not generate any file**. Tell the user the screen already exists and ask whether to overwrite or switch the spec to `actualizar`.
- `actualizar` → apply each item under `### Cambios a aplicar:` inside `CAMBIOS_PENDIENTES` to the code. Do not edit the spec. Do not set `MODO` back to `nuevo`. Do not clear `CAMBIOS_PENDIENTES`.

### Step 4 — Verify / add PERMISO constant

Open `src/lib/permisos.ts`. Check if `PERMISOS.<PERMISO>` already exists.

If not, add it following the existing pattern (max 8 chars, format `XXX.XXX`):

```ts
// Example — add inside the PERMISOS object
BAN_CAT: 'BAN.CAT',
```

The value comes from the spec's `PERMISO` field. Match the dot-notation style of existing entries.

### Step 5 — Generate types

Follow the shape of `Cliente` / `ClienteForm`. Create `src/lib/types/<entity>.ts` for the new entity:

```ts
export type Entity = {
  // All fields from ENTIDAD — match DB column types exactly
  // timestamptz → string, number columns → number, varchar → string
}

export type EntityForm = {
  // Only the user-editable fields from ENTIDAD > EntityForm block
}
```

Derive the filename from `TABLA_BD`: strip the schema prefix and leading `t_`, pluralize in Spanish, use kebab-case for multi-word names (e.g. `cartera.t_banco` → `bancos.ts`, `cartera.t_tipo_ingreso` → `tipos-ingreso.ts`).

Do not move `Cliente` / `ClienteForm` out of `src/lib/types/proyectos.ts`.

### Step 6 — Generate Server Action

Create `src/app/actions/<entity>.ts`. Required exports:

| Function | Description |
|----------|-------------|
| `getEntities()` | One read of `cartera.v_<entidad>_lista` for the grid, scoped with `restringirProyecto`. See below |
| `obtenerEntity(...pk)` | Re-read one row when Ver opens. `requirePermiso(..., 'consultar')` first, then `getCuentaActiva`, then one row with reference names. See `server-actions.mdc` |
| `createEntity(form: EntityForm)` | Alta vía `fn_agregar_*`. La función graba la fila y el historial |
| `updateEntity(pk, form, lastModified?)` | Cambio vía `fn_actualizar_*`. La función graba la fila, el lock y el historial, y devuelve `{ row }` |
| `deleteEntity(pk)` | Hard delete |
| `getRelation()` | One per FK in RELACIONES; call the existing action from `page.tsx` if it already exists — do not re-export values from a `"use server"` file |

Rules (from `.cursor/rules/server-actions.mdc`):

- Import `getCuentaActiva` and `requirePermiso` from `@/app/actions/permisos`. Never redeclare `getCuentaActiva`.
- Every write (`create*`, `update*`, `delete*`, `upload*`): `requirePermiso(...)` is the first instruction. If it returns `{ error }`, return that immediately.
- Then `const cuenta = await getCuentaActiva(); if (!cuenta) return { error: 'Sesión no válida.' }`
- `updateEntity` llama `fn_actualizar_*` con `createAdminClient()`. No hace `.update()` ni `writeAudit`: el historial y el lock de `modifico_fecha` quedan en la función. Devuelve `{ row }` y el cliente lo pone en `viewTarget`.
- Alta llama `fn_agregar_*` con `createAdminClient()`. No hace `.insert()` ni `writeAudit`: el historial queda en la función. Baja llama `fn_eliminar_*`.
- Do not re-export values from a `"use server"` file. In `page.tsx`, import FK helpers from their source action file.

`getEntities()` reads `v_<entidad>_lista`, not the base table. Add that view to `scripts/vistas_listas.sql` in the same change: named columns, no `SELECT *`, `security_invoker = true`, `GRANT SELECT` to `authenticated` and `service_role`, `INNER JOIN` to empresa and proyecto when those columns are part of the key, and `LEFT JOIN` for the other names. A code `0` means unassigned: that join requires the code to be greater than `0`. The view does not filter `t_usuario_proyecto`. `restringirProyecto` does that in the action. The full pattern is in `.cursor/rules/server-actions.mdc` under "Listas principales".

The grid, the search box, the column filters, and the CSV display `nombreDeLista(row.empresa_nombre, mapFallback)`. Keep loading the relation catalogs in `page.tsx`: the form selects still use them. `obtenerEntity` keeps reading the base table through `filaConNombres`.

Tell the user to run `scripts/vistas_listas.sql` in the Supabase SQL Editor. Without that view the list read fails.

### Step 7 — Generate page.tsx

Create `src/app/dashboard/<ruta>/page.tsx` as a Server Component (no `'use client'`), following `src/app/dashboard/promesas/clientes/page.tsx`:

```tsx
const [entities, relation1, permisos] = await Promise.all([
  getEntities().catch((e: Error) => { console.error('getEntities:', e.message); return [] as Awaited<ReturnType<typeof getEntities>> }),
  getRelation1().catch((e: Error) => { console.error('getRelation1:', e.message); return [] as Awaited<ReturnType<typeof getRelation1>> }),
  getPermisosDetalle(PERMISOS.<PERMISO>),
])

return (
  <EntityClient
    entities={entities}
    relation1={relation1}
    puedeAgregar={permisos.agregar}
    puedeModificar={permisos.modificar}
    puedeEliminar={permisos.eliminar}
  />
)
```

One `.catch()` per call — **never** a single `try/catch` wrapping all calls.

### Step 8 — Generate _client.tsx

Create `src/app/dashboard/<ruta>/_client.tsx` with `'use client'` at the top. Match the structure of `src/app/dashboard/promesas/clientes/_client.tsx`: list, modal, create, update, delete.

**State to declare:**

```ts
const [dialogOpen, setDialogOpen] = useState(false)
const [isEditing, setIsEditing]   = useState(false)
const [viewTarget, setViewTarget] = useState<Entity | null>(null)
const [isPending, startTransition] = useTransition()
const { activeTab, setActiveTab, campoInvalido, rechazar, limpiarCampoInvalido } = useCampoInvalido()
const [hadConflict, setHadConflict] = useState(false)
const [cursorIdx, setCursorIdx]   = useState<number | null>(null)
const [colPrefs, setColPrefs]     = useState<ColPref[]>(DEFAULT_PREFS)
const [search, setSearch]         = useState('')
```

The modal state block (dialogOpen, isEditing, viewTarget, form, isPending, hadConflict, similarWarning, deleteTarget, auditTarget, auditOpen) follows Clientes. Use `.cursor/skills/crud-screen/references/modal.md` § A only when the reference does not show the case.

**Data table** (per Clientes and `.cursor/rules/data-tables.mdc`):

- Define `ALL_COLUMNS`, `DEFAULT_PREFS`, `STORAGE_KEY = '<entity>_cols_v1_${userId}'`
- ColumnFilter, ColumnManager, and handleTableKeyDown follow Clientes. Use `.cursor/skills/crud-screen/references/table.md` § M when the reference does not show the case.
- Active row highlight with module accent color from `.cursor/rules/ui-conventions.mdc`
- Sticky `Codigo` column (left) + sticky actions column (right)
- Keyboard nav: `ArrowUp` / `ArrowDown` → move cursor; `Enter` → open view; `Escape` → close dialog
- Row `onClick` → `setCursorIdx(idx)`; `onDoubleClick` → `openView(row)`

**Before declaring the screen finished, verify every item below.**

#### Campo con error al grabar

Follow `.cursor/rules/crud-screens.mdc` § Campo con error al grabar. Copy the wiring from `src/app/dashboard/proyectos/fases/_client.tsx`. Do not invent a second focus helper.

- [ ] `useCampoInvalido` comes from `@/lib/campo-invalido`. `Tabs` uses `value={activeTab}` and `onValueChange={setActiveTab}`.
- [ ] Every client-side field error calls `rechazar(id, mensaje, tab)` and returns before `startTransition`. The Spanish message is the one the screen already shows.
- [ ] `limpiarCampoInvalido()` runs at the start of `f()`, `openCreate`, `openView`, `startEdit`, and `cancelEdit`. Those four also call `setActiveTab('general')`.
- [ ] The rejected control has the same `id`. `Input`, `SelectTrigger`, and native `<select>` set `aria-invalid`. `PhoneField` uses `inputId` and `invalid`. `CountrySelect` and combobox buttons use `id` plus `data-invalid`. A `<button>` does not get `aria-invalid`.
- [ ] `MensajeCampo` from `@/components/ui/mensaje-campo` sits under that control, inside the field `grid gap-1`, after `</Select>` when the control is a `Select`. A `PhoneField` message uses `className="pl-[118px]"`. `rechazar` does not toast. The invalid underline stays the global `foco-linea` rule at 1px.
- [ ] `toast.error(result.error)` stays for the server response, including the `modifico_fecha` conflict. It is not the way to report a field error.

#### Selects

- [ ] **Every `<SelectTrigger>` has `className="w-full"`** — the base component defaults to `w-fit` and shrinks to its content without it. No exceptions: full-width, half-width, and third-width fields all need it.
- [ ] **Every `<SelectValue>` that resolves a label uses the `(v: string) =>` render-prop signature** — never `({ value }: { value: string }) =>`. Base UI passes the value as a plain string argument, not as an object property. Using the destructured form means `value` is always `undefined` and the placeholder shows permanently.
- [ ] **No `<SelectValue>` reads `form.field` directly as a static child** — e.g. `{empresaMap.get(form.empresa) ?? 'Selecciona'}` is wrong. Always use the render function `{(v: string) => v ? (...) : null}`.
- [ ] **Every FK `<Select>` (empresa, proyecto, fase, banco, cobrador, vendedor, etc.) has a render-prop child on `<SelectValue>`** — without it, Base UI shows the raw numeric code after selection instead of the name.
- [ ] **Every `openCreate()` call pre-selects the first available item for each dropdown** — hardcoded and DB-loaded alike. See the auto-select rule in `.cursor/rules/crud-screens.mdc`.

#### Checkboxes in mixed rows

- [ ] **Any row that mixes `<Input>`/`<Select>` cells with a `<Checkbox>` cell** has `items-end` on the parent grid div **and** `pb-1` on the checkbox wrapper div — otherwise the checkbox floats to the top of the row.

#### Labels & Layout

- [ ] **`f()` helper exists and is used for every text `<Input>`** — no `setForm` inline on text fields. Verify `SKIP_KEYS` is declared and includes all non-uppercased fields (`correo`, `moneda`, and any field the spec marks as "NO normalizar a mayúsculas").
- [ ] **Spec-exception fields (only remove accents, no uppercase)** are in `SKIP_KEYS` AND have the accent-removal applied inline in their `onChange`: `e.target.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')`.
- [ ] **Every `<Label>` has** `className="text-[11px] font-semibold tracking-wider text-muted-foreground"`.
- [ ] **Field widths match the spec's `Ancho` column exactly** — `full` → `col-span-2`, `half` → no wrapper, `third` → inner `grid-cols-3` wrapper inside a `col-span-2` div.

#### AlertDialog

- [ ] **`<AlertDialogDescription>` uses `render={<div />}`** when its content includes block-level elements — never `asChild` (Base UI does not support it). Never nest `<p>` inside it; use `<div>` to avoid hydration errors.
- [ ] **Anular, Eliminar y Desistir** copian `references/modal.md` § K: `FONDO_MODAL`, caja `FRANJA_BLANCA`, oración con datos en strong, Cancelar con `X` y confirmar con `CLASE_BOTON_PELIGRO`. Eliminar incluye `Comentario` obligatorio. La baja llama `fn_eliminar_*` y manda `modifico_fecha`. En una transacción, la escritura de Anular y Eliminar va en una función. La regla está en `.cursor/rules/server-actions.mdc`.

#### Table & Export

- [ ] **The grid reads `v_<entidad>_lista`.** Cells, search, column filters, and CSV use `nombreDeLista(row.*_nombre, mapFallback)`. The view is in `scripts/vistas_listas.sql`. `obtenerEntity` still reads the base table.
- [ ] **`STORAGE_KEY` includes `${userId}`** so column preferences are per-user.
- [ ] **Export filename matches the spec's `EXPORTACION` section** exactly (e.g. `tipos-ingresos-YYYY-MM-DD.csv`).
- [ ] **Sticky left column is `codigo`; sticky right column is the "Ver" button** (single action, no dropdown/chevron) — both have `z-10` and mirror their background class to the active-row highlight class.
- [ ] **Toolbar structure matches Clientes and `.cursor/rules/data-tables.mdc` § Toolbar layout.** Violations to catch:
  - Search input has `max-w-xs` (fixed), **not** `flex-1`.
  - `hasActiveFilters = Object.keys(colFilters).length > 0` is declared near other derived constants.
  - "Limpiar filtros" button is present and conditionally rendered on `hasActiveFilters`.
  - Exportar CSV and ColumnManager are wrapped together in `<div className="ml-auto flex items-center gap-2">`.
  - Order inside that wrapper: **Exportar CSV first, then ColumnManager** — never reversed.
  - Button label is **"Exportar CSV"**, never just "Exportar".

**Modal** (Clientes, with notes in `.cursor/rules/crud-screens.mdc`):

- El look visual sale de `@/lib/modal-look`, `@/components/ui/view-field` y `@/components/ui/segment-card`. No se copia `ViewField` ni `SegmentCard` dentro del `_client.tsx`.
- Fondo del diálogo: `FONDO_MODAL` en Ver, Editar y Nuevo. Franja de pestañas y pie: `FRANJA_BLANCA`.
- Título igual al `h1` del menú. Sin subtítulo de proyecto ni código. El icono del encabezado se conserva (icono del módulo, `Plus` en alta, `Pencil` en edición) y el degradado de acento del header también.
- Pestañas con `CLASE_PESTANA_MODAL`. Al menos "General"; más pestañas solo si el spec las define.
- **View mode:** `ViewField` (dato en negro), agrupado en `SegmentCard` (caja blanca e icono en el título).
- **Edit mode:** campos de `CAMPOS_FORMULARIO` en el mismo `SegmentCard`. El asterisco obligatorio es `<RequiredMark />`. Lo que no se puede cambiar es un `Select` o `Input` deshabilitado, o `LockedField`. El foco de línea ya vive en `Input`, `Select` y `CountrySelect`. Si hay cascada, al cambiar el padre el hijo pasa al primer valor disponible o a `0`.
- País, Departamento y Municipio, cada uno en su línea. Código postal en su línea, a media columna.
- **Footer:** botones ghost con `CLASE_BOTON_MODAL`: Historial, acciones extra, Editar. Anular, Eliminar, Desactivar y Desistir del pie usan `CLASE_BOTON_PELIGRO`, que copia esa clase con rojo: tono lavado en reposo, opacidad completa aunque esté deshabilitado, y rojo sólido al pasar el cursor, sin fondo. No hay botón Cerrar. En edición: Cancelar y Guardar con `CLASE_BOTON_MODAL`. El alta usa `WizardAltaActions` con esa clase. No se arma otra clase para estos botones.
- **Tras guardar una edición:** el modal sigue abierto en Ver. `update*` devuelve `{ row }`. `setViewTarget(result.row)`, rearmar el formulario como `openView` y `setIsEditing(false)`. Sin cambios llama `cancelEdit()`. El alta cierra el modal con `setDialogOpen(false)`. `router.refresh()` actualiza la tabla. Este paso es obligatorio antes de dar la pantalla por terminada.
- **Al abrir Ver:** `useFilas(initialData)` y `useRegistroVer` llaman `obtenerEntity` solo de esa fila. Editar queda `disabled={lecturaPendiente}` hasta que la lectura termina. Los nombres de referencias usan `nombreLeido`. `alLlegar` reemplaza esa fila en la lista y, si el usuario ya está editando, solo actualiza `modifico_fecha`. El alta no llama `obtenerEntity`. No hagas `router.refresh()` al abrir. El snippet está en `.cursor/skills/crud-screen/references/modal.md` § C.
- **Delete:** `AlertDialog` de `references/modal.md` § K (el diálogo de Transacciones Bancarias). Sale del botón Eliminar del pie, solo si `puedeEliminar`
- **Guard obligatorio:** el `modal={false}` del Dialog principal debe ignorar `onOpenChange(false)` mientras `auditTarget`/`deleteTarget`/cualquier otro dialog anidado esté abierto — ver `.cursor/rules/base-ui-gotchas.mdc` § 5

**Permission gates** (from spec's `ACCIONES`):

- `puedeAgregar` → "Nuevo" button visibility
- `puedeModificar` → Editar button in modal footer
- `puedeEliminar` → Eliminar button in modal footer (not a row dropdown)

### Step 9 — Register the route in the menu

`AppSidebar` renders the `menu` from `getMenuPrincipal()`. There is no `NAV` array. Do not edit `src/components/layout/app-sidebar.tsx` to add the screen.

`t_menu` decides which screens exist (`indice`, `menu_array`, `nombre`). `PRESENTACION` in `src/lib/navigation.ts` supplies the route, group, order, icon, and accent for that `indice`. Without a `PRESENTACION` entry the item has `href: null` and does not navigate. Do not insert rows into `t_menu`, `t_menu_usuario`, or `t_menu_modulo`. If the permission code is not already a `t_menu.indice`, say so: the link waits on that row.

Add one key to `PRESENTACION`, equal to the value of `PERMISOS.<PERMISO>` (for example `'BAN.CAT'`). Import the Lucide icon in that file.

```ts
'BAN.CAT': {
  href: '/dashboard/bancos/bancos',
  descripcion: 'Catálogo de bancos de la cuenta',
  grupo: 'Catalogos',
  orden: 10,
  icon: Landmark,
  accent: 'bg-teal-100 text-teal-600',
},
```

- `href` is `RUTA`.
- `grupo` is the same string already used by the other screens of that module (`Catalogos`, `Catalogo`, `Operaciones`, `Consultas`, or `General`). Do not invent another spelling. A new section name also gets its own Lucide icon in `ICONOS_GRUPO`, and `iconoGrupo` renders it on the submenu heading. The rule is `.cursor/rules/menu-sections.mdc`.
- `orden` is the last `orden` of that module and group, plus 10. Use 10 when the group is empty.
- `icon` and `accent` are the ones chosen for the screen. `accent` is `bg-<token>-100 text-<token>-600`.
- A module name missing from `MODULO_ORDEN` and `ICONOS_MODULO` gets one entry in each. Do not add a `PROXIMAMENTE` item.

### Step 10 — Playwright for the new catalog

A new catalog CRUD includes `test/definidas/<entidad>.spec.ts`. `<entidad>` is the kebab-case name used for the action file (`fases`, `bancos`, `cuentas-bancarias`).

Do not add this battery for pagos, depósitos, promesas, transacciones, or KPIs. Do not create another auth setup. The `definidas` project in `playwright.config.ts` already logs in through `test/auth.setup.ts` and stores `test/.auth/user.json`.

Read the screen you just wrote and copy its strings. Do not invent toasts, empty-state copy, placeholders, CSV headers, button labels, or column names.

| What the screen does | Copy the shape from |
|---|---|
| Search, CSV, create with the first empty required field, view and cancel, edit with that field empty | `test/definidas/fases.spec.ts` |
| Another required field that `openCreate` leaves empty | `test/definidas/empresas.spec.ts`, test `nueva empresa exige razon social` |
| The invalid field lives on another tab | `test/definidas/proyectos.spec.ts`, test `editar desde otra pestaña vuelve al campo obligatorio vacío` |
| Save warns about a similar name | `test/definidas/bancos.spec.ts`, test `un nombre parecido avisa y cancelar no guarda` |
| One create and delete that removes the row | `test/definidas/bancos.spec.ts`, helpers plus `crea un banco con nombre único y lo elimina` |
| Two tabs edit the same row | `test/definidas/bancos.spec.ts`, test `dos pestañas editan el mismo banco y solo la primera grabación vale` |

Every new catalog file includes these tests:

1. `beforeEach` opens the route, expects status under 400, expects the URL not to contain `/login`, expects the `h1`, and calls `assertSinOverlayDeNext` from `../soporte`.
2. A search for `___sin_coincidencias___` shows the counter at 0 and the empty copy from the client. Clearing the search restores the previous counter. The placeholder and the counter regex come from the client (`0 fases`, `0 bancos`).
3. Exportar CSV downloads `<archivo>-YYYY-MM-DD.csv`. The date is the UTC day from `new Date().toISOString().slice(0, 10)`, because the screen builds the filename that way. The header contains the visible default columns and does not contain `cuenta` or a column the default view hides.
4. Create: open the dialog, press Guardar, and assert the first `rechazar` that fires with the form `openCreate` left behind. The Spanish message is under the field (`getByText`), tab `General` selected (`getByRole('tab', { name: 'General', selected: true })`), the control visible, `aria-invalid="true"` (or `data-invalid="true"` on a button), and focused. There is no error toast for that field. The success toast has count 0. Close with the button named `Close`. The dialog hides. Repeat once per additional required field that `openCreate` leaves empty: fill the earlier ones with a value that is not saved, then Guardar. Do not retest a dropdown `openCreate` already filled.
5. View and cancel. Skip when the client's empty-state sentence is visible. Double-click the first row. The name is the text of `td.font-medium`. The dialog heading matches that name. Historial and Editar are visible. Editar, change the field, Cancelar, and the view heading returns. Close. The cell still has the original name. After Editar, find the dialog with `getByRole('dialog')`. Filtering the dialog by the record name fails once the title changes.
6. Edit with the required field empty. One tab: stay on General, as in Fases. More than one tab: switch to the other tab before Guardar, as in Proyectos, and expect the tab of the field to become selected. Cancelar, then Close. The row is unchanged. There is no success toast.
7. Similar-name warning, only when `handleSave` opens that alert. Use an existing row's name. The alert heading is `Nombres similares encontrados`. Click `Cancelar`. Do not click `Si, es diferente — Continuar` in this test. The success toast has count 0 and the counter is unchanged.
8. One create and one delete. Read `create*` and `delete*` first and fill only what the form still requires. The name is `E2E <ENTIDAD> ${Date.now()}`. The success and delete toasts are the exact strings from the client. The row count goes to 0. `finally` deletes the row if the test fails, and throws `Quedó <nombre>. Bórralo a mano.` when cleanup fails. A unique name may still trip the similar-name warning: only this test and the lock test may click `Si, es diferente — Continuar`, and only after the warning is actually visible. Copy `confirmarSiElNombreParece` from Bancos.
9. Optimistic lock, when `update*` sends `modifico_fecha`. `test.setTimeout(90_000)`. `page.context().newPage()` shares the session. Create `E2E <ENTIDAD> ${marca}`. Edit it in both pages. The second page saves `KILO NORTE ${marca}`, sees the success toast, and stays in Ver: the dialog remains visible and shows the saved value (heading or view field). Copy the assertion from `test/definidas/lotes.spec.ts`. Close that dialog with `Close` before searching the list. The first page saves `VASO SUR ${marca}` and sees exactly `Este registro fue modificado por otro usuario. Cierra el formulario, recarga los datos y vuelve a intentarlo.` The edit dialog stays open. The losing name is absent from the list. `finally` closes the extra page and deletes the row. Those two names stay far from each other and from existing catalog names.

A new-mode footer has no Cancelar. Close it with `Close`. Edit mode uses Cancelar to leave edit and return to Ver. After a successful edit save the dialog stays in Ver; `Close` leaves the dialog. A successful create closes the dialog.

Run this before the screen is finished:

```bash
npx playwright test --project=definidas test/definidas/<entidad>.spec.ts
```

The dev server and `TEST_LOGIN_USERNAME` / `TEST_LOGIN_PASSWORD` come from the Playwright config and the setup project. Do not print those secrets. Do not leave `E2E` rows behind.

### Step 11 — Definition of done

Run these before reporting the screen finished.

- [ ] `npx tsc --noEmit` if any TypeScript or TSX file was touched
- [ ] `npx eslint` on the touched files
- [ ] Writes call `requirePermiso` as the first instruction, then `getCuentaActiva`. Alta llama `fn_agregar_*`: el historial queda dentro de la función. Cambio llama `fn_actualizar_*`: el historial y el lock de `modifico_fecha` quedan dentro de la función, y la acción devuelve `{ row }`. Eliminar llama `fn_eliminar_*`: el historial queda dentro de la función, con el comentario, y compara `modifico_fecha`. A coded field (hardcoded catalog or foreign key) is registered in `src/lib/audit-codigos.ts` so Historial shows its name. See `references/modal.md` § AF, "Nombres de los códigos".
- [ ] JSX comments are closed (`{/* ... */}`)
- [ ] `src/lib/types/<entity>.ts` created with `Entity` and `EntityForm`
- [ ] `src/app/actions/<entity>.ts` created; all functions exported
- [ ] `src/app/dashboard/<ruta>/page.tsx` created as Server Component
- [ ] `src/app/dashboard/<ruta>/_client.tsx` created with `'use client'`, structured like Clientes, and Ver re-reads the record (`useRegistroVer` + `obtenerEntity`, Editar disabled until that read, names from `nombreLeido`)
- [ ] `src/lib/permisos.ts` contains `PERMISOS.<PERMISO>`
- [ ] `PRESENTACION` in `src/lib/navigation.ts` has that permission code, with `href`, `grupo`, `orden`, `icon`, and `accent`. A new `grupo` is also in `ICONOS_GRUPO`. `app-sidebar.tsx` was not edited. No rows were inserted into `t_menu` or `t_menu_usuario`
- [ ] Accent color table in `.cursor/rules/ui-conventions.mdc` updated (add row if new module)
- [ ] Icon table in `.cursor/rules/ui-conventions.mdc` updated (add row if new icon)
- [ ] The spec file was not edited
- [ ] `test/definidas/<entidad>.spec.ts` exists and `npx playwright test --project=definidas test/definidas/<entidad>.spec.ts` is green
- [ ] Guardar on an invalid field shows the message under the field, selects that field's tab, marks the control with the 1px red underline, and focuses it. There is no error toast for that field.
- [ ] Guardar una edición vuelve a Ver con la fila de `update*` (`viewTarget` y formulario rearmados, `modifico_fecha` nuevo). El alta cierra el modal. Sin cambios llama `cancelEdit()`.

Mark the task done only when the checks above are green. If the change is visible on screen, walk the flow in the browser first.
