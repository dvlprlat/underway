---

description: "Lista de tareas de 012-admin-guiada"
---

# Tasks: Administración guiada

**Input**: `specs/012-admin-guiada/`: plan.md, spec.md, research.md (R1 a R12), data-model.md, contracts/ (`rutas.md`,
`avisos.md`, `direccion.md`, `inventario.md`, `textos.md`), quickstart.md y maquetas/

**Implementa**: Antigravity, razonamiento alto, worker de Orca en el worktree `012-admin-guiada`, si su cuota alcanza para el
tramo; si no, Sonnet 5.5 · `high`. El relevo se hace en las pausas.

**Tests**: incluidos; el spec pide una prueba por función del inventario, por ruta y por acción.

**Regla del repo**: una tarea por commit, marcada en **ese mismo commit** (`feat(012): … (T0NN)`). Sin agrupar. El portal lee
estos checkboxes.

**Mientras implementas**: corre solo las pruebas del archivo que tocas; `pnpm check` y `pnpm lint` al cerrar cada fase.
Vitest, Playwright y Lighthouse, uno a la vez (14 GB de RAM). Rutas sin prefijo: dentro de `apps/portal/`.

**Siempre**: `requireAdmin(event)` en la primera línea de cada `load` y `adminAction` en cada acción; sin `+layout.svelte` ni
`+error.svelte` en `/admin`; cero textos fijos; nada de `style="…"`; ninguna consulta con `items_json`. No copies el HTML de las
maquetas: usa Tailwind con los colores de `brand.css`. `/api/admin`, el CLI y la vista del cliente no cambian.

**Orden**: las historias van por dependencia, no por número. El inicio nuevo es lo último, para que en ningún commit falte una
función: la página vieja pierde cada parte cuando su lugar nuevo ya funciona.

## Phase 1: Base visual

**Purpose**: piezas que usan todas las pantallas.

- [x] T001 Agregar a `src/lib/brand/brand.css` y `src/lib/brand/colors.ts` los colores `notice` `#FFE2A8`, `band` `#ECE8F0`, `done-soft` `#D6F3EE` y `danger-soft` `#FFF5F3`, y a `src/routes/layout.css` las clases `.button-secondary`, `.button-danger` y `.disclosure` (flecha de los plegables); probar el contraste AA de cada par de texto y fondo en `src/lib/brand/colors.test.ts`
- [x] T002 Agregar `adminSection` a `src/lib/components/TopBar.svelte` y crear `src/lib/components/admin/AdminPage.svelte` y `Disclosure.svelte` (contracts/rutas.md "Archivos"), con pruebas; sin `adminSection`, el HTML de la barra queda igual que hoy
- [x] T003 [P] Agregar a `src/lib/format.ts` la regla de "Cuándo, en palabras" de contracts/avisos.md y sus textos en `messages/es.json`, con pruebas a medianoche de México, 1, 2, 6 y 7 días

---

## Phase 2: Reglas y seguridad

**Purpose**: servicios, avisos y frontera. Bloquea todas las historias. La página vieja sigue en pie.

- [x] T004 [P] Crear `packages/core/src/slug.ts` (`slugFromName`, `slugCandidates`) y exportarlo en `packages/core/src/index.ts`, con los casos de contracts/direccion.md y la comprobación de que todo resultado cumple `projectSlugSchema`; `pnpm bundle` sin cambios
- [x] T005 Crear `src/lib/server/admin/onboarding.ts` con `createProjectWithClient` (contracts/direccion.md) y los códigos de data-model.md "Errores nuevos" en `src/lib/server/admin/errors.ts`; pruebas de integración: cada error, choque por carrera, dos altas iguales a la vez y 50 altas con fallas sin ningún cliente suelto (SC-007)
- [x] T006 Agregar `changeProjectSlug` a `src/lib/server/admin/onboarding.ts` con un solo `UPDATE` (data-model.md "Sin estrenar"); pruebas de integración: cada condición por separado, llave revocada, dirección ocupada y conexión hecha al mismo tiempo
- [x] T007 Agregar `resendInvite` a `src/lib/server/members/invite.ts` y sus dos reglas a `src/lib/server/auth/rate-limit.ts` (research R6); pruebas: solo miembros que no han entrado, otro proyecto, segundo intento, límite de 30, correo que falla y libera el límite, y ninguna clave con correo
- [x] T008 Crear `src/lib/server/admin/facts.ts` con `loadProjectFacts` (data-model.md `ProjectFacts`) y extraer de `src/lib/server/github/section.ts` la función del error vigente; pruebas: mismo porcentaje y fecha que `src/lib/server/report.ts`, 100 proyectos activos y ninguna lectura de `items_json` ni de `snapshots`
- [x] T009 Crear `src/lib/server/admin/attention.ts` (data-model.md `Notice.kind` y `Notice.since`, contracts/avisos.md) y `src/lib/server/admin/steps.ts` (data-model.md "Pasos del alta"), con todos los casos obligatorios y el orden de los grupos
- [x] T010 Mover las acciones de `src/routes/admin/proyectos/[slug]/+page.server.ts` a `src/lib/server/admin/actions/` (`people.ts`, `repo.ts`, `keys.ts`, `settings.ts`), sin cambiar su comportamiento salvo el límite de 30 invitaciones por hora; las pruebas de 007 y 009 siguen en verde
- [x] T011 Escribir en `src/lib/server/admin/page.ts` la línea de registro por acción (research R10), con pruebas de que no lleva correos, llaves ni campos, y de que un primer paso de confirmación no la escribe
- [x] T012 Rehacer `src/routes/admin/boundary.test.ts` con las siete comprobaciones de contracts/rutas.md "Pruebas de frontera"; la tabla esperada crece en cada tarea que agrega una ruta o una acción
- [x] T013 Crear `e2e/origen.ts` (quickstart §5): contra `preview`, cada acción con `Origin` ajeno responde 403 y no cambia nada; usa la misma tabla de T012

