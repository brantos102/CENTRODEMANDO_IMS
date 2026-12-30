#!/bin/bash
set -euo pipefail
test "$(hostname)" = apps
test "$(id -un)" = enicolalde
cd "$(dirname "$0")"
command -v lsof >/dev/null
test -r "$HOME/bryan/centro_mando_ims_datos/piloto/actualizacion.lock"
sudo install -d -m755 /usr/local/lib/ims-limpieza-ec
sudo install -m644 ../limpiar_vscode.py ../limpiar_dependencias.py /usr/local/lib/ims-limpieza-ec/
sudo install -m755 revisar.sh capacidad.sh /usr/local/lib/ims-limpieza-ec/
sudo install -m644 ims-{limpieza,capacidad}-ec.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ims-limpieza-ec.timer ims-capacidad-ec.timer
systemctl list-timers --all --no-pager ims-limpieza-ec.timer ims-capacidad-ec.timer
