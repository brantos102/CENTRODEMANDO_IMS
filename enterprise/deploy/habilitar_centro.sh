#!/usr/bin/env bash
# Recupera datos administrativos y publica solo el servicio propio, con reversión.
set -euo pipefail
umask 077
test "$(hostname)" = "${IMS_SERVIDOR:-apps}"
test "$(id -un)" = "${IMS_USUARIO:-enicolalde}"
if [[ $# != 1 && !( $# == 2 && ${2-} == --actualizar-conteo ) ]]; then
  echo 'Uso: habilitar_centro.sh REVISION [--actualizar-conteo]' >&2
  exit 2
fi
imsRevision="$1"
[[ "$imsRevision" =~ ^[a-f0-9]{40}$ ]]
imsCodigo="${IMS_APP:-/home/enicolalde/bryan/centro_mando_ims}"
imsDatos="${IMS_DATOS:-/home/enicolalde/bryan/centro_mando_ims_datos}"
test "$(realpath -m "$imsCodigo")" = "$imsCodigo"
test "$(realpath -m "$imsDatos")" = "$imsDatos"
test -z "$(git -C "$imsCodigo" status --porcelain)"
git -C "$imsCodigo" merge-base --is-ancestor "$imsRevision" FETCH_HEAD
imsTrabajo="$imsDatos/preparaciones/$imsRevision/codigo"
test "$(realpath -m "$imsTrabajo")" = "$imsTrabajo"
if [ ! -e "$imsTrabajo" ]; then git -C "$imsCodigo" worktree add --quiet --detach "$imsTrabajo" "$imsRevision"; fi
test "$(git -C "$imsTrabajo" rev-parse HEAD)" = "$imsRevision"
test -z "$(git -C "$imsTrabajo" status --porcelain)"
test ! -L "$imsTrabajo/enterprise/node_modules"
# Precomprobación de solo lectura antes de instalar dependencias o ejecutar pruebas.
# actualizar_piloto vuelve a comprobarlo bajo el bloqueo de despliegue.
if [[ ${2-} == --actualizar-conteo ]]; then
  python3 -I -B - "$imsTrabajo/enterprise/deploy" "$imsDatos" "$imsRevision" <<'PYIMS'
import json
import sys
from pathlib import Path
sys.path.insert(0, sys.argv[1])
import preparar_centro as cm
try:
    estado_path = Path(sys.argv[2]) / 'piloto/estado_despliegue.json'
    estado = json.loads(cm.p.privado(estado_path).read_text())
    cm.validar_origen_conteo(estado, sys.argv[3])
    print('Origen compatible: ' + estado['revision'] + ' → ' + sys.argv[3])
except (cm.p.PilotoError, OSError, ValueError) as e:
    print('Detenido antes de las pruebas: ' + str(e), file=sys.stderr)
    raise SystemExit(1)
PYIMS
fi
cd "$imsTrabajo/enterprise"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --cache "$imsDatos/cache/npm"
npm test
python3 -m unittest discover -s tests -p '*_test.py'
if [[ ${2-} == --actualizar-conteo ]]; then
  sudo -v
  python3 -B deploy/actualizar_piloto.py --revision "$imsRevision" --conteos-esperados 352 --filas-esperadas 97822 \
    --operacion-nativa --erp-consulta --erp-creacion --centro --actualizar-conteo
  exec python3 -B deploy/verificar_cierre.py --revision "$imsRevision"
fi
python3 deploy/preparar_erp.py --registro "$imsDatos/ERP_LECTURA_5b24e0016a134b1e9aae96f878faf9ff/registro_erp_runtime_NO_COMPARTIR.json" --creacion
sudo -v
python3 deploy/preparar_centro.py
if [ -f "$imsDatos/entrada/catalogos_ims_privados_20261116.zip" ]; then
  python3 deploy/cargar_catalogos.py
else
  echo '{"catalogos_privados":"ZIP_NO_RECIBIDO","accion":"CARGAR_POS_ITSANET_PARA_MAPA_REAL"}'
fi
if [ -f "$imsDatos/entrada/layout_bm_privado_20261117.zip" ]; then
  python3 deploy/cargar_layout.py
else
  echo '{"layout_privado":"ZIP_NO_RECIBIDO","distribucion":"PROVISIONAL_SIN_PLANO"}'
fi
python3 deploy/actualizar_piloto.py --revision "$imsRevision" --conteos-esperados 352 --filas-esperadas 97822 --operacion-nativa --erp-consulta --erp-creacion --centro
python3 deploy/activar_usuarios_centro.py
if ! python3 deploy/verificar_cierre.py --revision "$imsRevision"; then
  echo '{"instalacion_finalizada":true,"informe_cierre_confirmado":false,"accion":"Revisar el diagnóstico de cierre de la revisión instalada."}'
fi
