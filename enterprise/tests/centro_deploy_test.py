import sys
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
   for revision,aceptado in [('682e6e0f390857daa66a7d25020361c83a26048f',True),('8b37da048a81abedbd301cbe02fdaac2cacfa4a2',True),('9ec7b071af55d8e3df5840bbd85f6e7d34dc8d60',True),('ebf871a87b45c4eaac86ba9ba1fa9426508d05be',True),('b'*40,False)]:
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
    self.assertEqual(len(sql),11)
    self.assertEqual(sql[-1],f'GRANT UPDATE (`padre_id`,`nombre`) ON `{op.DB}`.`ims_cm_carpeta` TO {op.ACCOUNT};')
    self.assertEqual(sql[1],f'GRANT SELECT, INSERT ON `{op.DB}`.`ims_op_cliente` TO {op.ACCOUNT};')
    self.assertEqual(sql[0],'USE `'+op.DB+'`;\n'+(DEPLOY.parent/'sql/018_orden_inventario.sql').read_text()+'\n'+(DEPLOY.parent/'sql/019_origen_google.sql').read_text()+'\n'+(DEPLOY.parent/'sql/020_acceso_google.sql').read_text()+'\n'+(DEPLOY.parent/'sql/021_reportes_clientes.sql').read_text())
    for tabla,consulta in zip(('ims_cm_reporte_cliente','ims_cm_reporte_bloque','ims_auth_google','ims_auth_google_sesion','ims_cm_orden','ims_cm_presencia_linea','ims_cm_origen_google','ims_cm_panel_google'),sql[2:]):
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
