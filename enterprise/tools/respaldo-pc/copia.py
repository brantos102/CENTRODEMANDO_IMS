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
REMOTE = 'ims-copia'


def verify(path):
    found = set()
    tail = b''
    with gzip.GzipFile(fileobj=path) as f:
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


def encrypt(proc, part, budget):
    import threading
    import zlib
    recipient = (BASE/'destino.txt').read_text(encoding='ascii').strip()
    if not re.fullmatch('age1([a-z0-9]{58}|pq1[a-z0-9]{1800,2200})', recipient):
        raise ValueError('Destino age invalido')
    errors = []
    def feed(pipe):
        try:
            decoder = zlib.decompressobj(31)
            found, tail = set(), b''
            with pipe:
                for raw in iter(lambda: proc.stdout.read(65536), b''):
                    pipe.write(raw)
                    data = tail + decoder.decompress(raw)
                    for name in DB:
                        if ('\nUSE `' + name + '`;').encode() in data:
                            found.add(name)
                    tail = data[-512:]
                if (not decoder.eof or decoder.unused_data or len(found) != len(DB)
                    or not tail.rstrip().split(b'\n')[-1].startswith(b'-- Dump completed on ')):
                    raise ValueError('SQL incompleto')
        except BaseException as exc:
            errors.append(exc)
            proc.kill()
    with subprocess.Popen([str(BASE/'age.exe'), '-r', recipient],
                          stdin=subprocess.PIPE, stdout=subprocess.PIPE) as age:
        thread = threading.Thread(target=feed, args=(age.stdin,))
        thread.start()
        try:
            digest = save(age.stdout, part, budget)
            thread.join()
            if errors:
                raise errors[0]
            if age.wait(timeout=60) or not part.stat().st_size:
                raise RuntimeError('Fallo el cifrado')
            return digest
        except BaseException:
            proc.kill()
            age.kill()
            thread.join()
            raise


def check(path, key):
    with subprocess.Popen([str(BASE/'age.exe'), '-d', '-i', key, str(path)],
                          stdout=subprocess.PIPE) as proc:
        try:
            verify(proc.stdout)
            if proc.wait(timeout=60):
                raise RuntimeError('Error de descifrado')
        except BaseException:
            proc.kill()
            raise
    print('RECUPERACION_GZIP_OK')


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
    dest = folder / (time.strftime('ims-%Y%m%d-%H%M%S.sql.gz.age', time.gmtime()))
    cmd = [str(Path(os.environ['SystemRoot'])/'System32/OpenSSH/ssh.exe'), '-T',
           '-oIdentitiesOnly=yes', '-i', str(Path.home()/'.ssh/ims_respaldo'), '-oBatchMode=yes', '-oStrictHostKeyChecking=yes',
           '-oConnectTimeout=15', '-oServerAliveInterval=30', '-oServerAliveCountMax=3',
           'enicolalde@'+host, REMOTE]
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stdin=subprocess.DEVNULL) as proc:
        try:
            digest = encrypt(proc, part, budget)
            if proc.wait(timeout=60):
                raise RuntimeError('SSH o mysqldump fallo. Comprueba acceso por clave y sudo restringido.')
            part.rename(dest)
        except BaseException as exc:
            proc.kill()
            if not isinstance(exc, FileExistsError):
                part.unlink(missing_ok=True)
            raise
    dest.with_suffix('.age.sha256').write_text(digest+'  '+dest.name+'\n', encoding='ascii')
    print(dest.name, round(dest.stat().st_size/G, 2), 'GiB. Gzip y estructura SQL verificados.')
    old = sorted(p for p in folder.iterdir() if re.fullmatch(r'ims-[0-9]{8}-[0-9]{6}\.sql\.gz\.age',p.name))
    for p in old[:-2]:
        side = p.with_suffix('.age.sha256')
        if side.is_file() and p != dest:
            p.unlink()
            side.unlink()


if __name__ == '__main__':
    if sys.argv[1] == '--verificar':
        check(Path(sys.argv[2]), sys.argv[3])
        sys.exit(0)
    try:
        run(sys.argv[1])
        state = 'OK'
    except Exception as e:
        state = 'ERROR ' + str(e)
    msg = str(dt.datetime.now())+' '+state
    print(msg)
    (BASE/'ultimo-estado.txt').write_text(msg, encoding='utf8')
    sys.exit(int(state != 'OK'))
