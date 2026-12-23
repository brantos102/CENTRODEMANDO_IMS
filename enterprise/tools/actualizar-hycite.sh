#!/usr/bin/env bash
set -euo pipefail
umask 077
rev=${1:?Falta revisión}
[[ $rev =~ ^[0-9a-f]{40}$ && $(hostname) == apps && $(id -un) == enicolalde ]]
cd "$HOME/bryan/centro_mando_ims"
git merge-base --is-ancestor "$rev" FETCH_HEAD
tmp=$(mktemp -d)
trap 'rm -f "$tmp/instalar" "$tmp/conciliar"; rmdir "$tmp"' EXIT
salud(){ curl -fsS --max-time 10 http://127.0.0.1:3003/salud | python3 -c 'import json,sys; d=json.load(sys.stdin);sys.exit(1) if not d["ok"] else print(d["revision"])'; }
activa=$(salud)
if [[ "$activa" != "$rev" ]]; then
 echo '===== INSTALACIÓN IMS ====='
 git show "$rev:enterprise/deploy/habilitar_centro.sh" > "$tmp/instalar"
 IMS_LOGIN_INTERACTIVO=1 bash "$tmp/instalar" "$rev" --actualizar-conteo
fi
[[ $(salud) == "$rev" ]]
echo "INTERFAZ ACTIVA $rev"
echo 'La conciliación es independiente. Si se detiene, la interfaz sigue instalada.'
git show "$rev:enterprise/tools/cerrar-cortes.sh" > "$tmp/conciliar"
bash "$tmp/conciliar" "$rev"
echo '===== ACTUALIZACIÓN DEL CONSOLIDADO MYSQL ====='
sudo systemctl start ims-indicadores-consolidado.service
for tabla in inventarios_consolidado inventarios_consolidado_uio; do
 echo "$tabla"
 filas=$(sudo mysql -BN -e "SELECT ID,COUNT(*),SUM(\`RESULTADO UNIDADES\`='CORRECTO'),SUM(CAST(\`CONTEO FISICO\` AS DECIMAL(30,9))),COUNT(\`CONTEO FISICO\`) FROM ims_indicadores.$tabla WHERE sede='UIO' AND estado_inventario='ENTREGADO' AND ID IN ('261215_HYCITE','261222_HYCITE') GROUP BY ID ORDER BY ID")
 printf '%s\n' "$filas"
 awk '$1=="261215_HYCITE" && $2==165 && $3==165 && $4==11581 && $5==165 {a++}
      $1=="261222_HYCITE" && $2==162 && $3==162 && $4==14530 && $5==162 {b++}
      END{exit !(a==1 && b==1 && NR==2)}' <<< "$filas" || { echo 'Revisar el consolidado antes de publicar.'; exit 1; }
done
echo 'Ambos cortes confirmados en MySQL general y UIO.'
salud
