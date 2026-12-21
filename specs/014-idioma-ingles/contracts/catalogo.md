# Contrato: catálogos de mensajes

Archivos: `apps/portal/messages/es.json` (base) y `apps/portal/messages/en.json`. `project.inlang/settings.json`:
`"baseLocale": "es"`, `"locales": ["es", "en"]`.

## Reglas

1. **Mismas claves.** Ninguna clave existe en un catálogo y falta en el otro. `$schema` no cuenta.
2. **Mismas variables.** En textos simples, el conjunto de `{nombre}` es igual en los dos idiomas. En mensajes con
   `declarations`, las de tipo `input` son las mismas; las `local … : plural` pueden diferir solo si el idioma lo
   necesita.
3. **Plurales completos.** Un mensaje con `match` tiene en inglés las ramas `one` y `other` (las que pide
   `Intl.PluralRules('en-US')`), y en español las que tiene hoy.
4. **Nada copiado sin traducir.** Un texto en inglés idéntico al español falla, salvo que su clave esté en
   `apps/portal/messages/identicos.json` con su razón:

   ```json
   { "page_title": "Solo variables y un separador", "report_parts_bar_label": "Solo variables" }
   ```

   La lista se mantiene corta. Un nombre propio o un comando (`underway push`) son razones válidas; "igual en los dos
   idiomas" no lo es.
5. **Nada vacío ni con letras del español.** En `en.json` ningún valor está vacío ni lleva `á é í ó ú ü ñ ¿ ¡` (ni sus
   mayúsculas), en ningún texto de ninguna rama. Detecta lo que la regla 4 no ve: un texto que solo se parece al
   español ("Correo electrónico.") o una cadena vacía. Una excepción va en `apps/portal/messages/acentuados.json`
   (clave → razón, como `identicos.json`; hoy está vacío). Un nombre propio con acento es una razón válida.
6. **Español intacto.** Este spec no cambia ningún texto existente de `es.json`. Solo agrega las claves nuevas que
   necesita (por ejemplo `task_empty_text` con "Tarea técnica", y los valores del `.avances.yml` de ejemplo). La revisión
   lo comprueba con `git diff main -- apps/portal/messages/es.json`: solo líneas agregadas.
7. **Mensajes nuevos en los dos.** Todo mensaje que se agregue desde ahora nace en `es.json` y `en.json` en el mismo
   commit (lo exige la prueba). `AGENTS.md` y la especificación técnica §10 lo dicen.

## Pruebas

- `apps/portal/messages/catalog.test.ts`: reglas 1 a 5. Cada falla nombra la clave y la regla. Corre en `pnpm test`.
- `apps/portal/src/lib/i18n/sin-espanol.test.ts`: en inglés, los tres correos (código, invitación y avance con hitos y con
  bajada) y las pantallas con prueba de render (inicio, login, reporte y sus pestañas, `/correos`, `/baja`, inicio de
  `/admin`, alta, proyecto) no contienen ningún texto del catálogo español de más de 12 caracteres que difiera de su
  versión en inglés.
- La prueba de claves sin uso de `admin_*` (`components.test.ts`, T033) sigue igual; también mira `en.json`.
