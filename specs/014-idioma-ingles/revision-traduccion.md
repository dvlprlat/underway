# Revisión independiente de la traducción al inglés (T204, FR-017a)

- **Revisó:** Claude Opus 5.5 · `medium`, revisor independiente (no escribió `en.json`).
- **Fecha:** 2026-12-21.
- **Contrato:** [contracts/revision.md](contracts/revision.md), con [glosario.md](contracts/glosario.md), [formatos.md](contracts/formatos.md),
  la constitución (principio I) y las reglas de producto de `AGENTS.md`.

## Material revisado

| Material | Conteo |
|---|---|
| Claves de `es.json` y `en.json`, comparadas una por una (script en node que las empareja) | 595 en cada archivo; ninguna falta ni sobra |
| Excepciones de `identicos.json` | 14 |
| Capturas en inglés (`e2e/.reports/capturas-en/*.png`) | 92 en total: 46 de 360 px y 46 de 1280 px. Vi 44 de las 46 de 360 px (no vi `demo-largo-imprimir` ni `admin-ajustes-apagados`, que repiten pantallas que sí vi) y una muestra de 3 de 1280 px |
| Correos de muestra en inglés (`correos/*.html` y `.txt`, más `meta.json` con los asuntos) | 5: código, invitación, avance, bajada y terminado |

También busqué con un script en todo `en.json`: ortografía británica, jerga en claves que no son de admin, restos de
español, "72 %" con espacio y comillas seguidas de punto o coma.

## Resultado de la lista fija

| # | Comprueba | Resultado |
|---|---|---|
| 1 | Inglés natural de EE. UU. | **Con observaciones.** En general es natural y directo. Una frase es gramaticalmente incorrecta y sale en todos los correos de avance (`email_progress_tasks_done_since`, **bloquea**), y hay varias frases mejorables (ver la tabla) |
| 2 | Ortografía de EE. UU. | Cumple. Ninguna forma británica ("colour", "cancelled", "organisation", "catalogue" y similares) |
| 3 | Glosario respetado | Cumple. Progress / dropped / Part / Stage / Waiting on you / Target date / Date to be set / "was {before}" / Not started / Being defined / In progress / Done (parte y etapa) / Completed (proyecto) / To do / Sign in / Sign-in code / Send a new code / Push key / Setup se usan siempre igual. `admin_step_state_pending` = "Pending" es el estado de un paso del alta, no de una tarea: está bien que no sea "To do" |
| 4 | Transparencia | Cumple. Toda bajada dice "dropped" (`report_history_drops_heading`, `*_drop_line*`, `email_progress_*percent_dropped*`, `email_progress_drop`, `email_progress_subject_percent_dropped`). Las fechas movidas dicen "moved" con las dos fechas (`report_change_date_moved`, `email_progress_date_moved`, `*_subject_date_moved`), "was {before}" (`report_stage_date_adjusted`, `report_stage_date_removed`) y "no longer has a date (was …)". Las tareas desmarcadas dicen "no longer done" / "was marked not done". Lo que vuelve a desarrollo dice "is back in progress". La fecha vencida dice "(already passed)". La nota del % dice "It can drop if tasks are added". En ningún lugar aparece "adjusted", "updated" ni "changed" en lugar de una bajada, y nada se omite |
| 5 | Mismo significado | Cumple. Dos claves difieren del español a propósito y con razón: el español cita textos que ya no existen en la pantalla («Tokens de ingesta», «Volver a leer todo») y el inglés cita los que sí se ven. El que hay que corregir es el español (observación M20) |
| 6 | Mismo tono | Cumple. Segunda persona, frases cortas, sin tono publicitario. "We've completed {project}", "All set" y "Waiting on you" tienen el mismo tono cercano del español |
| 7 | Plurales | **Con observaciones (mejora).** Las formas `one`/`other` de Paraglide están bien en las 40 claves con plural; en las capturas se lee "1 person with access", "See 1 earlier change", "and 1 more notice". Queda un caso que también tiene el español: "{done} of {total} tasks" sin plural, que con `total` = 1 diría "0 of 1 tasks" (M19) |
| 8 | Variables en su lugar | **Con observaciones (mejora).** "Stage Site foundation", "The date of Store launch moved", "the project Online store for Example client" y "The progress email of December 21" (M1, M2, M6, M11) |
| 9 | Sin jerga en el cliente | Cumple. Ninguna clave que no sea de admin dice "spec", "commit", "ingest", "deploy", "token", "branch" ni "merge". `report_empty_body` dice "repository", igual que el español ("repositorio"): lo acepto. En admin, "spec" sale en `admin_specs_empty` y `admin_github_read_ok`, igual que en el español, y ahí se acepta |
| 10 | Capturas a 360 px | **Con observaciones (1 bloquea).** En `correos-todos-360`, el aviso amarillo "You don't get progress emails for any project…" queda en una columna de unos 50 px y corta las palabras a la mitad ("progre/ss", "projec/t", "unsubs/cribed", "Decem/ber"). En las demás capturas de 360 px no encontré texto cortado, encimado ni desbordado |
| 11 | Formatos | Cumple. "December 21, 11:54 AM", "Tuesday, December 15.", "February 15, 2027", "Done in June 2026", eje "Sep 28" / "Dec 21", "8:00 AM", "10,000", "72%" pegado, y ninguna fecha escrita solo con números. Que "December 20, 2026, was December 5" mezcle una fecha completa con una corta viene del componente (`formatCalendarDate` y `formatShortCalendarDate`) y también pasa en español: no es de la traducción |
| 12 | Nada en español | Cumple. Los únicos textos en español son contenido de ejemplo, identificadores o sintaxis que no se traduce: los slugs (`aviso-sin-fuente`, `cafe-tres-rios`), los repos (`tienda`, `estudio-rio/sitio-web`), `proyecto:` en `.avances.yml` y `--quitar` y `usuario admin` en el comando del CLI. Las 14 excepciones de `identicos.json` son legítimas: solo variables y separadores, rutas, nombres de variables de entorno, una opción del CLI y "Error: {title}" |

