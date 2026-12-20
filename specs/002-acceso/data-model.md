# Modelo de datos · 002-acceso

002 **no crea tablas ni migraciones**: todo existe desde 001 (§6 de la especificación técnica). Aquí
se documenta cómo usa 002 cada tabla y qué reglas de validación aplica.

## Tablas que 002 lee y escribe

| Tabla | Quién escribe | Uso en 002 |
|---|---|---|
| `user` | `inviteMember` (Drizzle); Better Auth al entrar (`email_verified`, `updated_at`) | Personas que pueden pedir código. `is_admin` decide `requireAdmin` y la vista de `/` |
| `session` | Better Auth | Sesión de 30 días, renovada como máximo una vez al día. `ip_address` desde `cf-connecting-ip` |
| `verification` | Better Auth | Un código pendiente por correo (`identifier = sign-in-otp-<correo>`), guardado como hash, `value = <hash>:<intentos>`, `expires_at` a 10 minutos |
| `rate_limit` | Limitador del portal (R1) | Contadores con claves `avances:...` (abajo) |
| `account` | Nadie en 002 | Sin contraseñas ni proveedores externos |
| `project_members` | `inviteMember` | Qué proyectos ve cada persona. `created_at` es `NOT NULL` sin valor por defecto: lo fija el código |
| `projects`, `clients` | Nadie en 002 (005) | Lectura para `requireProjectMember`, `/` y el aviso de invitación |

## Reglas de validación

- **Correo** (FR-006, acuerdo A3): `normalizeEmail` (`trim()` + `toLowerCase()`) y luego
  `emailSchema` (zod, `z.email()`, máximo 254 caracteres), los dos de `packages/core/src/email.ts`.
  Se aplica igual en `/login` y en `inviteMember`; el portal no tiene su propia validación de correo.
- **Código** (FR-006): se quitan todos los caracteres que no son dígitos; si no quedan exactamente 6,
  se responde con el mensaje único de código no válido (R3) sin llamar a la librería ni consumir
  intento.
- **`redirectTo`** (FR-015): ruta relativa que empieza con `/`, no con `//` ni `/\`, sin esquema, sin
  caracteres de control (tabulador, salto de línea: el navegador los quita y `/\t/evil.com` se vuelve
  `//evil.com`) y sin `\` ni en crudo ni codificada (`%5C`); si no, `/`. Si el destino es `/login` o
  `/logout`, también `/`.
- **`slug` de proyecto** en `/p/[slug]`: si no cumple `^[a-z0-9]+(-[a-z0-9]+)*$` (§2), 404 directo.

## Fila de `user` creada por `inviteMember`

| Columna | Valor |
|---|---|
| `id` | `newId()` de `@avances/core` (UUID v7) |
| `name` | `''` (la librería lo exige no nulo; el portal no pide nombre) |
| `email` | normalizado |
| `email_verified` | `false` (pasa a `true` la primera vez que entra, R4) |
| `is_admin` | `false` |
| `created_at`, `updated_at` | por defecto de la tabla |

El `INSERT` lleva `ON CONFLICT(email) DO NOTHING RETURNING id`: devuelve fila solo si creó al usuario
(`userCreated`). El `id` de un usuario que ya existía sale de un `SELECT` por correo en el mismo
`db.batch()`.

## Fila de `project_members` creada por `inviteMember`

| Columna | Valor |
|---|---|
| `project_id` | `id` del proyecto encontrado por `slug` |
| `user_id` | `id` del usuario, por correo (`INSERT ... SELECT`) |
| `created_at` | `Date.now()` fijado por el código (la columna no tiene valor por defecto) |

`ON CONFLICT DO NOTHING RETURNING`: devuelve fila solo si la membresía es nueva (`membershipCreated`).

## Claves de `rate_limit` del portal

