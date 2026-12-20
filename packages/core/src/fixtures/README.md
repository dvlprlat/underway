# Fixtures de `packages/core`

`spec-kit-tasks.md` reúne líneas reales de tareas de Spec Kit para probar el parser (§3.1) y la
limpieza (§3.2). Las pruebas cuentan exactamente sus tareas: si lo editas, actualiza
`tasks.test.ts` y `clean.test.ts`.

De dónde sale cada bloque:

| Bloque del fixture                    | Origen                                                                                                      |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Phase 1: T001 a T005                  | `specs/001-base/tasks.md`, copiadas sin cambios (marca `[X]` mayúscula)                                     |
| Phase 2: T006 a T011                  | `specs/001-base/tasks.md`, sin cambios (`[P]`, rutas en backticks)                                          |
| Phase 4: T016, T020, T021, T024       | `specs/001-base/tasks.md`, sin cambios. **T020 tiene 1050 caracteres** y T024, 676 (decisión T44)           |
| Phase 3: T010, T011, T012, T014, T015 | `.specify/templates/tasks-template.md` (Spec Kit 1.4.9), sin cambios (`[US1]`, rutas sueltas sin backticks) |
| Subtareas T015a y T015b               | Escritas para la prueba: sangría de 2 y 4 espacios, `[x]` minúscula                                         |
| Bloques ` ``` ` y `~~~`               | Escritos para la prueba: tareas y un encabezado dentro de código que no cuentan                             |
| Phase N: dos `TXXX`                   | `.specify/templates/tasks-template.md`, sin cambios                                                         |
| `TXXX` con URL, `- []` y `-[x]`       | Escritos para la prueba: URL que se conserva y dos líneas que no son tareas                                 |

Resultado esperado del parser: 25 tareas, 17 hechas; las de los bloques de código no cuentan.
