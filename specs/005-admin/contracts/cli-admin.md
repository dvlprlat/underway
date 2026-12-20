# Contrato · `avances admin ...`

Extiende `specs/003-ingesta/contracts/cli.md` (que sigue valiendo para `--version`, `validar` y `push`).
Versión del CLI: **0.2.0** (research R9). Código en `packages/cli/src/admin/`; el bundle
`templates/avances.mjs` los incluye (FR-019).

## Entorno

| Variable | Uso |
|---|---|
| `AVANCES_ADMIN_TOKEN` | Obligatoria para todo `admin`. Vacía o ausente → código 1 con "Falta AVANCES_ADMIN_TOKEN", sin red. Nunca se acepta como opción ni se imprime |
| `AVANCES_URL` | Opcional; por defecto `https://avances.astel.mx` (el mismo `DEFAULT_URL` de `push`) |

## Comandos

| Comando | Petición |
|---|---|
| `admin usuario admin --email <correo> [--quitar]` | `PUT` / `DELETE /admins/:email` |
| `admin cliente crear --slug <slug> --nombre <nombre>` | `POST /clients` |
| `admin cliente renombrar --cliente <slug> --nombre <nombre>` | `PATCH /clients/:slug` |
| `admin proyecto crear --cliente <slug> --slug <slug> --nombre <nombre>` | `POST /projects` |
| `admin proyecto renombrar --proyecto <slug> --nombre <nombre>` | `PATCH /projects/:slug` `{ name }` |
| `admin proyecto estado --proyecto <slug> --estado activo\|terminado` | `PATCH /projects/:slug` `{ status }` |
| `admin proyecto listar` | `GET /clients` |
| `admin invitar --proyecto <slug> --email <correo>` | `POST /projects/:slug/members` |
| `admin quitar --proyecto <slug> --email <correo>` | `DELETE /projects/:slug/members/:email` |
| `admin miembros --proyecto <slug>` | `GET /projects/:slug/members` |
| `admin token crear --proyecto <slug>` | `POST /projects/:slug/tokens` |
| `admin token listar --proyecto <slug>` | `GET /projects/:slug/tokens` |
| `admin token revocar --id <id>` | `DELETE /tokens/:id` |
| `admin spec reiniciar --proyecto <slug> --spec <id>` | `POST /projects/:slug/specs/:id/reset` |

- Opciones con `node:util.parseArgs`, `strict: true`. Falta una opción, sobra una o el subcomando no
  existe → código 1, mensaje y la ayuda de `admin` (`ADMIN_USAGE`) por stderr, sin red.
- Antes de llamar, las opciones se validan con los esquemas de core (slug, nombre, correo, estado):
  un valor inválido es error de uso con el mensaje del esquema, sin red.
- Segmentos de ruta con `encodeURIComponent` (correo con `+`, id de spec).

## Peticiones (research R2, R9)

- Un solo intento, timeout de 30 s, sin reintentos.
- Cabeceras: `authorization: Bearer <AVANCES_ADMIN_TOKEN>`, `accept: application/json` y, en todo
  método que no sea `GET`, `content-type: application/json` con cuerpo JSON (`{}` si no hay datos).

## Salida y códigos

- Éxito (incluido "ya estaba": miembro existente, admin existente, token ya revocado, mismo estado o
  nombre) → código 0, resumen en español por stdout.
- Error del portal → código 1, por stderr: `Error (<código>): <message del portal>` y, si hay
  `detail`, una línea por `{ path, message }`.
- `404 not_found` → además: "Revisa AVANCES_ADMIN_TOKEN y AVANCES_URL (<url usada>)".
- Red caída o sin respuesta en 30 s → código 1, "No se pudo contactar al portal en <url>: <causa>".
  Para `token crear`: "Si el token se creó, aparece en `admin token listar`; revócalo si nadie lo
  guardó".
- Respuesta que no es JSON o sin la forma esperada → código 1, "Respuesta inesperada del portal (HTTP
  N)".
- La llave nunca aparece en stdout ni stderr.

### Resúmenes (texto orientativo; las pruebas comprueban los datos, no la redacción exacta)

- `usuario admin`: "Listo: <correo> es administrador (cuenta creada)." / "... ya era administrador." /
  con `--quitar`: "Listo: <correo> ya no es administrador." / "... no era administrador.". Al dar el
  permiso agrega: "Para entrar: abre <url>/login y pide tu código."
- `cliente crear`: "Cliente creado: <slug> · <nombre>".
- `proyecto crear`: "Proyecto creado: <slug> · <nombre> (cliente <slug>, activo)" + "Siguiente:
  `admin invitar` y `admin token crear`".
- `renombrar`: "Nombre cambiado: «<anterior>» → «<nuevo>»" o "Sin cambios: ya se llamaba así".
- `proyecto estado`: "Proyecto <slug>: terminado (cierre <fecha>)" / "activo" / "Sin cambios: ya
  estaba <estado>".
- `proyecto listar`: un bloque por cliente (`<slug> · <nombre>`) con una línea por proyecto (`  <slug>
  · <nombre> · activo|terminado <fecha> · N miembros`); sin datos: "No hay clientes todavía".
- `invitar`: "Cuenta creada" (si aplica), "Ahora es miembro de <proyecto>" o "Ya era miembro; no se
  reenvió el aviso", y "Aviso enviado" o **advertencia** "El aviso no se pudo enviar: avísale por otro
  medio que ya puede entrar en <url>/login".
- `quitar`: "Listo: <correo> ya no es miembro de <proyecto>".
- `miembros`: una línea por persona: `<correo> · desde <fecha> · admin · ya entró|no ha entrado`;
  sin miembros: "El proyecto no tiene miembros".
- `token crear`: el token completo en su propia línea, después: "Id: <id> · prefijo <prefijo>",
  "Guárdalo ahora como secreto AVANCES_TOKEN del repo del proyecto: no se vuelve a mostrar.", "El
  primer envío debe ser completo: corre el workflow a mano con 'all' (avances push --all)." y, si
  `otherActive > 0`: "Este proyecto tiene N token(s) vigente(s) más: revoca el anterior cuando el nuevo
  ya esté en el repo (admin token listar)".
- `token listar`: una línea por token: `<id> · <prefijo>… · creado <fecha> · último uso <fecha|nunca>
  · vigente|revocado <fecha>`.
- `token revocar`: "Token revocado" o "Ya estaba revocado desde <fecha>".
- `spec reiniciar`: "Avance de <spec> borrado; el portal lo mostrará como Por iniciar hasta el
  siguiente envío".

Fechas en la salida: `YYYY-MM-DD HH:mm` en hora del centro de México (`America/Mexico_City`, con
`Intl.DateTimeFormat`), igual criterio que 004 (T52).
