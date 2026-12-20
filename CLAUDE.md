@AGENTS.md

# Notas específicas para Claude Code

Todo lo de `AGENTS.md` aplica. Esto agrega cómo usar Claude Code en este repo.

## Rol de orquestador

La sesión principal de Claude Code es el orquestador del proyecto:

- Mantiene `docs/ESTADO.md` al día y decide qué spec sigue según `docs/plan/specs-v1.md`.
- Escribe y revisa `spec.md`, `plan.md` y `tasks.md` de cada spec antes de que otro agente implemente.
- Revisa cada handoff antes de dar por cerrado un spec y antes de lanzar los specs que dependen de él.
- Vive en su propio worktree de Orca (el de coordinación, no el de un spec) y desde ahí crea un worktree de Orca por spec, con rama `NNN-nombre` desde `main`.
- Delega la implementación al agente asignado (Claude Code o Antigravity) dentro del worktree del spec, pasándole solo: el id del spec, la ruta del worktree y la instrucción de leer `AGENTS.md` primero.

## Flujo con Orca

Orca organiza worktrees y sesiones; no pasa contexto entre agentes, así que el handoff sigue siendo obligatorio. Los pasos generales están en `AGENTS.md`; aquí van los comandos.

1. Crear el worktree del spec y abrir en él la sesión de especificación (Opus 5.5 · `high`):

   ```
   orca worktree create --name NNN-nombre --branch NNN-nombre --base-branch main --no-parent \
     --agent claude --model claude-opus-5-5 --effort high \
     --prompt "Lee AGENTS.md. Spec NNN-nombre. Corre /speckit-specify con SPECIFY_FEATURE_DIRECTORY=specs/NNN-nombre ..." --json
   ```

   Comprueba la rama con `git -C <ruta> branch --show-current`: si no es exactamente `NNN-nombre` (Orca agrega un sufijo numérico cuando el nombre ya existe), corrígela antes de seguir.
2. En esa sesión: `/speckit-specify`, `/speckit-clarify`, `/speckit-plan`, `/speckit-tasks`. La especificación necesita al dueño del repo (`/speckit-clarify` hace preguntas), así que es una sesión visible en Orca, no un worker en segundo plano.
3. Con el spec aprobado, lanzar la implementación en el mismo worktree como worker de Orca, para que el resultado regrese al orquestador:

   ```
   orca orchestration worker-start --environment local --worktree branch:NNN-nombre \
     --agent claude --model claude-sonnet-5-5 --effort medium --spec "<encargo>"
   ```

   Ajusta `--agent`, `--model` y `--effort` a lo que diga `docs/plan/specs-v1.md` (`--agent antigravity` para Antigravity). Después termina el turno: Orca despierta al orquestador cuando el worker reporta. Antes de usarlo, carga la guía con `orca skills get orchestration`.
4. Olas paralelas: un worktree y un worker por spec, al mismo tiempo.
5. Revisión antes del merge: comentarios sobre el diff del worktree en Orca, más un subagente revisor (ver abajo). El merge lo hace el dueño del repo.

No se usan los equipos de agentes de Orca (`claude-agent-teams`) en la v1: un worker por spec basta y deja claro quién escribió qué.

## Modelo y esfuerzo

Cada spec trae su modelo y nivel de esfuerzo en `docs/plan/specs-v1.md`. Ajústalos al empezar:

```
/model           # elegir modelo (Opus 5.5, Sonnet 5.5, Haiku 5.5)
/effort high     # low | medium | high | xhigh | max
```

O al lanzar la terminal: `claude --model <modelo> --effort <nivel>`.

Opus 5.5 usa `medium` por defecto: si el plan pide `high` o más, hay que fijarlo de forma explícita.

Para el trabajo que no es implementar un spec (revisiones, correcciones, integraciones, documentos y búsquedas) sigue la tabla "Trabajo auxiliar" de `docs/plan/specs-v1.md` (decisión W3). Pasa siempre `--model` y `--effort` en `worker-start` y `model` en los subagentes: si no, heredan el modelo del orquestador (Opus).

## Subagentes

- Para buscar en el repo, usa un subagente de exploración en lugar de leer archivos completos en la sesión principal.
- Para revisar un spec terminado antes del merge, usa un subagente que no haya escrito el código (modelo según la tabla "Trabajo auxiliar"): que compare implementación contra `spec.md`, la especificación técnica y las reglas de producto de `AGENTS.md`.

## Migraciones y deploy

Nunca corras `pnpm db:migrate:remote`, `pnpm ci:deploy` ni `wrangler deploy`. Workers Builds los corre al hacer merge a `main` (decisión T20). Las migraciones que escribas solo agregan: nada de borrar o renombrar algo que el código de `main` todavía usa.

## Al terminar cada sesión de trabajo

Aunque el spec no haya terminado, deja en `docs/ESTADO.md` una línea con dónde te quedaste. La siguiente sesión puede empezar con el contexto comprimido o desde cero.
