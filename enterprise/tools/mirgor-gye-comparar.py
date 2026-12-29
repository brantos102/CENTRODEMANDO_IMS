import getpass, json, subprocess, sys, warnings
from pathlib import Path
if not sys.stdin.isatty():
    sys.exit('Se requiere una terminal privada.')
warnings.simplefilter('error', getpass.GetPassWarning)
for nombre in ['ACTUAL','ALTERNATIVA']:
    if nombre == 'ALTERNATIVA' and input('¿Tienes otro usuario Depot autorizado solo para MIRGOR GYE? [s/N] ').strip().lower() != 's':
        break
    print('Cuenta',nombre,'de Depot MIRGOR GYE. No se guardarán las credenciales.')
    u=getpass.getpass('Usuario API (oculto): ')
    p=getpass.getpass('Clave API (oculta): ')
    if not u or not p:
        break
    if nombre=='ALTERNATIVA' and anterior==u:
        sys.exit('Se indicó el mismo usuario. No se repitió la solicitud.')
    anterior=u
    try:
        r=subprocess.run(['/usr/bin/node',str(Path(__file__).with_suffix('.mjs'))],
                         input=json.dumps([u,p]),text=True,capture_output=True,check=True,timeout=135)
        resultado=json.loads(r.stdout)
    except (subprocess.SubprocessError,ValueError):
        sys.exit('Diagnóstico incompleto. No se guardó ningún cambio.')
    del p
    print(nombre,json.dumps(resultado,ensure_ascii=False))
    if resultado['resultado']=='MIRGOR_VALIDADO':
        break
