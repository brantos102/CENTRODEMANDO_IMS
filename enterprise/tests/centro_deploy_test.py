import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
DEPLOY=Path(__file__).parents[1]/'deploy'
sys.path.insert(0,str(DEPLOY))
import preparar_centro as cm
import actualizar_piloto as up
import preparar_operacion as op
sys.path.remove(str(DEPLOY))

class CentroDeployTest(unittest.TestCase):
 def datos(self,completo=False):
  ts={**op.TABLES,**op.SERIES_TABLES,**op.ERP_TABLES}
  if completo:ts.update(cm.CM_BASE_OVERRIDES);ts.update(cm.CM_TABLES)
  tablas=[[t,g] for t,gs in ts.items() for g in gs.split(', ')]
  cols=[[t,c,'UPDATE'] for t,cs in {**op.COLUMNS,**(cm.CM_COLUMNS if completo else {})}.items() for c in cs]
  def admin(sql):
   if 'TABLE_PRIVILEGES' in sql:return tablas
   if 'COLUMN_PRIVILEGES' in sql:return cols
   if 'USER_PRIVILEGES' in sql:return [['USAGE']]
   if 'SCHEMA_PRIVILEGES' in sql:return []
   return [['GRANT USAGE ON *.*'],['GRANT SELECT ON `'+op.DB+'`.`ims_op_actor`']]
  return admin,tablas,cols
 def test_perfil_anterior_y_ampliacion_estan_limitados_a_base_propia(self):
  a,_,_=self.datos();cm.validar_privilegios(a)
  with self.assertRaises(op.p.PilotoError):cm.validar_privilegios(a,completo=True)
  a,_,_=self.datos(True);cm.validar_privilegios(a,completo=True)
 def test_rechaza_privilegios_extras_y_actualizar_cantidades_fuera_del_perfil(self):
  a,tablas,cols=self.datos(True);tablas.append(['ims_cm_fuente','DELETE'])
  with self.assertRaises(op.p.PilotoError):cm.validar_privilegios(a)
  a,_,cols=self.datos(True);cols.append(['ims_op_linea','sku','UPDATE'])
  with self.assertRaises(op.p.PilotoError):cm.validar_privilegios(a)
 def test_consolidado_existente_se_conserva_sin_otorgar_permisos(self):
  for completo in (False,True):
   a,tablas,_=self.datos(completo)
   tablas.extend([['ims_consolidado_inventarios',g] for g in ('SELECT','INSERT','DELETE')])
   consultas=[]
   def lectura(sql):
    consultas.append(sql)
    self.assertTrue(sql.startswith(('SELECT','SHOW GRANTS')))
    return a(sql)
   cm.validar_privilegios(lectura,completo=completo)
   self.assertTrue(consultas)
  self.assertNotIn('ims_consolidado_inventarios',cm.CM_TABLES)
 def test_consolidado_no_permite_update_ddl_ni_oculta_permisos_faltantes(self):
  for privilegio in ('UPDATE','ALTER','DROP','TRIGGER','INDEX'):
   a,tablas,_=self.datos(True);tablas.append(['ims_consolidado_inventarios',privilegio])
   with self.assertRaises(op.p.PilotoError):cm.validar_privilegios(a)
  a,tablas,_=self.datos(True);tablas.remove(['ims_op_linea','SELECT']);tablas.append(['ims_consolidado_inventarios','SELECT'])
  with self.assertRaises(op.p.PilotoError):cm.validar_privilegios(a)
 def test_indicadores_admite_solo_select_en_tabla_concreta(self):
  a,_,_=self.datos(True)
  for grant,permitido in [("GRANT SELECT ON `ims_indicadores`.`inventarios_consolidado` TO `ims_cm_operacion`@`127.0.0.1`",True),("GRANT SELECT, INSERT ON `ims_indicadores`.`inventarios_consolidado` TO `ims_cm_operacion`@`127.0.0.1`",False),("GRANT SELECT ON `ims_indicadores`.* TO `ims_cm_operacion`@`127.0.0.1`",False)]:
   def admin(sql):
    return a(sql)+[[grant]] if sql.startswith('SHOW GRANTS') else a(sql)
   if permitido:cm.validar_privilegios(admin,completo=True)
   else:
    with self.assertRaises(op.p.PilotoError):cm.validar_privilegios(admin,completo=True)
 def test_entorno_del_centro_solo_se_agrega_a_unidad_propia_y_conserva_limites(self):
  base=Path('/home/enicolalde/bryan/centro_mando_ims_datos');rev='a'*40
  u=up.unidad_release(base/'releases'/rev,base/'piloto',rev,operacion=True,erp=True,centro=True)
  self.assertIn('EnvironmentFile='+str(base/'centro'/(rev+'.env')),u)
  self.assertIn('MemoryMax=512M',u);self.assertIn('CPUQuota=50%',u)
  self.assertNotIn('8443',u);self.assertNotIn('apache',u.lower())
 def test_lector_no_recibe_escritura_sobre_historia_o_fuentes(self):
  for t in ['ims_cm_panel','ims_cm_legado','ims_cm_fuente','ims_cm_linea_historica','ims_cm_archivo_legado']:
   self.assertEqual(cm.CM_TABLES[t],'SELECT')
  self.assertNotIn('ims_snapshot_fila',cm.CM_TABLES)
  self.assertNotIn('DELETE',cm.CM_TABLES['ims_cm_auditoria'])
  self.assertNotIn('UPDATE',cm.CM_TABLES['ims_cm_auditoria'])
 def test_catalogos_versionados_no_admiten_sobrescribir_ni_borrar_originales(self):
  self.assertEqual(cm.CM_TABLES['ims_cm_catalogo_archivo'],'SELECT, INSERT')
  self.assertEqual(cm.CM_TABLES['ims_cm_catalogo'],'SELECT, INSERT')
  self.assertEqual(cm.CM_TABLES['ims_cm_catalogo_fila'],'SELECT, INSERT')
  self.assertEqual(cm.CM_TABLES['ims_cm_catalogo_actual'],'SELECT, INSERT, UPDATE')
 def test_ampliacion_de_estados_es_idempotente_y_no_cambia_datos(self):
  anterior="(`estado` in (_utf8mb4'EN_PROCESO',_utf8mb4'EN_VALIDACION',_utf8mb4'ENTREGADO',_utf8mb4'CANCELADO'))"
  ampliada=anterior.replace("'CANCELADO'", "'CANCELADO',_utf8mb4'CERRADO_SIN_CONSOLIDAR'")
  llamadas=[];estado=[anterior]
  def admin(q):
   llamadas.append(q)
   if q.startswith('SELECT'):return [[estado[0],'YES']]
   estado[0]=ampliada
   return []
  cm.preparar_estado_sin_consolidar(admin)
  self.assertEqual(len(llamadas),3);self.assertIn('DROP CHECK',llamadas[1]);self.assertNotIn('UPDATE ',llamadas[1])
  self.assertIn("t.TABLE_NAME='ims_op_inventario'",llamadas[0])
  llamadas.clear();cm.preparar_estado_sin_consolidar(admin);self.assertEqual(len(llamadas),1)
  estado[0]="estado IN ('OTRO_ESTADO')"
  with self.assertRaises(op.p.PilotoError):cm.preparar_estado_sin_consolidar(admin)
 def test_representaciones_reales_de_mysql_con_comillas_escapadas(self):
  esperados={'EN_PROCESO','EN_VALIDACION','ENTREGADO','CANCELADO'}
  for prefijo in ['', '_latin1', '_utf8mb4', '_utf8mb3', '_ascii', '_binary']:
   for comilla in ["'", "\\'"]:
    with self.subTest(prefijo=prefijo,comilla=comilla):
     valores=','.join(prefijo+comilla+x+comilla for x in sorted(esperados))
     self.assertEqual(cm.estados_restriccion('((`estado` in ('+valores+')))'),esperados)
 def test_no_admite_condiciones_adicionales_otra_columna_o_literals_ambiguos(self):
  base="estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO','CANCELADO')"
  for clausula in [base+' OR 1=1',base+' AND estado IS NOT NULL',base.replace('estado','otra_columna'),base.replace("'CANCELADO'", "'CANCELADO\\\\'"),base+'; SELECT 1']:
   with self.subTest(clausula=clausula):
    with self.assertRaises(op.p.PilotoError):cm.estados_restriccion(clausula)
 def test_no_modifica_restriccion_desactivada_o_ausente_ni_confirma_un_alter_no_aplicado(self):
  anterior="estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO','CANCELADO')"
  for filas in [[],[[anterior,'NO']],[[anterior,'YES'],[anterior,'YES']]]:
   llamadas=[]
   def admin(q):llamadas.append(q);return filas
   with self.assertRaises(op.p.PilotoError):cm.preparar_estado_sin_consolidar(admin)
   self.assertTrue(all(q.startswith('SELECT') for q in llamadas))
  with self.assertRaises(op.p.PilotoError):cm.preparar_estado_sin_consolidar(lambda q:[[anterior,'YES']] if q.startswith('SELECT') else [])

