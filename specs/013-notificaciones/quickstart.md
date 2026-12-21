# Quickstart · 013-notificaciones

Cómo comprobar que funciona. Comandos desde la raíz del repo, salvo donde se indica.

## 1. En verde

```
pnpm install
pnpm check && pnpm lint && pnpm test
pnpm --filter @avances/portal test:e2e
```

Incluye los casos de [`contracts/resumen.md`](contracts/resumen.md), [`contracts/tarea.md`](contracts/tarea.md) y
[`contracts/rutas.md`](contracts/rutas.md).

## 2. El envoltorio quedó en el Worker

```
pnpm build
grep '"main"' apps/portal/.svelte-kit/cloudflare/worker/wrangler.json     # "entry.js"
grep -A2 '"triggers"' apps/portal/.svelte-kit/cloudflare/worker/wrangler.json   # "0 14-17 * * *"
```

## 3. Recorrido local

1. `pnpm db:migrate:local && pnpm db:seed:local`.
2. Terminal A: `pnpm dev --port 5174 --strictPort`. Las formas de `/admin` solo funcionan aquí (en `preview` el origen del
   build es el de producción y SvelteKit las rechaza con `403`). En `/admin/proyectos/demo/ajustes`, "Encender los correos".
   Las personas del seed ya son del proyecto.
3. Con ese portal levantado, `pnpm --filter @avances/portal demo:local -- --ayer`. Como los correos de `demo` están
   encendidos, deja la línea base con cómo estaba "antes" (fechada anteayer) y el avance "ahora" fechado como de ayer.
   Detener el portal.
4. `pnpm build && pnpm --filter @avances/portal preview` (es `wrangler dev` sobre lo compilado, en 4173) y, en otra
   terminal, disparar la tarea: `curl 'http://localhost:4173/cdn-cgi/local/scheduled?cron=0+14+*+*+*'`. El registro del
   preview dice `notifications: corrida ... enviados=2`.
5. Abrir el correo simulado en `apps/portal/.wrangler/tmp/email/<id>/` (`email-html/`): asunto, partes, porcentaje igual al
   reporte de ese día, botón. La simulación local no escribe las cabeceras: `List-Unsubscribe` y `List-Unsubscribe-Post`
   las comprueban `templates.test.ts`, `send.test.ts` y `run.integration.test.ts`.
6. Disparar otra vez: `decididos=0`, no sale un segundo correo.
7. Abrir el enlace "Dejar de recibir estos correos" (en dev, sustituyendo el puerto): la página pide confirmar; confirmar;
   repetir 3 y 4: no llega nada (`enviados=0`).
8. `curl -X POST -d 'List-Unsubscribe=One-Click' http://localhost:4173/baja/<token>/un-clic` responde `200`, **si el archivo
   de variables del preview trae `PUBLIC_ORIGIN=https://avances.astel.mx`**: el envoltorio del Worker fija ese `Origin` y
   SvelteKit compara contra el origen del build (siempre el de producción). Con el `PUBLIC_ORIGIN` de local (`:5173`), `403`.
   Un token inválido responde `404`, un campo distinto `400`.
9. Entrar a `/correos` (en dev) y volver a recibirlos.

## 4. Pantallas

- `pnpm --filter @avances/portal capturas` agrega Ajustes, Personas, el paso 3 del alta, `/baja/[token]` (las tres variantes)
  y `/correos` (las dos), a 1280 y 360 px. El dueño las compara con [`maquetas/`](maquetas/README.md) (pausa 2).
- `pnpm --filter @avances/portal test:a11y`: 100 en las páginas nuevas.

## 5. Correo en clientes reales (dueño, antes del merge o justo después)

Con `pnpm dev` y `"remote": true` en el `send_email` de la copia local (como en 002), mandar los tres correos de las maquetas
a una cuenta de Gmail y una de Outlook. Comprobar: logo y nombre, lectura con imágenes bloqueadas, celular, el botón
"Cancelar suscripción" de Gmail (puede tardar en aparecer con un remitente nuevo) y que el pie lleva a la página de baja
(SC-007).

## 6. Producción (después del merge)

- El merge aplica la migración `0003` y despliega el Cron Trigger. Ningún proyecto manda nada hasta que se enciendan.
- Encender los correos de `avances` (el del propio portal) con el dueño invitado; a la mañana siguiente de un día con una
  parte terminada, llega el correo antes de las 9:00 (SC-002).
- En el panel de Cloudflare, el Worker muestra el trigger `0 14-17 * * *` y sus ejecuciones.
