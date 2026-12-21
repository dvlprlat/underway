# Glosario español → inglés (lo aprueba el dueño antes de traducir)

Inglés de EE. UU. (T200). Todo `en.json` usa estos términos. Si al traducir aparece un caso que el glosario no resuelve,
el implementador elige y lo anota al final de este archivo ("Agregados durante la traducción"), y el revisor lo valida.

## Lo que ve el cliente

| Español | Inglés | Nota |
|---|---|---|
| Avance | Progress | "El avance bajó de 72 % a 65 %" → "Progress dropped from 72% to 65%" |
| bajó (el avance) | dropped | Nunca "adjusted", "changed" ni "updated": la bajada se dice como bajada (principio I) |
| Proyecto | Project | |
| Cliente | Client | |
| Etapa | Stage | |
| Parte (un spec, T151) | Part | "3 parts in progress". "Feature" no sirve: las partes técnicas no son funciones |
| Tarea | Task | "12 of 40 tasks" |
| Técnico (etiqueta) | Technical | Nota fija (`report_technical_note`): "Technical: technical parts of the project. They don't change what you see, but they make it possible. Their tasks count toward the percentage." |
| Alcance | Scope | "Scope, last 7 days" |
| Reporte | Report | |
| Resumen / Etapas / Historial (pestañas) | Summary / Stages / History | |
| Pendiente de tu parte (pendientes del cliente, `report_pending_heading`) | Waiting on you | Lo que el equipo necesita del cliente |
| En qué estamos trabajando | What we're working on | |
| Fecha estimada / Próxima fecha | Target date / Next date | |
| Fecha por definir | Date to be set | |
| {fecha}, antes {antes} (fecha movida) | {date}, was {before} | |
| Por iniciar / Por empezar | Not started | Los dos estados en español dicen lo mismo |
| En definición | Being defined | |
| Planeado | Planned | |
| En desarrollo | In progress | |
| Terminado (parte, etapa) | Done | |
| Terminado (proyecto) | Completed | "Completed · December 20, 2026" |
| Activo (proyecto) | Active | |
| Hecha / Pendiente (una tarea) | Done / To do | |
| se agregó al plan / se quitó del plan | added to the plan / removed from the plan | |
| volvió a desarrollo | is back in progress | |
| Sin tareas planeadas todavía | No tasks planned yet | |
| Actualizado el {fecha}, {hora} | Updated {date}, {time} | "Updated December 20, 2026, 2:05 PM" |

## Acceso y correos

| Español | Inglés | Nota |
|---|---|---|
| Entrar | Sign in | |
| Cerrar sesión | Sign out | |
| Código de acceso | Sign-in code | "Your sign-in code: 482913" |
| Pedir otro código | Send a new code | |
| Invitación / invitar | Invitation / invite | |
| Correos de avance | Progress emails | |
| Novedades del {día} | Updates for {day} | "Updates for Tuesday, December 15." |
| Ver el reporte | View the report | |
| Dejar de recibir estos correos | Stop getting these emails | |
| Elegir qué correos recibo | Choose which emails I get | |
| Enlace no válido | This link no longer works | |

## Administración

| Español | Inglés | Nota |
|---|---|---|
| Administración / Administradores | Admin / Admins | |
| Alta (de un proyecto) | Setup | "Continue setup" |
| Nuevo proyecto | New project | |
| Dirección (del proyecto, `/p/<slug>`) | Address | "Project address" |
| Personas | People | |
| Ajustes | Settings | |
| Necesitan tu atención | Need your attention | |
| Llave de envío (token de ingesta) | Push key | Va con `underway push`; "Generate a push key" |
| Revocar | Revoke | |
| Repo / conectar el repo | Repository / connect the repository | "repo" se acepta en textos cortos |
| App de GitHub | GitHub App | |
| Marcar como terminado | Mark as completed | |
| Aún no entra | Hasn't signed in yet | |

## Estilo

- Tono cercano y directo, en segunda persona ("your project"), como el español. Frases cortas.
- Sin jerga en lo que ve el cliente: nada de "spec", "commit", "deploy" ni "ingest". En `/admin` se aceptan "repository",
  "branch" y "GitHub App".
- Mayúscula inicial solo en la primera palabra de títulos y botones ("View the report", no "View The Report"), igual que en
  español.
- Porcentaje pegado al número: "72%".
- Los nombres de la marca, de los proyectos y el contenido del repo no se traducen.

## Agregados durante la traducción

Los eligió quien tradujo (tramo 2, T014 a T021); el revisor los valida.

| Español | Inglés | Dónde | Por qué |
|---|---|---|---|
| terminadas menos / «se desmarcó N tarea» | no longer done / «N task was marked not done» | `report_*`, `email_progress_*` | Dice lo mismo que el español: un trabajo que se deshizo. "Unfinished" suena a que nunca se terminó |
| (ya pasó) (fecha vencida) | (already passed) | `report_fact_next_date_*`, `report_stage_*` | Sin tono de alarma, como el español |
| Por definir (la fecha de la etapa) | To be set | `report_fact_next_date_*` | Complementa «Date to be set» del glosario cuando va suelto en una tabla de datos |
| Total (columna de la tabla del historial) | Total tasks | `report_history_table_col_total` | «Total» solo sería igual al español; así además dice qué se suma |
| Ver la tarea / Ver las N tareas | Show the task / Show all N tasks | `report_part_*` | Es un desplegable que abre la lista; "See" lo parecería un enlace a otra página |
| Etapa terminada (en el asunto del correo) | the {stage} stage is done | `email_progress_subject_stage_finished`, `*_heading_stage_finished` | «Stage Site foundation is done» se lee torcido con nombres de etapa en varias palabras |
| Llave de envío | push key | `admin_keys_*`, `admin_token_*` | Es la llave (token) con la que el repo *empuja* su avance; "upload key" o "sync key" sonarían a otra cosa. Se escribe «push key» y entre paréntesis (token) solo en la explicación |
| Quitar (a una persona del proyecto) | Remove access | `admin_member_remove` | «Remove» a secas parece borrar la cuenta; el texto de confirmación aclara que la cuenta sigue |
| Voz del avance: «Se agregó N tarea al plan» | N task was added to the plan | `email_progress_tasks_added` | Voz pasiva, igual que el español, sin sujeto: el portal no dice quién la agregó |
| «Alta» del proyecto, paso a paso | Setup, step N | `admin_onboarding_*` | Ya estaba en el glosario como Setup; los pasos se rotulan «step» |
| La fecha de {etapa} cambió | The target date for {stage} moved | `email_progress_*date_moved` | Revisión (M2): usa el término del glosario («Target date») y sigue diciendo «moved» con las dos fechas |
| El proyecto terminó (correo, asunto) | The project is complete / was completed | `email_progress_subject_project_finished`, `email_progress_closed_*` | Revisión (M4 y M5): «Closed» suena a cuenta o ticket; en el asunto «is complete» es lo natural, y el glosario sigue siendo «Completed» como etiqueta |
| Etapa {etapa} (rótulo en el correo) | {stage} stage | `email_progress_stage_label` | Revisión (M1): el mismo orden que en el asunto |
| Qué terminó | What got done | `email_progress_finished_heading` | Revisión (M3): más coloquial, como el español |