## Validación de los 10 términos agregados al glosario

| Español | Inglés elegido | Veredicto |
|---|---|---|
| terminadas menos / se desmarcó N tarea | no longer done / N task was marked not done | **Acepto.** Dice que se deshizo trabajo, sin suavizarlo. "Unfinished" sería ambiguo, como explica la nota |
| (ya pasó) | (already passed) | **Acepto.** Es natural y no suaviza. "(overdue)" también sería correcto, pero suena más alarmante que el español |
| Por definir (fecha de etapa, suelto) | To be set | **Acepto.** Es coherente con "Date to be set" |
| Total (columna del historial) | Total tasks | **Acepto.** |
| Ver la tarea / Ver las N tareas | Show the task / Show all N tasks | **Acepto.** "Show" va bien con un desplegable |
| Etapa terminada (asunto y encabezado) | the {stage} stage is done | **Acepto.** Para ser coherentes, propongo aplicar el mismo orden a `email_progress_stage_label` (M1) |
| Llave de envío | push key | **Acepto.** Va con `underway push` y con el "push" de git que ya conoce quien administra |
| Quitar (a una persona) | Remove access | **Acepto.** La confirmación ("Remove {email}" … "Yes, remove") tiene sentido junto con el texto que la explica |
| Se agregó N tarea al plan | N task was added to the plan | **Acepto.** La voz pasiva no nombra a nadie, igual que el español |
| Alta, paso a paso | Setup, step N | **Acepto.** |

## Observaciones

Gravedad: `bloquea` = se corrige antes del merge (SC-005); `mejora` = se corrige o se justifica en el handoff.

