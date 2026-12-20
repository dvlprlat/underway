# Contrato: dirección a partir del nombre

`packages/core/src/slug.ts`: `slugFromName(name: string): string | null` y `slugCandidates(base, suffix?): string[]`. Todo
resultado cumple `projectSlugSchema`, que no cambia. El bundle del CLI tampoco (`pnpm bundle` sin diferencias).

## Pasos, en orden

1. `&` pasa a ` y `.
2. `ß→ss`, `æ→ae`, `œ→oe`, `ø→o`, `đ→d`, `ð→d`, `þ→th`, `ł→l`, `ı→i`, también en mayúscula.
3. `normalize('NFKD')` y se quitan las marcas (`\p{M}`): á→a, ñ→n, ü→u, ½→1⁄2.
4. Minúsculas. Se quitan apóstrofos (`'`, `’`, `` ` ``).
5. Todo lo que no sea `a-z` o `0-9` pasa a guion; guiones seguidos, uno; sin guion al inicio ni al final.
6. Más de 60 caracteres: se corta en el último guion que quepa; si no hay, a 60.
7. Vacío → `null`.

| Nombre | Dirección |
|---|---|
| Tienda en línea | `tienda-en-linea` |
| Peña & Hijos, S.A. de C.V. | `pena-y-hijos-s-a-de-c-v` |
| D'Angelo 2.0 | `dangelo-2-0` |
| ÜBER  Straße | `uber-strasse` |
| 🚀 Lanzamiento | `lanzamiento` |
| 日本語, "!!!", "—" | `null` |
| 2027 | `2027` |

## Si está ocupada

Candidatos en orden: `base`; `base-{cliente}` si cabe en 64; `base-2` … `base-20`. Gana el primero libre. Todos ocupados:
`slug_unusable` y se pide escribirla.

## Escrita a mano

Se valida con `projectSlugSchema`, sin corregirla en silencio. Inválida: el error propone `slugFromName` de lo escrito.
Ocupada: propone el siguiente candidato libre. Lo escrito se conserva en el campo.

"Se creó a partir del nombre" solo se muestra si la dirección es igual a `slugFromName(nombre)`: no se guarda cómo nació.

## `createProjectWithClient` (`lib/server/admin/onboarding.ts`)

Entrada: `{ client: { slug } | { newName }, name, slug? }`. Salida: `{ kind: 'created' | 'resumed', slug, ignoredSlug? }`.

**El mismo nombre** (clientes y proyectos): el nombre completo, sin acentos, sin distinguir mayúsculas y con los espacios
repetidos reducidos a uno. Los símbolos y los otros alfabetos cuentan y nada se corta ("App C++" y "App C#", o "Proyecto 東京"
y "Proyecto 大阪", son nombres distintos). No se compara la dirección que sale de ellos.

1. Cliente existente: debe existir (`client_not_found`). Nuevo: si otro cliente tiene el mismo nombre → paso 2 con él y, si
   no resulta, `client_name_exists`.
2. Si ese cliente tiene un proyecto con el mismo nombre (misma comparación): sin estrenar y sin terminar → `resumed`, y no
   escribe nada; terminado, aunque nadie lo haya usado, cuenta como en uso;
   en uso → `project_name_exists`. Con un cliente nuevo repetido, solo `resumed` o `client_name_exists`.
3. Se elige la dirección y se insertan las filas que falten en un solo `batch`, sin `ON CONFLICT`.
4. `UNIQUE constraint failed`: vuelve al 1, hasta 3 veces; después, el error del campo que chocó.

**Para T026.** Con `resumed` la pantalla avisa que se continúa un proyecto que ya estaba (no dice que se creó). Si además
viene `ignoredSlug` (se escribió a mano una dirección distinta de la que tiene), lo dice y ofrece corregirla en el paso
siguiente: nunca se ignora en silencio. Un doble clic también devuelve `resumed`, así que el aviso tiene que leerse bien en
ese caso.

## `changeProjectSlug`

Entrada: `{ slug nuevo, name? }`. Un solo `UPDATE` con la condición de data-model "Sin estrenar". Sin filas: `project_not_found`
si no existe, si no `slug_locked`. Misma dirección: sin cambios. Al terminar redirige a la misma página con la dirección nueva.
