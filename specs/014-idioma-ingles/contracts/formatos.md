# Contrato: fechas, horas y números por idioma

`apps/portal/src/lib/format.ts`. Cada función conserva su firma y su salida en español **exacta** (las pruebas de hoy en
`format.test.ts` no cambian). Se agrega la columna en inglés, verificada con `Intl` de Node 24. Zona: `America/Mexico_City`
en los dos idiomas (`calendar.ts`); las fechas de calendario (`AAAA-MM-DD`) se leen en UTC como hoy.

Perfil por idioma (reemplaza `INTL_REGION`; TypeScript sigue pidiendo un perfil por cada idioma del catálogo):

| Idioma | Región `Intl` | Hora |
|---|---|---|
| `es` | `es-MX` | `hour: '2-digit'`, `hourCycle: 'h23'` → "14:05", "09:30" |
| `en` | `en-US` | `hour: 'numeric'`, `hourCycle: 'h12'` → "2:05 PM", "9:30 AM" (con `'2-digit'` saldría "04:20 PM") |

| Función | Español (hoy, sin cambios) | Inglés |
|---|---|---|
| `formatCount(10000)` | 10,000 | 10,000 |
| `formatCalendarDate('2026-12-20')` | 20 de diciembre de 2026 | December 20, 2026 |
| `formatDate(instante)` | 9 de diciembre de 2026 | December 9, 2026 |
| `formatTime(20:05 UTC)` | 14:05 | 2:05 PM |
| `formatShortCalendarDate` a ≤ 6 meses | 20 de diciembre | December 20 |
| `formatShortCalendarDate` a > 6 meses | 15 de agosto de 2027 | August 15, 2027 |
| `formatWeekdayCalendarDate('2026-12-15')` | martes 15 de diciembre (sin coma) | Tuesday, December 15 (con coma) |
| `formatWeekdayCalendarDate` a > 6 meses | domingo 15 de agosto de 2027 | Sunday, August 15, 2027 |
| `formatWhen` hoy / ayer | Hoy, 16:20 / Ayer, 18:40 | Today, 4:20 PM / Yesterday, 6:40 PM |
| `formatWhen` 2 a 6 días | Hace 3 días | 3 days ago |
| `formatMonthYear` | junio de 2026 | June 2026 |
| `formatAxisDate('2026-09-21')` | 21 sep | Sep 21 |

Reglas:

- El orden de las piezas lo da `Intl` del idioma, no se arma a mano, salvo `formatWeekdayCalendarDate` y
  `formatAxisDate`, que hoy unen piezas: en inglés el día de la semana va seguido de coma y el eje es "mes día".
- Ninguna fecha se escribe solo con números ("12/20/2026") en ningún idioma.
- `calendarDay()` sigue usando `en-CA` para obtener `AAAA-MM-DD`; no depende del idioma.
- El signo de porcentaje lo ponen los mensajes del catálogo: "72 %" en español (como hoy) y "72%" en inglés.

Pruebas obligatorias (`format.test.ts`): cada fila de la tabla en los dos idiomas, con `withLocale`.
