# Data model: Portal en inglés por instancia

Sin tablas, columnas ni migraciones. Nada de este spec se guarda en D1.

## Idioma de la instancia

| Campo | Tipo | Origen | Regla |
|---|---|---|---|
| `PORTAL_LANG` | texto opcional | `env` del Worker | Ver [contracts/idioma.md](contracts/idioma.md) |
| idioma resuelto | `'es' \| 'en'` | `resolvePortalLocale` | Sin valor o inválido → `'es'` |

Se lee en cada petición del `env` de `cloudflare:workers` (barato; sin caché propia, para que un cambio de valor se vea en
el siguiente despliegue sin reiniciar nada a mano).

## Catálogo de mensajes

| Archivo | Papel |
|---|---|
| `apps/portal/messages/es.json` | Base. Sin cambios en lo existente; solo claves nuevas |
| `apps/portal/messages/en.json` | Nuevo. Mismas claves, inglés de EE. UU. |
| `apps/portal/messages/identicos.json` | Nuevo. Claves cuyo texto puede ser igual en los dos idiomas, con su razón |

Reglas en [contracts/catalogo.md](contracts/catalogo.md).

## Perfil regional

| Idioma | `Intl` | Hora | Zona |
|---|---|---|---|
| `es` | `es-MX` | 24 h | `America/Mexico_City` |
| `en` | `en-US` | 12 h | `America/Mexico_City` |

Detalle en [contracts/formatos.md](contracts/formatos.md).

## Textos guardados que se traducen al mostrarse

| Dónde | Valor guardado | Se muestra |
|---|---|---|
| Texto de una tarea (`spec_states.items_json`) | `Tarea técnica` (`EMPTY_TASK_TEXT` de core) | `m.task_empty_text()` del idioma de la instancia |

## Preparado para el idioma por persona (no se implementa)

Cuando exista, bastará con una columna opcional de idioma en la persona (`user`) y con cambiar dos funciones de
`#lib/i18n/locale.ts`: la estrategia `custom-instance` del servidor y `localeForRecipient`. Pantallas, correos, formatos y
catálogos no cambian.
