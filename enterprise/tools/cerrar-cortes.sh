#!/usr/bin/env bash
set -euo pipefail
umask 077
repo="$HOME/bryan/centro_mando_ims"
datos="$HOME/bryan/centro_mando_ims_datos"
activa=45bade365447d67f0d5fef1a5a8c6db9cc9bb929
rev=${1:?Falta revisión}
[[ $rev =~ ^[0-9a-f]{40}$ ]]
tmp=$(mktemp -d)
trap 'rm -f "$tmp/cortes.mjs" "$tmp/plan"; rmdir "$tmp"' EXIT
git -C "$repo" show "$rev:enterprise/tools/conciliar-cortes.mjs" > "$tmp/cortes.mjs"
cd "$datos/releases/$activa/enterprise"
node "$tmp/cortes.mjs" | tee "$tmp/plan"
firma=$(awk '/^Solo revisión. Firma del plan: /{print $NF}' "$tmp/plan")
[[ $firma =~ ^[a-f0-9]{64}$ ]]
echo 'Revisa los dos planes. Se incorporarán únicamente capturas vacías y ajustes verificados de Sheets, incluso sin C2/C3.'
echo 'Se reabrirán los entregados que requieran cambios y se entregarán ambos cortes con auditoría. Puede actualizarse el panel y calendario.'
echo 'El Excel no se envía al cliente. Para confirmar escribe CERRAR HYCITE'
read -r respuesta
[[ $respuesta == 'CERRAR HYCITE' ]] || { echo 'Sin cambios'; exit 0; }
node "$tmp/cortes.mjs" "$firma"
