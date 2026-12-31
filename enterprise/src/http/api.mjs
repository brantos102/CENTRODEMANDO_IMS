import {ambasSedes,recursoGlobal} from '../centro/dominio.mjs';
import {xlsxLibro as libroLectura} from '../centro/archivos.mjs';
import {lector,rutaLectura,hojaLectura,nombreExcelLectura} from '../centro/consulta-clientes.mjs';
import {permiteEscritura} from '../centro/dominio.mjs';
import {diagnosticarAgenda} from '../centro/agenda-diagnostico.mjs';
import {consultarCarpetasDrive,crearCarpetaDrive,clienteCarpetasDrive} from '../centro/drive-carpetas.mjs';
import {exportarCliente} from '../centro/exportar-cliente.mjs';
import {crearIngresoGoogle,RETORNO_GOOGLE} from '../auth/google.mjs';
import {moduloRuta} from '../centro/politica-ui.mjs';
import {destinatariosRecordatorio} from '../centro/recordatorios.mjs';
import {guardarConteoGrupo} from '../mysql/conteos-grupo.mjs';
import {definirSedeArchivoGoogle} from '../centro/google-delta.mjs';
import {consultarReporteCliente,descargarReporteCliente,directorioReportes} from '../centro/reportes-google.mjs';
import {diagnosticoOcupacion} from '../centro/ocupacion-diagnostico.mjs';
import {diagnosticoOAuth} from '../centro/google-diagnostico.mjs';
import {sincronizarEvidencia} from '../centro/drive-evidencias.mjs';
import {guardarEvidencia,listarEvidencias,leerEvidencia} from '../centro/evidencias.mjs';
import {resguardarCodigoOrigen} from '../centro/codigo-origen.mjs';
import {pdfInventarioCompleto,pdfAnalisis,pdfEtiqueta} from '../centro/pdf.mjs';
import {presenciaInventario,rankingInventario} from '../centro/presencia.mjs';
import {consultarOcupacion,consultarOcupacionInventario,actualizarOcupacion} from '../centro/ocupacion.mjs';
import {consultarLayout} from '../centro/layout.mjs';
import {consultarMapaInventario} from '../centro/mapa-inventario.mjs';
import {iniciarGoogleOAuth,completarGoogleOAuth,callbackGoogle,consultarDiagnosticoGoogle} from '../centro/google-oauth.mjs';
import {consultarCatalogos,importarCatalogo,resolverEAN,previsualizarCatalogo,originalCatalogo} from '../centro/catalogos.mjs';
import {createServer} from 'node:http';
import {consultarCentro,mutarCentro,previsualizarCodigos,resolverCuenta} from '../centro/servicio.mjs';
import {crearDesdeCentro,resolverCreacion} from '../centro/crear.mjs';
import {solicitarTrabajo,consultarTrabajo,descargarTrabajo} from '../centro/trabajos.mjs';
import {consultarConectores,guardarConector} from '../centro/conectores.mjs';
import {reporteInventario,ics,consolidarCentro} from '../centro/reportes.mjs';
import {ErrorAuth,tokensIguales} from '../auth/credenciales.mjs';
import {iniciarSesion,autenticar,cerrarSesion} from '../auth/sesiones.mjs';
import {guardarConteo} from '../mysql/conteos.mjs';
import {listarInventarios,listarLineas,consultarResumen} from '../mysql/consultas.mjs';
import {ejecutarOperacion,contextoOperacion,consultarOperacion,previsualizarSerie,historialCapturas,avanceOperacion,consultarAlcance} from '../mysql/operacion-nativa.mjs';
import {servirEstatico} from './estaticos.mjs';
import {sedesAutorizadasERP,autorizarSedeERP} from '../mysql/acceso-erp.mjs';
import {crearInventarioERP,consultarOrigenERP} from '../mysql/crear-desde-erp.mjs';
import {listarPendientesLegado,iniciarPendienteLegado} from '../mysql/pendientes-legado.mjs';

export const COOKIE='__Host-ims_cm_session';
export function origenPublico(value){
  let u;try{u=new URL(value);}catch{throw new Error('Configura IMS_PUBLIC_URL con el origen HTTPS propio.');}
  if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')
    throw new Error('IMS_PUBLIC_URL requiere un origen HTTPS sin ruta ni credenciales.');
  return u.origin;
}
export function tokenDeCookie(header){
  if(typeof header!=='string')return undefined;
  const values=header.split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
  if(values.length!==1)return undefined;
  return values[0].slice(COOKIE.length+1);
}
function cookie(token,borrar=false){
  return `${COOKIE}=${borrar?'':token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${borrar?0:28800}`;
}
function json(res,status,body){
  if(res.destroyed||res.writableEnded)return;
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
  res.end(JSON.stringify(body));
}
// Alcance envía hasta 1000 pares UUID/versión en una sola decisión auditada.
export function leerOperacion(req,tipo){
  return leerJson(req,tipo==='alcance'?96*1024:undefined);
}