class ActualizacionConteoTest(unittest.TestCase):
 def test_origen_cambiado_o_centro_incompleto_detiene_el_despliegue(self):
  nueva='a'*40
  estado={'revision':cm.BASE_CONTEO,'modo':'operacion_nativa_ensayo','erp_consulta':True,'erp_creacion':True,'centro':True}
  for revision in ('c8e7a2e82e1e631ba4f239ac71c2aaa3c8a44371','6e4bbbbb7e78b6f8b33d13618f86b84986ff505f','2277ed06e88d98da92c5ecb5ea5d14ce42e3e8d2','bcff51aabb9283bd3100d2b9b9941e7fca1519fb','8a4b5ca5081d9863e0a824445cde7bc9dfb5aa4b','ed0e25227bd4aa3891b61fca76a9ce505c4d6f3d','13da9a3242fe96f4c8ebc23599a279397595425b','b13798757858e1a26d42734603b6c1a9789f0f26','6826908b4d226ff100cf0769e79f7cf7c57ce721','93cae5862ad5d1e1f26951f5c58aad74ffadcaad','dc09cd77a5d4ffa22194beca7b5f8b91af45fa29','5ccfa11ad3ad7bc483780c7cf5cb614f306c304d',cm.BASE_CONTEO,cm.INTERFAZ_CONTEO,'f6f0a2d163869485baad5c3960970aae9c07ade1','ec7f57795da860e30603d906d4134963a3dbb9ba','3411d6bed6171598b83a0f7a2e0746a23b2e4a81','ebf871a87b45c4eaac86ba9ba1fa9426508d05be',nueva):
   cm.validar_origen_conteo({**estado,'revision':revision},nueva)
  for invalido in (None, {**estado,'revision':'b'*40}, {**estado,'erp_creacion':False}):
   with self.assertRaises(cm.p.PilotoError):cm.validar_origen_conteo(invalido,nueva)

 def test_diagnostico_identifica_revision_modo_y_modulo_sin_aceptar_origen_desconocido(self):
  estado={'revision':'ebf871a87b45c4eaac86ba9ba1fa9426508d05be','modo':'operacion_nativa_ensayo','centro':True,'erp_consulta':True,'erp_creacion':True}
  cm.validar_origen_conteo(estado,'a'*40)
  for cambios,texto in [({'revision':'b'*40},'Revisión activa no integrada: '+('b'*40)),({'modo':'lector'},'Modo activo incompatible: lector'),({'erp_consulta':False},'erp_consulta=False'),({'centro':1},'centro=1')]:
   with self.assertRaises(cm.p.PilotoError) as error:cm.validar_origen_conteo({**estado,**cambios},'a'*40)
   self.assertIn(texto,str(error.exception))

 def test_precomprobacion_real_no_modifica_estado_y_rechaza_antes_de_instalar(self):
  import json
  import subprocess
  import tempfile
  script=(DEPLOY/'habilitar_centro.sh').read_text()
  self.assertLess(script.index("<<'PYIMS'"),script.index('npm ci'))
  codigo=script.split("<<'PYIMS'\n",1)[1].split('\nPYIMS',1)[0]
  with tempfile.TemporaryDirectory() as tmp:
   datos=Path(tmp);(datos/'piloto').mkdir();archivo=datos/'piloto/estado_despliegue.json'
   for revision,aceptado in [('ebf871a87b45c4eaac86ba9ba1fa9426508d05be',True),('b'*40,False)]:
    original=json.dumps({'revision':revision,'modo':'operacion_nativa_ensayo','centro':True,'erp_consulta':True,'erp_creacion':True})
    archivo.write_text(original);archivo.chmod(0o600)
    r=subprocess.run([sys.executable,'-I','-B','-',str(DEPLOY.resolve()),str(datos),'a'*40],input=codigo,text=True,capture_output=True)
    self.assertEqual(r.returncode,0 if aceptado else 1,r.stderr)
    self.assertIn('Origen compatible' if aceptado else 'Revisión activa no integrada',r.stdout+r.stderr)
    self.assertEqual(archivo.read_text(),original)

 def test_actualiza_solo_tablas_nuevas_y_reutiliza_entornos_sin_sobrescribir(self):
  import hashlib
  import json
  import tempfile
  from unittest.mock import Mock
  from uuid import uuid4
  from contextlib import ExitStack

  anterior,nueva=cm.BASE_CONTEO,'a'*40
  with tempfile.TemporaryDirectory() as tmp, ExitStack() as mocks:
   datos=Path(tmp)
   for nombre in ('centro','erp'):(datos/nombre).mkdir(mode=0o700)
   perfiles={'centro':'IMS_CENTRO_HABILITADO=1\nIMS_CENTRO_CLAVE='+'c'*64+'\nIMS_CENTRO_ADMIN_ID='+str(uuid4())+'\n',
             'erp':'IMS_ERP_HABILITADO=1\nIMS_ERP_REGISTRO_BASE64=prueba\nIMS_ERP_CREACION=1\n'}
   cm.p.escribir(datos/'centro/clave_propia','c'*64+'\n')
   for nombre,contenido in perfiles.items():cm.p.escribir(datos/nombre/(anterior+'.env'),contenido)
   admin=mocks.enter_context(patch.object(cm.p,'admin_mysql'))
   mocks.enter_context(patch.object(cm,'validar_privilegios'))
   erp=Mock()
   mocks.enter_context(patch.dict(sys.modules,{'preparar_erp':erp}))
   for _ in range(2):
    admin.reset_mock()
    cm.preparar_mejoras_conteo(DEPLOY.parents[1],datos,anterior,nueva)
    sql=[call.args[0] for call in admin.call_args_list]
    self.assertEqual(len(sql),12)
    self.assertEqual(sql[-1],f'GRANT UPDATE (`padre_id`,`nombre`) ON `{op.DB}`.`ims_cm_carpeta` TO {op.ACCOUNT};')
    self.assertEqual(sql[1],f'GRANT SELECT, INSERT ON `{op.DB}`.`ims_op_cliente` TO {op.ACCOUNT};')
    self.assertEqual(sql[0],'USE `'+op.DB+'`;\n'+(DEPLOY.parent/'sql/018_orden_inventario.sql').read_text()+'\n'+(DEPLOY.parent/'sql/019_origen_google.sql').read_text()+'\n'+(DEPLOY.parent/'sql/020_acceso_google.sql').read_text()+'\n'+(DEPLOY.parent/'sql/021_reportes_clientes.sql').read_text()+'\n'+(DEPLOY.parent/'sql/022_panel_oculto.sql').read_text())
    for tabla,consulta in zip(('ims_cm_reporte_cliente','ims_cm_reporte_bloque','ims_auth_google','ims_auth_google_sesion','ims_cm_orden','ims_cm_presencia_linea','ims_cm_origen_google','ims_cm_panel_google','ims_cm_panel_oculto'),sql[2:]):
     self.assertEqual(consulta,f'GRANT {cm.CM_TABLES[tabla]} ON `{op.DB}`.`{tabla}` TO {op.ACCOUNT};')
    for nombre,contenido in perfiles.items():
     for rev in (nueva,anterior):self.assertEqual(cm.p.privado(datos/nombre/(rev+'.env')).read_text(),contenido)
    manifest=json.loads(cm.p.privado(datos/'erp'/(nueva+'.json')).read_text())
    self.assertEqual(manifest,{'revision':nueva,'sha256_env':hashlib.sha256(perfiles['erp'].encode()).hexdigest()})
   conflicto=datos/'erp'/(nueva+'.env')
   conflicto.write_text('configuración distinta')
   admin.reset_mock()
   with self.assertRaises(cm.p.PilotoError):cm.preparar_mejoras_conteo(DEPLOY.parents[1],datos,anterior,nueva)
   admin.assert_not_called()
   self.assertEqual(conflicto.read_text(),'configuración distinta')


