"""Retirar solo dependencias regenerables de releases IMS antiguos."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

BASE = Path('/home/enicolalde/bryan/centro_mando_ims_datos')
ROOT = BASE / 'releases'
PILOTO = BASE / 'piloto'
PREVIA = 'e11a53341a47288f47574df31ed10d2714b7d6d1'


def exigir(condicion):
    if not condicion:
        raise RuntimeError('Precondición de mantenimiento incumplida')


def salud():
    with urlopen('http://127.0.0.1:3003/salud', timeout=5) as response:
        estado = json.load(response)
    exigir(estado['ok'] is True and estado['revision'] == json.loads(
        (PILOTO / 'estado_despliegue.json').read_text())['revision'])
    return estado['revision']


def candidatas(root, activa):
    versiones = sorted((p for p in root.iterdir() if re.fullmatch('[a-f0-9]{40}', p.name)
                        and not p.is_symlink() and p.is_dir()),
                       key=lambda p: p.stat().st_mtime, reverse=True)
    for p in versiones[10:]:
        if p.name not in (activa, PREVIA) and time.time()-p.stat().st_mtime > 48*3600:
            yield p


def limpiar(p, aplicar):
    manifiesto = p / 'version.json'
    deps = p / 'enterprise/node_modules'
    lock = p / 'enterprise/package-lock.json'
    if not deps.is_dir() or not lock.is_file() or not manifiesto.is_file():
        return 0
    exigir(all(x.resolve() == x and x.stat().st_uid == os.getuid()
               for x in (p, manifiesto, deps, lock)))
    estado = json.loads(manifiesto.read_text())
    if estado.get('revision') != p.name or estado.get('listo') is not True:
        return 0
    import hashlib
    exigir(estado['archivos']['enterprise/package-lock.json'] ==
           hashlib.sha256(lock.read_bytes()).hexdigest())
    size = int(subprocess.check_output(['du', '-sx', '-B1', deps]).split()[0])
    print('Retirar' if aplicar else 'Candidata', p.name, size // 1048576, 'MiB', flush=True)
    if aplicar:
        # El instalador reinstala con npm ci al encontrar listo=false.
        estado['listo'] = False
        with tempfile.NamedTemporaryFile(mode='w', dir=p, delete=False) as f:
            json.dump(estado, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(f.name, manifiesto)
        subprocess.run(['rm', '--one-file-system', '-rf', '--', deps], check=True)
        exigir(not deps.exists())
    return size


def main():
    exigir(sys.argv[1:] in ([], ['--aplicar']) and os.getuid() != 0)
    exigir(ROOT.resolve() == ROOT and PILOTO.resolve() == PILOTO)
    with (PILOTO / 'actualizacion.lock').open('r') as bloqueo:
        fcntl.flock(bloqueo, fcntl.LOCK_EX | fcntl.LOCK_NB)
        activa = salud()
        unidad = subprocess.check_output(['systemctl', 'cat', 'centro-mando-ims-ensayo.service'])
        exigir(activa.encode() in unidad)
        refs = subprocess.run(["grep", "-rhEo", "releases/[a-f0-9]{40}", "/etc/systemd/system", "/etc/apache2", "/etc/cron.d"], capture_output=True)
        exigir(refs.returncode == 0)
        unidad += refs.stdout
        montajes = Path('/proc/self/mountinfo').read_bytes()
        total = 0
        for p in candidatas(ROOT, activa):
            if p.name.encode() in unidad or os.fsencode(p) in montajes:
                continue
            if len(sys.argv) > 1:
                exigir(salud() == activa)
                abiertos = subprocess.run(['lsof', '-nP', '+D', p], capture_output=True)
                if abiertos.returncode != 1 or abiertos.stdout or abiertos.stderr:
                    print('Omitida por uso o comprobación incompleta', p.name)
                    continue
            total += limpiar(p, len(sys.argv) > 1)
            time.sleep(1)
        exigir(salud() == activa)
        print('Dependencias evaluadas %.2f GiB | Libre %.2f GiB' %
              (total/2**30, shutil.disk_usage(ROOT).free/2**30))


if __name__ == '__main__':
    main()
