import unittest
from pathlib import Path
from subprocess import CompletedProcess
from unittest.mock import patch
from tools.limpiar_dependencias import opciones_lsof, sin_uso


class DependenciasTest(unittest.TestCase):
    def test_montajes(self):
        self.assertEqual(opciones_lsof(
            b'12 1 0:1 / /dev/mqueue rw - mqueue mqueue rw\n'
            b'13 1 0:2 / /home/apps/releases rw - ext4 disk rw\n'
            b'14 1 0:3 / /run/user/101/doc rw - fuse.portal portal rw\n'
        ), ['-e', '/dev/mqueue', '-e', '/run/user/101/doc'])

    @patch('tools.limpiar_dependencias.subprocess.run')
    def test_se_omite_si_falta_confirmacion(self, ejecutar):
        ruta = Path('/home/apps/releases/demo')
        for codigo, datos, aviso, libre in [
                (1, b'', b'', True), (0, b'p123', b'', False),
                (1, b'', b'warning', False), (2, b'', b'', False)]:
            ejecutar.return_value = CompletedProcess([], codigo, datos, aviso)
            self.assertEqual(sin_uso(ruta, b''), libre)
        self.assertFalse(sin_uso(ruta, b'/home/apps/releases/demo/enterprise'))
