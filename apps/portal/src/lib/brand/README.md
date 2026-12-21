# Marca e identidad visual

Underway funciona sin configuración extra: se presenta como **Underway** con un ícono neutro (`icon.svg`). Para poner la marca de tu estudio o empresa sin tocar el código, usa las cuatro variables opcionales del Worker.

## 1. Nombre, logo e ícono (sin tocar código)

Se cargan una sola vez como secretos de Cloudflare Workers (o en `apps/portal/.dev.vars` en local). No son datos confidenciales: se guardan como secretos para que sobrevivan a cada publicación desde GitHub sin versionar la marca en el repo.

| Variable | Regla | Sin configurar |
|---|---|---|
| `BRAND_NAME` | Texto de una sola línea, hasta 60 caracteres | `Underway` |
| `BRAND_LOGO_SVG` | Documento SVG que empieza con `<svg`, hasta **5 KB** (5 120 bytes UTF-8) | Sin logo: muestra el ícono y `BRAND_NAME` en texto |
| `BRAND_ICON_SVG` | Documento SVG que empieza con `<svg`, hasta **5 KB** (5 120 bytes UTF-8) | `icon.svg` neutro de Underway |
| `BRAND_EMAIL_LOGO_PNG` | PNG en base64 (una línea), hasta **3 KiB** ya decodificado | Los correos llevan solo el nombre en texto |

Un valor fuera de regla (vacío, varias líneas, encabezado `<?xml ...?>`, o mayor de 5 KB) se ignora con un aviso en consola y el portal vuelve al valor por defecto.

### Cargar en Cloudflare (desde `apps/portal/`)

```sh
printf 'Mi Estudio' | pnpm exec wrangler secret put BRAND_NAME
pnpm exec wrangler secret put BRAND_LOGO_SVG < /ruta/a/logo.svg
pnpm exec wrangler secret put BRAND_ICON_SVG < /ruta/a/icono.svg
```

El PNG de los correos sale de tu SVG (Gmail y Outlook no muestran SVG):

```sh
inkscape logo.svg -w 420 -o logo.png
convert logo.png -colors 16 PNG8:logo.png        # menos de 3 072 bytes
base64 -w0 logo.png | pnpm exec wrangler secret put BRAND_EMAIL_LOGO_PNG
```

En local puedes poner las mismas variables en `apps/portal/.dev.vars` (en una sola línea para los SVG) y reiniciar `pnpm dev`.

### Cómo se sirven

- `/marca/logo.svg` y `/marca/icono.svg` responden `image/svg+xml`, `Cache-Control: public, max-age=3600` y `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`.
- Son públicas y no envían cookies, por lo que pueden almacenarse en caché. Si `BRAND_LOGO_SVG` no está configurado, `/marca/logo.svg` responde `404`.
- `/marca/logo-correo.png` responde `image/png` con `ETag`; si la URL lleva la versión vigente (`?v=…`, la que ponen los correos) la caché es de un año, y si no, de una hora. Responde `404` si `BRAND_EMAIL_LOGO_PNG` no está configurado o no es válido.
- Los correos usan `BRAND_NAME` en texto plano y HTML. Con `BRAND_EMAIL_LOGO_PNG`, el HTML lleva el logo arriba (140 px de ancho, con el nombre como texto alternativo); sin él, no llevan imágenes. El texto plano nunca cambia.

## 2. Colores

La paleta vive en dos archivos que una prueba (`colors.test.ts`) obliga a mantener iguales:

- [`brand.css`](brand.css): variables `@theme` de Tailwind usadas por todas las pantallas.
- [`colors.ts`](colors.ts): las mismas constantes en hex para correos HTML y gráficas SVG.

| Token | Valor | Uso |
|---|---|---|
| `ground` | `#F3F1F5` | Barra superior y fondo exterior de correos |
| `paper` | `#FFFEFB` | Fondo de página y tarjeta de correo |
| `ink` | `#121015` | Texto principal y bordes fuertes |
| `ink-2` | `#3C3746` | Bordes de campos de formulario |
| `muted` | `#5E5868` | Texto secundario y etiquetas |
| `rule` | `#D8D3DF` | Separadores suaves y guías de la gráfica |
| `accent` | `#5B2FD1` | Enlaces, botón principal, foco y línea de la gráfica |
| `accent-hover` | `#4822B0` | Estado hover de botones y enlaces |
| `progress` | `#9B6DFF` | Barra "En desarrollo" (nunca para texto) |
| `done` | `#62D6C4` | Barra "Terminado", siempre con borde `ink` (nunca para texto) |
| `danger` | `#B42318` | Mensajes y bordes de error |
| `notice` | `#FFE2A8` | Fondo de los avisos de la administración |
| `band` | `#ECE8F0` | Fondo suave: código y fila al pasar el puntero |
| `done-soft` | `#D6F3EE` | Fondo de una confirmación de éxito |
| `danger-soft` | `#FFF5F3` | Fondo de una caja de error |

Si cambias los colores, verifica que texto y enlaces sobre `paper` y `ground` conserven al menos contraste WCAG AA (4.5:1) y corre `pnpm test` para validar `colors.test.ts`.

## 3. Tipografía y licencia

El portal usa **DM Sans** (fuente variable, subconjunto latino) alojada en el propio repositorio:

- Archivo: [`fonts/dm-sans-latin.woff2`](fonts/dm-sans-latin.woff2) (37 KB, proveniente de `@fontsource-variable/dm-sans`).
- Licencia: **SIL Open Font License 1.1**, incluida obligatoriamente en [`fonts/OFL.txt`](fonts/OFL.txt).

La fuente se declara con `@font-face` en [`brand.css`](brand.css) y se precarga desde `src/routes/+layout.svelte`. Si sustituyes la tipografía, reemplaza el `.woff2`, actualiza `@font-face` y conserva el archivo de licencia correspondiente. Los correos electrónicos usan fuentes del sistema para no depender de cargas externas.
