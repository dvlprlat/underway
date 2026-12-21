# Contrato · Rutas y pantallas

Todas responden con las cabeceras de siempre (`X-Robots-Tag: noindex`, `Referrer-Policy: same-origin`, `nosniff`) y
`Cache-Control: private, no-store`. Sin JavaScript (`csr = false`), accesibles y desde 360 px. Textos en Paraglide.

## Rutas nuevas

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /baja/[token]` | Sin sesión | Página de baja: nombre del proyecto y dos botones (FR-014). Token inválido, persona que ya no es del proyecto o proyecto inexistente: `404` con el mismo cuerpo genérico. Maquetas `baja.html`, `baja-invalida.html` |
| `POST /baja/[token]?/proyecto` | Sin sesión | Inserta la baja de ese proyecto (si ya estaba, igual). Muestra `baja-lista.html` |
| `POST /baja/[token]?/todos` | Sin sesión | Inserta la baja de todo. Muestra `baja-lista.html` con el texto de todos |
| `POST /baja/[token]/un-clic` | Programa de correo | `+server.ts`. Formulario (`multipart/form-data` o `application/x-www-form-urlencoded`, RFC 8058 §3.1) con el único campo `List-Unsubscribe=One-Click`: baja de ese proyecto y `200` vacío. Otro cuerpo: `400`. Token inválido: `404`. `GET`: `405` con `Allow: POST`. El envoltorio le pone el `Origin` del portal (R8) |
| `GET /correos` | Sesión | Proyectos de la persona y si recibe sus correos (FR-017). Sin sesión: `/login?redirectTo=/correos`. Maquetas `correos.html`, `correos-todos.html` |
| `POST /correos?/dejar` · `?/volver` | Sesión | `proyecto` (slug) en el cuerpo. Solo proyectos donde es miembro y tienen correos encendidos; otro slug o proyecto apagado responde `404`. `volver` con baja de todo: quita la baja de todo y deja bajas de los demás proyectos actuales (R9) |
| `POST /correos?/volver-todos` | Sesión | Quita la baja de todo; las bajas por proyecto se quedan |
| `POST /_tareas/correos` | Envoltorio del Worker | Alineada con las rutas de token (como `/api/github/webhook`): sin `x-avances-tarea` válida, con otro método o sin JSON responde `404` en JSON (`{ error: "not_found", message: "No encontrado." }`) con `Cache-Control: private, no-store` y las cabeceras de seguridad. Con clave válida: corre `runProgressEmails` y responde `200 { decided, sent, failed, skipped }` |

El hook trata `/baja/*` y `/_tareas/correos` como rutas sin sesión obligatoria: `/_tareas/correos` como las de token (no crea
Better Auth ni lee sesión) y `/baja/*` sin exigir sesión (si la hay, no se usa). Ninguna de las dos aparece en `robots.txt`
ni en enlaces del portal salvo los del correo.

### Página de baja

- Título: `¿Dejar de recibir los correos de avance de {proyecto}?`
- Texto: `Seguirás pudiendo entrar a {portal} y ver el avance cuando quieras.`
- Botón principal: `Dejar de recibirlos`. Secundario: `Dejar de recibirlos de todos mis proyectos`.
- Hecho (proyecto): `Listo. Ya no recibirás correos de avance de {proyecto}.` · (todos): `Listo. Ya no recibirás correos de
  avance de ningún proyecto, tampoco de los nuevos.` Y: `Si cambias de opinión, entra al portal y elige «Correos».` con
  enlace a `/correos`.
- Genérica: `Este enlace ya no sirve.` `Para elegir qué correos recibes, entra al portal.` con botón a `/login`.
- La marca va arriba (logo), sin menú. No muestra el correo de la persona.

### `/correos`

- Título: `Correos de avance`. Texto: `Te escribimos a lo más una vez al día, a las 8:00, cuando un proyecto tuyo termina
  algo, cambia una fecha o su avance baja. Darte de baja no te quita el acceso.`
- Con baja de todo, arriba: `No recibes correos de avance de ningún proyecto.` y botón `Volver a recibirlos`.
- Por proyecto (nombre y cliente), uno de:
  - `Los recibes` · botón `Dejar de recibirlos`
  - `No los recibes desde el {fecha}` · botón `Volver a recibirlos`
  - `Este proyecto no manda correos de avance` · sin botón
- Tras cambiar algo: aviso `role="status"` con lo que cambió.
- Cabecera del portal: enlace `Correos` para toda persona con sesión, junto a los de siempre (admins incluidos).

## Cambios en `/admin` (spec 012)

Todas con `requireAdmin` en cada `load` y acción, el `404` de siempre para quien no es admin, y una línea en los registros
con acción, id del admin, proyecto y resultado (T179). Las rutas y acciones nuevas se agregan a `route-table.ts`.

| Lugar | Cambio | Maqueta |
|---|---|---|
| `/admin/proyectos/[slug]/ajustes` | Sección **Correos de avance**, entre "Cliente" y "Terminar el proyecto". Encendidos: `Encendidos. Las personas con acceso reciben un correo a las 8:00 los días con novedades.` y botón `Apagar los correos`. Apagados: `Apagados. Nadie recibe correos de avance de este proyecto.`, `Al encenderlos, el primer correo cuenta solo lo que pase desde hoy.` y botón `Encender los correos`. Acciones `?/correos-encender` y `?/correos-apagar`, sin confirmación | `admin-ajustes.html` |
| `/admin/proyectos/[slug]/personas` | Cada persona, segunda línea: `Recibe los correos de avance` · `Se dio de baja de los correos el {fecha}` · `No recibe correos de avance de ningún proyecto` · (correos apagados) nada. Encima de la lista: `Último correo de avance: {fecha}, a {n} personas.` o `Todavía no sale ningún correo de avance.` (solo si están encendidos). Si una entrega quedó `failed` en los últimos 7 días: aviso `No se pudo enviar el correo de avance del {fecha} a {correo}.` Quien administra no puede reactivar a nadie (FR-017) | `admin-personas.html` |
| `/admin/nuevo/[slug]?paso=3` | Casilla `Mandar correos de avance`, marcada, dentro del formulario de invitación, con ayuda `Un correo al día como máximo, solo con novedades. Cada persona puede darse de baja.` Al enviar, fija el valor. El alta (paso 1) crea el proyecto con los correos encendidos y línea base vacía; "Hacerlo después" no cambia nada | `admin-nuevo-3.html` |
| `/admin/nuevo/[slug]` (listo) | Una línea más en el resumen: `Correos de avance: encendidos` o `apagados` | — |

`/api/admin`, el CLI y `POST /api/admin/projects` no cambian: un proyecto creado por ahí no tiene fila y queda apagado
(FR-008). No hay forma de encenderlos por la API en este spec.

## Pruebas obligatorias

- La prueba que descubre rutas y acciones de `/admin` incluye las nuevas, con su `404` para viewer y sin sesión.
- `/correos`: un viewer no puede cambiar un proyecto donde no es miembro (mismo `404`); un admin tampoco, si no está invitado.
- `/baja/[token]`: token de otra persona alterado en un carácter, de un proyecto donde ya no es miembro, y mal formado dan
  el mismo `404` con el mismo cuerpo; `GET` no cambia nada (SC-004); el `POST` del formulario desde otro origen sigue
  rechazado por CSRF.
- `/baja/[token]/un-clic`: con el envoltorio, el `POST` sin `Origin` da de baja; sin el envoltorio (SvelteKit solo) daría
  `403` (se prueba que el envoltorio reescribe solo esa ruta: un `POST` de formulario a `/login` sin `Origin` sigue en
  `403`).
- `/_tareas/correos`: sin clave, clave de otro secreto, `GET` (incluso con `Accept: text/html`) y cuerpo de formulario dan el mismo `404` en JSON con `Cache-Control: private, no-store` y las cabeceras de seguridad (comprobado sobre la respuesta HTTP real).
- Lighthouse 100 de accesibilidad en `/baja/[token]`, `/correos` y Ajustes; sin desborde a 360 px.
