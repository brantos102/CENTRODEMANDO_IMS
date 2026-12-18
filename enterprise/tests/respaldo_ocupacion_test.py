import gzip
import hashlib
import tempfile
import unittest
from pathlib import Path

from tools.verificar_respaldo_ocupacion import reconstruir, verificar


class RespaldoOcupacionTest(unittest.TestCase):
    def setUp(self):
        dato = b'{"ubicacion":"A1"}'
        self.clave = hashlib.sha256(b'['+dato+b','+dato+b']').hexdigest()
        fila = """('%s',%%d,'A1','a','b','c','d',0,'%s')""" % (self.clave, dato.decode())
        self.lineas = [
            f"INSERT INTO `ims_cm_ocupacion_corte` VALUES ('{self.clave}','UIO',2,'actor','fecha');".encode(),
            ("INSERT INTO `ims_cm_ocupacion_fila` VALUES "+fila % 1+","+fila % 2+";").encode(),
            f"INSERT INTO `ims_cm_ocupacion_actual` VALUES ('UIO','{self.clave}','fecha');".encode()
        ]

    def test_reconstruccion_y_huella(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / 'copia.gz'
            f.write_bytes(gzip.compress(b'\n'.join(self.lineas)))
            sha = Path(str(f)+'.sha256')
            sha.write_text(hashlib.sha256(f.read_bytes()).hexdigest())
            self.assertEqual(verificar(f)['filas_vigentes_UIO'], 2)
            sha.write_text('0'*64)
            with self.assertRaisesRegex(ValueError, 'SHA-256'):
                verificar(f)

    def test_rechaza_incompleto_alterado_duplicado_y_vigente_ajeno(self):
        cab, filas, actual = self.lineas
        for contenido in [[cab, actual], [cab, filas.replace(b'A1', b'A2'), actual],
                          [cab, filas, filas, actual], [cab, filas, actual.replace(self.clave.encode(), b'x')]]:
            with self.subTest(), self.assertRaises(ValueError):
                reconstruir(contenido)
