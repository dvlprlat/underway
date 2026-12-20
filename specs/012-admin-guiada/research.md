# Research: Administración guiada

Comprobado el 2026-12-19 en el código de `main` (c37d1c5) y en una D1 local, salvo donde se dice lo contrario.

## R1. Qué necesita atención (T170)

**Decisión**: seis motivos calculados en cada visita con datos existentes, sin migración. Reglas exactas en
[contracts/avisos.md](contracts/avisos.md).

| Dato | Dónde está | Sirve para |
|---|---|---|
| Repo sin acceso | `github_connections.status = 'no_access'` | Motivo 1 |
| Error de lectura | `last_error_code`; se borra al leer bien | Motivo 2 |
| Lectura cortada | `read_started_at` con más de 45 s (T120) | Motivo 2 |
| Llaves vigentes | `ingest_tokens.revoked_at IS NULL` | Motivos 3 y 4 |
| Avance recibido | `projects.config_json` legible | Motivo 4 |
| Personas, si entraron y desde cuándo | `project_members.created_at`, `user.email_verified` | Motivos 5 y 6 |

**Lo que no se puede saber**, y por eso no se promete:

- *Último acceso.* Solo está en `session`, que se borra al cerrar sesión: diría "nunca" a quien entró ayer. Se usa
  `email_verified`, que pasa a verdadero con el primer código y ya es el "ya entró" de 007.
- *Fallas de un repo con llave.* Un envío rechazado no se guarda; el error se ve en GitHub Actions del repo. Repositorio lo
  dice junto a las llaves.
- *Desde cuándo está desconectado.* Desconectar borra la fila. El motivo 3 ordena por la fecha de alta.

**Descartado**: guardar avisos o un "visto" (migración y estado que se desincroniza); avisar por falta de actividad (un
proyecto en pausa no es un problema, y no lo pidió el dueño).

## R2. Inicio y límites de D1 (T171)

**Decisión**: una sola tanda (`db.batch`) de seis consultas con `JOIN` y `GROUP BY`, sin listas de ids. T130 no aplica: no
hay parámetros por proyecto. Una función, `loadProjectFacts`, sirve al inicio y a la página del proyecto, así los dos dicen
lo mismo.

**Medido** (D1 local, 100 proyectos activos, 20 terminados, 33 partes cada uno): 125 a 175 ms; la consulta de partes lee
3 520 filas. `snapshots` no se toca: no tiene índice por proyecto y guarda los envíos completos. "Última actualización" es la
del reporte: lo más reciente entre `config_received_at` y `spec_states.updated_at`.

**Terminados**: el inicio solo los cuenta. `/admin?terminados=1` los lista; es un enlace, no un `<details>`, para no leer
su avance en cada visita.

## R3. Dirección automática (T172)

**Decisión**: `slugFromName` en `packages/core` (principio VI), con las reglas de
[contracts/direccion.md](contracts/direccion.md). Si está ocupada: con el cliente (`sitio-web-cafe-tres-rios`), luego `-2` a
`-20`. Si no queda nada utilizable, se pide; no se inventa `proyecto-7`, porque va en el enlace del cliente.

Se consultan los 21 candidatos con un `IN` (menos de 100 parámetros). No se usa `LIKE`.

**Cliente**: su identificador también sale del nombre, con `cliente` como respaldo, porque nadie lo ve. Se sigue usando en
`--cliente` del CLI y se muestra en Clientes.

## R4. Alta sin mitades ni duplicados (T173)

**Decisión**: cliente y proyecto en un solo `db.batch` con `INSERT` simples, sin `ON CONFLICT`. **Comprobado**: si el proyecto
choca (`UNIQUE constraint failed: projects.slug`), el cliente tampoco queda. Con `ON CONFLICT DO NOTHING`, como en 005, sí
quedaría, por eso es un servicio nuevo; los de 005, que usa `/api/admin`, no cambian.

- Choque por carrera: se recalcula y se reintenta, hasta 3 veces.
- **Doble clic en "Crear y seguir"** (sin JavaScript llegan dos envíos): si ese cliente ya tiene un proyecto con el mismo
  nombre y sin estrenar, se continúa con él en vez de crear `tienda-en-linea-2`. Si ya está en uso, error con enlace.
- Cliente nuevo con el nombre de uno existente (sin contar acentos ni mayúsculas): error que pide elegirlo.

## R5. Corregir la dirección (T174, ajusta T63)

**Decisión**: un `UPDATE` con la condición "sin estrenar" dentro del `WHERE` (`config_json IS NULL` y `NOT EXISTS` en
`project_members`, `github_connections`, `ingest_tokens` y `snapshots`). **Comprobado**: cambia cuando nada la usa y no toca
nada en cuanto hay una llave. Comprobar y escribir en la misma sentencia evita la carrera con una conexión simultánea.

`/api/admin` y el CLI siguen sin poder cambiarla.

## R6. Volver a invitar (T175)