class InstalacionLimpiaTest(unittest.TestCase):
    """Instalacion sin registros: mismo esquema y mismos permisos, sin importar
    el historico de Google."""

    def test_sedes_declaradas_valida_igual_que_el_modulo_de_node(self):
        import os
        os.environ.pop('IMS_SEDES', None)
        self.assertEqual(cm.sedes_declaradas(), ['UIO', 'GYE'])
        self.assertEqual(cm.sedes_declaradas('MATRIZ'), ['MATRIZ'])
        self.assertEqual(cm.sedes_declaradas(' matriz , Bue '), ['MATRIZ', 'BUE'])
        for malo in ['', '   ', '1MATRIZ', 'M', 'CON ESPACIO', 'A,A', "X'); DROP"]:
            with self.assertRaises(Exception, msg=repr(malo)):
                cm.sedes_declaradas(malo)

    def test_el_ddl_real_del_esquema_queda_sin_sedes_de_ecuador(self):
        for archivo in ('007_operacion_nativa.sql', '013_centro_mando.sql'):
            ddl = (DEPLOY.parent / 'sql' / archivo).read_text()
            self.assertIn("sede IN ('UIO','GYE')", ddl, archivo)
            salida = cm.aplicar_sedes_ddl(ddl, ['MATRIZ'])
            self.assertNotIn("sede IN ('UIO','GYE')", salida, archivo)
            self.assertIn("sede IN ('MATRIZ')", salida, archivo)
            # sin configuracion el esquema versionado no se altera
            self.assertEqual(cm.aplicar_sedes_ddl(ddl, ['UIO', 'GYE']), ddl)

    def test_el_guardia_de_servidor_dice_que_esperaba_y_que_encontro(self):
        import os
        import socket
        os.environ['IMS_SERVIDOR'] = socket.gethostname()
        os.environ['IMS_USUARIO'] = __import__('pwd').getpwuid(os.geteuid()).pw_name
        try:
            cm.exigir_servidor()
            os.environ['IMS_SERVIDOR'] = 'otro-servidor'
            with self.assertRaises(Exception) as e:
                cm.exigir_servidor()
            self.assertIn('otro-servidor', str(e.exception))
            self.assertIn(socket.gethostname(), str(e.exception))
        finally:
            os.environ.pop('IMS_SERVIDOR', None)
            os.environ.pop('IMS_USUARIO', None)

    def test_sin_datos_crea_el_esquema_y_los_permisos_sin_exigir_el_zip(self):
        import json
        import tempfile
        from contextlib import ExitStack
        from uuid import uuid4

        with tempfile.TemporaryDirectory() as tmp, ExitStack() as mocks:
            datos = Path(tmp)
            (datos / 'piloto').mkdir(mode=0o700)
            actor = str(uuid4())
            cm.p.escribir(datos / 'piloto/solicitud.json',
                          json.dumps({'lector': {'actorId': actor}}))

            def responder(sql):
                # solo las dos lecturas de comprobacion devuelven filas
                if sql.startswith('SELECT rol,rol_wms'):
                    return [['ADMIN', 'ADMIN']]
                if sql.startswith('SELECT sede FROM'):
                    return [['UIO'], ['GYE']]
                return []

            admin = mocks.enter_context(patch.object(cm.p, 'admin_mysql', side_effect=responder))
            mocks.enter_context(patch.object(cm, 'validar_privilegios'))
            mocks.enter_context(patch.object(cm, 'preparar_estado_sin_consolidar'))
            mocks.enter_context(patch.object(cm, 'configuracion', return_value={}))

            resultado = cm.preparar(DEPLOY.parents[1], datos, 'a' * 40, sin_datos=True)

            sql = [c.args[0] for c in admin.call_args_list]
            # el esquema se aplico
            self.assertTrue(sql[0].startswith('USE `'), sql[0][:40])
            self.assertIn('CREATE TABLE IF NOT EXISTS ims_cm_panel', sql[0])
            # y los permisos tambien, que es lo que el ZIP bloqueaba antes
            concedidos = [q for q in sql if q.startswith('GRANT ')]
            self.assertGreaterEqual(len(concedidos), len(cm.CM_TABLES))
            self.assertTrue(any('ims_cm_panel_oculto' in q for q in concedidos))
            # el administrador inicial queda con perfil ADMIN: en la via con
            # datos lo crea importar.mjs, que aqui no corre
            # el DDL tambien nombra ims_cm_perfil al crearla, asi que se filtra
            # por la sentencia exacta
            perfil = [q for q in sql if 'INSERT IGNORE INTO ims_cm_perfil' in q]
            self.assertEqual(len(perfil), 1, [q[:60] for q in sql])
            self.assertIn(actor, perfil[0])
            self.assertIn("'ADMIN','ADMIN'", perfil[0])
            self.assertEqual(resultado['administrador_inicial'], actor)
            self.assertEqual(resultado['perfil_admin'], 'ADMIN')
            # y con acceso a las sedes declaradas: el Centro filtra todo por sede,
            # asi que sin ims_cm_acceso no veria nada
            # las dos altas viajan en la misma sentencia, en ese orden: acceso
            # tiene clave foranea contra perfil
            self.assertIn('INSERT IGNORE INTO ims_cm_acceso', perfil[0])
            self.assertLess(perfil[0].index('ims_cm_perfil'), perfil[0].index('ims_cm_acceso'))
            self.assertIn('FROM ims_nat_ambito', perfil[0])
            self.assertEqual(resultado['sedes_administrador'], ['GYE', 'UIO'])
            # sin datos importados
            self.assertIs(resultado['sin_datos'], True)
            self.assertIs(resultado['datos_importados'], False)
            # no se creo ni se leyo ningun paquete del historico
            self.assertFalse(list((datos / 'centro').glob('paquete_*.json')))
            # el entorno del Centro quedo escrito
            self.assertTrue((datos / 'centro' / ('a' * 40 + '.env')).exists())


