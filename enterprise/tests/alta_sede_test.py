import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'deploy'))
import alta_sede as alta


class Alta(unittest.TestCase):
    def test_alta_verifica_login_y_no_reemplaza(self):
        usuarios = []
        registros = []
        def api(m, ruta, body, headers):
            code, h, data = 200, {}, {}
            if ruta == '/api/sesion' and m=='POST':
                h={'set-cookie':body['correo']+'; Secure'}
                data={'csrf':'test','usuario':{'correo':body['correo']}}
            elif ruta == '/api/centro/perfil':
                admin=headers['Cookie']=='admin@example.com'
                data={'perfil':dict(rol='ADMIN' if admin else 'LIDER', sedes=['GYE'],
                    permisos=dict(usuarios=True,administrar=admin),rol_wms='ADMIN',cambiar_clave=not admin)}
            elif ruta == '/api/centro/usuarios':
                data={'usuarios':usuarios}
            elif ruta == '/api/centro/usuario':
                self.assertTrue(body['cambiarClaveInicial'])
                self.assertEqual(body['sedes'],['GYE'])
                registros.append(body['correo'])
                usuarios.append(dict(correo=body['correo'],actor_id='1',activo=True,rol='LIDER',rol_wms='ADMIN',sedes=['GYE']))
                data={'actorId':'1'}
            elif ruta == '/api/operacion':code=403
            elif ruta == '/api/sesion':code=401
            else:self.assertEqual(ruta,'/api/sesion/cerrar')
            return code,h,json.dumps(data).encode()
        with patch('getpass.getpass',side_effect=['principal','temporal-test','temporal-test','principal']):
            for _ in range(2):
                alta.alta(api,'admin@example.com','GYE',[('nuevo@example.com','Demo','LIDER')])
        self.assertEqual(registros,['nuevo@example.com'])
