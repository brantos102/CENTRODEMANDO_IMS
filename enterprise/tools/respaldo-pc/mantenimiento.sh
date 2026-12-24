#!/bin/bash
set -euo pipefail
cd "$HOME/bryan/centro_mando_ims"
rev=a53c23aa4ceafd980004a96e6690e16a52f37df5
tmp=$(mktemp -d)
trap 'rm -f "$tmp/prep" "$tmp/deps"; rmdir "$tmp"' EXIT
git show "$rev:enterprise/tools/limpiar_preparaciones.sh" > "$tmp/prep"
git show "$rev:enterprise/tools/limpiar_dependencias.py" > "$tmp/deps"
df -h /
bash "$tmp/prep" <<< LIMPIAR
python3 -Bu "$tmp/deps" --aplicar
curl -fsS --max-time 10 http://127.0.0.1:3003/salud
echo
df -h /
