"""Alta local por HTTPS. Las claves se introducen en TTY y nunca se imprimen."""
import getpass
import json
import sys
import uuid
import warnings
from contextlib import contextmanager

import publicar_piloto_https as https


def exigir(ok, mensaje):
    if not ok:
        raise ValueError(mensaje)


def consultar(api, ruta, headers=None, cuerpo=None, esperado=200):
    status, h, raw = api('GET' if cuerpo is None else 'POST', ruta, cuerpo, headers)
    exigir(status == esperado, f'{ruta} HTTP {status}. Revisa la cuenta antes de repetir.')
    return h, json.loads(raw)


@contextmanager
def sesion(api, correo, clave):
    h, datos = consultar(api, '/api/sesion', cuerpo=dict(correo=correo, contrasena=clave))
    cab = {'Cookie': h['set-cookie'].split(';')[0], 'X-IMS-CSRF': datos['csrf']}
    try:
        exigir(datos['usuario']['correo'].lower() == correo, 'Identidad inesperada.')
        yield cab, consultar(api, '/api/centro/perfil', cab)[1]['perfil']
    finally:
        consultar(api, '/api/sesion/cerrar', cab, {})
        consultar(api, '/api/sesion', cab, esperado=401)


def verificar_manual(api, revision):
    exigir(consultar(api, '/salud')[1]['revision'] == revision, 'Revisión activa distinta.')
    for ruta, marcas in [('/manual-usuario.html', ['flexnetecuador.com', 'id="roles"']),
                         ('/assets/ayuda-ims.mjs', ['instalarRecorrido', 'RUTAS_IMS', 'Siguiente tarea']),
                         ('/assets/interfaz.mjs', ['fijarPerfilGuia','instalarAyudaIMS'])]:
        status, _, raw = api('GET', ruta)
        exigir(status == 200 and all(x.encode() in raw for x in marcas), 'Revisar '+ruta)
    print('Manual HTML y componentes de la guía publicados.')


def alta(api, admin, sede, cuentas):
    preguntar = getpass.getpass
    principal = preguntar('Contraseña actual de IMS del administrador: ')
    with sesion(api, admin, principal) as (cab, perfil):
        exigir(perfil['rol']=='ADMIN' and sede in perfil['sedes'] and perfil['permisos']['usuarios'],
               'Administrador sin acceso suficiente.')
        def catalogo():
            return {u['correo'].lower():u for u in consultar(api, '/api/centro/usuarios', cab)[1]['usuarios']}
        existentes = catalogo()
        usadas = {principal}
        for correo, nombre, rol in cuentas:
            print(correo, rol, sede, flush=True)
            if correo in existentes:
                u = existentes[correo]
                print('Ya existe. Sin cambios ni prueba de clave.', u['rol'], u['sedes'],
                      'activa' if u['activo'] else 'inactiva', 'WMS', u['rol_wms'])
                continue
            clave = preguntar('Clave temporal individual (12 o más caracteres): ')
            exigir(len(clave)>=12 and clave not in usadas and clave==preguntar('Repite la clave temporal: '),
                   'Clave corta, repetida o distinta. Cuenta omitida.')
            usadas.add(clave)
            _, nueva = consultar(api, '/api/centro/usuario', cab,
                dict(operacionId=str(uuid.uuid4()), nombre=nombre, correo=correo, rol=rol,
                     sedes=[sede], telefono='', contrasena=clave, cambiarClaveInicial=True))
            print('Alta registrada. Comprobando acceso…', flush=True)
            u = catalogo()[correo]
            exigir(u['activo'] and u['actor_id']==nueva['actorId'], 'Revisar activación.')
            with sesion(api, correo, clave) as (headers, pf):
                exigir(pf['rol']==rol and pf['sedes']==[sede] and pf['rol_wms']=='ADMIN'
                       and pf['cambiar_clave'] and pf['permisos']['administrar']==(rol=='ADMIN'),
                       'Revisar permisos en Usuarios.')
                consultar(api, '/api/operacion', headers, esperado=403)
                print('Acceso local verificado, cambio obligatorio de clave. Permisos efectivos del perfil:',
                      ', '.join(k for k,v in pf['permisos'].items() if v))
            print('Sesión de prueba cerrada.')


def main():
    warnings.simplefilter('error', getpass.GetPassWarning)
    exigir(sys.stdin.isatty(), 'Usa una terminal interactiva.')
    revision, sede, admin = sys.argv[1:4]
    exigir(sede in ('GYE','UIO'), 'Sede inválida.')
    cuentas = [tuple(linea.split('|')) for linea in sys.argv[4:]]
    exigir(cuentas and len({c[0] for c in cuentas})==len(cuentas) and
           all(rol in ('ADMIN','LIDER') and correo==correo.lower() and '@' in correo and nombre.strip()
               for correo,nombre,rol in cuentas), 'Revisa los datos de alta.')
    api = https.TransporteTLS(https.CERTIFICADO, tiempo_espera=45, limite_respuesta=8*1024*1024)
    verificar_manual(api, revision)
    alta(api, admin.lower(), sede, cuentas)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        sys.exit('Detenido. '+(str(error) if type(error) is ValueError else type(error).__name__)
                 + ' Se conservan las altas ya registradas.')
