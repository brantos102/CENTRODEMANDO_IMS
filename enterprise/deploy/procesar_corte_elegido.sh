#!/usr/bin/env bash
# Procesa exclusivamente el ZIP elegido: copia privada MySQL y proyección.
set -euo pipefail
umask 077
test "$(hostname)" = "${IMS_SERVIDOR:-apps}"
test "$(id -un)" = "${IMS_USUARIO:-enicolalde}"
test "$#" -eq 3
imsRevision="$1"
imsArchivo="$2"
imsCorte="$3"
[[ "$imsRevision" =~ ^[a-f0-9]{40}$ ]]
test "$imsCorte" = '07e58bf9-6fe1-4bf0-b93e-d1a89cb66764'
imsCodigo="${IMS_APP:-/home/enicolalde/bryan/centro_mando_ims}"
imsDatos="${IMS_DATOS:-/home/enicolalde/bryan/centro_mando_ims_datos}"
[[ "$imsArchivo" =~ ^"$imsDatos"/entrada/ims-abiertos-[a-f0-9]{32}\.zip$ ]]
test "$(realpath -m "$imsCodigo")" = "$imsCodigo"
test "$(realpath -m "$imsDatos")" = "$imsDatos"
test "$(realpath -m "$imsDatos/entrada")" = "$imsDatos/entrada"
test "$(realpath -m "$imsArchivo")" = "$imsArchivo"
test -O "$imsDatos"
test -O "$imsArchivo"
test -f "$imsArchivo"
test "$(stat -c %a "$imsDatos")" = 700
test "$(stat -c %a "$imsDatos/entrada")" = 700
test "$(stat -c %a "$imsArchivo")" = 600
test -z "$(git -C "$imsCodigo" status --porcelain)"
git -C "$imsCodigo" merge-base --is-ancestor "$imsRevision" FETCH_HEAD
imsTrabajo="$imsDatos/preparaciones/$imsRevision/codigo"
test "$(realpath -m "$imsTrabajo")" = "$imsTrabajo"
if [ ! -e "$imsTrabajo" ]; then git -C "$imsCodigo" worktree add --quiet --detach "$imsTrabajo" "$imsRevision"; fi
test "$(git -C "$imsTrabajo" rev-parse HEAD)" = "$imsRevision"
test -z "$(git -C "$imsTrabajo" status --porcelain)"
test ! -L "$imsTrabajo/enterprise/node_modules"
test "$(realpath -m "$imsDatos/cache/npm")" = "$imsDatos/cache/npm"
cd "$imsTrabajo/enterprise"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund --cache "$imsDatos/cache/npm"
node --test tests/copia-abiertos.test.mjs
python3 -m unittest discover -s tests -p 'corte_elegido_test.py'
python3 deploy/procesar_corte_elegido.py --zip "$imsArchivo" --corte-id "$imsCorte"
