# Contrato: revisión independiente de la traducción (T204, FR-017a)

**Quién:** un agente que no escribió `en.json`, con un modelo distinto del que tradujo (propuesta: Opus 5.5 · `medium`).
No corrige: observa. Las correcciones las aplica el implementador.

**Qué recibe:** `apps/portal/messages/es.json`, `en.json`, [glosario.md](glosario.md), las capturas y los correos de muestra
en inglés (`e2e/.reports/capturas-en/`, quickstart §4), y la constitución (principio I).

**Qué entrega:** `specs/014-idioma-ingles/revision-traduccion.md`, una tabla con clave, texto en inglés, observación,
gravedad (`bloquea` o `mejora`) y propuesta. Termina con un veredicto: "sin observaciones que bloqueen" o la lista de las
que bloquean.

## Lista fija

| # | Comprueba | Bloquea si… |
|---|---|---|
| 1 | Inglés natural de EE. UU., no palabra por palabra | Una frase no la escribiría así un hablante nativo ("The that we need of you") |
| 2 | Ortografía de EE. UU. | "colour", "cancelled", "organisation" |
| 3 | Glosario respetado | Un término del glosario dicho de otra forma sin anotarlo |
| 4 | Transparencia | Una bajada, un retraso, una fecha movida o una parte que vuelve a desarrollo se dicen más suaves que en español, o desaparecen |
| 5 | Mismo significado | El inglés promete o afirma algo que el español no dice (por ejemplo, "completed" donde el español dice "en desarrollo") |
| 6 | Mismo tono | Más formal, más frío o más publicitario que el español |
| 7 | Plurales | "1 tasks", "1 days ago" |
| 8 | Variables en su lugar | Una fecha o un nombre que queda donde la gramática inglesa no lo pondría |
| 9 | Sin jerga en el cliente | "spec", "commit", "ingest" en pantallas o correos del cliente |
| 10 | Capturas a 360 px | Un texto en inglés que se corta, se encima o desborda |
| 11 | Formatos | Fechas, horas o números que no siguen [formatos.md](formatos.md) |
| 12 | Nada en español | Un texto del portal en español en una captura o correo en inglés (el contenido del repo de ejemplo no cuenta) |

Las observaciones de gravedad `mejora` se corrigen o se justifican en el handoff; las que `bloquea` se corrigen antes del
merge (SC-005).
