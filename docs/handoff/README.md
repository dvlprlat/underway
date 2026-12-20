# Protocolo de handoff

Cada spec termina con un handoff escrito. Es la única memoria que pasa de un agente al siguiente: quien retome el trabajo no tendrá acceso a la conversación, la terminal ni el razonamiento del agente anterior.

## Cuándo

1. Al cerrar un spec, antes de su merge a `main`: handoff completo en `docs/handoff/NNN-nombre.md`.
2. Al cortar una sesión con el spec a medias: una línea en `docs/ESTADO.md` con dónde se quedó (no hace falta handoff completo).
3. Si un spec se abandona o se replantea: handoff con estado "Detenido" y el motivo.

## Cómo

1. Copia `docs/handoff/_plantilla.md` a `docs/handoff/NNN-nombre.md`.
2. Llena todas las secciones. Si una no aplica, escribe "Nada" en lugar de borrarla.
3. Actualiza `docs/ESTADO.md`: estado del spec, fecha del merge, qué specs quedan desbloqueados.
4. Incluye el handoff y `ESTADO.md` en el mismo PR del spec.
5. El orquestador revisa el handoff antes de lanzar los specs que dependen de este.

## Qué hace un buen handoff

- Habla de hechos verificables: rutas de archivos, nombres de funciones, comandos que funcionan.
- Registra cada desviación del plan o de la especificación técnica, con el motivo.
- Dice qué se probó y cómo reproducirlo.
- Señala lo que el siguiente spec necesita saber y que no es obvio leyendo el código.
- No repite el contenido de `spec.md` ni de `tasks.md`: los enlaza.

## Al retomar

El agente que empieza un spec lee, en este orden: `AGENTS.md`, `docs/ESTADO.md`, los handoffs de las specs de las que depende, su carpeta `specs/NNN-*/` y la especificación técnica.
