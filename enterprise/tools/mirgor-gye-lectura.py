import getpass, json, subprocess, sys, warnings
from pathlib import Path

if not sys.stdin.isatty():
    sys.exit('Se requiere terminal interactiva.')
warnings.simplefilter('error', getpass.GetPassWarning)
u = getpass.getpass('Usuario API Depot MIRGOR GYE (oculto): ')
p = getpass.getpass('Clave API Depot MIRGOR GYE (oculta): ')
if not u or not p:
    sys.exit('Cancelado.')
subprocess.run(['/usr/bin/node',str(Path(__file__).with_suffix('.mjs'))],
               input=json.dumps([u,p]),text=True,check=True,timeout=130)
