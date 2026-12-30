#!/bin/bash
set -euo pipefail
umask 077
[[ $(hostname) == apps && $(id -un) == enicolalde ]]
cd "$HOME/bryan/centro_mando_ims"
rev=${1:?Falta revision}
[[ $rev =~ ^[0-9a-f]{40}$ && $(git rev-parse FETCH_HEAD) == "$rev" ]]
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
git archive "$rev" enterprise/tools/{mirgor_uio.py,diagnostico_mirgor.sql,mantenimiento-ec,limpiar_dependencias.py,limpiar_vscode.py} enterprise/deploy/habilitar_centro.sh | tar -x -C "$dir"
t="$dir/enterprise/tools"
salud(){
  curl -fsS --max-time 12 http://127.0.0.1:3003/salud | python3 -c 'import json,sys; d=json.load(sys.stdin); sys.exit(1) if not d["ok"] else print(d["revision"])'
}
estado(){
  sudo mysql --table centromando_ims_ensayo < "$t/diagnostico_mirgor.sql"
}
activa=$(salud)
echo "IMS activo $activa"
sudo -v
case "${2:-revisar}" in
  revisar)
    bash "$t/mantenimiento-ec/capacidad.sh"
    estado
    python3 -I -B "$t/mirgor_uio.py"
    ;;
  corregir|revertir)
    exec 9<"$HOME/bryan/centro_mando_ims_datos/piloto/actualizacion.lock"
    flock -n 9 || { echo "Actualización en curso"; exit 1; }
    if [[ $2 == corregir ]]; then
      python3 -I -B "$t/mirgor_uio.py" --aplicar
    else
      python3 -I -B "$t/mirgor_uio.py" --revertir "${3:?Indica el archivo de reversión}"
    fi
    echo 'Los indicadores se actualizarán en el siguiente corte satisfactorio.'
    estado
    ;;
  mantenimiento)
    bash "$t/mantenimiento-ec/instalar.sh"
    sudo systemctl start ims-capacidad-ec.service
    sudo journalctl -u ims-capacidad-ec.service -n 60 --no-pager
    ;;
  actualizar)
    if [[ $activa != "$rev" ]]; then
      IMS_LOGIN_INTERACTIVO=1 bash "$dir/enterprise/deploy/habilitar_centro.sh" "$rev" --actualizar-conteo
    fi
    [[ $(salud) == "$rev" ]]
    ;;
  *) exit 2 ;;
esac
salud
