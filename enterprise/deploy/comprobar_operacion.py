"""Prueba HTTPS del perfil nativo. No crea inventarios ni captura cantidades."""
import json
import re
import sys
import time
import uuid
from publicar_piloto_https import exigir, PublicacionError, consulta_diagnostico


def lector_interactivo(lector):
    """Usa la identidad preparada y una clave temporal en memoria."""
    import getpass
    import warnings
    exigir(sys.stdin.isatty(), 'El acceso interactivo requiere una terminal SSH.')
    with warnings.catch_warnings():
        warnings.simplefilter('error', getpass.GetPassWarning)
        clave = getpass.getpass('Contraseña vigente de IMS para ' + lector['correo'] + ' (oculta): ')
    exigir(bool(clave), 'No se introdujo la contraseña de IMS.')
    return {**lector, 'contrasena': clave}


def comprobar(request, usuario, conteos, filas, erp_conexiones=None, erp_creacion=False,centro=False,progreso=None,erp_base=None):
    # Las sedes de esta instalacion, no las de Ecuador: el ambito del
    # administrador y el catalogo ERP se comprueban contra la lista declarada.
    from preparar_centro import sedes_declaradas
    cookie = csrf = None

    def consultar(method, path, body=None, auth=True):
        # Etiquetas fijas: nunca registra cookies, claves, IDs ni respuestas.
        etapa = {'/api/sesion': 'LOGIN' if method == 'POST' else 'SESION_CERRADA',
                 '/api/sesion/cerrar': 'LOGOUT', '/api/operacion': 'OPERACION',
                 '/api/erp/administracion': 'ERP_ALTAS', '/api/erp/conexiones': 'ERP', '/api/resumen': 'RESUMEN',
                 '/api/centro/contexto': 'CENTRO_CONTEXTO', '/api/centro/dashboard': 'CENTRO_DASHBOARD',
                 '/api/centro/eventos': 'CENTRO_EVENTOS', '/api/centro/usuarios': 'CENTRO_USUARIOS',
                 '/api/centro/analitica': 'CENTRO_ANALITICA', '/api/conteos': 'HISTORICO_PROTEGIDO'}.get(
                     path, 'LISTADO' if path.startswith('/api/inventarios?') else 'LINEAS_HISTORICAS')
        if progreso:
            progreso({'etapa': etapa, 'estado': 'INICIO'})
        inicio = time.monotonic()
        headers = {'Cookie': cookie, 'X-IMS-CSRF': csrf} if auth else {}
        try:
            status, h, raw = consulta_diagnostico(request, method, path, body, headers,
                                                   etapa + ('_AUTENTICADA' if auth else '_ANONIMA'), progreso)
        except TimeoutError:
            raise PublicacionError('Tiempo de espera agotado en ' + etapa + '.') from None
        try:
            datos = json.loads(raw)
        except (ValueError, UnicodeError):
            tipo = str(h.get('content-type', '')).split(';')[0].strip().lower()
            if tipo not in ('text/html', 'application/json', 'text/plain'):
                tipo = 'otro'
            ms = round((time.monotonic() - inicio) * 1000)
            if progreso:
                progreso({'etapa': etapa, 'estado': 'JSON_INVALIDO', 'http': status,
                          'milisegundos': ms, 'bytes': len(raw), 'tipo': tipo})
            raise PublicacionError(f'Respuesta incompatible en {etapa} (HTTP {status}, {tipo}, {len(raw)} bytes, {ms} ms).') from None
        if progreso:
            progreso({'etapa': etapa, 'estado': 'RESPUESTA', 'http': status,
                      'milisegundos': round((time.monotonic() - inicio) * 1000)})
        return status, h, datos

    status, _, _ = consultar('GET', '/api/operacion', auth=False)
    exigir(status == 401, 'La operación anónima no está bloqueada.')
    try:
        status, h, s = consultar('POST', '/api/sesion', {'correo': usuario['correo'], 'contrasena': usuario['contrasena']}, False)
        exigir(status != 401, 'IMS rechazó el acceso de diagnóstico. Comprueba la cuenta activa y su contraseña de IMS.')
        exigir(status == 200 and s.get('operacionNativa') is True and s.get('soloLectura') is False
               and s.get('usuario', {}).get('actorId') == usuario['actorId'], 'La sesión no corresponde al perfil nativo preparado.')
        ck = h.get('set-cookie', '')
        cookie, csrf = ck.split(';')[0], s.get('csrf')
        exigir(bool(re.fullmatch('__Host-ims_cm_session=[A-Za-z0-9_-]{43}', cookie))
               and all(v in ck.lower() for v in ('secure','httponly','samesite=strict','path=/'))
               and bool(re.fullmatch('[A-Za-z0-9_-]{43}', csrf or '')), 'Cookie o CSRF incompatibles.')
        status, _, contexto = consultar('GET', '/api/operacion')
        exigir(status == 200 and isinstance(contexto.get('inventarios'), list) and len(contexto['inventarios']) < 500
               and {(r.get('sede'), r.get('rol')) for r in contexto.get('ambitos', [])} == {(x,'ADMIN') for x in sedes_declaradas()}, 'Ámbitos o contexto nativo incompatibles.')
        natives = {r['id'] for r in contexto['inventarios']}
        if erp_conexiones is not None:
            exigir(s.get('erpDisponible') is True,'ERP no está habilitado en la sesión.')
            status, _, erp=consultar('GET','/api/erp/conexiones')
            sedes = set(sedes_declaradas())
            exigir(status == 200 and erp.get('soloPrevisualizacion') is True and set(erp.get('sedes',[])) == sedes, 'Sedes o modo ERP incompatibles.')
            cuentas = erp.get('conexiones')
            exigir(isinstance(cuentas,list) and set(erp)=={'sedes','soloPrevisualizacion','conexiones'}
                   and all(isinstance(c,dict) and set(c)=={'referencia','sede','etiqueta','clienteId','clienteNombre','codigosCliente'}
                           and c['sede'] in sedes and isinstance(c['referencia'],str) for c in cuentas),
                   'Campos privados o estructura ERP incompatible.')
            exigir(len({c['referencia'] for c in cuentas})==len(cuentas)<=64, 'Referencias ERP repetidas o límite excedido.')
            if erp_base is not None:
                exigir(len(erp_base)==erp_conexiones and all(c in cuentas for c in erp_base), 'Falta o cambió una conexión ERP base.')
            if len(cuentas)!=erp_conexiones:
                exigir(centro and erp_base is not None and len(cuentas)>erp_conexiones, 'Cantidad de conexiones ERP incompatible.')
                status, _, altas = consultar('GET','/api/erp/administracion')
                exigir(status==200 and set(altas)=={'sedes','conexiones'} and set(altas['sedes'])==sedes
                       and altas['conexiones']==cuentas, 'El registro administrativo ERP difiere del catálogo activo.')
                erp_conexiones=len(cuentas)
        if erp_creacion:
            exigir(s.get('erpCreacionDisponible') is True,'La creación ERP no está habilitada en la sesión.')
        if centro:
            exigir(s.get('centroDisponible') is True,'Centro no habilitado.')
            for ruta,campo in [('contexto','perfil'),('dashboard','indicadores'),('eventos','eventos'),('usuarios','usuarios'),('analitica','usuarios')]:
                status,_,cm=consultar('GET','/api/centro/'+ruta)
                exigir(status==200 and campo in cm,'No se confirmó una función del Centro de Mando.')
        lineas_nativas = sum(int(r['lineas']) for r in contexto['inventarios'])
        ids, historicos, cursor = set(), [], ''
        while True:
            status, _, r = consultar('GET', '/api/inventarios?limite=100' + ('&cursor='+cursor if cursor else ''))
            exigir(status == 200 and isinstance(r.get('datos'), list), 'No se confirmó el listado autorizado.')
            for inv in r['datos']:
                exigir(inv['id'] not in ids, 'Inventario repetido en la paginación.')
                ids.add(inv['id'])
                if inv['id'] not in natives:
                    exigir(inv['estado'] == 'ENTREGADO', 'El histórico dejó su estado de entrega.')
                    historicos.append(inv['id'])
            exigir(len(ids) <= conteos+len(natives), 'El listado excede los permisos esperados.')
            nxt = r.get('siguiente')
            if nxt is None:
                break
            exigir(r['datos'] and nxt == r['datos'][-1]['id'] and nxt != cursor, 'Paginación incompatible.')
            cursor = nxt
        exigir(len(historicos) == conteos and len(ids) == conteos+len(natives), 'El histórico visible no coincide con el traslado.')
        status, _, resumen = consultar('GET', '/api/resumen')
        exigir(status == 200 and resumen.get('totales', {}).get('conteos') == str(len(ids))
               and resumen['totales'].get('lineas') == str(filas+lineas_nativas), 'El resumen no conserva el histórico y los nuevos conteos.')
        # El bloqueo de captura se comprueba sobre una linea del historico. Una
        # instalacion limpia no tiene ninguna: no hay nada que bloquear todavia,
        # y se deja dicho en el resultado en lugar de darlo por comprobado.
        if historicos:
            status, _, lineas = consultar('GET', '/api/inventarios/'+historicos[0]+'/lineas?limite=1')
            exigir(status == 200 and len(lineas.get('datos', [])) == 1 and lineas['datos'][0]['puede_contar'] is False, 'Permiso histórico incompatible.')
            l = lineas['datos'][0]
            status, _, r = consultar('POST', '/api/conteos', {'operacionId':str(uuid.uuid4()),'inventarioId':historicos[0],
                                     'lineaId':l['id'],'versionEsperada':l['version'],'etapa':1,'cantidad':'0'})
            exigir(status == 403 and r.get('error') == 'SIN_PERMISO', 'La captura histórica no está bloqueada.')
            captura_historica = 'BLOQUEADA'
        else:
            captura_historica = 'SIN_HISTORICO_QUE_BLOQUEAR'
    finally:
        fallo_previo = sys.exc_info()[0] is not None
        if cookie and csrf:
            try:
                status, _, r = consultar('POST', '/api/sesion/cerrar', {})
                exigir(status == 200 and r.get('ok') is True, 'No se confirmó el logout.')
            except Exception:
                if not fallo_previo:
                    raise
    status, _, _ = consultar('GET', '/api/sesion')
    exigir(status == 401, 'La sesión continúa vigente tras salir.')
    return {**({'centro_mando':True} if centro else {}),**({'erp_creacion':True} if erp_creacion else {}),**({'erp_consulta':True,'conexiones_erp':erp_conexiones} if erp_conexiones is not None else {}),'login_https':True, 'logout_verificado':True, 'operacion_nativa':True,
            # historico_protegido solo se afirma si la proteccion se ejercio de
            # verdad; en una instalacion limpia no hay historico que bloquear.
            'historico_protegido':captura_historica=='BLOQUEADA','captura_historica':captura_historica,
            'conteos_historicos':conteos,'filas_historicas':filas,'conteos_nativos':len(natives),'publicacion_kpi':False}
