# Handoff · 012-admin-guiada

- **Estado:** Integrado y desplegado (36/36 tareas).
- **Rama:** `012-admin-guiada` · **Merge a main:** PR #23 (`af502bf`), 2026-12-20.
- **Agente y nivel:** Claude Code, Opus 5.5 (spec, plan y orquestación). Claude Code, Sonnet 5.5 · `high` (T001 a T013,
  correcciones de la Pausa 1, T035 y T036). Antigravity, razonamiento alto (T014 a T034 y la primera tanda de
  correcciones de su revisión; Sonnet 5.5 las completó).
- **Revisión independiente:** Pausa 1 (permisos, llaves y límites; H1 a H7) y revisión de T014 a T034 (I1 a I3, m1 a m6,
  D1), todo corregido. **T035, T036 y las últimas correcciones no han pasado por un revisor.**
- **Diseño:** aprobado por el dueño el 2026-12-20 comparando las capturas con las maquetas (SC-010).
- **Desbloquea:** nada planeado; 012 es el último spec de `docs/plan/specs-v1.md`.

## Qué quedó hecho

- **Inicio de `/admin`:** proyectos que necesitan atención (seis avisos calculados), al corriente y terminados
  (`src/lib/server/admin/attention.ts` y `facts.ts`, `src/lib/components/admin/ProjectRow.svelte`).
- **Alta en tres pasos** (`/admin/nuevo` y `/admin/nuevo/[slug]`): la dirección sale del nombre
  (`packages/core/src/slug.ts`), cliente y proyecto se crean juntos o ninguno (`src/lib/server/admin/onboarding.ts`),
  repetir el alta la continúa y el paso 1 se puede corregir mientras nada use la dirección.
- **Proyecto en cuatro pestañas** (Resumen, Personas, Repositorio, Ajustes), `/admin/clientes` y
  `/admin/administradores`. Las acciones viven en `src/lib/server/admin/actions/`.
- **Volver a invitar**, con límite de 1 por hora por persona y proyecto y 30 correos por hora por administrador.
- **Una línea de registro por acción** de administración, sin correos, llaves ni campos.
- Se retiraron los bloques de ayuda de 008, `GithubSection` y `RepoGuide`.

Rutas relativas a `apps/portal/`, salvo `packages/`. Qué función vieja quedó dónde, y con qué prueba:
`specs/012-admin-guiada/contracts/inventario.md`.

**Sin migración, sin secretos ni variables nuevas, sin dependencias nuevas.** Comprobado contra `origin/main`: el diff no
toca migraciones, `wrangler.jsonc`, `.dev.vars.example`, ningún `package.json`, `pnpm-lock.yaml`, `.github/` ni
`templates/`. De `packages/` solo cambia `core` (`slug.ts`, nuevo). `.avances.yml` ya incluye 012, en la etapa "Mejoras",
con el proyecto `activo`; el estado de la parte sale de `tasks.md`.

## Cómo probarlo

`specs/012-admin-guiada/quickstart.md` §1 a §5. Las pruebas de navegador, Lighthouse y las capturas usan
`apps/portal/.dev.vars.e2e`, que es local y no está en git.

```
pnpm install
pnpm check && VITEST_MAX_WORKERS=2 pnpm test && pnpm lint
pnpm bundle && git status --short          # sin cambios
pnpm test:e2e
pnpm db:migrate:local && pnpm build        # luego: AVANCES_ENV_FILE=.dev.vars.e2e pnpm preview
pnpm --filter @avances/portal exec tsx e2e/origen.ts
```

Con datos a la vista: `pnpm demo:local`; con el servidor de desarrollo en el puerto 5174, `pnpm test:a11y` y
`pnpm --filter @avances/portal capturas`.

Resultados del 2026-12-20:

| Comprobación | Resultado |
|---|---|
| `pnpm check` | 0 errores, 0 avisos |
| `pnpm lint` | verde |
| `pnpm test` | 1340 pruebas: core 279, CLI 111, portal 950 |
| `pnpm bundle` | `templates/avances.mjs` sin diferencias |
| `pnpm test:e2e` | 19/19 |
| `e2e/origen.ts` | 24 acciones con `Origin` ajeno: 403, sin cambios ni correos; control propio 200 |
| `pnpm test:a11y` | 66 mediciones (cliente y administración, móvil y escritorio), todas 100 |
| Teclado, sin JavaScript, 1280 px | alta completa, abandonar en los pasos 2 y 3 y retomar desde el inicio, confirmar y cancelar, llave generada y revocada; foco visible y en el orden de la página |
| 320 px (equivale a 400 %), plegables abiertos | 17 direcciones de `/admin` sin desplazamiento horizontal, tras corregir Repositorio |
| Doble clic | "Crear y seguir", cambiar la dirección y "Crear cliente": sin duplicados ni 404 |
| En pantalla | aviso del límite en el paso 3 y en el final, repo sin acceso sin fecha, llave revocada |
| SC-009, 100 proyectos de 33 partes (D1 local, Node) | cargar y pintar el inicio: 232 a 295 ms |

