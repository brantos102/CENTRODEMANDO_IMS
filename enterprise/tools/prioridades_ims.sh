#!/usr/bin/env bash
# Verifica y añade índices secundarios. No elimina registros ni altera credenciales.
set -euo pipefail
[[ $(hostname) == apps && $(id -un) == enicolalde ]]
sudo -v
exec 9<"$HOME/bryan/centro_mando_ims"
flock -n 9 || { echo 'Mantenimiento ya en curso'; exit 1; }
db=centromando_ims_ensayo
mysql_ims(){ sudo mysql --no-defaults --protocol=socket --skip-reconnect "$db" "$@"; }
valor_ims(){ mysql_ims -BN -e "$1"; }
validar_ims(){
 [[ $(df -B1 --output=avail /var/lib/mysql | tail -1) -gt 16106127360 ]] || { echo 'Espacio inferior a 15 GiB'; exit 1; }
 [[ $(valor_ims "SELECT IS_FREE_LOCK('ims_indicadores.consolidado_v1') AND NOT EXISTS(SELECT 1 FROM information_schema.innodb_trx WHERE trx_state='ROLLING BACK')") == 1 ]] || { echo 'Consolidación o reversión en curso'; exit 1; }
}
indice_ims(){
 local tabla=$1 nombre=$2 campos=$3 sql
 validar_ims
 [[ $(valor_ims "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='$tabla' AND engine='InnoDB'") == 1 ]]
 sql="SELECT COUNT(*) FROM (SELECT index_name,GROUP_CONCAT(column_name ORDER BY seq_in_index) columnas FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='$tabla' AND is_visible='YES' AND index_type='BTREE' GROUP BY index_name HAVING COUNT(sub_part)=0) i WHERE LEFT(CONCAT(columnas,','),CHAR_LENGTH('$campos')+1)='$campos,'"
 if [[ $(valor_ims "$sql") -gt 0 ]]; then echo "Cubierto $tabla ($campos)"; return; fi
 echo "Creando $nombre sin bloquear escrituras durante la construcción"
 mysql_ims -e "SET SESSION lock_wait_timeout=5; ALTER TABLE $tabla ADD INDEX $nombre ($campos), ALGORITHM=INPLACE, LOCK=NONE;"
 [[ $(valor_ims "$sql") -gt 0 ]]
}
df -h /var/lib/mysql
indice_ims ims_cm_trabajo ix_ims_cola estado,tipo,creado_en,id
indice_ims ims_cm_trabajo ix_ims_avisos actor_id,actualizado_en
indice_ims ims_cm_auditoria ix_ims_solicitudes tipo,creado_en,actor_id
mysql_ims --table <<'SQL'
EXPLAIN SELECT * FROM ims_cm_trabajo WHERE estado='PENDIENTE' AND tipo='PLANILLA_GOOGLE' ORDER BY creado_en,id LIMIT 1;
SELECT tipo,estado,COUNT(*) cantidad,MIN(creado_en) desde,MAX(actualizado_en) ultimo
FROM ims_cm_trabajo WHERE estado IN ('PENDIENTE','EJECUTANDO') GROUP BY tipo,estado;
SELECT tipo,estado,actualizado_en FROM ims_cm_trabajo WHERE tipo='GOOGLE_DELTA' ORDER BY creado_en DESC LIMIT 1;
SELECT sede, inventarios,filas,corte_utc-INTERVAL 5 HOUR hora_ecuador FROM ims_indicadores.cortes_sede ORDER BY corte_utc DESC LIMIT 4;
SELECT @@binlog_expire_logs_seconds/86400 dias_retencion;
SQL
mysql_ims -BN -e 'SHOW BINARY LOGS' | awk '{s+=$2}END{printf "Binlogs: %d archivos, %.2f GiB\n",NR,s/1073741824}'
datos="$HOME/bryan/centro_mando_ims_datos"
du -sh "$datos"/{preparaciones,releases,respaldos}
df -h /var/lib/mysql