class RepartoDeRangosTest(unittest.TestCase):
 """El reparto de rangos viaja al servicio en el entorno del Centro. Sin el, el
 proceso arranca con el de Ecuador aunque la base sea de otra operacion."""
 def entorno(self, datos, extra=''):
  carpeta = datos/'centro'; carpeta.mkdir(parents=True, exist_ok=True); os.chmod(carpeta, 0o700)
  clave = 'a'*64
  (carpeta/'clave_propia').write_text(clave+'\n'); (carpeta/'clave_propia').chmod(0o600)
  env = carpeta/(('b'*40)+'.env')
  env.write_text('IMS_CENTRO_HABILITADO=1\nIMS_CENTRO_CLAVE='+clave+'\nIMS_CENTRO_ADMIN_ID='+('c'*8)+'-'+('c'*4)+'-'+('c'*4)+'-'+('c'*4)+'-'+('c'*12)+'\n'+extra)
  env.chmod(0o600)
  return env
 def test_el_entorno_que_se_escribe_lleva_el_reparto_declarado(self):
  clave='a'*64; actor=('c'*8)+'-'+('c'*4)+'-'+('c'*4)+'-'+('c'*4)+'-'+('c'*12)
  base='IMS_CENTRO_HABILITADO=1\nIMS_CENTRO_CLAVE='+clave+'\nIMS_CENTRO_ADMIN_ID='+actor+'\n'
  # Ecuador: el entorno queda exactamente como antes de este cambio.
  self.assertEqual(cm.texto_entorno(clave,actor,{}),base)
  # Argentina: el reparto se escribe a continuacion, o el servicio arranca con
  # el de Ecuador aunque la base sea de otra operacion.
  escrito=cm.texto_entorno(clave,actor,{'IMS_PERMISOS_ROL':'conexionesErp=LIDER',
                                        'IMS_ROL_WMS':'COORDINADOR=AUDITOR'})
  self.assertEqual(escrito,base+'IMS_PERMISOS_ROL=\'conexionesErp=LIDER\'\nIMS_ROL_WMS=\'COORDINADOR=AUDITOR\'\n')
  self.assertTrue(escrito.startswith(base))
  # y el escritor del entorno es el que usa esta funcion, no otra copia del texto
  fuente=(Path(__file__).resolve().parents[1]/'deploy'/'preparar_centro.py').read_text()
  self.assertIn("texto=texto_entorno(k,actor)",fuente)
  self.assertEqual(fuente.count("IMS_CENTRO_HABILITADO=1\\nIMS_CENTRO_CLAVE="),1)
 def test_sin_declarar_nada_el_entorno_del_centro_queda_como_estaba(self):
  self.assertEqual(cm.lineas_rangos({}), '')
  with tempfile.TemporaryDirectory() as tmp:
   datos = Path(tmp); os.chmod(datos, 0o700)
   self.entorno(datos)
   self.assertTrue(cm.validar_entorno(datos, 'b'*40))
 def test_el_reparto_declarado_viaja_al_entorno_y_se_valida(self):
  arg = {'IMS_PERMISOS_ROL':'crear=LIDER;conexionesErp=LIDER',
         'IMS_AMBITO_ROL':'COORDINADOR=NINGUNO','IMS_ROL_WMS':'COORDINADOR=AUDITOR'}
  lineas = cm.lineas_rangos(arg)
  self.assertEqual(lineas, "IMS_PERMISOS_ROL='crear=LIDER;conexionesErp=LIDER'\n"
                           "IMS_AMBITO_ROL='COORDINADOR=NINGUNO'\n"
                           "IMS_ROL_WMS='COORDINADOR=AUDITOR'\n")
  with tempfile.TemporaryDirectory() as tmp:
   datos = Path(tmp); os.chmod(datos, 0o700)
   self.entorno(datos, lineas)
   self.assertTrue(cm.validar_entorno(datos, 'b'*40))
  # solo algunas de las tres, en el orden de RANGOS
  self.assertEqual(cm.lineas_rangos({'IMS_ROL_WMS':'COORDINADOR=AUDITOR'}),
                   "IMS_ROL_WMS='COORDINADOR=AUDITOR'\n")
 def test_los_archivos_de_google_tambien_viajan_al_entorno(self):
  arg={'IMS_DRIVE_RAICES':'MATRIZ=13LSmproa2b1jUXbmu_qnUuFEYeJfbduj',
       'IMS_MAESTRO_INVENTARIOS':'1jsu2_sX6ZuvvVDCtKu3T-BSUohJz7-rRSuMXBVa-Wpg',
       'IMS_PLANTILLA_SEDES':'MATRIZ'}
  lineas=cm.lineas_rangos(arg)
  self.assertEqual(lineas,
    "IMS_DRIVE_RAICES='MATRIZ=13LSmproa2b1jUXbmu_qnUuFEYeJfbduj'\n"
    "IMS_MAESTRO_INVENTARIOS='1jsu2_sX6ZuvvVDCtKu3T-BSUohJz7-rRSuMXBVa-Wpg'\n"
    "IMS_PLANTILLA_SEDES='MATRIZ'\n")
  with tempfile.TemporaryDirectory() as tmp:
   datos=Path(tmp); os.chmod(datos,0o700)
   self.entorno(datos,lineas)
   self.assertTrue(cm.validar_entorno(datos,'b'*40))
  # el orden es fijo: rangos primero, archivos despues
  self.assertEqual(cm.NOMBRES_RANGO[:3],('IMS_PERMISOS_ROL','IMS_AMBITO_ROL','IMS_ROL_WMS'))
  self.assertIn('IMS_PLANTILLA_INVENTARIO',cm.NOMBRES_RANGO)
 def test_un_identificador_de_google_mal_escrito_no_llega_al_entorno(self):
  for malo in [{'IMS_MAESTRO_INVENTARIOS':'corto'},
               {'IMS_DRIVE_RAICES':'MATRIZ'},
               {'IMS_DRIVE_RAICES':'matriz=13LSmproa2b1jUXbmu_qnUuFEYeJfbduj'},
               {'IMS_PLANTILLA_INVENTARIO':'con espacios adentro aqui'},
               {'IMS_PLANTILLA_SEDES':'matriz'},
               {'IMS_ARCHIVOS_RESERVADOS':'corto,1jsu2_sX6ZuvvVDCtKu3T-BSUohJz7-rRSuMXBVa-Wpg'}]:
   with self.assertRaises(Exception):
    cm.lineas_rangos(malo)
  # y los validos pasan
  self.assertTrue(cm.lineas_rangos({'IMS_ARCHIVOS_RESERVADOS':
    '1jsu2_sX6ZuvvVDCtKu3T-BSUohJz7-rRSuMXBVa-Wpg,13LSmproa2b1jUXbmu_qnUuFEYeJfbduj'}))
 def test_una_declaracion_mal_escrita_se_detiene_antes_de_escribir_el_entorno(self):
  for malo in [{'IMS_PERMISOS_ROL':'crear'}, {'IMS_PERMISOS_ROL':'crear=lider'},
               {'IMS_AMBITO_ROL':'COORDINADOR='}, {'IMS_ROL_WMS':'COORDINADOR=AUDITOR\nOTRA=1'},
               {'IMS_AMBITO_ROL':'x'*1100}]:
   with self.assertRaises(Exception):
    cm.lineas_rangos(malo)
 def test_el_entorno_del_centro_no_admite_lineas_ajenas_ni_repetidas(self):
  with tempfile.TemporaryDirectory() as tmp:
   datos = Path(tmp); os.chmod(datos, 0o700)
   for extra in ['IMS_OTRA_COSA=1\n',
                 "IMS_ROL_WMS='COORDINADOR=AUDITOR'\nIMS_ROL_WMS='COORDINADOR=AUDITOR'\n",
                 "IMS_ROL_WMS='COORDINADOR=AUDITOR'\nIMS_AMBITO_ROL='COORDINADOR=NINGUNO'\n",
                 "IMS_PERMISOS_ROL='crear=lider'\n",
                 'IMS_PERMISOS_ROL=crear=LIDER\n',
                 "IMS_PERMISOS_ROL='crear=LIDER\n"]:
    self.entorno(datos, extra)
    with self.assertRaises(Exception):
     cm.validar_entorno(datos, 'b'*40)