function leerJson(req,limite=16384){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))
    return Promise.reject(new ErrorAuth('FORMATO_INVALIDO','Envía JSON.',415));
  return new Promise((resolve,reject)=>{
    let n=0,superado=false;const partes=[];
    req.on('data',b=>{
      n+=b.length;if(n>limite){if(!superado){superado=true;partes.length=0;reject(new ErrorAuth('CUERPO_EXCESIVO','Solicitud demasiado grande.',413));}return;}
      if(!superado)partes.push(b);
    });
    req.on('end',()=>{
      if(superado)return;
      try{const value=JSON.parse(Buffer.concat(partes).toString('utf8'));
        if(!value||typeof value!=='object'||Array.isArray(value))throw Error();resolve(value);
      }catch{reject(new ErrorAuth('JSON_INVALIDO','Solicitud JSON inválida.',400));}
    });
    req.on('error',()=>reject(new ErrorAuth('SOLICITUD_INCOMPLETA','Solicitud incompleta.',400)));
    req.on('aborted',()=>reject(new ErrorAuth('SOLICITUD_INCOMPLETA','Solicitud incompleta.',400)));
  });
}
function opciones(url,extras=[]){
  const permitidos=['cursor','limite',...extras];
  if([...url.searchParams.keys()].some(k=>!permitidos.includes(k))||
    permitidos.some(k=>url.searchParams.getAll(k).length>1))
    throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
  return {cursor:url.searchParams.get('cursor')||'',limite:url.searchParams.get('limite')??'50',
    ...Object.fromEntries(extras.map(k=>[k,url.searchParams.get(k)||'']))};
}
const STATUS={GOOGLE_CARPETAS_SIN_CONEXION:409,GOOGLE_CARPETA_NO_DISPONIBLE:503,GOOGLE_CARPETA_NO_AUTORIZADA:409,GOOGLE_LECTURA_INCOMPLETA:503,NO_AUTENTICADO:401,SIN_PERMISO:403,BASE_NO_PERMITIDA:503,SOLICITUD_INVALIDA:400,CANTIDAD_INVALIDA:400,
  VERSION_DESACTUALIZADA:409,ETAPA_COMPLETA:409,ETAPA_INVALIDA:409,OPERACION_REUTILIZADA:409,
  CONTEOS_PENDIENTES:409,INVENTARIO_NO_EDITABLE:409,PREENTREGA_REQUERIDA:409,CONFIRMACION_REQUERIDA:409,SERIE_DUPLICADA:409,SERIE_SIMILAR:409,CONFIRMACION_PENDIENTE:503,GUARDADO_RECHAZADO:503,
  ACTUALIZACION_EN_CURSO:409,ERP_CONSULTA_UTILIZADA:409,ERP_CLIENTE_PENDIENTE:409,CODIGO_EXISTENTE:409,CREACION_REVERTIDA:409};