**Hoy no existe.** Invitar a quien ya tiene acceso responde "ya era miembro; no se envió otro aviso". La salida actual es
quitar a la persona e invitarla otra vez, y **no tiene ningún límite de envío**: solo el código de acceso lo tiene (T30).

**Decisión**: `resendInvite`, con `consumeRateLimit` sobre la tabla `rate_limit`, sin migración:

| Límite | Clave (ids internos, sin correo) | Regla |
|---|---|---|
| Reenvío por persona y proyecto | `avances:invite:<projectId>:<userId>` | 1 por hora |
| Correos de invitación por administrador | `avances:invite-admin:<adminId>` | 30 por hora, altas y reenvíos |

El segundo también cubre el rodeo de quitar e invitar, así que queda mejor que hoy. Las ventanas son de una hora porque la
poda actual borra las filas `avances:*` con más de una hora. Si el correo falla, se libera el límite de esa persona para poder
reintentar. El abuso exige una sesión de administrador, y el correo solo puede ir a quien ya tiene acceso al proyecto.

`/api/admin` no cambia: su llave maestra no pasa por estos límites.

## R7. Direcciones y acciones (T176)

**Decisión**: rutas de [contracts/rutas.md](contracts/rutas.md). `/admin` y `/admin/proyectos/{slug}` conservan su dirección.

- El alta vive en `/admin/nuevo`, no en `/admin/proyectos/nuevo`: chocaría con un proyecto cuya dirección fuera `nuevo`.
- Una misma acción en dos páginas (invitar, conectar) es una sola función en `lib/server/admin/actions/`.
- Los formularios responden sin redirigir, como hoy, para mostrar el resultado. Redirigen solo crear, conectar con lectura
  correcta dentro del alta y cambiar la dirección.
- Quien tenga abierta la página vieja durante el despliegue y envíe un formulario que se movió recibe un error sin que nada
  cambie. Dura lo que esa pestaña.

## R8. Regreso desde GitHub (T177)

La App regresa a `/admin` al instalarse (Setup URL, `docs/guias/github-app.md`), no al paso 2. GitHub documenta un parámetro
`state` en el enlace de instalación "para conservar el estado" y devolver a la persona a él
([Sharing your GitHub App](https://docs.github.com/en/apps/sharing-github-apps/sharing-your-github-app)), pero **no dice que
llegue a la Setup URL** ([About the setup URL](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url)).

**Decisión**: el enlace lleva `?state=<dirección>`. Si `/admin` lo recibe y es un proyecto existente, va a su paso 2. Si no
llega, el inicio muestra "Falta conectar el repo": un clic. Solo elige una página propia; `installation_id` se ignora, porque
GitHub avisa que se puede falsificar. Se comprueba en producción (quickstart §6).

## R9. Sin JavaScript (T178)

`csr = false` se conserva. "Uno que ya tengo / Uno nuevo" muestra su campo con CSS `:has()`, dentro de `@supports`; sin
soporte se ven los dos. Esos campos no llevan `required`: uno oculto bloquearía el envío sin decir por qué; valida el
servidor. Plegables con `<details>`. Tras un error, el título de la página empieza con "Error:", para que un lector de
pantalla lo diga al cargar.

## R10. Registro de acciones (T179)

**No hay bitácora de auditoría**: 007 la dejó fuera. Hoy quedan `connected_by`, `connected_at`, `created_at`, `revoked_at` y
`closed_at`, más los errores en los registros del Worker.

**Decisión**: todo eso se conserva, y `adminAction` escribe una línea por acción que cambia algo: acción, id interno del
administrador, dirección del proyecto y resultado. Sin correos, llaves ni campos. `wrangler.jsonc` no activa la conservación
de registros (`observability`); el dueño confirma en el panel si se guardan (quickstart §6). Una bitácora consultable pide una
tabla: no entra aquí.

## R11. Textos de ayuda de 008 (T180)

De los 37 mensajes de ayuda, quedan los que dicen qué copiar o dónde. Detalle en [contracts/textos.md](contracts/textos.md). `HowItWorks` y
`RepoGuide` desaparecen.

## R12. Tamaño, agente y nivel (T181)

**No se parte.** El inicio enlaza a las pestañas, el alta usa sus mismas acciones y las funciones de la página vieja tienen que
caer en algún lado: publicar la mitad dejaría funciones en dos sitios o en ninguno. Sin migración, sin tocar core más que una
función, es menor que 011. Se divide en tres tramos con dos pausas.

**Nivel**: Medio-alto. **Propuesta**: Antigravity, razonamiento alto (W4): hizo 42 de 45 tareas de 011 sobre esta misma base
visual y no gasta cuota de Claude. **Antes de lanzar se comprueba su cuota**; si no alcanza para un tramo completo, implementa
Claude Code con Sonnet 5.5 · `high`. Los relevos se hacen en las pausas, no a media fase. Revisión independiente: Opus 5.5 ·
`high` solo del tramo 1 (permisos, llaves, límites); Sonnet 5.5 · `high` para el resto (W3).