class RutasInstalacionTest(unittest.TestCase):
    """Rutas y controles de ejecucion de una instalacion distinta a Ecuador."""

    def _modulo(self, env):
        import importlib
        import os
        import sys
        sys.path.insert(0, str(DEPLOY))
        for k in ('IMS_APP', 'IMS_DATOS'):
            os.environ.pop(k, None)
        os.environ.update(env)
        try:
            import preparar_piloto
            return importlib.reload(preparar_piloto)
        finally:
            for k in env:
                os.environ.pop(k, None)

    def test_sin_configurar_conserva_las_rutas_de_ecuador(self):
        m = self._modulo({})
        self.assertEqual(str(m.APP), '/home/enicolalde/bryan/centro_mando_ims')
        self.assertEqual(str(m.DATOS), '/home/enicolalde/bryan/centro_mando_ims_datos')

    def test_los_datos_privados_no_cuelgan_del_nombre_del_codigo(self):
        m = self._modulo({'IMS_APP': '/home/entregar/itsanet-ims-arg',
                          'IMS_DATOS': '/home/entregar/itsanet-ims-arg-datos'})
        self.assertEqual(str(m.APP), '/home/entregar/itsanet-ims-arg')
        self.assertEqual(str(m.DATOS), '/home/entregar/itsanet-ims-arg-datos')
        # fuera del codigo, para que nunca queden dentro del repositorio Git
        self.assertFalse(str(m.DATOS).startswith(str(m.APP) + '/'))

    def test_ninguna_funcion_deriva_la_carpeta_privada_por_su_cuenta(self):
        """Declarar la constante no basta: si una funcion vuelve a calcular la
        ruta desde el nombre del codigo, ignora IMS_DATOS y busca donde no es."""
        import re
        # carpeta_privada() es el unico lugar donde la derivacion es correcta:
        # ahi se decide entre IMS_DATOS y el comportamiento historico.
        bloque = re.compile(r'^def carpeta_privada\(.*?(?=^\S)', re.S | re.M)
        malos = []
        for f in DEPLOY.glob('*.py'):
            texto = bloque.sub('', f.read_text())
            for n, linea in enumerate(texto.splitlines(), 1):
                if 'IMS_DATOS' in linea:
                    continue
                if re.search(r"parent\s*/\s*'centro_mando_ims_datos'", linea):
                    malos.append(f.name + ': ' + linea.strip()[:60])
        self.assertEqual(malos, [],
                         'estas lineas derivan la carpeta privada en vez de usar DATOS')

    def test_preparar_usa_la_carpeta_declarada_no_una_derivada(self):
        import importlib
        import inspect
        import os
        import sys
        sys.path.insert(0, str(DEPLOY))
        os.environ['IMS_APP'] = '/tmp/ims-codigo'
        os.environ['IMS_DATOS'] = '/tmp/ims-datos-aparte'
        try:
            ie = importlib.reload(importlib.import_module('inicializar_ensayo'))
            self.assertEqual(str(ie.DATOS), '/tmp/ims-datos-aparte')
            fuente = inspect.getsource(ie.preparar)
            self.assertIn('carpeta_privada(app)', fuente)
            self.assertNotIn("app.parent / 'centro_mando_ims_datos'", fuente)
            # la instalacion declarada usa IMS_DATOS; otra ruta deriva como antes
            self.assertEqual(str(ie.carpeta_privada(ie.APP)), '/tmp/ims-datos-aparte')
            self.assertEqual(str(ie.carpeta_privada(Path('/otro/sitio/codigo'))),
                             '/otro/sitio/centro_mando_ims_datos')
        finally:
            for k in ('IMS_APP', 'IMS_DATOS'):
                os.environ.pop(k, None)
            importlib.reload(importlib.import_module('inicializar_ensayo'))

    def test_los_scripts_root_solo_corren_desde_su_instalacion(self):
        import importlib
        import sys
        sys.path.insert(0, str(DEPLOY))
        unidad = importlib.import_module('unidad_piloto_root')
        permitida = unidad.instalacion_permitida
        sha = 'a' * 40
        base = '/enterprise/deploy/unidad_piloto_root.py'
        casos = [
            ('apps', '/home/enicolalde/bryan/centro_mando_ims' + base, True),
            ('apps', f'/home/enicolalde/bryan/centro_mando_ims_datos/preparaciones/{sha}/codigo' + base, True),
            ('entregar-app', '/home/entregar/itsanet-ims-arg' + base, True),
            ('entregar-app', f'/home/entregar/itsanet-ims-arg-datos/preparaciones/{sha}/codigo' + base, True),
            # la ruta de una instalacion no vale en el servidor de la otra
            ('entregar-app', '/home/enicolalde/bryan/centro_mando_ims' + base, False),
            ('apps', '/home/entregar/itsanet-ims-arg' + base, False),
            ('otro-servidor', '/home/entregar/itsanet-ims-arg' + base, False),
            # copias y rutas retorcidas
            ('entregar-app', '/tmp/itsanet-ims-arg' + base, False),
            ('entregar-app', '/home/entregar/itsanet-ims-arg2' + base, False),
            ('entregar-app', f'/home/entregar/itsanet-ims-arg-datos/preparaciones/XYZ/codigo' + base, False),
            ('entregar-app', '/home/entregar/itsanet-ims-arg-datos/preparaciones/' + 'a' * 39 + '/codigo' + base, False),
        ]
        for host, ruta, esperado in casos:
            with patch.object(unidad.socket, 'gethostname', return_value=host):
                self.assertEqual(permitida(ruta), esperado, f'{host} :: {ruta}')

    def test_ningun_script_ejecutable_conserva_la_ruta_de_ecuador_escrita(self):
        import re
        ejecutables = [f for f in DEPLOY.glob('*.py')]
        malos = []
        for f in ejecutables:
            texto = f.read_text()
            # la tabla de instalaciones conocidas es el unico lugar admitido
            sin_tabla = re.sub(r'INSTALACIONES = \(.*?\)\n', '', texto, flags=re.S)
            sin_tabla = re.sub(r"APP_PREDETERMINADA = '[^']*'", '', sin_tabla)
            if '/home/enicolalde' in sin_tabla:
                malos.append(f.name)
        self.assertEqual(malos, [], 'estos scripts fijan la ruta en vez de declararla')


