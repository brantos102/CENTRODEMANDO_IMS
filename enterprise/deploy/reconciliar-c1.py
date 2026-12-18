import getpass
import json
import os
from pathlib import Path
import subprocess
import sys
from urllib.request import urlopen

os.umask(0o077)
script = Path(__file__).with_suffix('.mjs').resolve()
base = Path.home() / 'bryan/centro_mando_ims_datos'
with urlopen('http://127.0.0.1:3003/salud', timeout=10) as r:
    s = json.load(r)
rev = s.get('revision')
print('Revisión activa', rev)
if (not s.get('ok') or rev != json.loads((base/'piloto/estado_despliegue.json').read_text()).get('revision')
        or rev not in ('e11a53341a47288f47574df31ed10d2714b7d6d1','91e2976d986ccdf0d15eb0d47b1dd0d64218c146')):
    sys.exit('Revisar versión activa. No se modifica el inventario.')
cwd = Path(subprocess.check_output(['systemctl','show','centro-mando-ims-ensayo.service','-p','WorkingDirectory','--value'],text=True).strip())
if not cwd.is_absolute() or not (cwd/'src/mysql/operacion-nativa.mjs').is_file():
    sys.exit('No se identificó la versión activa.')
codigo,sku,pos,archivo,op = sys.argv[1:]
print('GYE',codigo,sku,pos,op)
if input('Si verificaste 58 previas y 66 adicionales, escribe 124 para corregir C1: ').strip() != '124':
    sys.exit('Sin cambios.')
datos = dict(codigo=codigo,sku=sku,pos=pos,archivo=archivo,op=op,dir=str(base),
             env=str(base/'operacion/operacion.env'),correo=input('Correo del líder o administrador supervisor de IMS: ').strip(),
             contrasena=getpass.getpass('Contraseña local de IMS: '))
sys.exit(subprocess.run(['/usr/bin/node',str(script)],input=json.dumps(datos),text=True,cwd=cwd).returncode)
