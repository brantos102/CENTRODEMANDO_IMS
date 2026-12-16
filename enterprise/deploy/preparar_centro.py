#!/usr/bin/env python3
"""Recupera el Centro de Mando desde los respaldos existentes; no consulta Google."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import socket
import sys
import subprocess
import zipfile
import preparar_piloto as p
import preparar_operacion as op
from copiar_abiertos_mysql import configuracion
import importlib.util
_spec=importlib.util.spec_from_file_location('ims_cm_validacion_corte',Path(__file__).resolve().parents[1]/'tools/validar_corte_abiertos.py')
_validacion=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_validacion)
validar_zip,normal=_validacion.validar_zip,_validacion.normal

CM_TABLES={
 'ims_cm_reporte_cliente':'SELECT, INSERT, UPDATE','ims_cm_reporte_bloque':'SELECT, INSERT, DELETE',
 'ims_auth_google':'SELECT, INSERT','ims_auth_google_sesion':'SELECT, INSERT',
 'ims_cm_evidencia':'SELECT, INSERT','ims_cm_drive_objeto':'SELECT, INSERT, UPDATE',
 'ims_cm_codigo_origen':'SELECT, INSERT',
 'ims_cm_layout':'SELECT, INSERT','ims_cm_layout_actual':'SELECT, INSERT, UPDATE',
 'ims_cm_ocupacion_corte':'SELECT, INSERT','ims_cm_ocupacion_fila':'SELECT, INSERT','ims_cm_ocupacion_actual':'SELECT, INSERT, UPDATE',
 'ims_cm_presencia':'SELECT, INSERT, UPDATE, DELETE','ims_cm_presencia_linea':'SELECT, INSERT, UPDATE, DELETE',
 'ims_cm_catalogo_archivo':'SELECT, INSERT',
 'ims_cm_catalogo':'SELECT, INSERT','ims_cm_catalogo_fila':'SELECT, INSERT','ims_cm_catalogo_actual':'SELECT, INSERT, UPDATE',
 'ims_cm_politica_ui':'SELECT, UPDATE','ims_cm_conector':'SELECT, INSERT, UPDATE','ims_cm_archivo':'SELECT, INSERT, DELETE',
 'ims_cm_perfil':'SELECT, INSERT, UPDATE','ims_cm_acceso':'SELECT, INSERT, DELETE',
 'ims_cm_evento':'SELECT, INSERT, UPDATE','ims_cm_equipo':'SELECT, INSERT, UPDATE',
 'ims_cm_vinculo':'SELECT, INSERT','ims_cm_carpeta':'SELECT, INSERT','ims_cm_documento':'SELECT, INSERT, UPDATE',
 'ims_cm_panel_google':'SELECT, INSERT, UPDATE','ims_cm_origen_google':'SELECT, INSERT, UPDATE','ims_cm_orden':'SELECT, INSERT','ims_cm_panel':'SELECT','ims_cm_codigo':'SELECT, INSERT, UPDATE','ims_cm_fuente':'SELECT','ims_cm_legado':'SELECT',
 'ims_cm_panel_oculto':'SELECT, INSERT, DELETE',
 'ims_cm_auditoria':'SELECT, INSERT','ims_cm_trabajo':'SELECT, INSERT, UPDATE','ims_cm_publicacion':'SELECT, INSERT, UPDATE',
 'ims_cm_linea_historica':'SELECT','ims_cm_archivo_legado':'SELECT'}
CM_COLUMNS={'ims_cm_carpeta':['padre_id','nombre'],'ims_op_actor':['activo'],'ims_auth_usuario':['nombre','password_hash']}
CM_BASE_OVERRIDES={'ims_nat_ambito':'SELECT, INSERT, DELETE','ims_op_cliente':'SELECT, INSERT'}

HOST_PREDETERMINADO = 'apps'
USUARIO_PREDETERMINADO = 'enicolalde'


def exigir_servidor():
    """Compuerta para no ejecutar por error en otro servidor. Una instalacion
    distinta declara el suyo con IMS_SERVIDOR e IMS_USUARIO."""
    host = os.environ.get('IMS_SERVIDOR', HOST_PREDETERMINADO)
    usuario = os.environ.get('IMS_USUARIO', USUARIO_PREDETERMINADO)
    actual_host = socket.gethostname()
    actual_usuario = __import__('pwd').getpwuid(os.geteuid()).pw_name
    p.exigir(actual_host == host and actual_usuario == usuario,
             'Ejecuta en ' + host + ' como ' + usuario +
             '; aqui es ' + actual_host + ' como ' + actual_usuario + '.')


SEDES_PREDETERMINADAS = 'UIO,GYE'
FORMATO_SEDE = re.compile(r'^[A-Z][A-Z0-9]{1,19}$')


def sedes_declaradas(valor=None):
    """Mismas reglas que src/dominio/sedes.mjs: una instalacion distinta
    declara sus sedes con IMS_SEDES y el DDL se ajusta a esa lista."""
    crudo = valor if valor is not None else os.environ.get('IMS_SEDES', SEDES_PREDETERMINADAS)
    lista = [x.strip().upper() for x in str(crudo).split(',') if x.strip()]
    p.exigir(1 <= len(lista) <= 20, 'IMS_SEDES debe declarar entre 1 y 20 sedes.')
    p.exigir(all(FORMATO_SEDE.match(x) for x in lista),
             'Cada sede usa de 2 a 20 caracteres A-Z y 0-9, empezando por letra.')
    p.exigir(len(set(lista)) == len(lista), 'IMS_SEDES tiene sedes repetidas.')
    return lista


def aplicar_sedes_ddl(ddl, lista=None):
    lista = lista if lista is not None else sedes_declaradas()
    literal = ','.join("'" + x + "'" for x in lista)
    return re.sub(r"sede IN \('UIO','GYE'\)", 'sede IN (' + literal + ')', ddl)


def validar_privilegios(admin=p.admin_mysql,completo=False):
    grantee="CONCAT(CHAR(39),'ims_cm_operacion',CHAR(39),'@',CHAR(39),'127.0.0.1',CHAR(39))"
    original={**op.TABLES,**op.SERIES_TABLES,**op.ERP_TABLES}
    minimo={(t,g) for t,gs in original.items() for g in gs.split(', ')}
    ampliado={**original,**CM_BASE_OVERRIDES,**CM_TABLES}
    maximo={(t,g) for t,gs in ampliado.items() for g in gs.split(', ')}
    actual=set(map(tuple,admin(f"SELECT TABLE_NAME,PRIVILEGE_TYPE FROM information_schema.TABLE_PRIVILEGES WHERE GRANTEE={grantee} AND TABLE_SCHEMA='{op.DB}';")))
    p.exigir(minimo<=actual<=maximo and (not completo or actual==maximo),'El perfil SQL contiene otros privilegios; no se modifica.')
    cols=set(map(tuple,admin(f"SELECT TABLE_NAME,COLUMN_NAME,PRIVILEGE_TYPE FROM information_schema.COLUMN_PRIVILEGES WHERE GRANTEE={grantee} AND TABLE_SCHEMA='{op.DB}';")))
    mincols={(t,c,'UPDATE') for t,cs in op.COLUMNS.items() for c in cs};maxcols=mincols|{(t,c,'UPDATE') for t,cs in CM_COLUMNS.items() for c in cs}
    p.exigir(mincols<=cols<=maxcols and (not completo or cols==maxcols),'Privilegios de columnas incompatibles.')
    globales=admin(f"SELECT PRIVILEGE_TYPE FROM information_schema.USER_PRIVILEGES WHERE GRANTEE={grantee};")
    esquemas=admin(f"SELECT TABLE_SCHEMA FROM information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE={grantee};")
    todos=admin(f'SHOW GRANTS FOR {op.ACCOUNT};')
    p.exigir(globales==[['USAGE']] and not esquemas and all(('`'+op.DB+'`.') in r[0] or r[0].startswith('GRANT USAGE ON *.*') for r in todos),'Privilegios fuera de la base propia.')

def estados_restriccion(clausula):
    # CHECK_CLAUSE puede escapar las dos comillas de cada literal y añadir
    # el juego de caracteres. Solo se admite la expresión completa estado IN.
    texto=str(clausula).strip()
    while texto.startswith('(') and texto.endswith(')'):
        profundidad=0
        for i,c in enumerate(texto):
            if c=='(':profundidad+=1
            elif c==')':profundidad-=1
            if profundidad==0:break
        if i!=len(texto)-1:break
        texto=texto[1:-1].strip()
    expresion=re.fullmatch(r"(?i:(?:`estado`|estado)\s+in)\s*\((.*)\)",texto,re.S)
    p.exigir(expresion is not None,'La restricción de estados tiene una expresión no reconocida; se conserva sin modificar.')
    estados=set()
    for token in expresion[1].split(','):
        literal=re.fullmatch(r"(?i:_(?:utf8mb4|utf8mb3|utf8|latin1|ascii|binary)\s*)?(?P<comilla>\\?')(?P<estado>[A-Z_]+)(?P=comilla)",token.strip())
        p.exigir(literal is not None,'La restricción de estados tiene un literal no reconocido; se conserva sin modificar.')
        estados.add(literal['estado'])
    return estados


def preparar_estado_sin_consolidar(admin=p.admin_mysql):
    consulta=("SELECT c.CHECK_CLAUSE,t.ENFORCED FROM information_schema.CHECK_CONSTRAINTS c "
              "JOIN information_schema.TABLE_CONSTRAINTS t ON t.CONSTRAINT_SCHEMA=c.CONSTRAINT_SCHEMA AND t.CONSTRAINT_NAME=c.CONSTRAINT_NAME "
              "WHERE c.CONSTRAINT_SCHEMA='"+op.DB+"' AND c.CONSTRAINT_NAME='ck_ims_op_estado' "
              "AND t.TABLE_NAME='ims_op_inventario' AND t.CONSTRAINT_TYPE='CHECK';")
    def leer():
        filas=admin(consulta)
        p.exigir(len(filas)==1 and len(filas[0])==2,'No se identificó la restricción de estados del inventario.')
        p.exigir(filas[0][1]=='YES','La restricción de estados no está activada; se conserva sin modificar.')
        return estados_restriccion(filas[0][0])
    anteriores={'EN_PROCESO','EN_VALIDACION','ENTREGADO','CANCELADO'}
    nuevos=anteriores|{'CERRADO_SIN_CONSOLIDAR'}
    estados=leer()
    p.exigir(estados in (anteriores,nuevos),'La restricción contiene otros estados; se conserva sin modificar.')
    if estados==anteriores:
        admin('ALTER TABLE `'+op.DB+"`.`ims_op_inventario` DROP CHECK ck_ims_op_estado, ADD CONSTRAINT ck_ims_op_estado CHECK (estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO','CANCELADO','CERRADO_SIN_CONSOLIDAR'));")
        p.exigir(leer()==nuevos,'No se confirmó la ampliación de estados del inventario.')

def preparar(repo,datos,revision,sin_datos=False):
    validar_privilegios()
    preparar_estado_sin_consolidar()
    cfg=configuracion(datos);sol=json.loads(p.privado(datos/'piloto/solicitud.json').read_text());actor=sol['lector']['actorId']
    # DDL aditivo en la base propia; no cambia tablas operativas existentes.
    sql=(repo/'enterprise/sql/013_centro_mando.sql').read_text()+'\n'+(repo/'enterprise/sql/015_layout_ocupacion.sql').read_text()+'\n'+(repo/'enterprise/sql/016_evidencias_drive.sql').read_text()+'\n'+(repo/'enterprise/sql/017_administracion_ui.sql').read_text()+'\n'+(repo/'enterprise/sql/018_orden_inventario.sql').read_text()+'\n'+(repo/'enterprise/sql/019_origen_google.sql').read_text()+'\n'+(repo/'enterprise/sql/020_acceso_google.sql').read_text()+'\n'+(repo/'enterprise/sql/021_reportes_clientes.sql').read_text()+'\n'+(repo/'enterprise/sql/022_panel_oculto.sql').read_text()
    p.exigir(all(t.startswith('ims_cm_') or t in ('ims_auth_google','ims_auth_google_sesion') for t in re.findall(r'CREATE TABLE IF NOT EXISTS (\w+)',sql)),'Esquema incompatible.')
    p.admin_mysql('USE `'+op.DB+'`;\n'+aplicar_sedes_ddl(sql))
    carpeta=datos/'centro'
    if not carpeta.exists():carpeta.mkdir(mode=0o700)
    p.privado(carpeta,True)
    if sin_datos:
        # Instalacion limpia: el esquema y los permisos se preparan igual, pero
        # no se importa el historico de Google. Las tablas quedan vacias.
        #
        # En la via con datos, importar.mjs deriva ims_cm_perfil e ims_cm_acceso
        # de ims_nat_ambito, que preparar_operacion.py ya dejo con el
        # administrador inicial. Aqui no hay importacion, asi que se aplica la
        # misma regla: sin perfil el administrador entra sin rol, y sin acceso
        # el Centro no le muestra nada, porque todo se filtra por sede.
        p.exigir(bool(re.fullmatch('[a-f0-9-]{36}',actor)),'Identificador del administrador inicial incompatible.')
        p.admin_mysql('USE `'+op.DB+'`;\n'
                      "INSERT IGNORE INTO ims_cm_perfil(actor_id,rol,rol_wms) VALUES ('"+actor+"','ADMIN','ADMIN');\n"
                      'INSERT IGNORE INTO ims_cm_acceso(actor_id,sede) '
                      "SELECT actor_id,sede FROM ims_nat_ambito WHERE actor_id='"+actor+"';")
        perfil=p.admin_mysql('SELECT rol,rol_wms FROM `'+op.DB+"`.`ims_cm_perfil` WHERE actor_id='"+actor+"';")
        p.exigir(perfil==[['ADMIN','ADMIN']],'No se confirmo el perfil del administrador inicial.')
        sedes=sorted(f[0] for f in p.admin_mysql('SELECT sede FROM `'+op.DB+"`.`ims_cm_acceso` WHERE actor_id='"+actor+"';"))
        p.exigir(sedes==sorted(sedes_declaradas()),
                 'El administrador inicial no quedo con acceso a las sedes declaradas.')
        result={'ok':True,'sin_datos':True,'importado':False,'conteos':0,'filas':0,
                'base_de_datos_modificada':True,'datos_importados':False,
                'administrador_inicial':actor,'perfil_admin':'ADMIN','sedes_administrador':sedes}
    else:
        archivo=p.privado(datos/'entrada/ims-abiertos-f0799052d8b942138c0ac3106980d740.zip')
        validar_zip(archivo,datos/'entrada')
        with zipfile.ZipFile(archivo) as z:
            nombres={Path(i.filename).name:i for i in z.infolist() if not i.is_dir()};plan=json.loads(z.read(nombres['plan_abiertos_privado.json']))
            p.exigir(plan['corte_id']=='07e58bf9-6fe1-4bf0-b93e-d1a89cb66764','Corte incompatible.')
            fuentes=[];archivos=[]
            for f in plan['fuentes']:
                if f['tipo'] not in ('MAESTRO','INVENTARIO'):continue
                for h in f['hojas']:
                    if f['tipo']=='MAESTRO' and h['nombre'].upper() in ('INVENTARIOS','REGISTRO'):continue
                    if f['tipo']=='INVENTARIO' and re.search('USUARIOS|CREDENCIAL|CONFIG|PASSWORD|TOKEN|SECRET',h['nombre'].upper()):continue
                    if f['tipo']=='INVENTARIO' and normal(h['nombre'])=='PLANILLADECONTEOFISICO':continue
                    partes=[x for x in f['partes'] if x['hoja_id']==h['id']];rows=[];huella=hashlib.sha256()
                    for parte in partes:
                        raw=z.read(nombres[parte['nombre']]);p.exigir(hashlib.sha256(raw).hexdigest()==parte['sha256'],'Fragmento alterado.');huella.update(raw);rows.extend(json.loads(raw)['filas'])
                    if f['tipo']=='MAESTRO':fuentes.append({'clave':'corte:'+plan['corte_id']+':'+h['nombre'],'nombre':h['nombre'],'completa':len(rows)==h['filas'],'sha256':huella.hexdigest(),'prioridad':2,'filas':rows})
                    elif rows:archivos.append({'archivo':f['id'],'hoja':h['nombre'],'filas':rows})
        paquete=carpeta/('paquete_'+revision+'.json')
        contenido=json.dumps({'corte_id':plan['corte_id'],'fuentes':fuentes,'archivos':archivos},ensure_ascii=False,separators=(',',':'))
        if paquete.exists():p.exigir(p.privado(paquete).read_text()==contenido,'Paquete administrativo distinto; no se reemplaza.')
        else:p.escribir(paquete,contenido)
        r=subprocess.run(['/usr/bin/node','--max-old-space-size=512',str(repo/'enterprise/tools/importar-centro.mjs')],input=json.dumps({'config':cfg,'actorInicial':actor,'paquete':str(paquete)}),capture_output=True,text=True,timeout=900,env={k:v for k,v in os.environ.items() if k not in ('NODE_OPTIONS','NODE_PATH')})
        try:result=json.loads(r.stdout)
        except ValueError:result={}
        if r.returncode!=0 or result.get('ok') is not True:print(json.dumps(result))
        p.exigir(r.returncode==0 and result.get('ok') is True,'No se confirmó la recuperación administrativa. El servicio actual se conserva.')
    for t,gs in {**CM_TABLES,**CM_BASE_OVERRIDES}.items():p.admin_mysql(f'GRANT {gs} ON `{op.DB}`.`{t}` TO {op.ACCOUNT};')
    for t,cs in CM_COLUMNS.items():p.admin_mysql(f"GRANT UPDATE ({','.join('`'+c+'`' for c in cs)}) ON `{op.DB}`.`{t}` TO {op.ACCOUNT};")
    validar_privilegios(completo=True)
    clave=carpeta/'clave_propia'
    if not clave.exists():p.escribir(clave,secrets.token_hex(32)+'\n')
    k=p.privado(clave).read_text().strip();p.exigir(bool(re.fullmatch('[a-f0-9]{64}',k)),'Clave de conexiones incompatible.')
    env=carpeta/(revision+'.env');texto=texto_entorno(k,actor)
    if env.exists():p.exigir(p.privado(env).read_text()==texto,'Entorno del Centro incompatible.')
    else:p.escribir(env,texto)
    resumen=carpeta/('resumen_'+revision+'.json')
    if not resumen.exists():p.escribir(resumen,json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    return {**result,'apache_modificado':False,'puertos_abiertos':[],'otros_proyectos_modificados':False}

# Reparto de rangos de la operacion. Viaja al servicio en el entorno del Centro
# porque, sin el, el proceso arranca con el reparto de Ecuador aunque la base
# sea de otra operacion. Lo que no se declara no se escribe: la instalacion
# conserva el reparto que trae el codigo.
_PAR = r'[A-Za-z]+=[A-Z]+(?:,[A-Z]+)*(?:;[A-Za-z]+=[A-Z]+(?:,[A-Z]+)*)*'
_ID = r'[A-Za-z0-9_-]{20,120}'
_SEDES = r'[A-Z][A-Z0-9_]*(?:,[A-Z][A-Z0-9_]*)*'
# Lo que distingue una operacion de otra y tiene que llegar al servicio: el
# reparto de rangos y los archivos de Google. Cada uno con la forma que admite.
RANGOS = (
    ('IMS_PERMISOS_ROL',         _PAR),
    ('IMS_AMBITO_ROL',           _PAR),
    ('IMS_ROL_WMS',              _PAR),
    ('IMS_DRIVE_RAICES',         r'[A-Z][A-Z0-9_]*=' + _ID + r'(?:,[A-Z][A-Z0-9_]*=' + _ID + r')*'),
    ('IMS_MAESTRO_INVENTARIOS',  _ID),
    ('IMS_PLANTILLA_INVENTARIO', _ID),
    ('IMS_INTERFAZ_INVENTARIO',  _ID),
    ('IMS_PLANTILLA_SEDES',      _SEDES),
    ('IMS_ARCHIVOS_RESERVADOS',  _ID + r'(?:,' + _ID + r')*'),
    ('IMS_CIUDAD_SEDE',          r'[^,=]+=[A-Z][A-Z0-9_]*(?:,[^,=]+=[A-Z][A-Z0-9_]*)*'),
)
FORMAS = {n: re.compile(f) for n, f in RANGOS}
NOMBRES_RANGO = tuple(n for n, _ in RANGOS)
FORMA_RANGO = FORMAS['IMS_PERMISOS_ROL']


def rangos_declarados(entorno=None):
    entorno = os.environ if entorno is None else entorno
    declarados = {}
    for k in NOMBRES_RANGO:
        v = (entorno.get(k) or '').strip()
        if not v:
            continue
        p.exigir(len(v) <= 1024 and bool(FORMAS[k].fullmatch(v)), k + ' no tiene la forma que admite.')
        declarados[k] = v
    return declarados


def lineas_rangos(entorno=None):
    d = rangos_declarados(entorno)
    return ''.join(k + "='" + d[k] + "'\n" for k in NOMBRES_RANGO if k in d)


def texto_entorno(clave,actor,entorno=None):
    """Entorno del Centro para una revision: la llave y el administrador, y a
    continuacion el reparto de rangos que declare la operacion."""
    return ('IMS_CENTRO_HABILITADO=1\nIMS_CENTRO_CLAVE='+clave+'\nIMS_CENTRO_ADMIN_ID='+actor+'\n'
            + lineas_rangos(entorno))


def validar_entorno(datos,revision):
    texto=p.privado(datos/'centro'/(revision+'.env')).read_text();lineas=texto.splitlines()
    p.exigir(len(lineas)>=3 and lineas[0]=='IMS_CENTRO_HABILITADO=1' and bool(re.fullmatch('IMS_CENTRO_CLAVE=[a-f0-9]{64}',lineas[1])) and bool(re.fullmatch('IMS_CENTRO_ADMIN_ID=[a-f0-9-]{36}',lineas[2])),'Entorno del Centro incompatible.')
    # Las lineas siguientes, si las hay, son el reparto de rangos declarado: en
    # el orden de RANGOS, sin repetir y con la forma que valida el servicio.
    esperadas=list(NOMBRES_RANGO)
    for linea in lineas[3:]:
        clave,_,valor=linea.partition('=')
        p.exigir(clave in esperadas,'Entorno del Centro incompatible.')
        esperadas=esperadas[esperadas.index(clave)+1:]
        p.exigir(len(valor)<=1026 and valor[:1]=="'" and valor[-1:]=="'"
                 and bool(FORMAS[clave].fullmatch(valor[1:-1])),'Declaracion de la operacion incompatible.')
    p.exigir(lineas[1].split('=',1)[1]==p.privado(datos/'centro/clave_propia').read_text().strip(),'Clave privada distinta; no se activa.')
    return True

# Revisiones que contienen el Centro de origen y la interfaz con la migración 018.
BASE_CONTEO = 'e7a733b6eee468416dda1006195e9219d14a742f'
INTERFAZ_CONTEO = '9c9506bac066c3413ec96660b3af07aa269e485b'


ORIGENES_CONTEO = (
    '5d2cb96147fff22a58a97bd5170c417de52f4129',
    '9c6caeb6889e171a56e005177641c01d861054aa',
    'b125b3c213bffb496913d086745a6a46009105cb',
    'd6aa253d604f8887abce4f2db23eceec5b0bfcde',
    'e1c7d5f2d5c8f2e6b36ae6f0669d6d45374e818a',
    '5b35a629eea953c3e0b3a4ecc17b6ea838f382c2',
    'b508e0c7a516d68b6b83383a50d6fac708965bee',
    '13da9a3242fe96f4c8ebc23599a279397595425b',
    'b13798757858e1a26d42734603b6c1a9789f0f26',
    '6826908b4d226ff100cf0769e79f7cf7c57ce721',
    '93cae5862ad5d1e1f26951f5c58aad74ffadcaad',
    'dc09cd77a5d4ffa22194beca7b5f8b91af45fa29',
    '80a72611147cb190351251073303a24f905bc29a',
    '5ccfa11ad3ad7bc483780c7cf5cb614f306c304d',
    BASE_CONTEO, INTERFAZ_CONTEO,
    '13c78f559719510371304ffb8a41299eb2a2e7b7',
    'f6f0a2d163869485baad5c3960970aae9c07ade1',
    'ec7f57795da860e30603d906d4134963a3dbb9ba',
    '3411d6bed6171598b83a0f7a2e0746a23b2e4a81',
    'ebf871a87b45c4eaac86ba9ba1fa9426508d05be',
    '68ce6a12e38be89c626d62c9e2d8df5747e92b47',
    '7b837871c45f9b4563d7277117284bff23eddd5a',
    'd3081d39f630c3203b31c99f48000f56fd9f102b',
)


def validar_origen_conteo(estado, revision):
    p.exigir(isinstance(estado, dict), 'No existe un estado de despliegue válido.')
    p.exigir(estado.get('revision') in (*ORIGENES_CONTEO, revision),
             f"Revisión activa no integrada: {estado.get('revision')}. Destino: {revision}. Conservar el servicio y comparar esa revisión.")
    p.exigir(estado.get('modo') == 'operacion_nativa_ensayo',
             f"Modo activo incompatible: {estado.get('modo')}.")
    for modulo in ('centro', 'erp_consulta', 'erp_creacion'):
        p.exigir(estado.get(modulo) is True,
                 f"Módulo activo incompatible: {modulo}={estado.get(modulo)!r}; se requiere true.")


def preparar_mejoras_conteo(release, datos, anterior, revision):
    import preparar_erp as erp

    validar_entorno(datos, anterior)
    erp.validar_entorno(release, datos, anterior, creacion=True)
    validar_privilegios()
    carpeta_erp = p.privado(datos / 'erp', True)
    carpeta_centro = p.privado(datos / 'centro', True)
    entorno_erp = p.privado(carpeta_erp / (anterior + '.env')).read_text()
    manifiesto = {'revision': revision, 'sha256_env': hashlib.sha256(entorno_erp.encode()).hexdigest()}
    configuraciones = {
        carpeta_erp / (revision + '.env'): entorno_erp,
        carpeta_erp / (revision + '.json'): json.dumps(manifiesto) + '\n',
        carpeta_centro / (revision + '.env'): p.privado(carpeta_centro / (anterior + '.env')).read_text(),
    }
    for destino, contenido in configuraciones.items():
        if os.path.lexists(destino):
            p.exigir(p.privado(destino).read_text() == contenido,
                     'La configuración preparada difiere de la activa y se conserva para revisión.')
        else:
            p.escribir(destino, contenido)
    validar_entorno(datos, revision)
    erp.validar_entorno(release, datos, revision, creacion=True)
    ddl = (release / 'enterprise/sql/018_orden_inventario.sql').read_text() + '\n' + (release / 'enterprise/sql/019_origen_google.sql').read_text() + '\n' + (release / 'enterprise/sql/020_acceso_google.sql').read_text() + '\n' + (release / 'enterprise/sql/021_reportes_clientes.sql').read_text() + '\n' + (release / 'enterprise/sql/022_panel_oculto.sql').read_text()
    p.admin_mysql('USE `' + op.DB + '`;\n' + aplicar_sedes_ddl(ddl))
    p.admin_mysql(f'GRANT SELECT, INSERT ON `{op.DB}`.`ims_op_cliente` TO {op.ACCOUNT};')
    for tabla in ('ims_cm_reporte_cliente', 'ims_cm_reporte_bloque', 'ims_auth_google', 'ims_auth_google_sesion', 'ims_cm_orden', 'ims_cm_presencia_linea', 'ims_cm_origen_google', 'ims_cm_panel_google', 'ims_cm_panel_oculto'):
        p.admin_mysql(f'GRANT {CM_TABLES[tabla]} ON `{op.DB}`.`{tabla}` TO {op.ACCOUNT};')
    p.admin_mysql(f'GRANT UPDATE (`padre_id`,`nombre`) ON `{op.DB}`.`ims_cm_carpeta` TO {op.ACCOUNT};')


def main():
    os.umask(0o077);exigir_servidor()
    sin_datos='--sin-datos' in sys.argv[1:]
    p.exigir(all(x=='--sin-datos' for x in sys.argv[1:]),'Uso: preparar_centro.py [--sin-datos]')
    repo=Path(__file__).resolve().parents[2];revision=subprocess.run(['git','-C',str(repo),'rev-parse','HEAD'],capture_output=True,text=True,check=True).stdout.strip();datos=p.privado(p.DATOS,True)
    p.exigir(repo==datos/'preparaciones'/revision/'codigo','Revisión no aislada.')
    import fcntl
    with p.bloqueo(datos) as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB);print(json.dumps(preparar(repo,datos,revision,sin_datos=sin_datos),ensure_ascii=False,indent=2))

if __name__=='__main__':
    try:main()
    except Exception as e:
        print('Detenido: '+(str(e) if isinstance(e,p.PilotoError) else 'preparación del Centro no confirmada; conserva los respaldos privados.'),file=__import__('sys').stderr);raise SystemExit(1)