class VariablesInstalacionTest(unittest.TestCase):
    """Las variables que declaran la instalacion no deben chocar con las que el
    sistema ya usa para otra cosa."""

    # Declaran DONDE y COMO se instala. Las lee el instalador, no la aplicacion.
    DE_INSTALACION = ('IMS_SERVIDOR', 'IMS_USUARIO', 'IMS_APP', 'IMS_DATOS',
                      'IMS_DOMINIO', 'IMS_PUERTO_HTTPS', 'IMS_CERT', 'IMS_CERT_CLAVE')
    # Las lee el instalador -para ajustar el DDL- y tambien la aplicacion al
    # correr, asi que tienen que llegar al servicio: sin ellas el proceso
    # arranca con las de Ecuador aunque la base tenga otras sedes.
    DE_LA_REGION = ('IMS_SEDES', 'IMS_ZONA', 'IMS_LOCALE', 'IMS_ERP_BASE')
    # Las escribe el instalador en los .env y las lee la aplicacion al correr.
    DE_LA_APLICACION = ('IMS_HOST', 'IMS_PORT', 'IMS_PUBLIC_URL', 'IMS_API_HABILITADA',
                        'IMS_CENTRO_CLAVE', 'IMS_CENTRO_ADMIN_ID', 'IMS_CENTRO_HABILITADO',
                        'IMS_ERP_HABILITADO', 'IMS_ERP_CREACION', 'IMS_ERP_REGISTRO_BASE64',
                        'IMS_MIGRACION_OPERATIVA', 'IMS_SOLO_LECTURA')

    def test_cada_variable_de_la_region_la_leen_el_instalador_y_la_aplicacion(self):
        """Si alguna dejara de leerse en src/, sobraria en el entorno del
        servicio; si dejara de leerse en deploy/, el DDL no la respetaria."""
        huerfanas = []
        for v in self.DE_LA_REGION:
            en_src = [f.name for f in (DEPLOY.parent / 'src').rglob('*.mjs') if v in f.read_text()]
            en_deploy = [f.name for f in DEPLOY.glob('*.py') if v in f.read_text()]
            if not en_src or not en_deploy:
                huerfanas.append(v + ' src=' + str(len(en_src)) + ' deploy=' + str(len(en_deploy)))
        self.assertEqual(huerfanas, [])

    def test_la_region_viaja_al_entorno_del_servicio(self):
        """Las plantillas de piloto.env y operacion.env tienen que arrastrar la
        region declarada, no solo las credenciales."""
        import preparar_piloto as pp
        region = {'IMS_SEDES': 'MATRIZ', 'IMS_ZONA': 'America/Argentina/Buenos_Aires',
                  'IMS_LOCALE': 'es-AR', 'IMS_ERP_BASE': 'MATRIZ=https://ejemplo.invalid/apidepot'}
        piloto = pp.plantillas('/x', '/y', region)['piloto.env']
        for clave, valor in region.items():
            self.assertIn(clave + '=' + valor + '\n', piloto)
        with patch.object(pp, 'region_guardada', lambda _: region):
            operacion = op.entorno('a' * 64)
        for clave, valor in region.items():
            self.assertIn(clave + '=' + valor + '\n', operacion)

    def test_sin_region_declarada_el_entorno_no_cambia(self):
        """Ecuador no declara region: sus archivos ya preparados se comparan por
        contenido exacto, de modo que no pueden ganar ni una linea."""
        import preparar_piloto as pp
        self.assertEqual(pp.lineas_region({}), '')
        self.assertTrue(pp.plantillas('/x', '/y', {})['piloto.env']
                        .endswith('IMS_PUBLIC_URL=' + pp.URL + '\n'))
        with patch.object(pp, 'region_guardada', lambda _: {}):
            self.assertTrue(op.entorno('a' * 64).endswith('IMS_PUBLIC_URL=' + pp.URL + '\n'))

    def test_el_servicio_corre_como_el_usuario_declarado(self):
        import importlib
        import os
        os.environ['IMS_USUARIO'] = 'entregar'
        try:
            pp = importlib.reload(importlib.import_module('preparar_piloto'))
            unidad = pp.plantillas('/x', '/y', {})['centro-mando-ims-ensayo.service']
            self.assertIn('\nUser=entregar\n', unidad)
        finally:
            os.environ.pop('IMS_USUARIO', None)
            importlib.reload(importlib.import_module('preparar_piloto'))

    def test_ningun_nombre_sirve_para_las_dos_cosas(self):
        choque = set(self.DE_INSTALACION) & set(self.DE_LA_APLICACION)
        self.assertEqual(choque, set(),
                         'IMS_HOST ya significa la direccion donde escucha la app; '
                         'el servidor se declara con IMS_SERVIDOR')

    def test_las_de_instalacion_no_se_escriben_en_los_env_de_la_aplicacion(self):
        """Si una variable de instalacion acabara en un .env, systemd se la
        pasaria a la aplicacion y cambiaria su sentido."""
        import re
        sospechosas = []
        for f in DEPLOY.glob('*.py'):
            texto = f.read_text()
            for linea in texto.splitlines():
                if 'IMS_' not in linea or '=' not in linea:
                    continue
                # solo lineas que construyen contenido de un .env
                if not re.search(r"IMS_[A-Z_]+=.*\\n", linea):
                    continue
                for v in self.DE_INSTALACION:
                    if re.search(r"\b" + v + r"=", linea):
                        sospechosas.append(f.name + ': ' + v)
        self.assertEqual(sospechosas, [],
                         'estas variables de instalacion terminarian en el entorno de la aplicacion')

    def test_la_aplicacion_recibe_su_propia_direccion_sin_tocar(self):
        """IMS_HOST=127.0.0.1 en migracion.env es la direccion de escucha y debe
        conservarse literal, aunque el servidor se declare con IMS_SERVIDOR."""
        texto = (DEPLOY / 'inicializar_ensayo.py').read_text()
        self.assertIn('IMS_HOST=127.0.0.1', texto)
        self.assertIn("os.environ.get('IMS_SERVIDOR'", texto)


