import importlib.util
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

DEPLOY = Path(__file__).parents[1] / 'deploy'
sys.path.insert(0, str(DEPLOY))
import apache_piloto_root as root
import publicar_piloto_https as pub
sys.path.remove(str(DEPLOY))


class FakeSistema:
    def __init__(self, path):
        self.path = path
        self.recargas = 0
        self.tests = 0
        self.fallo_config = 0
        self.fallo_reload = False
        self.calls = []

    def root(self, accion, **kwargs):
        self.calls.append((accion, kwargs.get('ruta')))
        r = root.operar({'accion': accion, **kwargs}, self.path)
        pub.exigir(r['ok'], 'No se retiraron archivos modificados.')
        return r

    def foto(self):
        return self.root('fotografia')['configuraciones']

    def pid_apache(self):
        return '123'

    def puertos(self):
        return {'*:443', '*:8443', '*:8444', '127.0.0.1:8080'}

    def configtest(self):
        self.tests += 1
        if self.tests == self.fallo_config:
            raise pub.PublicacionError('Configuración rechazada.')

    def recargar(self):
        self.recargas += 1
        if self.fallo_reload and self.recargas == 1:
            raise pub.PublicacionError('Recarga no confirmada.')


class PublicacionTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.raiz = Path(self.temp.name)
        for name in ('conf-available', 'sites-available', 'conf-enabled', 'sites-enabled'):
            (self.raiz / name).mkdir()
        self.ajeno = self.raiz / 'sites-available/iv-itsanet.conf'
        self.ajeno.write_text('Configuración original intacta')
        (self.raiz / 'sites-enabled/iv-itsanet.conf').symlink_to('../sites-available/iv-itsanet.conf')
        self.s = FakeSistema(self.raiz)
        self.cuerpos = {rel: '# IMS_PUBLICACION=' + 'a'*32 + '\nConfiguración de prueba\n' for rel in root.ARCHIVOS}

    def tearDown(self):
        self.temp.cleanup()

    def test_publica_solo_cuatro_rutas_nuevas_y_conserva_preexistentes(self):
        antes = self.s.foto()
        r = pub.publicar(self.s, self.cuerpos, lambda: {'login_https': True})
        self.assertTrue(r['pid_apache_conservado'])
        self.assertEqual(self.s.recargas, 1)
        self.assertEqual(self.s.foto(), antes)
        self.assertEqual(self.ajeno.read_text(), 'Configuración original intacta')
        self.assertEqual(set(path for accion, path in self.s.calls if accion == 'crear'), set(root.PROPIOS))

    def test_configtest_inicial_fallido_no_crea_archivos_ni_recarga(self):
        self.s.fallo_config = 1
        with self.assertRaises(pub.PublicacionError):
            pub.publicar(self.s, self.cuerpos, lambda: {})
        self.assertEqual(self.s.recargas, 0)
        self.assertFalse(any((self.raiz / rel).exists() for rel in root.PROPIOS))

    def test_config_nueva_invalida_retira_solo_el_piloto_sin_recargar(self):
        self.s.fallo_config = 2
        with self.assertRaisesRegex(pub.PublicacionError, 'verificada'):
            pub.publicar(self.s, self.cuerpos, lambda: {})
        self.assertEqual(self.s.recargas, 0)
        self.assertTrue(all(not os.path.lexists(self.raiz / rel) for rel in root.PROPIOS))
        self.assertEqual(self.ajeno.read_text(), 'Configuración original intacta')

    def test_fallo_reload_o_login_recupera_configuracion_previa_con_recarga_gradual(self):
        for fallo in ('recarga', 'login'):
            with self.subTest(fallo=fallo):
                self.s = FakeSistema(self.raiz)
                self.s.fallo_reload = fallo == 'recarga'
                def probar():
                    raise pub.PublicacionError('Login no confirmado.')
                with self.assertRaisesRegex(pub.PublicacionError, 'verificada'):
                    pub.publicar(self.s, self.cuerpos, probar)
                self.assertEqual(self.s.recargas, 2)
                self.assertTrue(all(not os.path.lexists(self.raiz / rel) for rel in root.PROPIOS))
                self.assertEqual(self.ajeno.read_text(), 'Configuración original intacta')

    def test_ruta_preexistente_o_enlace_colgante_no_se_adoptan(self):
        path = self.raiz / root.ARCHIVOS[0]
        path.symlink_to('no-existe.conf')
        with self.assertRaises(ValueError):
            pub.publicar(self.s, self.cuerpos, lambda: {})
        self.assertTrue(path.is_symlink())
        self.assertEqual(self.s.recargas, 0)

    def test_no_borra_configuracion_modificada_o_archivos_ajenos(self):
        for rel in root.PROPIOS:
            self.s.root('crear', ruta=rel, cuerpos=self.cuerpos)
        cambiado = self.raiz / root.ARCHIVOS[0]
        cambiado.write_text('Cambio externo que se debe conservar')
        r = root.operar({'accion': 'retirar', 'cuerpos': self.cuerpos}, self.raiz)
        self.assertFalse(r['ok'])
        self.assertEqual(cambiado.read_text(), 'Cambio externo que se debe conservar')
        self.assertEqual(self.ajeno.read_text(), 'Configuración original intacta')
        self.assertFalse((self.raiz / root.ARCHIVOS[1]).exists())

    def test_helper_no_permite_rutas_fuera_de_la_lista_ni_sobrescritura(self):
        for rel in ('../../passwd', 'apache2.conf', 'sites-available/iv-itsanet.conf'):
            with self.assertRaises(ValueError):
                self.s.root('crear', ruta=rel, cuerpos=self.cuerpos)
        self.s.root('crear', ruta=root.ARCHIVOS[0], cuerpos=self.cuerpos)
        with self.assertRaises(FileExistsError):
            self.s.root('crear', ruta=root.ARCHIVOS[0], cuerpos=self.cuerpos)


