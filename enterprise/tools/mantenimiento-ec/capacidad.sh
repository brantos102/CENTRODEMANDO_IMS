#!/bin/bash
# Solo lectura. Medir por separado el servidor, MySQL compartido y las dos bases de IMS.
set -euo pipefail
export LC_ALL=C
date -Is
df -h / /var/lib/mysql
df -B1 --output=source,size,used,avail,pcent,target / /var/lib/mysql
db=centromando_ims_ensayo
mysql_local() {
  if [[ $EUID == 0 ]]; then
    /usr/bin/mysql --no-defaults --protocol=socket "$@"
  else
    sudo /usr/bin/mysql --no-defaults --protocol=socket "$@"
  fi
}
mysql_local --batch --skip-column-names -e 'SHOW BINARY LOGS' |
  awk '{n++; b+=$2} END {printf "binlogs_compartidos archivos=%d GiB=%.3f\n",n,b/1073741824}'
mysql_local --batch "$db" <<'SQL'
SET SESSION MAX_EXECUTION_TIME=12000;
START TRANSACTION READ ONLY;
SELECT @@version version_mysql,@@binlog_expire_logs_seconds/86400 dias_binlog;
SELECT TABLE_SCHEMA,ROUND(SUM(DATA_LENGTH+INDEX_LENGTH)/1073741824,3) GiB_estimados
FROM information_schema.tables WHERE table_schema NOT IN ('mysql','sys','performance_schema','information_schema')
GROUP BY table_schema ORDER BY 2 DESC;
SELECT SUBSTRING_INDEX(name,'/',1) esquema, ROUND(SUM(allocated_size)/1073741824,3) GiB_asignados
FROM information_schema.innodb_tablespaces WHERE SUBSTRING_INDEX(name,'/',1) IN (DATABASE(),'ims_indicadores')
GROUP BY 1;
SELECT name,ROUND(allocated_size/1073741824,3) GiB_asignados FROM information_schema.innodb_tablespaces
WHERE SUBSTRING_INDEX(name,'/',1)=DATABASE() ORDER BY allocated_size DESC LIMIT 8;
SELECT sede,estado,COUNT(*) inventarios FROM ims_op_inventario GROUP BY sede,estado;
SELECT DATE(creado_en) dia,COUNT(*) operaciones,COUNT(DISTINCT actor_id) actores_con_operaciones
FROM ims_op_operacion WHERE creado_en>=CURRENT_DATE-INTERVAL 7 DAY GROUP BY 1 ORDER BY 1;
SELECT ROUTINE_NAME FROM information_schema.routines
WHERE ROUTINE_SCHEMA='ims_indicadores' AND ROUTINE_NAME LIKE 'actualizar_consolidado%';
SELECT c.sede,c.inventarios,c.filas,c.corte_utc FROM ims_indicadores.cortes_sede c
JOIN (SELECT sede,MAX(corte_utc) ultimo FROM ims_indicadores.cortes_sede GROUP BY sede) u
ON u.sede=c.sede AND u.ultimo=c.corte_utc;
ROLLBACK;
SQL
if [[ -n ${SUDO_USER:-} ]]; then home=$(getent passwd "$SUDO_USER"|cut -d: -f6); else home=$HOME; fi
base="$home/bryan/centro_mando_ims_datos"
[[ ! -d "$base" ]] || du -x -B1 --max-depth=1 "$base" |sort -rn|sed -n "1,15p"
