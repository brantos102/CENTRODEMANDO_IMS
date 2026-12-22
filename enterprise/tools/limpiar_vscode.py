"""Mantenimiento opcional para el usuario SSH. Simulación por defecto."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import time

from limpiar_dependencias import exigir, salud, sin_uso


def versiones(base):
    return sorted((p for p in base.iterdir() if re.fullmatch('Stable-[a-f0-9]{40}', p.name)
                   and not p.is_symlink() and p.is_dir()),
                  key=lambda p: p.stat().st_mtime, reverse=True)


def antigua(p):
    server = p / 'server'
    meta = server / 'product.json'
    node = server / 'node'
    if not (meta.is_file() and node.is_file() and server.is_dir()):
        return False
    if any(x.name not in {'server', 'pid.txt', 'log.txt'} for x in p.iterdir()):
        return False
    for x in [p, *p.iterdir(), meta, node]:
        if (x.resolve() != x or x.stat().st_uid != os.getuid()
                or time.time() - x.stat().st_mtime < 14 * 86400):
            return False
    pid = p / 'pid.txt'
    if pid.exists():
        value = pid.read_text().strip()
        if not value.isdecimal() or Path('/proc', str(int(value))).exists():
            return False
    return json.loads(meta.read_text()).get('commit') == p.name[7:]


def libre(p):
    for proc in Path('/proc').glob('[0-9]*'):
        try:
            if proc.stat().st_uid == os.getuid() and p.name.encode() in (proc/'cmdline').read_bytes():
                return False
        except (FileNotFoundError, ProcessLookupError):
            continue
    return sin_uso(p, Path('/proc/self/mountinfo').read_bytes())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--aplicar', action='store_true')
    aplicar = parser.parse_args().aplicar
    base = Path.home() / '.vscode-server/cli/servers'
    exigir(os.getuid() != 0 and base.resolve() == base and base.stat().st_uid == os.getuid())
    lock = os.open(base, os.O_RDONLY | os.O_DIRECTORY)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    revision = salud()
    inicio = shutil.disk_usage(base).free
    lista = versiones(base)
    print('Instalaciones estables', len(lista), 'Protegidas por fecha reciente', min(3, len(lista)))
    for p in lista[3:]:
        try:
            estado = p.stat()
            if not antigua(p) or not libre(p):
                print('Conservada', p.name)
                continue
            if aplicar:
                exigir(salud() == revision)
                if (p not in versiones(base)[3:] or not antigua(p) or not libre(p)
                        or p.stat().st_ctime_ns != estado.st_ctime_ns):
                    continue
                shutil.rmtree(p)
                print('Retirada', p.name)
            else:
                print('Candidata', p.name)
        except (OSError, ValueError) as error:
            print('Revisar', p.name, type(error).__name__)
            if aplicar:
                raise
    exigir(salud() == revision)
    print('Variación libre GiB', round((shutil.disk_usage(base).free-inicio)/2**30, 2))


if __name__ == '__main__':
    main()