class CompuertasDeclarablesTest(unittest.TestCase):
    """Ningun script debe fijar el servidor ni el usuario: los declara la
    instalacion. Se fueron descubriendo de a uno al chocar con cada paso, asi
    que esta prueba los revisa todos de golpe."""

    EXCEPCIONES = {
        # tabla de instalaciones conocidas: ahi la ruta literal es el control
        'unidad_piloto_root.py', 'apache_piloto_root.py',
    }

    def test_ningun_script_fija_el_servidor_o_el_usuario(self):
        import re
        patrones = [
            re.compile(r"gethostname\(\)\s*==\s*'apps'"),
            re.compile(r"pw_name\s*==\s*'enicolalde'"),
            re.compile(r'hostname\)"\s*(?:=|!=)\s*apps\b'),
            re.compile(r'id -un\)"\s*(?:=|!=)\s*enicolalde\b'),
        ]
        malos = []
        for f in sorted(list(DEPLOY.glob('*.py')) + list(DEPLOY.glob('*.sh'))):
            if f.name in self.EXCEPCIONES:
                continue
            texto = f.read_text()
            for n, linea in enumerate(texto.splitlines(), 1):
                if linea.lstrip().startswith('#') or 'PREDETERMINAD' in linea:
                    continue
                if any(p.search(linea) for p in patrones):
                    malos.append(f.name + ':' + str(n))
        self.assertEqual(malos, [],
                         'estos scripts fijan apps/enicolalde en vez de usar '
                         'IMS_SERVIDOR e IMS_USUARIO')

    def test_ningun_script_fija_las_rutas_de_ecuador(self):
        """Mismo problema que con el servidor y el usuario: las rutas de Ecuador
        deben ser el valor por defecto de IMS_APP/IMS_DATOS, no un literal."""
        import re
        # asignacion a pelo: imsX='/home/enicolalde/...'
        literal = re.compile(r"^\s*\w+='/home/enicolalde/")
        # cualquier otro uso de la ruta que no sea como valor por defecto
        otro = re.compile(r"/home/enicolalde/")
        defecto = re.compile(r"\$\{IMS_(?:APP|DATOS):-/home/enicolalde/|"
                             r"PREDETERMINADA = '/home/enicolalde/")
        malos = []
        for f in sorted(list(DEPLOY.glob('*.py')) + list(DEPLOY.glob('*.sh'))):
            if f.name in self.EXCEPCIONES:
                continue
            for n, linea in enumerate(f.read_text().splitlines(), 1):
                if linea.lstrip().startswith('#'):
                    continue
                if literal.search(linea) or (otro.search(linea) and not defecto.search(linea)):
                    malos.append(f.name + ':' + str(n))
        self.assertEqual(malos, [],
                         'estos scripts fijan las rutas de Ecuador en vez de usar '
                         'IMS_APP e IMS_DATOS con ese valor por defecto')

    def test_el_valor_por_defecto_sigue_siendo_ecuador(self):
        import importlib
        import os
        import sys
        sys.path.insert(0, str(DEPLOY))
        for k in ('IMS_SERVIDOR', 'IMS_USUARIO'):
            os.environ.pop(k, None)
        pp = importlib.reload(importlib.import_module('preparar_piloto'))
        self.assertEqual(pp.SERVIDOR, 'apps')
        self.assertEqual(pp.USUARIO, 'enicolalde')
        os.environ['IMS_SERVIDOR'] = 'entregar-app'
        os.environ['IMS_USUARIO'] = 'entregar'
        try:
            pp = importlib.reload(importlib.import_module('preparar_piloto'))
            self.assertEqual(pp.SERVIDOR, 'entregar-app')
            self.assertEqual(pp.USUARIO, 'entregar')
        finally:
            for k in ('IMS_SERVIDOR', 'IMS_USUARIO'):
                os.environ.pop(k, None)
            importlib.reload(importlib.import_module('preparar_piloto'))
