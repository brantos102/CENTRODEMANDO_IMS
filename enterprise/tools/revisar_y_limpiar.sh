#!/bin/bash
# Desde la cuenta de despliegue, con la revisión recibida en FETCH_HEAD.
set -euo pipefail
cd "$HOME/bryan/centro_mando_ims"
[[ $(hostname) == apps && $(id -un) == enicolalde && $1 =~ ^[a-f0-9]{40}$ ]]
git merge-base --is-ancestor "$1" FETCH_HEAD
sudo -v
df -h /
curl -fsS --max-time 8 http://127.0.0.1:3003/salud
echo
sudo mysql --table centromando_ims_ensayo <<'SQL'
START TRANSACTION READ ONLY;
SELECT p.rol,p.rol_wms,a.activo,ac.sede
FROM ims_auth_usuario u JOIN ims_op_actor a ON a.id=u.actor_id
LEFT JOIN ims_cm_perfil p ON p.actor_id=u.actor_id
LEFT JOIN ims_cm_acceso ac ON ac.actor_id=u.actor_id
WHERE u.correo='aquiroz@itsanet.com';
SELECT i.codigo_operativo,i.sede,i.estado,n.borrador,n.fecha_inicio,
 COUNT(DISTINCT ic.cliente_id) clientes,COUNT(DISTINCT pe.cliente_id) permisos,
 COUNT(DISTINCT np.cliente_id) perfiles_wms
FROM ims_op_inventario i LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id
LEFT JOIN ims_op_inventario_cliente ic ON ic.inventario_id=i.id
LEFT JOIN ims_auth_usuario u ON u.correo='aquiroz@itsanet.com'
LEFT JOIN ims_op_permiso pe ON pe.actor_id=u.actor_id AND pe.inventario_id=i.id AND pe.cliente_id=ic.cliente_id
LEFT JOIN ims_nat_perfil np ON np.actor_id=u.actor_id AND np.inventario_id=i.id AND np.cliente_id=ic.cliente_id
WHERE LEFT(i.codigo_operativo,9)='261221_SG' GROUP BY i.id,i.codigo_operativo,i.sede,i.estado,n.borrador,n.fecha_inicio;
COMMIT;
SQL
sudo mysql -BN -e 'SHOW BINARY LOGS' | awk '{s+=$2}END{printf "Binlogs: %.2f GiB\n",s/1073741824}'
if systemctl list-units --state=active,activating --no-legend 'ims-limpieza*.service' | grep 'ims-limpieza'; then
 echo 'Ya hay una limpieza activa. Se conserva la tarea en curso.'
 exit 0
fi
tmp=$(mktemp -d)
git show "$1:enterprise/tools/limpiar_preparaciones.sh" > "$tmp/preparaciones"
git show "$1:enterprise/tools/limpiar_dependencias.py" > "$tmp/dependencias"
sudo systemd-run --uid="$(id -un)" --unit="ims-limpieza-$(date +%s)" \
 --property=Nice=15 --property=CPUQuota=20% --property=IOWeight=10 --property=MemoryMax=384M \
 /bin/bash -euc '
 cd "$1"
 trap "rm -f preparaciones dependencias" EXIT
 df -h /
 bash preparaciones <<< LIMPIAR
 python3 -Bu dependencias --aplicar
 df -h /
 curl -fsS --max-time 8 http://127.0.0.1:3003/salud
 ' mantenimiento "$tmp"
