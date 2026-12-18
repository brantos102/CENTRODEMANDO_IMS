#!/usr/bin/env bash
# Instala exclusivamente el consolidado de indicadores; no despliega IMS.
set -euo pipefail
umask 077
[[ $(hostname) == apps && $(id -un) == enicolalde ]]
[[ $# == 1 && $1 =~ ^[a-f0-9]{40}$ ]]
revision="$1"
repo="$HOME/bryan/centro_mando_ims"
git -C "$repo" merge-base --is-ancestor "$revision" FETCH_HEAD
actual=$(python3 - <<'PY'
import json,re
from pathlib import Path
from urllib.request import urlopen
p=Path.home()/'bryan/centro_mando_ims_datos/piloto/estado_despliegue.json'
e=json.loads(p.read_text())
with urlopen('http://127.0.0.1:3003/salud',timeout=15) as r:s=json.load(r)
revision=e.get('revision','')
if not re.fullmatch('[a-f0-9]{40}',revision) or s.get('revision')!=revision or s.get('ok') is not True:
 raise SystemExit('Detenido: estado y servicio no coinciden.')
print(revision)
PY
)
git -C "$repo" merge-base --is-ancestor "$actual" "$revision" || {
 echo 'Detenido: hay una revisión nueva que debe compararse antes.' >&2; exit 1;
}
carpeta=$(mktemp -d /tmp/ims-indicadores.XXXXXX)
trap 'rm -rf "$carpeta"' EXIT
git -C "$repo" show "$revision:enterprise/sql/consultas/consolidado_mysql_completo_v3.sql" > "$carpeta/consolidado.sql"
cat > "$carpeta/ims-indicadores-consolidado.service" <<'UNIT'
[Unit]
Description=Consolidado MySQL IMS para indicadores
After=mysql.service
[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/mysql --batch "--execute=CALL ims_indicadores.actualizar_consolidado_v3()"
TimeoutStartSec=30min
Nice=10
UNIT
cat > "$carpeta/ims-indicadores-consolidado.timer" <<'UNIT'
[Unit]
Description=Consolidar inventarios IMS a las 18h de Ecuador
[Timer]
OnCalendar=*-*-* 18:00:00 America/Guayaquil
Persistent=true
AccuracySec=1s
Unit=ims-indicadores-consolidado.service
[Install]
WantedBy=timers.target
UNIT
sudo -v
echo 'HISTORIAL PREVIO DEL TEMPORIZADOR Y DEL SERVICIO'
systemctl show ims-indicadores-consolidado.timer -p ActiveState -p LastTriggerUSec -p NextElapseUSecRealtime || true
systemctl show ims-indicadores-consolidado.service -p Result -p ExecMainStatus -p ExecMainStartTimestamp -p ExecMainExitTimestamp || true
sudo journalctl -u ims-indicadores-consolidado.service --since '7 days ago' --no-pager --grep='Finished|Failed|Started|Starting' -n 20 || true
for nombre in ims-indicadores-consolidado.service ims-indicadores-consolidado.timer; do
 if sudo test -e "/etc/systemd/system/$nombre"; then
  sudo cat "/etc/systemd/system/$nombre" | sed 's/actualizar_consolidado_v[12]()/actualizar_consolidado_v3()/g' > "$carpeta/previa"
  cmp -s "$carpeta/$nombre" "$carpeta/previa" || {
   echo "Detenido: ya existe una unidad diferente: $nombre" >&2; exit 1;
  }
 fi
done
marca=$(sudo mysql --batch --skip-column-names -e "SELECT CONCAT('EXISTE:',ROUTINE_COMMENT) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA='ims_indicadores' AND ROUTINE_NAME='actualizar_consolidado_v3';")
[[ -z "$marca" || "$marca" == EXISTE:IMS_CONSOLIDADO_MYSQL_V3 ]] || {
 echo 'Detenido: existe otro procedimiento con el mismo nombre.' >&2; exit 1;
}
if systemctl is-active --quiet ims-indicadores-consolidado.service; then
 echo 'Consolidación en curso. Espera a que finalice.' >&2; exit 1
fi
sudo systemd-analyze verify "$carpeta/ims-indicadores-consolidado.service" "$carpeta/ims-indicadores-consolidado.timer"
echo 'CONSTRUCCION INICIAL — FECHAS DEL CORTE EN UTC'
sudo mysql --default-character-set=utf8mb4 --table < "$carpeta/consolidado.sql"
for nombre in ims-indicadores-consolidado.service ims-indicadores-consolidado.timer; do
 sudo install -o root -g root -m 0644 "$carpeta/$nombre" "/etc/systemd/system/$nombre"
done
sudo systemctl daemon-reload
sudo systemctl enable --now ims-indicadores-consolidado.timer
systemctl is-active ims-indicadores-consolidado.timer
systemctl list-timers ims-indicadores-consolidado.timer --no-pager
echo 'Entregados: ims_indicadores.inventarios_consolidado_uio e inventarios_consolidado_gye. Servicio IMS sin reinstalar ni reiniciar.'
