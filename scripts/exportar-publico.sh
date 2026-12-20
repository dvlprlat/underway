#!/usr/bin/env bash
# Copia el contenido de `main` de este repo (privado) a un clon local del repo público
# (dvlprlat/underway), para que el dueño revise y haga el commit inicial a mano.
#
# Uso: scripts/exportar-publico.sh <ruta-del-clon-publico>
#
# No hace commit ni push, ni toca la red. Detalle y pasos completos: docs/guias/publicar-repo.md
set -euo pipefail

PUBLICO='dvlprlat/underway'

fallar() {
	echo "exportar-publico: $*" >&2
	exit 1
}

[ "$#" -eq 1 ] || fallar "falta la ruta del clon del repo público. Uso: scripts/exportar-publico.sh <ruta>"

origen="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"

# 1. Este repo: limpio y en main. Lo que se exporta es HEAD, no el árbol de trabajo.
rama="$(git -C "$origen" branch --show-current)"
[ "$rama" = "main" ] || fallar "este repo está en '${rama:-HEAD suelto}', no en main. Cambia a main y vuelve a correr el script."
[ -z "$(git -C "$origen" status --porcelain)" ] ||
	fallar "este repo tiene cambios sin guardar o archivos nuevos. Haz commit o descártalos antes de exportar."

# 2. El clon: un repo git con su raíz en la ruta dada y remoto dvlprlat/underway.
[ -d "$1" ] || fallar "'$1' no es una carpeta."
destino="$(cd "$1" && pwd -P)"
raiz="$(git -C "$destino" rev-parse --show-toplevel 2>/dev/null)" ||
	fallar "'$destino' no es un repo git."
[ "$(cd "$raiz" && pwd -P)" = "$destino" ] ||
	fallar "'$destino' está dentro de un repo git, pero no es su raíz ($raiz)."
[ "$destino" != "$origen" ] || fallar "el destino es este mismo repo."

remoto="$(git -C "$destino" remote get-url origin 2>/dev/null)" ||
	fallar "el clon no tiene el remoto 'origin'."
# Acepta git@github.com:dvlprlat/underway(.git) y https://github.com/dvlprlat/underway(.git).
# El fin de la cadena evita que pase dvlprlat/underway-astel.
if ! printf '%s\n' "$remoto" | grep -Eq "^(git@github\.com:|ssh://git@github\.com/|https://([^/@]+@)?github\.com/)${PUBLICO}(\.git)?/?$"; then
	fallar "el remoto del clon es '$remoto', no github.com/$PUBLICO. No se tocó nada."
fi

# 3. Vaciar el clon (todo menos .git) y poner HEAD de este repo.
find "$destino" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf -- {} +
git -C "$origen" archive HEAD | tar -x -C "$destino"

echo "Exportado $(git -C "$origen" rev-parse --short HEAD) a $destino. Sin commit ni push. Estado del clon:"
git -C "$destino" status --short
