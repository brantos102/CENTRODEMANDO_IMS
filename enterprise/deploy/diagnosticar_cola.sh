#!/usr/bin/env bash
# Solo consulta. No reinicia, no reencola y no cambia inventarios ni trabajos.
set -euo pipefail
if [[ $# != 1 || ! $1 =~ ^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$ ]]; then
  echo 'Uso: diagnosticar_cola.sh UUID_INVENTARIO' >&2
  exit 2
fi
imsInventario="$1"
systemctl show centro-mando-ims-ensayo.service --no-pager \
  --property=ActiveState --property=SubState --property=MainPID --property=ActiveEnterTimestamp
sudo mysql --table centromando_ims_ensayo <<SQL
SET SESSION time_zone = '+00:00';
START TRANSACTION READ ONLY;
SELECT UTC_TIMESTAMP() AS consulta_utc;
SELECT tipo, estado, COUNT(*) AS trabajos,
       MIN(creado_en) AS primero_utc, MAX(actualizado_en) AS ultima_actividad_utc
FROM ims_cm_trabajo
WHERE estado IN ('PENDIENTE','EJECUTANDO')
GROUP BY tipo, estado ORDER BY primero_utc;
SELECT id,tipo,estado,actualizado_en AS actividad_utc,
       TIMESTAMPDIFF(SECOND,actualizado_en,CURRENT_TIMESTAMP()) AS segundos_sin_actualizar
FROM ims_cm_trabajo WHERE estado='EJECUTANDO'
ORDER BY actualizado_en LIMIT 20;
SELECT id,estado,creado_en AS creado_utc,actualizado_en AS actividad_utc,
       JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.mensaje')) AS mensaje,
       JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.url')) AS enlace
FROM ims_cm_trabajo
WHERE tipo='PLANILLA_GOOGLE'
AND JSON_UNQUOTE(JSON_EXTRACT(parametros,'$.inventarioId'))='$imsInventario'
ORDER BY creado_en DESC LIMIT 20;
COMMIT;
SQL
sudo journalctl -u centro-mando-ims-ensayo.service --since '-15 minutes' --no-pager -o cat |
  python3 -c 'import sys,json
for line in sys.stdin:
    try:
        value=json.loads(line)
    except ValueError:
        continue
    if isinstance(value,dict) and isinstance(value.get("trabajadorCentro"),dict):
        print(json.dumps(value,ensure_ascii=False))'
