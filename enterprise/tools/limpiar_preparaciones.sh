#!/usr/bin/env bash
# Ejecutar como propietario. Nunca eliminar a mano worktrees ni seguir enlaces.
set -euo pipefail
repo="$HOME/bryan/centro_mando_ims"
datos="${repo}_datos"
base="$datos/preparaciones"
[[ $(hostname) == apps && $(id -un) == enicolalde && $(realpath -e "$base") == "$base" ]]
cd "$repo"
exec 9<"$datos/piloto/actualizacion.lock"
flock -n 9 || { echo 'Actualización en curso'; exit 1; }
activa=$(curl -fsS --max-time 8 http://127.0.0.1:3003/salud | python3 -c 'import json,sys;print(json.load(sys.stdin)["revision"])')
[[ "$activa" =~ ^[a-f0-9]{40}$ ]]
limpia(){
 local w=$1 sha=$2 cambios
 [[ $(realpath -e "$w") == "$w" && $(git -C "$w" rev-parse HEAD) == "$sha" ]] || return 1
 [[ $(git -C "$w" rev-parse --git-common-dir | xargs realpath) == "$repo/.git" ]] || return 1
 git -C "$w" symbolic-ref -q HEAD >/dev/null && return 1
 git merge-base --is-ancestor "$sha" "$activa" || return 1
 cambios=$(git -C "$w" status --porcelain --ignored --untracked-files=normal | sed -E '/^!! enterprise\/(node_modules\/|([[:alnum:]_.-]+\/)*__pycache__\/)$/d') || return 1
 [[ -z "$cambios" ]]
}
df -h /
du -sh "$base" "$datos/releases" "$datos/respaldos"
echo "Activa protegida $activa. Se conservan las cinco preparaciones más recientes y las de los últimos tres días."
mapfile -t lista < <(find "$base" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\n' | sort -nr | tail -n +6 | tac)
lote=()
for item in "${lista[@]}"; do
 sha=${item#* }
 [[ "$sha" =~ ^[a-f0-9]{40}$ && "$sha" != "$activa" ]] || continue
 w="$base/$sha/codigo"
 [[ -d "$w" && -f "$w/.git" && -n $(find "$w" -maxdepth 0 -mtime +2 -print) ]] || continue
 limpia "$w" "$sha" || continue
 du -sh "$w"
 lote+=("$sha")
 if (( ${#lote[@]} >= 30 )); then break; fi
done
echo "Preparaciones candidatas: ${#lote[@]}"
if (( ${#lote[@]} == 0 )); then exit 0; fi
read -r -p 'Sin instalaciones simultáneas, escribe LIMPIAR para retirar solo estas copias o Enter para salir: ' confirmar
[[ "$confirmar" == LIMPIAR ]] || exit 0
for sha in "${lote[@]}"; do
 w="$base/$sha/codigo"
 limpia "$w" "$sha" || exit 1
 git worktree remove "$w"
 rmdir --ignore-fail-on-non-empty "$base/$sha"
done
df -h /
du -sh "$base"
