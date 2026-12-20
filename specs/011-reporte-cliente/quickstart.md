# Quickstart: 011-reporte-cliente

## 1. Automático

```
pnpm check && pnpm test && pnpm lint
pnpm test:e2e
```

Uno a la vez: la laptop tiene 14 GB y no alcanza para dos.

## 2. Ver el portal con datos

```
pnpm --filter @avances/portal dev --port 5174 --strictPort
pnpm demo:local
```

| Entra como | Ve |
|---|---|
| `cliente@example.com` | `demo`, corto: 55%, 16 de 29 |
| `varios@example.com` | portada con `demo` y `demo-largo` (84%, 226 de 267) |
| `admin@example.com` | todos, y `/admin` |

El código sale en `apps/portal/.wrangler/tmp/email/`.

## 3. Accesibilidad y capturas

Con el portal levantado: `pnpm test:a11y` (100 en todas) y `pnpm --filter @avances/portal capturas`, que deja en
`e2e/.reports/capturas/` cada pantalla junto a su maqueta, a 1280 y 360 px.

## 4. A mano

1. Con teclado: pestañas, abrir y cerrar una etapa, "Ver las tareas", tabla de la gráfica.
2. Con aumento de 400%: el encabezado no tapa el texto.
3. Imprimir `demo-largo` a PDF en carta y A4: ninguna fila partida.
4. Marca: en `.dev.vars`, `BRAND_NAME` y `BRAND_LOGO_SVG` de prueba; reinicia. Cambian barra, título, ícono y correos.

## 5. Dueño, antes del merge

La marca de Astel no está en el repo. Desde la carpeta del portal, con tu sesión de Cloudflare:

```
cd apps/portal
printf 'Avances · Astel' | pnpm exec wrangler secret put BRAND_NAME
pnpm exec wrangler secret put BRAND_LOGO_SVG < <ruta-a-tu-logo>.svg
pnpm exec wrangler secret put BRAND_ICON_SVG < <ruta-a-tu-icono>.svg
```

Se hace una sola vez y se conserva en cada publicación. El portal actual no los usa, así que no cambia nada todavía.

## 6. Dueño, después del merge

1. `https://avances.astel.mx`: logo de Astel, letra nueva, entrada y página de error.
2. Pide un código: revisa el correo en Gmail y en Outlook (celular y computadora). Copia el código y pégalo.
3. Abre un proyecto real: el porcentaje es el mismo de antes. La primera visita rellena el historial.
4. Historial: las semanas coinciden con lo que recuerdas; las bajadas tienen causa.
5. Recorre `/admin`: igual que antes, con letra y colores nuevos.
