#!/bin/bash
# Solo lectura. Ejecutar como propietario del despliegue.
set -euo pipefail
[[ $(hostname) == apps && $(id -un) == enicolalde ]]
sudo -v
df -h /
sudo journalctl -u 'ims-limpieza*.service' -n 12 --no-pager
while systemctl list-units --state=active,activating --no-legend 'ims-limpieza*.service' | grep 'ims-limpieza'; do
 echo 'Esperando a que termine el mantenimiento antes de publicar…'
 sleep 20
done
df -h /
datos="$HOME/bryan/centro_mando_ims_datos"
ionice -c3 du -sh "$datos"/{releases,preparaciones,respaldos}
sudo vgs --noheadings -o vg_name,vg_free
sudo mysql -BN -e 'SHOW BINARY LOGS' | awk '{s+=$2}END{printf "Binlogs: %d archivos, %.2f GiB\n",NR,s/1073741824}'
sudo mysql --table <<'SQL'
SELECT @@version AS version_mysql, @@binlog_expire_logs_seconds/86400 AS dias_binlog;
SELECT COUNT(*) AS replicas_conectadas FROM information_schema.PROCESSLIST WHERE COMMAND LIKE 'Binlog Dump%';
SELECT TABLE_NAME,ROUND((data_length+index_length)/1073741824,2) GiB
FROM information_schema.TABLES WHERE TABLE_SCHEMA='centromando_ims_ensayo'
ORDER BY data_length+index_length DESC LIMIT 5;
SQL
echo 'Posibles respaldos locales mayores de 100 MiB (sin verificar)'
sudo find /var/backups "$datos/respaldos" -xdev -type f -size +100M -printf '%TF %s %f\n' | sort -r | head -10
systemctl list-timers --all --no-pager | grep -Ei 'respaldo|backup|retencion' || true
curl -fsS --max-time 8 http://127.0.0.1:3003/salud
echo
