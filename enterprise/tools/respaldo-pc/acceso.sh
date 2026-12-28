#!/bin/bash
set -euo pipefail
export PATH=/usr/bin:/bin
case "${SSH_ORIGINAL_COMMAND:-}" in
  ims-prueba) echo IMS_CLAVE_OK; exit 0 ;;
  ims-copia) [[ -f /etc/ims-copia-habilitada ]] || exit 77 ;;
  *) exit 126 ;;
esac
exec 9<"$HOME/bryan/centro_mando_ims_datos/piloto/actualizacion.lock"
flock -n 9
test "$(hostname)" = apps
test "$(df -B1 --output=avail / | tail -1)" -gt 8589934592
curl -fsS --max-time 10 http://127.0.0.1:3003/salud >/dev/null
nice -n 15 sudo -n /usr/bin/mysqldump --no-defaults --protocol=socket --single-transaction --quick --skip-lock-tables --no-tablespaces --hex-blob --routines --events --triggers --set-gtid-purged=OFF --databases centromando_ims_ensayo ims_indicadores iv_itsanet rrhh | gzip -1