class NombrePublicoTest(unittest.TestCase):
    """El nombre publico puede ser un DNS interno o la IP del servidor, y openssl
    los comprueba con banderas distintas."""

    def test_una_ip_se_comprueba_como_ip_y_un_nombre_como_nombre(self):
        self.assertEqual(pub.comprobacion_de_nombre('10.24.0.10'), ['-verify_ip', '10.24.0.10'])
        self.assertEqual(pub.comprobacion_de_nombre('2001:db8::1'), ['-verify_ip', '2001:db8::1'])
        self.assertEqual(pub.comprobacion_de_nombre('ims.itsanet.local'),
                         ['-verify_hostname', 'ims.itsanet.local'])
        self.assertEqual(pub.comprobacion_de_nombre('apps.flexnetuio.com'),
                         ['-verify_hostname', 'apps.flexnetuio.com'])

    def test_ninguna_plantilla_deja_un_marcador_sin_sustituir(self):
        """Un {MARCADOR} que no se interpola llega literal al archivo: Apache
        recibiria 'ServerName {DOMINIO}' y la clave de MySQL se quedaria sin
        poner. Unico marcador admitido: {clave}, que se sustituye despues con
        el secreto para no tenerlo en memoria antes de tiempo."""
        import importlib
        import os
        import re
        anterior = {k: os.environ.get(k) for k in
                    ('IMS_DOMINIO', 'IMS_PUERTO_HTTPS', 'IMS_CERT', 'IMS_CERT_CLAVE')}
        os.environ.update({'IMS_DOMINIO': '10.24.0.10', 'IMS_PUERTO_HTTPS': '8445',
                           'IMS_CERT': '/etc/ssl/certs/10.24.0.10.crt',
                           'IMS_CERT_CLAVE': '/etc/ssl/private/10.24.0.10.key'})
        # este archivo saca deploy/ del sys.path tras importar; recargar el
        # modulo necesita volver a encontrarlo
        sys.path.insert(0, str(DEPLOY))
        try:
            pp = importlib.reload(pub.p)
            plantillas = pp.plantillas('/ruta/codigo', '/ruta/privada', {})
            sueltos = []
            for nombre, texto in plantillas.items():
                for marcador in re.findall(r'(?<!\$)\{([A-Za-z_][A-Za-z0-9_]*)\}', texto):
                    if marcador != 'clave':
                        sueltos.append(nombre + ': {' + marcador + '}')
            self.assertEqual(sueltos, [])
            # y lo declarado si aparece sustituido
            ssl = plantillas['centro-mando-ims-ensayo-ssl.conf']
            self.assertIn('ServerName 10.24.0.10', ssl)
            self.assertIn('SSLCertificateFile /etc/ssl/certs/10.24.0.10.crt', ssl)
            # ${APACHE_LOG_DIR} lo resuelve Apache y debe quedar literal
            self.assertIn('${APACHE_LOG_DIR}/centro-mando-ims-ensayo-error.log', ssl)
        finally:
            for k, v in anterior.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v
            importlib.reload(pub.p)
            sys.path.remove(str(DEPLOY))

    def test_la_carpeta_privada_sale_de_la_instalacion_declarada(self):
        """main() la derivaba del nombre de la carpeta de Ecuador, de modo que con
        IMS_DATOS declarado buscaba en una ruta que no era la suya."""
        texto = (DEPLOY / 'publicar_piloto_https.py').read_text()
        self.assertIn("carpeta = p.DATOS / 'piloto'", texto)
        self.assertNotIn("p.APP.parent / 'centro_mando_ims_datos", texto)


