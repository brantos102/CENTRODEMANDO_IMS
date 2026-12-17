"""El preparador del consolidado: que no apunte por descuido a la base de otra
   operacion, que no escriba fuera de ims_indicadores y que el temporizador
   quede en la zona declarada. No toca MySQL ni systemd.

   La prueba contra MySQL real esta en tests/mysql/consolidado_integracion.py.
"""
import sys
import unittest
from pathlib import Path

RAIZ = Path(__file__).parents[1]
DEPLOY = RAIZ/'deploy'
sys.path.insert(0, str(DEPLOY))
import preparar_consolidado as pc
sys.path.remove(str(DEPLOY))

SQL = (RAIZ/'sql/consultas/consolidado_mysql_completo_v2.sql').read_text(encoding='utf-8')
VISTAS = (RAIZ/'sql/consultas/consolidado_indicadores_v1.sql').read_text(encoding='utf-8')


class ConsolidadoDeployTest(unittest.TestCase):
    def test_el_sql_del_repositorio_pasa_tal_cual(self):
        self.assertEqual(pc.sql_consolidado(SQL, 'centromando_ims_ensayo'), SQL)

    def test_apunta_a_la_base_declarada_y_no_deja_rastro_de_la_otra(self):
        salida = pc.sql_consolidado(SQL, 'centromando_ims_arg')
        self.assertIn('centromando_ims_arg.ims_op_inventario', salida)
        self.assertNotIn('centromando_ims_ensayo.', salida)
        self.assertEqual(salida.count('centromando_ims_arg.'), SQL.count('centromando_ims_ensayo.'))

    def test_rechaza_una_base_que_no_es_del_ims(self):
        for base in ('mysql', 'otra_cosa', 'centromando', 'centromando_ims_ENSAYO', '', 'a'*70):
            with self.assertRaises(SystemExit, msg=base):
                pc.sql_consolidado(SQL, base)

    def test_se_niega_si_el_sql_nombra_una_base_ajena(self):
        with self.assertRaises(SystemExit) as e:
            pc.sql_consolidado(SQL.replace('centromando_ims_ensayo.ims_cm_panel', 'centromando_ims_otra.ims_cm_panel'),
                               'centromando_ims_ensayo')
        self.assertIn('bases ajenas', str(e.exception))

    def test_se_niega_a_escribir_fuera_de_la_base_de_indicadores(self):
        for danino in ('DELETE FROM centromando_ims_ensayo.ims_op_linea;',
                       'UPDATE centromando_ims_ensayo.ims_op_inventario SET estado=1;',
                       'DROP TABLE centromando_ims_ensayo.ims_op_linea;',
                       'DROP TABLE IF EXISTS centromando_ims_ensayo.ims_op_linea;',
                       'TRUNCATE centromando_ims_ensayo.ims_nat_linea;',
                       'TRUNCATE TABLE centromando_ims_ensayo.ims_nat_linea;',
                       'ALTER TABLE centromando_ims_ensayo.ims_op_linea ADD x INT;',
                       'RENAME TABLE centromando_ims_ensayo.ims_op_linea TO otra;',
                       # Sin esquema delante se resolveria contra la base de la
                       # conexion, que es la de la operacion.
                       'DELETE FROM ims_op_linea;',
                       'TRUNCATE TABLE ims_nat_linea;',
                       'INSERT INTO ims_op_linea(id) VALUES (1);'):
            # Se intercala antes de la carga inicial, que es donde pasaria
            # inadvertido; anadirlo al final lo caza otra comprobacion.
            final = 'CALL ims_indicadores.actualizar_consolidado_v2();'
            with self.assertRaises(SystemExit, msg=danino) as e:
                pc.sql_consolidado(SQL.replace(final, danino + '\n' + final), 'centromando_ims_ensayo')
            self.assertIn('solo escribe en ims_indicadores', str(e.exception))

    def test_no_reparte_permisos_ni_crea_otras_bases(self):
        final = 'CALL ims_indicadores.actualizar_consolidado_v2();'
        for danino in ('GRANT ALL ON *.* TO x;', 'REVOKE SELECT ON a.b FROM x;',
                       'DROP DATABASE centromando_ims_ensayo;', 'SET GLOBAL event_scheduler=ON;',
                       "CREATE USER x@localhost IDENTIFIED BY 'y';"):
            with self.assertRaises(SystemExit, msg=danino):
                pc.sql_consolidado(SQL.replace(final, danino + '\n' + final), 'centromando_ims_ensayo')
        # Crear otra base ademas de la de indicadores tampoco pasa.
        with self.assertRaises(SystemExit) as e:
            pc.sql_consolidado(SQL.replace('CREATE DATABASE IF NOT EXISTS ims_indicadores',
                                           'CREATE DATABASE IF NOT EXISTS otra_base;\nCREATE DATABASE IF NOT EXISTS ims_indicadores'),
                               'centromando_ims_ensayo')
        self.assertIn('solo se crea la base ims_indicadores, no otra_base', str(e.exception))

    def test_exige_las_marcas_de_la_tabla_y_del_procedimiento(self):
        casos = [("COMMENT='IMS_CONSOLIDADO_MYSQL_V1'", "COMMENT='OTRA'"),
                 ("COMMENT 'IMS_CONSOLIDADO_MYSQL_V2'", "COMMENT 'OTRA'"),
                 ("<>'IMS_CONSOLIDADO_MYSQL_V1'", "<>'CUALQUIERA'")]
        for viejo, nuevo in casos:
            with self.assertRaises(SystemExit, msg=viejo):
                pc.sql_consolidado(SQL.replace(viejo, nuevo), 'centromando_ims_ensayo')

    def test_exige_que_el_sql_fije_utf8mb4_el_mismo(self):
        # El juego de caracteres del cliente de MySQL depende del entorno. Si el
        # SQL no lo fija, los nombres de columna con tilde se crean mal y el
        # procedimiento falla cada noche con un error de colaciones que no
        # apunta a la causa.
        self.assertRegex(SQL, r'\ASET NAMES utf8mb4;|\n SET NAMES utf8mb4;|--[^\n]*\nSET NAMES utf8mb4;')
        for texto, fn, args in ((SQL, pc.sql_consolidado, ('centromando_ims_ensayo',)),
                                (VISTAS, pc.vistas_indicadores, ())):
            with self.assertRaises(SystemExit, msg='sin SET NAMES') as e:
                fn(texto.replace('SET NAMES utf8mb4;\n', ''), *args)
            self.assertIn('utf8mb4', str(e.exception))
            # Tampoco vale dejarlo despues del primer CREATE.
            with self.assertRaises(SystemExit):
                fn(texto.replace('SET NAMES utf8mb4;\n', '') + '\nSET NAMES utf8mb4;', *args)

    def test_exige_que_el_sql_haga_su_primera_carga(self):
        with self.assertRaises(SystemExit):
            pc.sql_consolidado(SQL.replace('CALL ims_indicadores.actualizar_consolidado_v2();', ''),
                               'centromando_ims_ensayo')

    def test_las_vistas_son_de_lectura_y_viven_en_indicadores(self):
        self.assertEqual(pc.vistas_indicadores(VISTAS), VISTAS)
        self.assertEqual(VISTAS.count('CREATE OR REPLACE VIEW'), 4)
        for danino in ('DELETE FROM ims_indicadores.inventarios_consolidado;',
                       'CREATE TABLE ims_indicadores.otra (x INT);',
                       'UPDATE ims_indicadores.inventarios_consolidado SET sede=1;'):
            with self.assertRaises(SystemExit, msg=danino):
                pc.vistas_indicadores(VISTAS + '\n' + danino)
        with self.assertRaises(SystemExit):
            pc.vistas_indicadores(VISTAS.replace('CREATE OR REPLACE VIEW ims_indicadores.', 'CREATE OR REPLACE VIEW otra_base.'))

    def test_el_temporizador_queda_en_la_zona_y_hora_declaradas(self):
        u = pc.unidades('America/Argentina/Buenos_Aires', '18:30')
        t = u['ims-indicadores-consolidado.timer']
        self.assertIn('OnCalendar=*-*-* 18:30:00 America/Argentina/Buenos_Aires', t)
        self.assertIn('Persistent=true', t)   # recupera el corte tras un apagado
        s = u['ims-indicadores-consolidado.service']
        self.assertIn('CALL ims_indicadores.actualizar_consolidado_v2()', s)
        self.assertIn('Type=oneshot', s)
        # No depende de la unidad del IMS ni la toca.
        for cuerpo in u.values():
            self.assertNotIn('centro-mando', cuerpo)

    def test_rechaza_zonas_y_horas_invalidas(self):
        for zona in ('', 'Buenos_Aires', 'America/Argentina/Buenos Aires', '../etc/passwd', 'A/B/C/D'):
            with self.assertRaises(SystemExit, msg=zona):
                pc.unidades(zona)
        for hora in ('24:00', '18:60', '7:00', '', '18:00:00'):
            with self.assertRaises(SystemExit, msg=hora):
                pc.unidades('America/Argentina/Buenos_Aires', hora)

    def test_el_lector_solo_recibe_lectura(self):
        self.assertEqual(pc.concesion('lector_ims'),
                         "GRANT SELECT ON ims_indicadores.* TO 'lector_ims'@'127.0.0.1';")
        for malo in ('root', 'ab', '', 'Lector', 'lector ims', "lector'--", 'x'*40):
            if malo == 'root':
                continue   # root cumple el patron; lo impide la politica de MySQL, no esta funcion
            with self.assertRaises(SystemExit, msg=malo):
                pc.concesion(malo)

    def test_no_concede_escritura_en_ningun_caso(self):
        for permiso in ('INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALL'):
            self.assertNotIn(permiso, pc.concesion('lector_ims'))


if __name__ == '__main__':
    unittest.main()
