#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $(hostname) == apps && $(id -un) == enicolalde ]]
rev=${1:?}
[[ $rev =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$rev" FETCH_HEAD
base="$HOME/bryan/centro_mando_ims_datos"
dir=$(mktemp -d "$base/vscode-mantenimiento.XXXXXXXX")
for f in limpiar_vscode.py limpiar_dependencias.py; do
 git show "${rev}:enterprise/tools/$f" > "$dir/$f"
done
unidad="ims-vscode-$(date +%s)"
echo "Registro de mantenimiento $dir/registro.log"
echo "Unidad $unidad.service"
sudo systemd-run --unit="$unidad" --uid="$(id -un)" --collect \
 --property=Nice=15 --property=CPUQuota=20% --property=IOWeight=10 --property=MemoryMax=384M \
 /bin/bash -euc '
   umask 077
   cd "$1"
   exec >registro.log 2>&1
   date
   df -h /
   du -sh "$HOME/.vscode-server/cli/servers"
   /usr/bin/python3 -Bu limpiar_vscode.py --aplicar
   du -sh "$HOME/.vscode-server/cli/servers"
   df -h /
   echo FINALIZADO
 ' mantenimiento "$dir"
sudo journalctl -u "$unidad.service" -n 5 --no-pager
