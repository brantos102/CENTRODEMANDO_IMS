#!/bin/bash
set -euo pipefail
umask 077
[[ $(hostname) == apps && $(id -un) == enicolalde && ! -e /etc/ims-copia-habilitada ]]
cd "$(dirname "$0")"
read -r -p 'Pegue la linea de ims_respaldo.pub y pulse Enter: ' tipo clave resto </dev/tty
[[ $tipo == ssh-ed25519 && $clave =~ ^[A-Za-z0-9+/]+={0,2}$ ]]
huella=$(printf '%s %s\n' "$tipo" "$clave" | ssh-keygen -lf - | awk '{print $2}')
[[ $huella == "${1:?Falta huella}" ]] || { echo 'Huella incorrecta'; exit 1; }
echo "Huella verificada $huella"
archivo="$HOME/.ssh/authorized_keys"
[[ ! -L "$archivo" && ! -L "$HOME/.ssh" ]]
linea="restrict,command=\"/usr/local/bin/ims-respaldo-ssh\" $tipo $clave IMS-RESPALDO-WINDOWS"
for f in "$archivo" "${archivo}2"; do
  if [[ -e "$f" ]]; then
    [[ -f "$f" && -r "$f" ]]
    if grep -Fq -- "$clave" "$f"; then
      echo "Clave existente en $f. Revisar antes de modificar."
      exit 1
    fi
  fi
done
sudo install -o root -g root -m 0755 acceso.sh /usr/local/bin/ims-respaldo-ssh
printf '\n%s\n' "$linea" >> "$archivo"
chmod 600 "$archivo"
echo 'Clave restringida instalada. Solo prueba habilitada.'