| # | Clave | Texto en inglés actual | Observación | Gravedad | Propuesta en inglés |
|---|---|---|---|---|---|
| B1 | `prefs_global_title`, `prefs_global_since`, `prefs_enable_all` (`/correos`, aviso de baja global) | "**You don't get progress emails for any project.** You unsubscribed from all of them on December 15." + botón "Start getting them again" | Punto 10. A 360 px el botón no se encoge (`shrink-0`) y el párrafo (`flex-1 min-w-0 wrap-anywhere`) se queda con unos 50 px, así que corta las palabras a la mitad. En español el botón ("Volver a recibirlos") es más corto y por eso no se notaba. El arreglo de fondo es de diseño: darle al párrafo un ancho mínimo (por ejemplo `basis-[16rem]`) para que el botón baje a su propia línea en pantallas angostas. Con solo acortar el texto no basta | bloquea | Texto actual sin cambios, con el arreglo de diseño. Si además se quiere acortar el botón: "Turn them back on" |
| B2 | `email_progress_tasks_done_since` | "{n} task was completed since {date}." / "{n} tasks were completed since {date}." | Punto 1. Con "since" el inglés pide el presente perfecto, así que "were completed since December 7" es un error de gramática. Sale en todos los correos de avance (avance, bajada y terminado) | bloquea | one: "{countText} task has been completed since {date}." · other: "{countText} tasks have been completed since {date}." |
| M1 | `email_progress_stage_label` | "Stage {stage}" → "Stage Site foundation" | Punto 8. Antepuesto a un nombre de varias palabras se lee torcido: es el mismo problema que ya se resolvió en el asunto del correo | mejora | "{stage} stage" (o "Stage: {stage}") |
| M2 | `email_progress_date_moved`, `email_progress_subject_date_moved`, `email_progress_heading_date_moved` | "The date of {stage} moved from {from} to {to}." / "{project}: the date of {stage} moved" | Punto 8. "The date of Store launch" no es como lo diría alguien de EE. UU. Lo natural es "the target date for…", que además usa el término del glosario. Sigue diciendo "moved", así que no se suaviza | mejora | "The target date for {stage} moved from {from} to {to}." · asunto: "{project}: the target date for {stage} moved" · encabezado: "The target date for {stage} moved" |
| M3 | `email_progress_finished_heading` | "What was finished" | Suena rígido. El español "Qué terminó" es coloquial | mejora | "What got done" |
| M4 | `email_progress_closed_with_date`, `email_progress_closed_no_date` | "Closed on {date} with {tasks}." | Solo se usa cuando el proyecto termina. Para un proyecto "Closed" suena a cuenta o ticket, y el glosario dice "Completed" | mejora | "The project was completed on {date} with {tasks}." / "The project was completed with {tasks}." |
| M5 | `email_progress_subject_project_finished` | "{project}: the project is completed" | En un asunto, "is complete" es lo natural ("completed" va como participio o como etiqueta) | mejora | "{project}: the project is complete" |
| M6 | `email_invite_body` | "You can now see the progress of the project {project} for {client}." | Punto 8. "the project Online store" es orden de palabras del español | mejora | "You can now see the progress of {project}, a project for {client}." |
| M7 | `email_progress_drop_reason` | "The percentage is calculated over all tasks: it dropped because…" | "calculated over" no es natural. Mantiene la explicación completa | mejora | "The percentage is based on all tasks: it dropped because the plan grew, not because work was undone." |
| M8 | `email_progress_rise_removed` | "Part of the progress is because tasks were removed from the plan." | Gramática torcida ("is because"). El sentido es que parte de la subida se debe a tareas que salieron del plan, y hay que mantenerlo así de claro | mejora | "Part of this increase comes from tasks that were removed from the plan." |
| M9 | `admin_error_repo_not_available`, `admin_error_client_name_exists`, `admin_github_error_limits_background`, `admin_github_error_github_unavailable`, `admin_github_error_github_rate_limited`, `admin_github_error_timeout`, `admin_github_error_internal_error`, `unsubscribe_done_hint` | "…press “Read again”." / "…choose “Emails”." | En inglés de EE. UU. el punto y la coma van dentro de las comillas | mejora | "…press “Read again.”" / "…choose “Emails.”" (lo mismo en las 8 claves) |
| M10 | `admin_people_heading` | "They have access" | Como título de una sección suena a frase suelta | mejora | "People with access" |
| M11 | `admin_people_email_failed_lead` | "The progress email of {date} couldn't be sent" | Punto 8. "email of December 21" no es natural | mejora | "The {date} progress email couldn't be sent" |
| M12 | `admin_settings_finish_heading` | "Mark as completed" | El título repite exactamente el botón que tiene debajo. El español distingue: «Terminar el proyecto» como título y «Marcar como terminado» como botón | mejora | "Finish the project" |
| M13 | `report_print_full_suffix` | "full" → en la barra de escritorio dice "Print full" | "Print full" queda incompleto en inglés | mejora | "full report" → "Print full report" (el sufijo solo se ve desde `sm`, así que en 360 px no cambia nada) |
| M14 | `admin_error_invite_person_limit` | "We already sent them another invitation a moment ago. You can send it again at {time}." | "another… a moment ago" se lee confuso | mejora | "We sent them an invitation a moment ago. You can send another one at {time}." |
| M15 | `admin_clients_rename_help_none`, `admin_clients_rename_help_projects` | "It changes in its upcoming projects and emails." / "It changes in its project and in upcoming emails." | "It changes in its…" no es natural | mejora | none: "The new name will show in its future projects and emails." · one: "The new name will show in its project and in upcoming emails." · other: "The new name will show in its {countText} projects and in upcoming emails." |
| M16 | `admin_onboarding_resumed_notice`, `admin_onboarding_resumed_ignored_slug` | "This project already existed without finishing setup; we're continuing from here." | Calco del español | mejora | "This project's setup wasn't finished, so let's pick up where you left off." · con dirección: "This project already exists at {slug} (“{ignored}” wasn't used). Let's pick up where you left off." |
| M17 | `admin_error_slug_unusable_name`, `admin_error_slug_unusable_manual` | "Write it with letters without accents, numbers, and hyphens…" | "letters without accents" se lee pesado | mejora | "An address can't be made from this name. Use unaccented letters, numbers, and hyphens, for example online-store." · "Use only lowercase unaccented letters, numbers, and hyphens. You can use {suggestion}." |
| M18 | `prefs_empty` | "You don't have any projects with access yet." | El orden suena raro | mejora | "You don't have access to any projects yet." |
| M19 | `report_tasks_count`, `admin_summary_progress_heading`, `admin_spec_tasks` | "{done} of {total} tasks" | Punto 7. Con `total` = 1 dice "0 of 1 tasks". El español tiene el mismo defecto ("0 de 1 tareas") y es poco probable a nivel proyecto, pero en admin (por parte) sí puede pasar. `email_progress_tasks_count` ya lo resuelve con un plural por `totalCount` | mejora | Plural por `total`, como en `email_progress_tasks_count`: one "{done} of {total} task", other "{done} of {total} tasks" (y lo mismo en `es.json`) |
| M20 | `admin_guide_step_token`, `admin_github_error_limits_background` (en `es.json`) | EN: "…in the “Push key” section…" / "Press “Read again”." | El inglés está bien: cita la sección y el botón que de verdad aparecen en pantalla. El español cita «Tokens de ingesta» y «Volver a leer todo», que ya no existen. No es un error de la traducción: hay que corregir `es.json` | mejora | Sin cambios en `en.json`. En `es.json`: «Llave de envío» y «Volver a leer» |
| M21 | `admin_clients_custom_slug_toggle` | "Choose the identifier by hand" | "by hand" no se usa así en una interfaz | mejora | "Set the identifier manually" |

