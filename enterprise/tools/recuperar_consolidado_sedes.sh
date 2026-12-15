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
git -C "$repo" show "$revision:enterprise/sql/consultas/consolidado_mysql_incremental_v4.sql" > "$carpeta/consolidado.sql"
cat > "$carpeta/ims-indicadores-consolidado.service" <<'UNIT'
[Unit]
Description=Consolidado MySQL IMS para indicadores
After=mysql.service
[Service]
Type=oneshot
User=root
ExecStart=/usr/bin/mysql --batch "--execute=CALL ims_indicadores.actualizar_consolidado_v4()"
TimeoutStartSec=2h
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
  sudo cat "/etc/systemd/system/$nombre" | sed 's/actualizar_consolidado_v[123]()/actualizar_consolidado_v4()/g;s/^TimeoutStartSec=30min$/TimeoutStartSec=2h/' > "$carpeta/previa"
  cmp -s "$carpeta/$nombre" "$carpeta/previa" || {
   echo "Detenido: ya existe una unidad diferente: $nombre" >&2; exit 1;
  }
 fi
done
marca=$(sudo mysql --batch --skip-column-names -e "SELECT CONCAT('EXISTE:',ROUTINE_COMMENT) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA='ims_indicadores' AND ROUTINE_NAME='actualizar_consolidado_v4';")
[[ -z "$marca" || "$marca" == EXISTE:IMS_CONSOLIDADO_MYSQL_V4 ]] || {
 echo 'Detenido: existe otro procedimiento con el mismo nombre.' >&2; exit 1;
}
unidad=ims-recuperar-consolidado
sudo systemd-analyze verify "$carpeta/ims-indicadores-consolidado.service" "$carpeta/ims-indicadores-consolidado.timer"
cat > "$carpeta/aplicar.sh" <<'RUN'
#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
trap 'rm -f -- aplicar.sh consolidado.sql ims-indicadores-consolidado.service ims-indicadores-consolidado.timer; rmdir -- "$PWD" || true' EXIT
servicio=ims-indicadores-consolidado.service
timer=ims-indicadores-consolidado.timer
destino=/etc/systemd/system
# No iniciar mientras el servidor esté deshaciendo transacciones.
for ((n=0;n<240;n++)); do
 estado=$(mysql -N -B -e "SELECT CONCAT(COALESCE(IS_USED_LOCK('ims_indicadores.consolidado_v1'),0),'/',COUNT(*)) FROM information_schema.innodb_trx WHERE trx_state='ROLLING BACK'")
 if [[ "$estado" == 0/0 ]] && ! systemctl is-active --quiet "$servicio"; then break; fi
 echo "Esperando liberación de MySQL. Proceso del consolidado/reversiones activas $estado"
 sleep 30
done
if (( n==240 )); then echo 'Continúa ocupado. Se conserva la configuración anterior.'; exit 1; fi
comprobar(){
 test -f "$destino/$timer" && cmp "$timer" "$destino/$timer" || return 1
 sed 's/actualizar_consolidado_v[123]()/actualizar_consolidado_v4()/g;s/^TimeoutStartSec=30min$/TimeoutStartSec=2h/' "$destino/$servicio" | cmp - "$servicio"
}
comprobar
echo 'MySQL libre. Inicio del corte incremental.'
mysql --default-character-set=utf8mb4 --batch --unbuffered < consolidado.sql
comprobar
# Cambia el comando de la unidad únicamente si MySQL confirmó el corte.
install -o root -g root -m 0644 "$servicio" "$destino/.$servicio.ims-v4"
mv -fT "$destino/.$servicio.ims-v4" "$destino/$servicio"
systemctl daemon-reload
systemctl enable --now "$timer"
systemctl is-active "$timer"
systemctl show "$servicio" -p ExecStart | grep -F 'actualizar_consolidado_v4()'
systemctl list-timers "$timer" --no-pager
echo 'CORTE V4 CONFIRMADO Y TEMPORIZADOR ACTIVO'
RUN
privado=$(sudo mktemp -d /run/ims-consolidacion.XXXXXXXX)
sudo install -o root -g root -m 0600 "$carpeta/"{aplicar.sh,consolidado.sql,ims-indicadores-consolidado.service,ims-indicadores-consolidado.timer} "$privado/"
sudo systemd-run --collect --unit="$unidad" --property=Nice=10 /bin/bash "$privado/aplicar.sh"
echo "Trabajo en segundo plano. Ver progreso con sudo journalctl -fu $unidad"
