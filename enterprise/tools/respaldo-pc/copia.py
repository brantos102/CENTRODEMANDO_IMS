"""Python 3.9+ en Windows. Ejecutar desde una carpeta local privada."""
import datetime as dt
import gzip
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

G = 1024**3
BASE = Path(__file__).resolve().parent
DB = ['centromando_ims_ensayo', 'ims_indicadores', 'iv_itsanet', 'rrhh']
DUMP = '/usr/bin/mysqldump --no-defaults --protocol=socket --single-transaction --quick --skip-lock-tables --no-tablespaces --hex-blob --routines --events --triggers --set-gtid-purged=OFF --databases ' + ' '.join(DB)
REMOTE = """bash -o pipefail -c 'set -e
exec 9<"$HOME/bryan/centro_mando_ims_datos/piloto/actualizacion.lock"
flock -n 9
test "$(hostname)" = apps
test "$(df -B1 --output=avail / | tail -1)" -gt 8589934592
curl -fsS --max-time 10 http://127.0.0.1:3003/salud >/dev/null
nice -n 15 sudo -n %s | gzip -1
'""" % DUMP


def verify(path):
    found = set()
    tail = b''
    with gzip.open(path, 'rb') as f:
        for block in iter(lambda: f.read(1024*1024), b''):
            data = tail + block
            for name in DB:
                if ('\nUSE `' + name + '`;').encode() in data:
                    found.add(name)
            tail = data[-512:]
    if len(found) != len(DB) or not tail.rstrip().split(b'\n')[-1].startswith(b'-- Dump completed on '):
        raise ValueError('SQL incompleto')


def save(stream, target, budget, reserve=80*G):
    digest = hashlib.sha256()
    with target.open('xb') as out:
        for chunk in iter(lambda: stream.read(1024*1024), b''):
            budget -= len(chunk)
            if budget < 0 or shutil.disk_usage(target.parent).free < reserve + len(chunk):
                raise RuntimeError('Limite de disco alcanzado')
            out.write(chunk)
            digest.update(chunk)
        out.flush()
        os.fsync(out.fileno())
    return digest.hexdigest()


def run(host):
    if not re.fullmatch('[a-zA-Z0-9][a-zA-Z0-9.-]*', host):
        raise ValueError('Usa alias SSH, DNS o IPv4')
    folder = BASE / 'copias'
    folder.mkdir(exist_ok=True)
    part = folder / ('ims-'+str(os.getpid())+'.sql.gz.part')
    if any(folder.glob('*.part')):
        raise RuntimeError('Existe una copia parcial. Revisa si hay otro proceso antes de retirarla.')
    budget = 40*G - sum(p.stat().st_size for p in folder.iterdir() if p.is_file()) - 4096
    if budget <= 0 or shutil.disk_usage(folder).free <= 80*G:
        raise RuntimeError('Sin espacio dentro del limite')
    dest = folder / (time.strftime('ims-%Y%m%d-%H%M%S.sql.gz', time.gmtime()))
    cmd = ['ssh.exe', '-T', '-oBatchMode=yes', '-oStrictHostKeyChecking=yes',
           '-oConnectTimeout=15', '-oServerAliveInterval=30', '-oServerAliveCountMax=3',
           'enicolalde@'+host, REMOTE]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stdin=subprocess.DEVNULL) as proc:
        try:
            digest = save(proc.stdout, part, budget)
            if proc.wait(timeout=60):
                raise RuntimeError('SSH o mysqldump fallo. Comprueba acceso por clave y sudo restringido.')
            verify(part)
            part.rename(dest)
        except BaseException as exc:
            proc.kill()
            if not isinstance(exc, FileExistsError):
                part.unlink(missing_ok=True)
            raise
    dest.with_suffix('.gz.sha256').write_text(digest+'  '+dest.name+'\n', encoding='ascii')
    print(dest.name, round(dest.stat().st_size/G, 2), 'GiB. Gzip y estructura SQL verificados.')
    old = sorted(p for p in folder.iterdir() if re.fullmatch(r'ims-[0-9]{8}-[0-9]{6}\.sql\.gz',p.name))
    for p in old[:-2]:
        side = p.with_suffix('.gz.sha256')
        if side.is_file() and p != dest:
            p.unlink()
            side.unlink()


if __name__ == '__main__':
    try:
        run(sys.argv[1])
        state = 'OK'
    except Exception as e:
        state = 'ERROR ' + str(e)
    msg = str(dt.datetime.now())+' '+state
    print(msg)
    (BASE/'ultimo-estado.txt').write_text(msg, encoding='utf8')
    sys.exit(int(state != 'OK'))
