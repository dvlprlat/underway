# Contrato: marca y base visual

```
apps/portal/src/lib/brand/
  brand.css          variables de color y letra (@theme) y @font-face
  colors.ts          los mismos colores para los correos (una prueba los compara con brand.css)
  fonts/             dm-sans-latin.woff2, OFL.txt
  icon.svg           ícono de Underway (maquetas/icono.svg)
  README.md          cómo poner otra marca
apps/portal/src/lib/server/brand.ts      readBrand(env): { name, logoSvg, iconSvg }
apps/portal/src/routes/+layout.server.ts { brand: { name, hasLogo } }   // nada de sesión aquí
apps/portal/src/routes/marca/[archivo]/+server.ts
```

## Colores (de las maquetas)

| Nombre | Valor | Uso |
|---|---|---|
| `ground` | `#F3F1F5` | barra superior, fondo de correos |
| `paper` | `#FFFEFB` | fondo de página |
| `ink` / `ink-2` / `muted` | `#121015` / `#3C3746` / `#5E5868` | texto y trazos / bordes de campo / texto secundario |
| `rule` | `#D8D3DF` | separadores |
| `accent` / `accent-hover` | `#5B2FD1` / `#4822B0` | enlaces, botón, foco, línea de la gráfica |
| `progress` | `#9B6DFF` | en desarrollo, barras; nunca texto |
| `done` | `#62D6C4` | terminado; siempre con borde `ink`; nunca texto |
| `danger` | `#B42318` | errores |

Medidas de letra: 1.875rem `h1` de pantallas simples, 1.625rem el del proyecto, 1.1875rem `h2`, 1rem cuerpo,
0.875rem secundario. Números tabulares.

## Rutas de marca

`image/svg+xml`, `Cache-Control: public, max-age=3600`,
`Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'`, más las cabeceras comunes. Otro archivo → 404;
`logo.svg` sin configurar → 404. El hook de sesión las salta: sin `Set-Cookie` en una respuesta que se guarda en caché.

`Logo.svelte`: con logo, `<img src="/marca/logo.svg" alt={name}>`; sin él, ícono (`alt=""`) y nombre en texto.

## `/admin` hasta 012

Cambia sola la letra, el fondo, enlaces, botones y campos. No se tocan sus clases ni su estructura, salvo
`m.portal_name()` por el nombre de la marca. Se revisa con las pruebas de navegador de 007 a 009, accesibilidad 100 y
capturas a 1280 y 360 px.