## Veredicto

**Hay 2 observaciones que bloquean.** Se corrigen antes del merge:

1. **B1**: en `/correos` a 360 px, el aviso de baja global corta las palabras a la mitad (`prefs_global_title`,
   `prefs_global_since` y el botón `prefs_enable_all`). El arreglo es de diseño, en `src/routes/correos/+page.svelte`.
2. **B2**: `email_progress_tasks_done_since` usa "was/were completed since" en lugar de "has/have been completed since".

Las otras 21 observaciones son `mejora`. La transparencia (punto 4), el glosario, la ortografía, los formatos y la ausencia
de jerga y de español en lo que ve el cliente cumplen sin observaciones.

## Decisión del orquestador (2026-12-21)

- **B1 y B2** se corrigen (T029). B1 con un arreglo de diseño que no cambie cómo se ve `/correos` en español.
- **M1 a M18 y M21** se aplican en `en.json` tal como se proponen.
- **M19** se aplica solo en `en.json` (plural por `total`). El mismo defecto en español ("0 de 1 tareas") queda
  pendiente fuera de 014.
- **M20** no se aplica en 014: el spec no cambia ningún texto de `es.json` (FR-002, la instancia de Astel queda igual).
  Las dos referencias viejas del español («Tokens de ingesta» y «Volver a leer todo») quedan como pendiente fuera de 014.
