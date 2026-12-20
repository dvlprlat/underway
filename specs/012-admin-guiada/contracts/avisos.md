# Contrato: avisos

Solo proyectos activos. "Fuente" es un repo conectado o al menos una llave vigente. Orden fijo; un proyecto puede tener varios.

| # | `kind` | Condición exacta | `since` |
|---|---|---|---|
| 1 | `no_access` | `connection.status = 'no_access'` | `last_error_at`, o `connected_at` |
| 2 | `read_failed` | `connection.status = 'active'` y (`last_error_code` no nulo, o `read_started_at` de hace más de 45 s) | fecha del error, o `read_started_at` |
| 3 | `no_source` | sin conexión y sin llaves vigentes | `projects.created_at` |
| 4 | `no_progress` | con fuente, sin config legible y sin 1 ni 2 | la primera entre `connected_at` y la creación de la llave vigente más antigua |
| 5 | `no_people` | `people.total = 0` | `projects.created_at` |
| 6 | `not_entered` | `people.clients > 0`, `people.entered = 0` y `calendarDaysSince(calendarDay(firstInvitedAt), now) >= 3` (México) | `firstInvitedAt` |

## Textos y botón

| `kind` | Etiqueta en el inicio y título | Detalle en Resumen | Botón | Lleva a |
|---|---|---|---|---|
| `no_access` | El portal ya no puede leer el repo | Tu cliente sigue viendo el avance anterior. | Ver cómo resolverlo | Repositorio |
| `read_failed` | La última lectura del repo falló | Tu cliente sigue viendo el avance anterior. | Ver el error | Repositorio |
| `no_source` | Falta conectar el repo | Sin él no llega el avance. Con avance ya recibido: "Ya no llega avance nuevo." | Conectar el repo | Repositorio |
| `no_progress` | El repo aún no envía avance | Revisa que tenga su archivo `.avances.yml`. | Ver qué falta | Repositorio |
| `no_people` | Falta invitar al cliente | Nadie tiene acceso todavía. | Invitar | Personas |
| `not_entered` | El cliente aún no ha entrado | Con una persona: "Su invitación es de hace N días." Con varias: "La primera invitación es de hace N días." | Con una: **Volver a invitar** (formulario ahí mismo). Con varias: Ver personas | Personas |

En el inicio, la etiqueta es el enlace. Con más avisos: "y 1 aviso más", "y N avisos más".

## Orden

"Necesitan tu atención": por `#` del aviso más importante, luego `since` más antigua, luego nombre. "Al corriente": por
`lastUpdatedAt` más reciente, sin fecha al final, luego nombre. Terminados: por `closed_at` más reciente.

## Cuándo, en palabras

"Hoy, 16:20", "Ayer, 18:40", "Hace N días" (2 a 6), fecha corta después, "Nunca" sin avance. Días de calendario en hora del
centro de México.

## Casos obligatorios de prueba

Cada motivo solo; los seis límites: 45 s justos, 2 y 3 días, medianoche de México, sin `last_error_at`; pares 1+6, 2+6, 3+5,
4+5; terminado con todo mal; solo administradores con acceso; dos clientes y uno entró; llave revocada como única fuente;
repo y llave a la vez; config ilegible; inicio y Resumen dan los mismos avisos para el mismo proyecto.
