#!/bin/bash
set -euo pipefail
[[ $(hostname) == apps && $(id -un) == enicolalde ]]
dir="$HOME/bryan/centro_mando_ims_datos/mantenimiento"
mkdir -p "$dir"
install -m 700 "$(dirname "$0")/mantenimiento.sh" "$dir/mantenimiento.sh"
sudo tee /etc/systemd/system/ims-diario.service >/dev/null <<'UNIT'
[Unit]
Description=Mantenimiento de preparaciones y dependencias IMS
[Service]
Type=oneshot
User=enicolalde
Environment=HOME=/home/enicolalde
Nice=19
CPUQuota=15%
MemoryMax=384M
IOSchedulingClass=idle
NoNewPrivileges=yes
ExecStart=/bin/bash /home/enicolalde/bryan/centro_mando_ims_datos/mantenimiento/mantenimiento.sh
UNIT
sudo tee /etc/systemd/system/ims-diario.timer >/dev/null <<'UNIT'
[Unit]
Description=Mantenimiento diario IMS
[Timer]
OnCalendar=*-*-* 03:45:00
[Install]
WantedBy=timers.target
UNIT
sudo systemctl daemon-reload
sudo systemctl enable --now ims-diario.timer
systemctl list-timers ims-diario.timer