/** No instala esquema ni crea usuarios. Todas las rutas de datos exigen sesión. */
export function crearApi({altaERP=null,pool,publicUrl,soloLectura=false,operacionNativa=false,revision,gestorERP=null,erpCreacion=false,centroHabilitado=false,claveCentro,fetchGoogle=fetch,leerOcupacion}){
  const origin=origenPublico(publicUrl);
  if(operacionNativa&&soloLectura)throw Error('Operación nativa incompatible con solo lectura.');
  if(gestorERP&&!operacionNativa)throw Error('ERP requiere operación nativa.');
  if(erpCreacion&&!gestorERP)throw Error('Creación ERP requiere consulta habilitada.');
  if(revision!==undefined&&!/^[a-f0-9]{40}$/.test(revision))throw Error('Revisión inválida.');
  const ingresoGoogle=centroHabilitado?crearIngresoGoogle({pool,clave:claveCentro,origin,fetchImpl:fetchGoogle}):null;
  const cookieGoogle=(valor,borrar=false)=>'__Host-ims-google='+valor+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(borrar?0:600);
  let loginsEnCurso=0;
  let minuto=0,intentosMinuto=0;
  const servidor=createServer(async(req,res)=>{
    try{
      const url=new URL(req.url,origin);
      if(req.method==='GET'&&url.pathname===RETORNO_GOOGLE&&ingresoGoogle){
        try{
          if(['state','code','error'].some(k=>url.searchParams.getAll(k).length>1))throw Error();
          const cookies=(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('__Host-ims-google='));
          if(cookies.length!==1)throw Error();
          const sesion=await ingresoGoogle.completar({estado:url.searchParams.get('state'),codigo:url.searchParams.get('code'),error:url.searchParams.get('error'),navegador:cookies[0].slice('__Host-ims-google='.length)});
          res.writeHead(303,{'Location':sesion.destino,'Set-Cookie':[cookie(sesion.token),cookieGoogle('',true)],'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end();
        }catch{
          res.writeHead(403,{'Content-Type':'text/html; charset=utf-8','Set-Cookie':cookieGoogle('',true),'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
          return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Acceso con Google · ITSANET IMS</title><link rel="stylesheet" href="/assets/centro.css"><main class="panel"><h1>No se pudo confirmar el acceso</h1><p>Vuelve a iniciar con una cuenta Google registrada y activa en IMS. Si el problema continúa, consulta con administración.</p><a href="/centro">Volver a iniciar sesión</a></main></html>');
        }
      }
      if(req.method==='GET'&&url.pathname==='/api/centro/google/callback' &&centroHabilitado){
        const escapar=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let texto='Cuenta Google autorizada. Correo y calendario ya están conectados con la cuenta elegida.',detalle='',status=200;
        try{if(['state','code','error'].some(k=>url.searchParams.getAll(k).length>1))throw Error();await completarGoogleOAuth(pool,{estado:url.searchParams.get('state'),codigo:url.searchParams.get('code'),denegado:url.searchParams.has('error')},claveCentro,fetchGoogle);}catch(e){const d=diagnosticoOAuth(e);status=400;texto=d.mensaje;detalle='<p>'+escapar(d.accion)+'</p><p><strong>Etapa:</strong> '+escapar(d.etapa)+' · <strong>Código:</strong> '+escapar(d.codigo)+(d.http?' · HTTP '+d.http:'')+'</p>'+(d.codigo==='GUARDADO_NO_CONFIRMADO'?'':'<p>La conexión anterior se conserva.</p>')+'<details open><summary>Diagnóstico para compartir</summary><textarea readonly rows="12" aria-label="Diagnóstico OAuth sin secretos">'+escapar(JSON.stringify(d,null,2))+'</textarea></details>';}
        res.writeHead(status,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conexión Google · ITSANET</title><link rel="stylesheet" href="/assets/centro.css"><main><section class="panel"><h1>Conexión con Google</h1><p>'+escapar(texto)+'</p>'+detalle+'<a class="boton principal" href="/centro#conexiones">Volver al Centro de Mando</a></section></main></html>');
      }
      if(req.headers.origin&&req.headers.origin!==origin)throw new ErrorAuth('ORIGEN_INVALIDO','Origen no permitido.',403);
      if(req.method==='POST'&&req.headers.origin!==origin)throw new ErrorAuth('ORIGEN_INVALIDO','Origen no permitido.',403);
      if(await servirEstatico(req,res,url,{centroHabilitado}))return;
      if(req.method==='GET'&&url.pathname==='/salud')return json(res,200,{ok:true,servicio:'centro-mando-ims-candidata',...(centroHabilitado?{centroMando:true}:{}),...(revision?{revision}:{})});
      if(req.method==='GET'&&url.pathname==='/api/sesion/google/configuracion'&&ingresoGoogle)return json(res,200,{disponible:await ingresoGoogle.disponible()});
      if(req.method==='POST'&&(url.pathname==='/api/sesion'||url.pathname==='/api/sesion/google/iniciar'&&ingresoGoogle)){
        const ahora=Math.floor(Date.now()/60000);
        if(ahora!==minuto){minuto=ahora;intentosMinuto=0;}
        if(++intentosMinuto>120)throw new ErrorAuth('INTENTOS_AGOTADOS','Intenta de nuevo en un minuto.',429);
        if(loginsEnCurso>=4)throw new ErrorAuth('OCUPADO','Intenta de nuevo en unos segundos.',503);
        loginsEnCurso++;
        try{
          const body=await leerJson(req);
          if(url.pathname==='/api/sesion/google/iniciar'){
            if(Object.keys(body).some(k=>k!=='destino'))throw new ErrorAuth('SOLICITUD_INVALIDA','Campos no permitidos.',400);
            const r=await ingresoGoogle.iniciar(body.destino);res.setHeader('Set-Cookie',cookieGoogle(r.navegador));return json(res,200,{url:r.url});
          }
          if(Object.keys(body).some(k=>!['correo','contrasena'].includes(k)))throw new ErrorAuth('SOLICITUD_INVALIDA','Campos no permitidos.',400);
          const sesion=await iniciarSesion(pool,body);
          res.setHeader('Set-Cookie',cookie(sesion.token));
          return json(res,200,{usuario:sesion.usuario,csrf:sesion.csrf,soloLectura,operacionNativa,erpDisponible:!!gestorERP,erpCreacionDisponible:erpCreacion,centroDisponible:centroHabilitado});
        }finally{loginsEnCurso--;}
      }
      if(!url.pathname.startsWith('/api/'))return json(res,404,{error:'RUTA_NO_DISPONIBLE'});
      const principal=await autenticar(pool,tokenDeCookie(req.headers.cookie),{centroHabilitado});principal.centroHabilitado=centroHabilitado;
      if(req.method==='GET'&&url.pathname==='/api/sesion')return json(res,200,{usuario:principal.usuario,csrf:principal.csrf,soloLectura,operacionNativa,erpDisponible:!!gestorERP,erpCreacionDisponible:erpCreacion,centroDisponible:centroHabilitado});
      if(centroHabilitado&&!url.pathname.startsWith('/api/centro/')&&url.pathname!=='/api/sesion/cerrar'){
        const perfil=await consultarCentro(pool,principal,'perfil');
        if(perfil.perfil.cambiar_clave)throw new ErrorAuth('CAMBIAR_CLAVE','Actualiza tu contraseña en Mi perfil para continuar.',403);
        if(lector(perfil.perfil.rol))throw new ErrorAuth('SIN_PERMISO','Usa la consulta por cliente en el Centro de Mando.',403);
        principal.sedes=perfil.perfil.sedes;principal.consulta=perfil.perfil.permisos.soloConsulta;
        if(req.method==='POST'&&!permiteEscritura(perfil.perfil.rol,url.pathname))throw new ErrorAuth('SIN_PERMISO','Tu perfil no permite esta operación.',403);
        const modulo=moduloRuta(url.pathname,req.method);if(modulo&&perfil.perfil.modulos?.[modulo]===false)throw new ErrorAuth('SIN_PERMISO','Administración deshabilitó este módulo para tu cuenta.',403);
      }
      if(req.method==='POST'){
        if(!tokensIguales(req.headers['x-ims-csrf'],principal.csrf))throw new ErrorAuth('CSRF_INVALIDO','Vuelve a consultar la sesión.',403);
        if(url.pathname==='/api/sesion/cerrar'){
          await cerrarSesion(pool,principal);if(centroHabilitado)try{await pool.execute('DELETE FROM ims_cm_presencia WHERE actor_id=?',[principal.actorId]);}catch{}res.setHeader('Set-Cookie',cookie('',true));return json(res,200,{ok:true});
        }
        if(url.pathname==='/api/conteos/grupo'){
          if(soloLectura||!operacionNativa)throw new ErrorAuth('SOLO_LECTURA','Captura nativa no habilitada.',403);
          return json(res,200,await guardarConteoGrupo({pool,principal,solicitud:await leerJson(req)}));
        }
        if(url.pathname==='/api/conteos'){
          if(soloLectura)throw new ErrorAuth('SOLO_LECTURA','Este piloto permite únicamente consultar inventarios.',403);
          return json(res,200,await guardarConteo({pool,principal,solicitud:await leerJson(req),soloNativos:operacionNativa}));
        }
      }
      if(url.pathname.startsWith('/api/centro/')){
        if(!centroHabilitado)throw new ErrorAuth('NO_CONFIGURADO','El Centro de Mando aún no está preparado.',503);
        const ruta=url.pathname.slice('/api/centro/'.length);
        const perfil=await consultarCentro(pool,principal,'perfil');
        if(perfil.perfil.rol==='ADMIN'&&!ambasSedes(perfil.perfil.sedes)&&recursoGlobal(ruta))
          throw new ErrorAuth('SIN_PERMISO','Administración global reservada a ambas sedes.',403);
        if(lector(perfil.perfil.rol)&&!rutaLectura(req.method,ruta))throw new ErrorAuth('SIN_PERMISO','Consulta limitada a clientes asignados.',403);
        if(req.method==='POST'&&!permiteEscritura(perfil.perfil.rol,url.pathname))throw new ErrorAuth('SIN_PERMISO','Tu perfil no permite esta operación.',403);
        if(perfil.perfil.cambiar_clave&&!['perfil','clave','resolver-cuenta'].includes(ruta))throw new ErrorAuth('CAMBIAR_CLAVE','Actualiza tu contraseña en Mi perfil para continuar.',403);
        const modulo=moduloRuta(url.pathname,req.method);if(modulo&&perfil.perfil.modulos?.[modulo]===false)throw new ErrorAuth('SIN_PERMISO','Administración deshabilitó este módulo para tu cuenta.',403);
        if(req.method==='GET'&&ruta==='consulta-clientes'){
         const q=opciones(url,['cliente','inventario','cursor','buscar','entregados','resumenSKU','agenda','excel','vista','columnas','columna','ordenar','direccion','corte','novedades','sede','estado_inventario','posicion']);
         const r=await consultarCentro(pool,principal,ruta,q);
         if(q.excel!=='1')return json(res,200,r);
         if(!r.lineas&&!r.filas&&!r.hojas)throw new ErrorAuth('SIN_PERMISO','Sin acceso al archivo.',403);
         const contenido=await libroLectura(r.hojas??[hojaLectura(r)]);
         res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="'+nombreExcelLectura(r)+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
         return res.end(contenido);
        }
        if(req.method==='POST'&&ruta==='drive/carpetas')return json(res,200,await crearCarpetaDrive(pool,principal,claveCentro,await leerJson(req),{cliente:config=>clienteCarpetasDrive(config,{fetchImpl:fetchGoogle})}));
        if(req.method==='GET'&&ruta==='drive/carpetas')return json(res,200,await consultarCarpetasDrive(pool,principal,claveCentro,opciones(url,['sede','padre','pagina']),{cliente:config=>clienteCarpetasDrive(config,{fetchImpl:fetchGoogle})}));
        if(req.method==='POST'&&ruta==='politica-ui')return json(res,200,await mutarCentro({pool,principal,tipo:'politica-ui',solicitud:await leerJson(req)}));
        if(req.method==='POST'&&ruta==='presencia')return json(res,200,await presenciaInventario(pool,principal,await leerJson(req),{guardar:true}));
        if(req.method==='GET'&&ruta==='recordatorio-destinatarios')return json(res,200,await destinatariosRecordatorio(pool,principal,opciones(url,['evento']).evento));
        if(req.method==='GET'&&ruta==='ranking')return json(res,200,await rankingInventario(pool,principal,opciones(url,['inventario']).inventario));
        if(req.method==='GET'&&ruta==='clientes/reportes-directorio')return json(res,200,await directorioReportes(pool,principal));
        const clienteReporte=/^clientes\/([a-f0-9-]+)\/(reporte|reporte\.csv|reporte\.xlsx|reporte\.pdf)$/.exec(ruta);
        if(req.method==='GET'&&clienteReporte){const q=opciones(url,['anio','sede','estado','codigo','posicion','resultado','mercancia','pagina']),filtro={...q,anio:q.anio||undefined,estado:q.estado||'ENTREGADO'};
         if(clienteReporte[2]!=='reporte'){const formato=clienteReporte[2].split('.')[1],r=formato==='csv'?await descargarReporteCliente(pool,principal,clienteReporte[1],filtro):await exportarCliente(pool,principal,clienteReporte[1],filtro,formato);res.writeHead(200,{'Content-Type':r.tipo||'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+r.nombre+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(r.contenido);}
         const pagina=Number(q.pagina||1);if(!Number.isInteger(pagina)||pagina<1||pagina>2000)throw new ErrorAuth('SOLICITUD_INVALIDA','Página no válida.',400);
         const r=await consultarReporteCliente(pool,principal,clienteReporte[1],filtro),desde=(pagina-1)*100;return json(res,200,{...r,filas:r.filas.slice(desde,desde+100),totalFilas:r.filas.length,pagina,paginas:Math.max(1,Math.ceil(r.filas.length/100)),muestraLimitada:r.filas.length>100});}
        if(req.method==='GET'&&ruta==='ocupacion-inventario')return json(res,200,await consultarOcupacionInventario(pool,principal,opciones(url,['inventario']).inventario));
        if(req.method==='GET'&&ruta==='ocupacion')return json(res,200,await consultarOcupacion(pool,principal,opciones(url,['sede']).sede));
        if(req.method==='POST'&&ruta==='ocupacion/actualizar'){const body=await leerJson(req);if(Object.keys(body).some(k=>k!=='sede')||!['UIO','GYE'].includes(body.sede??'UIO'))throw new ErrorAuth('SOLICITUD_INVALIDA','La consulta SQL es fija y se configura en el servidor.',400);return json(res,200,await actualizarOcupacion(pool,principal,claveCentro,{sede:body.sede??'UIO',leer:leerOcupacion}));}
        if(req.method==='GET'&&ruta==='layout')return json(res,200,await consultarLayout(pool,principal,opciones(url,['sede','almacen'])));
        if(req.method==='GET'&&ruta==='mapa-inventario')return json(res,200,await consultarMapaInventario(pool,principal,opciones(url,['inventario'])));
        if(req.method==='GET'&&ruta==='catalogos')return json(res,200,await consultarCatalogos(pool,principal,opciones(url,['sede','tipo','desde','version'])));
        if(req.method==='POST'&&['catalogos','catalogos/previsualizar'].includes(ruta)){
          if(perfil.perfil.rol!=='ADMIN')throw new ErrorAuth('SIN_PERMISO','La carga de catálogos corresponde al administrador.',403);
          const body=await leerJson(req,24*1024*1024),opciones={cuentasERP:gestorERP?.listar(perfil.perfil.sedes)??[]};
          return json(res,200,await (ruta.endsWith('previsualizar')?previsualizarCatalogo(pool,principal,body,opciones):importarCatalogo(pool,principal,body,opciones)));
        }
        const original=/^catalogos\/([a-f0-9-]+)\/original$/.exec(ruta);
        if(req.method==='GET'&&original){const r=await originalCatalogo(pool,principal,original[1]);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+r.nombre+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(r.contenido);}
        if(req.method==='POST'&&ruta==='evidencias')return json(res,201,await guardarEvidencia(pool,principal,await leerJson(req,4300000)));
        if(req.method==='GET'&&ruta==='evidencias')return json(res,200,await listarEvidencias(pool,principal,opciones(url,['linea']).linea));
        const driveFoto=/^evidencias\/([a-f0-9-]+)\/drive$/.exec(ruta);
        if(req.method==='POST'&&driveFoto){const b=await leerJson(req);if(Object.keys(b).length)throw new ErrorAuth('SOLICITUD_INVALIDA','El destino de la foto se determina en el servidor.',400);return json(res,200,await sincronizarEvidencia(pool,principal,driveFoto[1],claveCentro,fetchGoogle));}
        const evidencia=/^evidencias\/([a-f0-9-]+)$/.exec(ruta);
        if(req.method==='GET'&&evidencia){const r=await leerEvidencia(pool,principal,evidencia[1]);res.writeHead(200,{'Content-Type':r.mime,'Content-Disposition':'inline; filename="evidencia.'+(r.mime==='image/png'?'png':'jpg')+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(r.contenido);}
        if(req.method==='GET'&&ruta==='ean')return json(res,200,await resolverEAN(pool,principal,opciones(url,['inventario','codigo'])));
        if(req.method==='GET'&&ruta==='google/diagnostico')return json(res,200,await consultarDiagnosticoGoogle(pool,principal));
        if(req.method==='GET'&&ruta==='google/configuracion'){const r=await consultarConectores(pool,principal,claveCentro);return json(res,200,{...r,callback:callbackGoogle(origin)});}
        if(req.method==='POST'&&ruta==='google/iniciar'){const b=await leerJson(req);if(Object.keys(b).length)throw new ErrorAuth('SOLICITUD_INVALIDA','La cuenta se elige en Conexiones.',400);return json(res,200,await iniciarGoogleOAuth(pool,principal,claveCentro,origin));}
        if(req.method==='POST'&&ruta==='codigo-origen'){const body=await leerJson(req);if(Object.keys(body).length)throw new ErrorAuth('SOLICITUD_INVALIDA','Los proyectos permitidos ya están registrados.',400);return json(res,200,await resguardarCodigoOrigen(pool,principal,claveCentro,{fetchImpl:fetchGoogle}));}
        if(req.method==='GET'&&ruta==='agenda-diagnostico')return json(res,200,await diagnosticarAgenda(pool,principal,url.searchParams.get('evento'),claveCentro,{fetchImpl:fetchGoogle}));
        if(req.method==='GET'&&ruta==='conexiones')return json(res,200,await consultarConectores(pool,principal,claveCentro));
        if(req.method==='POST'&&ruta==='conexiones')return json(res,200,await guardarConector(pool,principal,await leerJson(req,65536),claveCentro));
        if(req.method==='POST'&&ruta==='avisar-equipo'){
          const {eventoId,operacionId,destinatarios,invitados=[]}=await leerJson(req);
          return json(res,202,await solicitarTrabajo(pool,principal,{tipo:'RECORDATORIO',eventoId,operacionId,destinatarios,invitados}));
        }
        if(req.method==='POST'&&ruta==='trabajos')return json(res,202,await solicitarTrabajo(pool,principal,await leerJson(req)));
        const trabajo=/^trabajos\/([a-f0-9-]+)(\/archivo)?$/.exec(ruta);
        if(req.method==='GET'&&trabajo){
          if(!trabajo[2])return json(res,200,await consultarTrabajo(pool,principal,trabajo[1]));
          const b=await descargarTrabajo(pool,principal,trabajo[1]);res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="inventarios-'+trabajo[1]+'.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(b);
        }
        if(req.method==='GET'&&ruta==='calendario.ics'){
          const r=await consultarCentro(pool,principal,'eventos');const contenido=ics(r.eventos);
          res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'attachment; filename="calendario-itsanet.ics"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(contenido);
        }
        const pdf=/^inventarios\/([a-f0-9-]+)\/(pdf|etiqueta)$/.exec(ruta);
        if(req.method==='GET'&&pdf){const contenido=pdf[2]==='pdf'?await pdfInventarioCompleto(pool,principal,pdf[1]):await pdfEtiqueta(pool,principal,pdf[1],opciones(url,['posicion']).posicion,origin);res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="ims-'+pdf[1]+'-'+pdf[2]+'.pdf"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(contenido);}
        const reporte=/^inventarios\/([a-f0-9-]+)\/(csv|excel)$/.exec(ruta);
        if(req.method==='GET'&&reporte){
          const r=await reporteInventario(pool,principal,reporte[1],reporte[2]);res.writeHead(200,{'Content-Type':r.tipo,'Content-Disposition':'attachment; filename="'+r.nombre+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(r.contenido);
        }
        if(req.method==='POST'&&ruta==='google/sede-archivo')return json(res,200,await definirSedeArchivoGoogle(pool,principal,claveCentro,await leerJson(req)));
        if(req.method==='GET'&&['avisos','trazabilidad-inventario','consolidado-mysql','conteos-google-estado','auditoria-inventarios','documentos-inventario','politica-ui','revision-google','cierre','sincronizacion','contexto','perfil','usuarios','dashboard','eventos','analitica','codigos','auditoria','legado','archivo-legado','inventario','calidad'].includes(ruta)){
          const q=opciones(url,['sede','cliente','buscar','mes','desde','hasta','fuente','inventario','hoja','columna','cursor','corte','estado_inventario','origen','columnas','novedades','ordenar','direccion','historico']);return json(res,200,await consultarCentro(pool,principal,ruta,q));
        }
        if(req.method==='POST'&&ruta==='resolver-cuenta')return json(res,200,await resolverCuenta(pool,principal,await leerJson(req,2048)));
        if(req.method==='POST'&&ruta==='resolver-creacion')return json(res,200,await resolverCreacion(pool,principal,await leerJson(req,4096)));
        if(req.method==='POST'&&ruta==='inventarios'){
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          const solicitud=await leerJson(req,32*1024*1024);
          const resultado=await crearDesdeCentro({pool,principal,claveCentro,solicitud,obtenerVista:gestorERP?(actor,id,filtros)=>gestorERP.paraCrear(actor,id,filtros):undefined});
          if(solicitud.consultaId)gestorERP?.liberar?.(principal.actorId,solicitud.consultaId);
          return json(res,200,resultado);
        }
        if(req.method==='POST'&&ruta==='consolidar')return json(res,200,await consolidarCentro(pool,principal,await leerJson(req)));
        if(req.method==='POST'&&ruta==='codigos/previsualizar')return json(res,200,await previsualizarCodigos(pool,principal,await leerJson(req,4*1024*1024)));
        if(req.method==='POST'&&['solicitud','atender','cambiar-plazo','tomar','observacion-inventario','responsable','evento','accion','vincular','carpeta','archivar','perfil','clave','usuario','usuario-estado','usuario-clave','usuario-rol','codigos'].includes(ruta))return json(res,200,await mutarCentro({pool,principal,claveCentro,tipo:ruta,solicitud:await leerJson(req,ruta==='codigos'?4*1024*1024:undefined)}));
        return json(res,404,{error:'RUTA_NO_DISPONIBLE'});
      }
      if(url.pathname.startsWith('/api/erp/')){
        if(url.pathname.startsWith('/api/erp/administracion')){
          if(!altaERP||soloLectura)throw new ErrorAuth('SIN_PERMISO','Administración ERP no habilitada.',403);
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          if(url.pathname==='/api/erp/administracion'&&req.method==='GET')return json(res,200,await altaERP.contexto(principal));
          if(url.pathname==='/api/erp/administracion/probar'&&req.method==='POST')return json(res,202,await altaERP.probar(principal,await leerJson(req,24000)));
          const alta=/^\/api\/erp\/administracion\/([a-f0-9-]{36})$/.exec(url.pathname);
          if(alta&&req.method==='GET')return json(res,200,await altaERP.consultar(principal,alta[1]));
          if(alta&&req.method==='POST')return json(res,200,await altaERP.guardar(principal,alta[1]));
          return json(res,404,{error:'RUTA_NO_DISPONIBLE'});
        }
        if(altaERP)await altaERP.recargar();

        if(!gestorERP)throw new ErrorAuth('ERP_NO_CONFIGURADO','La consulta ERP todavía no está habilitada.',403);
        if(req.method==='POST'&&url.pathname==='/api/erp/inventarios'){
          if(!erpCreacion)throw new ErrorAuth('ERP_NO_CONFIGURADO','La creación ERP todavía no está habilitada.',403);
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await crearInventarioERP({pool,principal,solicitud:await leerJson(req),obtenerVista:(actor,id)=>gestorERP.paraCrear(actor,id)}));
        }
        const origenERP=/^\/api\/erp\/inventarios\/([a-f0-9-]+)\/origen$/.exec(url.pathname);
        if(req.method==='GET'&&origenERP){
          if(!erpCreacion)throw new ErrorAuth('ERP_NO_CONFIGURADO','La procedencia ERP todavía no está habilitada.',403);
          if([...url.searchParams.keys()].some(k=>k!=='lineas')||url.searchParams.getAll('lineas').length!==1)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await consultarOrigenERP(pool,principal,origenERP[1],url.searchParams.get('lineas').split(',')));
        }
        if(req.method==='GET'&&url.pathname==='/api/erp/conexiones'){
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          const sedes=await sedesAutorizadasERP(pool,principal);
          if(!sedes.length)throw new ErrorAuth('SIN_PERMISO','No tienes autorización para consultar stock ERP.',403);
          return json(res,200,{sedes,conexiones:gestorERP.listar(sedes),soloPrevisualizacion:true});
        }
        if(req.method==='POST'&&url.pathname==='/api/erp/consultas'){
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          const body=await leerJson(req);await autorizarSedeERP(pool,principal,body.sede);
          return json(res,202,gestorERP.iniciar(principal.actorId,body,sede=>autorizarSedeERP(pool,principal,sede)));
        }
        const erp=/^\/api\/erp\/consultas\/([a-f0-9-]+)$/.exec(url.pathname);
        if(req.method==='POST'&&erp&&!url.search){
          const sede=gestorERP.sede(principal.actorId,erp[1]);await autorizarSedeERP(pool,principal,sede);
          const body=await leerJson(req,3*1024*1024);
          return json(res,200,gestorERP.previsualizar(principal.actorId,erp[1],body.filtros));
        }
        if(req.method==='GET'&&erp){
          if(url.search==='?saldos=1'){
            const sede=gestorERP.sede(principal.actorId,erp[1]);await autorizarSedeERP(pool,principal,sede);
            const respuesta=gestorERP.consultar(principal.actorId,erp[1],0,'saldos');
            if(respuesta.estado==='LISTA')gestorERP.liberar?.(principal.actorId,erp[1]);
            return json(res,200,respuesta);
          }
          if(url.search==='?opciones=1'){
            const sede=gestorERP.sede(principal.actorId,erp[1]);await autorizarSedeERP(pool,principal,sede);
            return json(res,200,gestorERP.consultar(principal.actorId,erp[1],0,true));
          }
          if([...url.searchParams.keys()].some(k=>k!=='desde')||url.searchParams.getAll('desde').length>1||!/^\d{1,6}$/.test(url.searchParams.get('desde')||'0'))throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          const sede=gestorERP.sede(principal.actorId,erp[1]);await autorizarSedeERP(pool,principal,sede);
          return json(res,200,gestorERP.consultar(principal.actorId,erp[1],Number(url.searchParams.get('desde')||0)));
        }
        return json(res,404,{error:'RUTA_NO_DISPONIBLE'});
      }
      if(url.pathname.startsWith('/api/operacion')){
        if(!operacionNativa)throw new ErrorAuth('SOLO_LECTURA','La operación nativa todavía no está habilitada.',403);
        if(url.pathname==='/api/operacion/pendientes'&&req.method==='GET'){
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await listarPendientesLegado(pool,principal));
        }
        if(url.pathname==='/api/operacion/iniciar-pendiente'&&req.method==='POST'){
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await iniciarPendienteLegado({pool,principal,solicitud:await leerJson(req)}));
        }
        if(req.method==='GET'&&url.pathname==='/api/operacion'){
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await contextoOperacion(pool,principal));
        }
        const op=/^\/api\/operacion\/(alcance|crear|ampliar|lineas|activar|asignar|estado|depot|campos_fila|modo_series|ajustar|nota|reiniciar|retirar|usuario|serie|hallazgo)$/.exec(url.pathname);
        if(req.method==='POST'&&op){
          if(!tokensIguales(req.headers['x-ims-csrf'],principal.csrf))throw new ErrorAuth('CSRF_INVALIDO','Consulta tu sesión.',403);
          if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await ejecutarOperacion({pool,principal,tipo:op[1],obtenerVista:(actor,id)=>gestorERP?.paraCrear(actor,id),solicitud:await leerOperacion(req,op[1]),legadoCentro:centroHabilitado,claveCentro}));
        }
        if(req.method==='POST'&&url.pathname==='/api/operacion/serie/consultar'){
          const body=await leerJson(req);
          if(Object.keys(body).some(k=>!['inventarioId','clienteId','serie'].includes(k)))throw new ErrorAuth('SOLICITUD_INVALIDA','Campos no permitidos.',400);
          return json(res,200,await previsualizarSerie(pool,principal,body.inventarioId,{clienteId:body.clienteId,serie:body.serie},{legadoCentro:centroHabilitado}));
        }
        const historial=/^\/api\/operacion\/inventarios\/([a-f0-9-]+)\/(series|hallazgos)$/.exec(url.pathname);
        if(req.method==='GET'&&historial){
          if([...url.searchParams.keys()].some(k=>!['clienteId','cursor'].includes(k))||['clienteId','cursor'].some(k=>url.searchParams.getAll(k).length>1))throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await historialCapturas(pool,principal,historial[1],{tipo:historial[2],clienteId:url.searchParams.get('clienteId'),cursor:url.searchParams.get('cursor')||''}));
        }
        const alcance=/^\/api\/operacion\/inventarios\/([a-f0-9-]+)\/alcance$/.exec(url.pathname);
        if(req.method==='GET'&&alcance)return json(res,200,await consultarAlcance(pool,principal,alcance[1]));
        const avance=/^\/api\/operacion\/inventarios\/([a-f0-9-]+)\/avance$/.exec(url.pathname);if(req.method==='GET'&&avance)return json(res,200,await avanceOperacion(pool,principal,avance[1],url.searchParams.get('detalle')==='1'));
        const inv=/^\/api\/operacion\/inventarios\/([a-f0-9-]+)(\/analisis)?$/.exec(url.pathname);
        if(req.method==='GET'&&inv){
          if([...url.searchParams.keys()].some(k=>!(inv[2]?['cursor','q','resultado','ruta']:['cursor','q']).includes(k))||['cursor','q','resultado','ruta'].some(k=>url.searchParams.getAll(k).length>1))throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
          return json(res,200,await consultarOperacion(pool,principal,inv[1],{analisis:!!inv[2],ruta:url.searchParams.get('ruta')||'',cursor:url.searchParams.get('cursor')||'',q:url.searchParams.get('q')||'',resultado:url.searchParams.get('resultado')||''}));
        }
      }
      if(req.method==='GET'&&url.pathname==='/api/resumen'){
        if(url.search)throw new ErrorAuth('SOLICITUD_INVALIDA','Parámetros inválidos.',400);
        return json(res,200,await consultarResumen(pool,principal));
      }
      if(req.method==='GET'&&url.pathname==='/api/inventarios')return json(res,200,await listarInventarios(pool,principal,opciones(url,['buscar','sede','cliente'])));
      const m=/^\/api\/inventarios\/([a-f0-9-]+)\/lineas$/.exec(url.pathname);
      if(req.method==='GET'&&m){
       const listado=await listarLineas(pool,principal,m[1],opciones(url,['buscar','posicion','cliente','sku','captura','resultado','agrupar','planilla','columnas','lectura','lineaConteo','sugerir','revisionSku','rutaConteo','completa']),{operacionNativa});
       if(principal.consulta)for(const l of listado.datos||[])l.puede_contar=false;
       return json(res,200,listado);
      }
      return json(res,404,{error:'RUTA_NO_DISPONIBLE'});
    }catch(e){
      if(e.status===413)res.setHeader('Connection','close');
      if(e.diagnosticoOcupacion){const d=diagnosticoOcupacion(e);return json(res,d.codigo==='OCUPACION_SIN_CONFIGURAR'?409:503,{error:d.codigo,mensaje:d.mensaje+' '+d.accion,diagnostico:d});}
      if(e instanceof ErrorAuth)return json(res,e.status,{error:e.codigo,mensaje:e.message});
      if(e.name==='ErrorConteo'&&Object.hasOwn(STATUS,e.codigo))return json(res,STATUS[e.codigo],{error:e.codigo,mensaje:e.message});
      // No devolver mensajes SQL, contraseñas, cookies, hashes ni causas internas.
      return json(res,503,{error:'SERVICIO_NO_DISPONIBLE',mensaje:'No se pudo completar la solicitud.'});
    }
  });
  servidor.requestTimeout=10000;servidor.headersTimeout=5000;servidor.keepAliveTimeout=5000;
  servidor.maxHeadersCount=50;
  return servidor;
}