| Clave | Ventana | Máximo | Cuenta |
|---|---|---|---|
| `avances:ip:<ip>\|send-otp` | 60 s | 3 | Cada solicitud de código desde esa IP (IPv6 por su prefijo /64; sin IP, `unknown`) |
| `avances:email:<hmac>\|send-otp` | 3600 s | 3 | Cada solicitud de código para ese correo, invitado o no (T30) |
| `avances:ip:<ip>\|verify-otp` | 60 s | 5 | Cada intento de verificación desde esa IP |

`<hmac>` es HMAC-SHA256 del correo normalizado con `BETTER_AUTH_SECRET` como llave, en hex (decisión
T37). Un SHA-256 simple se revierte probando una lista de correos conocidos; con HMAC hace falta el
secreto. Si el secreto cambia, los contadores por correo empiezan de cero (aceptado).

Algoritmo (el de Better Auth, R1):

1. Si no hay fila, se inserta con `id = newId()`, `count = 1` y `last_request = now`. Si el `INSERT`
   choca con la clave única (otra petición creó la fila al mismo tiempo), se atrapa el error, se
   relee la fila y se sigue por el paso 2, igual que hace Better Auth.
2. Si la ventana pasó (`last_request <= now - ventana`), se reinicia a `count = 1`,
   `last_request = now`.
3. Si no, `UPDATE ... SET count = count + 1, last_request = now WHERE key = ? AND count < max AND
   last_request > now - ventana`; si no actualizó ninguna fila, se rechaza.

Las filas `avances:*` vencidas (más de una hora) se borran en segundo plano.

**La ventana cuenta desde la última solicitud permitida**: `last_request` solo cambia cuando la
solicitud se permite. Con la regla de 3600 s, solicitudes a los 0, 20 y 40 minutos bloquean hasta el
minuto 100, no hasta el 60. T011 prueba esta semántica.

**Riesgo aceptado: bloqueo de un correo por terceros** (efecto de T30). Cualquiera que conozca un
correo puede gastar sus 3 códigos por hora, y pidiendo 3 cada hora lo mantiene bloqueado. Se acepta:
no da acceso a nada, la sesión vigente (30 días) de esa persona no se afecta, el límite por IP frena a
quien lo intente desde una sola red y el dueño puede borrar la fila del contador si hace falta. Queda
anotado en la decisión T30 y en el handoff.

Orden en la solicitud de código: primero IP, luego correo; si la IP ya está rechazada no se consume el
contador del correo.

## Estados de un código (los maneja Better Auth)

```
(sin código) --pedir--> vigente(0 intentos) --fallo--> vigente(1) --fallo--> vigente(2) --fallo--> agotado(3)
vigente(n) --correcto--> consumido (se borra y se crea la sesión)
vigente(n) --10 minutos--> vencido
cualquiera --pedir otro--> vigente(0) con código nuevo (el anterior se borra)
```

Para la persona, incorrecto, vencido, consumido y agotado se muestran con el mismo mensaje (R3).

## Resultado de `inviteMember`

```ts
type InviteResult = {
  userId: string;
  userCreated: boolean;       // la persona no existía
  membershipCreated: boolean; // la membresía es nueva
  notified: boolean;          // se envió el aviso (false si la membresía ya existía o si el envío falló)
};
```

Errores: `InviteError` con `code: 'project_not_found' | 'invalid_email'`; en ambos casos no se escribe
nada.

## Diferencias de tiempo (mitigadas)

- Al pedir código: para un correo no invitado la librería escribe y borra el código; para uno
  invitado, lo escribe y envía (R2). Mitigación: después de aplicar los dos límites, la llamada a
  `sendVerificationOTP` va en segundo plano con `waitUntil` y la respuesta no la espera.
- Al verificar: un invitado con código erróneo cuesta una escritura más (la librería suma el intento)
  que un no invitado, que no tiene código guardado (R3). Mitigación: toda verificación fallida tarda
  al menos 300 ms desde que empieza (`VERIFY_FAILURE_MIN_MS` en `auth/login.ts`); una correcta no
  espera.
