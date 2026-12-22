#!/bin/bash
# Solo dependencias de versiones antiguas. No actualiza el servicio IMS.
set -euo pipefail
cd "$HOME/bryan/centro_mando_ims"
[[ $(hostname) == apps && $(id -un) == enicolalde && $1 =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$1" FETCH_HEAD
sudo -v
base="${PWD}_datos/releases"
if systemctl is-active --quiet docker.service; then
  ids=$(sudo docker ps -aq)
  if [[ -n "$ids" ]]; then
    fuentes=$(sudo docker inspect --format '{{range .Mounts}}{{println .Source}}{{end}}' $ids)
    while IFS= read -r ruta; do
      [[ -n "$ruta" ]] || continue
      ruta=$(realpath -e "$ruta")
      if [[ "$base/" == "$ruta/"* || "$ruta/" == "$base/"* || "$ruta" == / ]]; then
        echo 'Existe un montaje Docker que puede incluir versiones IMS. Revisar antes de retirar dependencias.'
        exit 1
      fi
    done <<< "$fuentes"
  fi
fi
tmp=$(mktemp -d)
git show "$1:enterprise/tools/limpiar_dependencias.py" > "$tmp/limpiar.py"
sudo systemd-run --uid="$(id -un)" --unit=ims-deps-controlada --collect \
 --property=Nice=15 --property=CPUQuota=20% --property=IOWeight=10 --property=MemoryMax=384M \
 /bin/bash -euc '
 cd "$1"
 trap "rm -f limpiar.py" EXIT
 while systemctl is-active --quiet ims-limpieza-1797970262.service; do sleep 20; done
 df -h /
 python3 -I -Bu limpiar.py --aplicar
 df -h /
 curl -fsS --max-time 8 http://127.0.0.1:3003/salud
 ' mantenimiento "$tmp"