**Pausa 1**: termina el turno y reporta. Revisión independiente de permisos, llaves y límites (Opus 5.5 · `high`) antes de
seguir.

---

## Phase 3: User Story 3 - Atender un proyecto sin buscar (P1)

**Goal**: el proyecto en cuatro pestañas, sin perder ninguna función.

**Independent Test**: filas 6 a 25 de contracts/inventario.md, cada una en su lugar nuevo.

- [x] T014 [US3] Crear `src/lib/components/admin/ProjectPage.svelte` y `NoticeBanner.svelte`, y pasar `ActionMessage`, `ConfirmPanel`, `FieldError`, `FieldHelp` y `TokenReveal` a los colores nuevos, con pruebas; el título de la página empieza con "Error:" tras una falla
- [x] T015 [US3] Crear `src/lib/server/admin/overview.ts` (avance por parte, sobre `loadReportBase`), con pruebas de 0, 12, 13 y 33 partes y proyecto sin avance
- [x] T016 [US3] Crear `PeopleList.svelte`, `InviteForm.svelte` y `src/routes/admin/proyectos/[slug]/personas/` con `invitar` y `quitarMiembro`, con pruebas de página
- [x] T017 [US3] Crear `RepoPicker.svelte`, `RepoStatus.svelte` y `RepoError.svelte` en `src/lib/components/admin/`, con el orden de la lista de contracts/rutas.md y los textos de error de contracts/textos.md en `github-text.ts`; pruebas: 0, 8, 9 y 60 repos, cada código de error, y el ejemplo de `.avances.yml` validado con `parseAvancesYaml`
- [x] T018 [US3] Crear `SendKeys.svelte` y `src/routes/admin/proyectos/[slug]/repositorio/` con sus seis acciones, con pruebas de página: con y sin App, repo y llaves a la vez, y cuándo abre sola la sección de llaves (FR-023)
- [x] T019 [US3] Crear `src/routes/admin/proyectos/[slug]/ajustes/` con `renombrarProyecto`, `cambiarDireccion`, `cambiarEstado` y `reiniciarSpec`, con pruebas de página: dirección fija y sin estrenar, y registro del día tras borrar avance
- [x] T020 [US3] Rehacer `src/routes/admin/proyectos/[slug]/+page.server.ts` y `+page.svelte` como Resumen, con todos los avisos, y borrar lo que ya vive en las otras pestañas junto con `GithubSection.svelte` y `RepoGuide.svelte`
- [x] T021 [US3] Reescribir en `e2e/admin.e2e.ts` las pruebas del proyecto para las cuatro pestañas: llave vista una sola vez, cada confirmación y su "Cancelar", teclado, sin JavaScript y 360 px

---

## Phase 4: User Story 4 - Volver a invitar (P2)

**Goal**: reenviar la invitación con límite.

**Independent Test**: invitar, reenviar y repetir; salen dos correos y el tercero dice a qué hora se podrá.

- [x] T022 [US4] Agregar `reenviarInvitacion` a `src/lib/server/admin/actions/people.ts`, a Resumen y a Personas, con los textos de contracts/textos.md y pruebas de página: con una persona, con varias, ya entró, límites y correo que falla
- [x] T023 [US4] Agregar a `e2e/admin.e2e.ts` la prueba del reenvío, contando los correos en `.wrangler/tmp/email/`

---

## Phase 5: User Story 5 - Clientes y administradores (P3)

**Goal**: las dos listas que se usan poco, fuera del inicio.

**Independent Test**: filas 1 a 3, 26 y 27 del inventario.

