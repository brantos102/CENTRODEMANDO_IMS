#!/usr/bin/env bash
set -euo pipefail
umask 077
repo="$HOME/bryan/centro_mando_ims"
datos="$HOME/bryan/centro_mando_ims_datos"
rev=${1:?Falta revisión}
[[ $rev =~ ^[0-9a-f]{40}$ ]]
tmp=$(mktemp -d)
trap 'rm -f "$tmp/cortes.mjs" "$tmp/plan"; rmdir "$tmp"' EXIT
git -C "$repo" show "$rev:enterprise/tools/conciliar-cortes.mjs" > "$tmp/cortes.mjs"
export IMS_REVISION_VERIFICADA="$rev"
cd "$datos/releases/$rev/enterprise"
fallo=0
for corte in 261222_HYCITE 261215_HYCITE; do
 echo "===== $corte ====="
 if ! node "$tmp/cortes.mjs" "$corte" | tee "$tmp/plan"; then fallo=1; continue; fi
 firma=$(awk '/^Solo revisión. Firma del plan: /{print $NF}' "$tmp/plan")
 [[ $firma =~ ^[a-f0-9]{64}$ ]]
 echo 'Se importarán capturas vacías y ajustes verificados, incluso sin C2/C3. Si procede se reabre y entrega con auditoría y actualización de panel y calendario.'
 echo 'Revisa los valores IMS y Sheets. Puede sustituirse la observación de la línea 162 del día 22 o reiniciarse y recargarse la línea 95 del día 15 con auditoría.'
 echo "Para elegir los valores de Sheets escribe APLICAR SHEETS $corte o pulsa Enter para omitir"
 read -r respuesta </dev/tty
 if [[ $respuesta != "APLICAR SHEETS $corte" ]]; then echo "Omitido $corte"; fallo=1; continue; fi
 node "$tmp/cortes.mjs" "$corte" "$firma" || fallo=1
done
exit "$fallo"
