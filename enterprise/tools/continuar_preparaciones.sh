#!/bin/bash
set -euo pipefail
cd "$HOME/bryan/centro_mando_ims"
base="${PWD}_datos/preparaciones"
tmp=$(mktemp -d)
trap 'rm -f "$tmp/limpiar" "$tmp/log"; rmdir "$tmp"' EXIT
git show f226cbbfabbbf9e776068beab7f047017c788f02:enterprise/tools/limpiar_preparaciones.sh > "$tmp/limpiar"
echo "7a672d94c08bb9fd6c54d1d35da6aa7a411dba29a2f9fe7901ae8b2269e60795  $tmp/limpiar" | sha256sum -c -
for lote in {1..10}; do
 echo "Lote $lote"
 curl -fsS --max-time 8 http://127.0.0.1:3003/salud
 echo
 bash "$tmp/limpiar" <<< LIMPIAR | tee "$tmp/log"
 grep -q '^Preparaciones candidatas: 0$' "$tmp/log" && break
done
df -h /
echo 'Distribución de releases, solo lectura'
du -sh "${PWD}_datos/releases"
find "${PWD}_datos/releases" -maxdepth 1 -type d -printf '%TY-%Tm-%Td %f\n' | sort | tail -10
curl -fsS --max-time 8 http://127.0.0.1:3003/salud