- [x] T024 [US5] Crear `src/routes/admin/clientes/` con `crearCliente` (identificador automático u opcional) y `renombrarCliente`, con pruebas de página: cliente sin proyectos, error en el cliente correcto y enlace a `/admin/nuevo?cliente=`
- [x] T025 [P] [US5] Crear `src/routes/admin/administradores/`, de solo lectura, con "Tu cuenta" y el comando, con pruebas de página

---

## Phase 6: User Story 1 - Dar de alta un proyecto sin leer una guía (P1) 🎯

**Goal**: crear, conectar e invitar sin salir del recorrido.

**Independent Test**: escenarios 1 a 6 de la historia, siguiendo solo los botones.

- [x] T026 [US1] Crear `src/lib/components/admin/Stepper.svelte` (lista ordenada, paso actual y estado anunciados) y `src/routes/admin/nuevo/` con `crear`, con pruebas: sin clientes, cliente elegido, cada error con lo escrito conservado y `:has()` sin soporte
- [x] T027 [US1] Crear `src/routes/admin/nuevo/[slug]/` con los pasos 2 y 3, el final y sus acciones compartidas, con pruebas de cada estado de contracts/rutas.md "Dentro del alta", incluido sin App de GitHub
- [x] T028 [US1] Agregar a `src/routes/admin/nuevo/[slug]/` la corrección del paso 1 (`?paso=nombre`, acción `corregir`), con pruebas de dirección libre, ocupada y ya fija
- [x] T029 [US1] Agregar `state` al enlace de instalación en `src/lib/server/github/config.ts` y el regreso en `src/routes/admin/+page.server.ts` (research R8), con pruebas: válido, inexistente, con formato raro y sin permiso; anotarlo en `docs/guias/github-app.md`
- [x] T030 [US1] Ampliar `src/routes/admin/flow.integration.test.ts` con el alta completa sobre el GitHub de prueba (lectura correcta y archivo faltante) y `e2e/admin.e2e.ts` con el recorrido en navegador: doble clic, abandonar y retomar cada paso, sin JavaScript y 360 px

---

## Phase 7: User Story 2 - Saber qué necesita mi atención (P1)

**Goal**: el inicio nuevo, y la página vieja desaparece.

**Independent Test**: un proyecto por aviso, uno al corriente y uno terminado, en su grupo, orden y enlace.

- [x] T031 [US2] Crear `src/lib/components/admin/ProjectRow.svelte` y rehacer `src/routes/admin/+page.server.ts` y `+page.svelte` como inicio: tres grupos, vacío, "nada pendiente" y `?terminados=1`, con pruebas de página de cada aviso
- [x] T032 [US2] Dejar en `e2e/demo-data.ts` un proyecto por aviso, uno al corriente y uno terminado, y agregar a `e2e/admin.e2e.ts` el inicio: grupos, orden, a dónde lleva cada enlace y 2 clics para resolver (SC-003, SC-004)
- [x] T033 [US2] Borrar `AdminHeader.svelte`, `AdminLink.svelte`, `LogoutButton.svelte`, `HowItWorks.svelte`, `ProjectStatusText.svelte` y las claves de contracts/textos.md "Ayudas de 008", con una prueba de que ninguna clave `admin_*` de `messages/es.json` queda sin uso
- [x] T034 [US2] Ampliar `e2e/capturas.ts` (cada pantalla junto a su maqueta de `specs/012-admin-guiada/maquetas/`) y `e2e/lighthouse.ts` (todas las rutas, confirmación, errores y plegables abiertos, mínimo 100), y corregir lo que salga

**Pausa 2**: corre `capturas`, termina el turno y reporta la ruta. El dueño compara con las maquetas.

---

## Phase 8: Verificación y cierre

- [x] T035 Correr quickstart.md §1 a §5 completo, marcar cada fila de `specs/012-admin-guiada/contracts/inventario.md` con la prueba que la cubre y corregir lo que salga
- [x] T036 Escribir `docs/handoff/012-admin-guiada.md` (resultados, desviaciones y quickstart §6 para el dueño), confirmar que `docs/contexto/especificacion-tecnica.md` §10 y §11 coinciden con lo hecho y actualizar `docs/ESTADO.md`

---

## Dependencies & Execution Order

- Fase 1 → fase 2 → US3. US4 usa las pestañas de US3. US1 usa los componentes de US3. US2 va al final: quita de `/admin` lo que
  US1 y US5 ya ofrecen en otro lado.
- T010 antes de T016 a T020. T012 se actualiza con cada ruta nueva.
- Un solo agente, en orden. Las `[P]` no comparten archivos, pero no ganan nada en paralelo por la RAM.

## Parallel Example

```text
Fase 1: T003 junto a T001
Fase 2: T004 junto a T007
US5: T024 y T025
```

## Implementation Strategy

El valor mínimo es US3 + US1 + US2. No se publica por partes: el merge lleva las ocho fases. Las dos pausas sirven para corregir
temprano: la primera, lo que protege; la segunda, lo que se ve.
