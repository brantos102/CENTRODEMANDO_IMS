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


def opciones_lsof(montajes):
    # Solo montajes virtuales fuera del árbol de releases. No silenciar otras alertas.
    args = []
    for linea in montajes.decode(errors='replace').splitlines():
        ruta = linea.split()[4]
        tipo = linea.split(' - ', 1)[1].split()[0]
        if ((ruta == '/dev/mqueue' and tipo == 'mqueue') or
                (tipo == 'nsfs' and re.fullmatch(r'/run/docker/netns/[a-f0-9]{7,64}', ruta)) or
                (tipo == 'overlay' and re.fullmatch(
                    r'/var/lib/docker/rootfs/overlayfs/[a-f0-9]{64}', ruta)) or
                (re.fullmatch(r'/run/user/[0-9]+/(doc|gvfs)', ruta) and
                 tipo in ('fuse.portal', 'fuse.gvfsd-fuse'))):
            args.extend(['-e', ruta])
    return args


def sin_uso(p, montajes):
    if os.fsencode(p) in montajes:
        print('Omitida por montaje', p.name)
        return False
    r = subprocess.run(['lsof', '-nP', '-F', 'p', *opciones_lsof(montajes), '+D', p],
                       capture_output=True, timeout=90)
    if r.stdout:
        print('Omitida por uso', p.name, r.stdout.splitlines()[0][:24])
        return False
    if r.returncode != 1 or r.stderr:
        print('Comprobación incompleta', p.name, r.returncode,
              r.stderr.decode(errors='replace').strip()[:260])
        return False
    return True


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
        antes = shutil.disk_usage(ROOT).free
        omitidas = 0
        for p in candidatas(ROOT, activa):
            if p.name.encode() in unidad or os.fsencode(p) in montajes:
                continue
            if len(sys.argv) > 1:
                exigir(salud() == activa)
                if not sin_uso(p, Path('/proc/self/mountinfo').read_bytes()):
                    omitidas += 1
                    continue
            total += limpiar(p, len(sys.argv) > 1)
            time.sleep(1)
        exigir(salud() == activa)
        despues = shutil.disk_usage(ROOT).free
        print('Variación neta de espacio libre %+.2f GiB | Omitidas por lsof o montaje: %d' %
              ((despues-antes)/2**30, omitidas))
        print('Dependencias evaluadas %.2f GiB | Libre %.2f GiB' %
              (total/2**30, shutil.disk_usage(ROOT).free/2**30))


if __name__ == '__main__':
    main()