class PruebaAccesoTest(unittest.TestCase):
    def setUp(self):
        self.lector = {'correo': 'cuenta@prueba.invalid', 'actorId': 'a'*36, 'contrasena': 'SECRETO_SINTETICO_NO_PUBLICAR'}
        self.inventario = 'b'*36
        self.calls = []
        self.fail = None
        self.cerrada = False

    def request(self, method, path, body, headers):
        self.calls.append((method, path))
        h = {}
        if path == '/salud':
            data, status = {'ok': True, 'servicio': 'centro-mando-ims-candidata'}, 200
        elif path == '/api/sesion' and method == 'POST':
            data, status = {'usuario': {k: self.lector[k] for k in ('correo', 'actorId')}, 'soloLectura': self.fail != 'escritura', 'csrf': 'c'*43}, 200
            h = {'set-cookie': '__Host-ims_cm_session=' + 'd'*43 + '; Secure; HttpOnly; SameSite=Strict; Path=/'}
        elif path.startswith('/api/inventarios?'):
            filas = [] if self.inventario is None else [{'id': self.inventario, 'estado': 'ENTREGADO'}]
            data, status = {'datos': filas, 'siguiente': None}, 200
        elif '/lineas?' in path:
            data, status = {'datos': [{'puede_contar': False}]}, 200
        elif path == '/api/conteos':
            data, status = {'error': 'SOLO_LECTURA'}, 403
        elif path == '/api/sesion/cerrar':
            self.cerrada = True
            data, status = {'ok': True}, 200
        else:
            data, status = {'error': 'NO_AUTENTICADO'}, 401
        return status, h, json.dumps(data).encode()

    def test_sin_inventarios_la_ausencia_es_lo_que_se_comprueba(self):
        """Instalacion limpia: cero inventarios visibles es el resultado
        correcto, no un acceso incompleto."""
        self.inventario = None
        r = pub.comprobar_acceso(self.request, self.lector, 0)
        self.assertEqual(r['conteos_visibles'], 0)
        self.assertTrue(self.cerrada)

    def test_sin_inventarios_esperados_pero_con_uno_visible_se_detiene(self):
        with self.assertRaises(pub.PublicacionError):
            pub.comprobar_acceso(self.request, self.lector, 0)
        self.assertTrue(self.cerrada)

    def test_prueba_login_lectura_rechazo_escritura_y_revocacion_sin_publicar_secretos(self):
        r = pub.comprobar_acceso(self.request, self.lector, 1)
        self.assertEqual(r['conteos_visibles'], 1)
        self.assertTrue(self.cerrada)
        self.assertNotIn(self.lector['contrasena'], json.dumps(r))
        self.assertNotIn('d'*43, json.dumps(r))

    def test_estado_editable_o_acceso_incompleto_no_se_aprueba_y_cierra_sesion(self):
        self.fail = 'escritura'
        with self.assertRaises(pub.PublicacionError):
            pub.comprobar_acceso(self.request, self.lector, 1)
        self.assertTrue(self.cerrada)
        self.fail = None
        with self.assertRaises(pub.PublicacionError):
            pub.comprobar_acceso(self.request, self.lector, 2)
        self.assertTrue(self.cerrada)


if __name__ == '__main__':
    unittest.main()