Capturas (1280 y 360 px):
`apps/portal/e2e/.reports/capturas/index.html` (ignorado por git,
se regenera).

### Verificado por el dueño en producción

Después del merge (2026-12-20): GitHub regresa al paso 2 con `state` (T177), y el alta y la invitación funcionan.

### No verificado

- **Lector de pantalla** y **zoom real del navegador** al 400 % (se midió con 320 px de ancho).
- **Errores generales que no son del límite** (conectar, volver a leer, corregir): con prueba de pintado, no vistos en
  pantalla.
- **SC-001** (menos de 3 minutos para quien no conoce el portal): no se midió con una persona.
- **SC-009 en producción:** solo se midió en local.
- **Capturas:** son anteriores al arreglo de ancho de Repositorio, que solo actúa cuando algo desbordaba.
- **Registros de Cloudflare:** si se guardan las líneas de cada acción (paso 5 de abajo).

## Decisiones tomadas durante la implementación

T170 a T181, del plan, ya están en `docs/contexto/decisiones.md`. Durante la implementación:

- Dos nombres de cliente o proyecto son el mismo solo si coinciden completos (sin distinguir acentos, mayúsculas ni
  espacios repetidos). Un proyecto terminado no se retoma.
- El límite de 30 invitaciones por hora es de **ventana fija**, y un correo que falla no cuenta.
- El doble clic al cambiar la dirección solo redirige si el id del proyecto del formulario coincide; si no hay forma de
  saberlo, responde 404.
- Los errores de cliente y de dirección del paso 1 se muestran juntos.
- Los registros de error pasan por `describeError`, sin `params:` ni correos; también el de ingesta.

## Desviaciones del plan o de la especificación técnica

- `onboarding.ts` lee todos los clientes y proyectos en una tanda, en lugar de la consulta con `IN` de 21 direcciones
  (research R3), para comparar nombres completos, y al insertar pone condición para no duplicar por nombre.
- "Actualizar lista" de repos responde 404 si el proyecto no existe.
- Diferencias con las maquetas, aprobadas: `spec.md`, "Ajustes sobre las maquetas aprobadas".
- El plan asignaba la implementación a Antigravity; las fases 1 y 2 las hizo Sonnet 5.5.
- Contrato: `especificacion-tecnica.md` §10 (rutas y administración) y §11 (registro por acción) coinciden con lo hecho;
  en T036 se agregó a §10 el regreso con `?state=`. No cambian `.avances.yml`, el payload de ingesta ni `schemaVersion`.

## Tareas no completadas o justificadas

Nada.

## Deuda técnica y riesgos

- ~~`underway admin` debe exigir `AVANCES_URL` y rechazar direcciones que no sean `https`.~~ **Resuelta** después del
  merge, en la rama `fix-cli-url-admin` (decisión T182).
- El alta lee todos los clientes y proyectos: crece con la instancia. Suficiente para decenas o cientos.
- Sin JavaScript, las pantallas de confirmación no mueven el foco: con teclado se empieza en el encabezado.

## Lo que el siguiente agente necesita saber

- Una ruta o acción nueva de `/admin` va en `src/routes/admin/route-table.ts`: la usan la prueba de frontera y
  `e2e/origen.ts`.
- `/admin` no se hidrata (`csr = false`): todo tiene que funcionar con formularios.
- Una clave `admin_*` de `messages/es.json` sin uso hace fallar una prueba.
- Los scripts de `e2e/` usan `lib/calendar.ts`, no `format.ts` (que importa los mensajes).
- Las pruebas de `e2e/admin.e2e.ts` comparten sesión y estado: se corre el archivo completo, no una con `-g`.
- `playwright` no reutiliza un servidor abierto: cierra antes el del puerto 5174.

## Pasos del dueño, después del merge

Sin migraciones ni valores nuevos que cargar: el merge despliega.

1. Abre `https://avances.astel.mx/admin`. Los proyectos reales salen en el grupo correcto. Si `avances` pide "Falta
   invitar al cliente", agrégate como persona con acceso.
2. Da de alta un proyecto de prueba con `dvlprlat/underway-demo` (desconéctalo antes del proyecto que lo tiene).
3. En el paso 2, "No veo mi repo", da acceso a un repo y mira a dónde regresa GitHub: al paso 2 (esperado) o al inicio,
   donde "Falta conectar el repo" lleva de vuelta. Anótalo aquí.
4. Invita un correo tuyo y vuelve a invitarlo: llegan dos correos; el tercer intento dice a qué hora podrás.
5. En Cloudflare, Workers → `avances` → Observability: revisa si los registros se guardan. Ahí quedan las líneas de cada
   acción.
6. Marca como terminado el proyecto de prueba.
