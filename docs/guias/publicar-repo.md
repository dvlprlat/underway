# Publicar una versión en el repo público

El desarrollo ocurre en un repo **privado** (`dvlprlat/underway-astel`), que sigue desplegando
`https://avances.astel.mx`. El repo **público** (`dvlprlat/underway`) recibe una copia del contenido de
`main` cada vez que el dueño decide publicar. No comparten historial: el repo público no trae los
commits, PRs ni discusiones del privado.

Esta guía es para el dueño del repo. Los agentes no publican: no hacen `push`, ni crean repos, ni tocan
el remoto.

## Antes de copiar

- `main` del repo privado tiene lo que quieres publicar y `pnpm check`, `pnpm test` y `pnpm lint` en
  verde.
- Nada de lo que viaja es secreto ni de un cliente. El script copia **todo lo versionado**
  (`git archive HEAD`); lo que `.gitignore` deja fuera (`.dev.vars`, `.env`) no existe en la copia.

## Pasos

1. **Una sola vez:** crea el repo público vacío `dvlprlat/underway` en GitHub (sin README ni licencia
   desde el asistente: llegan en la copia), con el reporte privado de vulnerabilidades activado
   (Settings → Code security), y clónalo junto a este repo:

   ```sh
   git clone git@github.com:dvlprlat/underway.git ../underway
   ```

2. En el repo privado, ponte en `main` al día y sin cambios sin guardar:

   ```sh
   git switch main && git pull
   ```

3. Copia:

   ```sh
   scripts/exportar-publico.sh ../underway
   ```

4. Revisa el clon (`git -C ../underway status --short` ya se muestra al final; mira también
   `git -C ../underway diff`), haz **un solo commit** con todo y súbelo:

   ```sh
   cd ../underway
   git add -A
   git commit -m "Versión inicial"   # en las siguientes: "Versión AAAA-MM-DD"
   git push
   ```

## Qué hace y qué no hace el script

- **Falla sin tocar nada** si este repo no está en `main` o tiene cambios sin guardar, si la ruta no es
  la raíz de un repo git, o si el `origin` del clon no es `dvlprlat/underway` (acepta la dirección SSH y
  la HTTPS; rechaza `dvlprlat/underway-astel`).
- **Reemplaza** todo el contenido del clon salvo su `.git` por `git archive HEAD` de este repo: lo que se
  borró en el privado se borra en el público. Descarta lo que hubiera sin hacer commit en el clon.
- **No hace commit ni push** ni usa la red. Termina mostrando `git status --short` del clon.
- Copia lo que está en `HEAD`, no el árbol de trabajo.

## Qué se queda diferente entre los dos repos

- `.github/workflows/avances.yml` (el portal reportando su propio avance) solo corre si el repo es
  `dvlprlat/underway-astel`; en el público se omite en cada push, porque no tiene el secreto
  `AVANCES_TOKEN`. La plantilla para clientes (`templates/github-workflow.yml`) no cambia.
- Los secretos, la base D1 y el despliegue viven solo en el repo privado (Workers Builds). El repo
  público no despliega nada.
- `README.md`, `CONTRIBUTING.md` y `SECURITY.md` están en inglés y tienen versión en español
  (`README.es.md`, `CONTRIBUTING.es.md`, `SECURITY.es.md`) con enlaces cruzados (T199). Viajan los seis
  archivos tal cual; al editar uno, edita su par para que digan lo mismo.
