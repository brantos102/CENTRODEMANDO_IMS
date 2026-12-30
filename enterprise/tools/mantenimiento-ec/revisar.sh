#!/bin/bash
set -euo pipefail
cd /usr/local/lib/ims-limpieza-ec
test "$(hostname)" = apps
test "$(id -un)" = enicolalde
exec 9<"$HOME/bryan/centro_mando_ims_datos/piloto/actualizacion.lock"
flock -n 9 || { echo 'Despliegue en curso, se omite'; exit 0; }
df -h /
if [[ -d "$HOME/.vscode-server/cli/servers" ]]; then
  command -v lsof >/dev/null
  python3 -B limpiar_vscode.py --aplicar
fi
df -h /
if (( $(df -B1 --output=avail / | tail -1) < 16106127360 )); then
  echo 'ALERTA IMS menos de 15 GiB disponibles' >&2
  exit 1
fi
