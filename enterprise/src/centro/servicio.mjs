import {pendienteSQL} from './seguimiento.mjs';
import {letraABC} from '../mysql/abc.mjs';
import {misAsignaciones} from './asignaciones.mjs';
import {ambasSedes,administraCuenta} from './dominio.mjs';
import {lector,guardarClientes,asignaciones,consultarClientes} from './consulta-clientes.mjs';
import {guardarPlazo,cambiarPlazo,plazosAbiertos,vencido} from './plazos.mjs';
import {leerConsolidado} from './consolidado-visor.mjs';
import {auditoriaInventarios,kpisClientes,observacionesInventarios} from './auditoria-inventarios.mjs';
import {nombreCliente} from './clientes-identidad.mjs';
import {conciliarAgenda,tareasIndicador} from './agenda-viva.mjs';
import {leerPoliticaUI,modulosEfectivos,validarPoliticaUI} from './politica-ui.mjs';
import {leerEstadoGoogle} from './estado-google.mjs';
import {cuentasOperacion,consultarCierreOperativo} from './cierre-operativo.mjs';
import {planificarCodigos} from './programacion-codigos.mjs';
import {encolarCambioCalendario} from './agenda-automatica.mjs';
import {monitorEnConexion} from './monitor.mjs';
import {archivoLegado} from './legado.mjs';
import {randomUUID} from 'node:crypto';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {identificadorIMS,crearHashPassword,verificarPassword} from '../auth/credenciales.mjs';
import {evidenciaEntrega,exigir,hash,texto,uuid,fecha,evento,transicion,permisos,puedeCrearRol,codigosDesdeFilas,calendario,indicadores,diaEcuador} from './dominio.mjs';
const parse=x=>typeof x==='string'?JSON.parse(x):x;
const date=x=>x instanceof Date?x.toISOString().slice(0,10):x;
export async function perfilCentro(c,p,bloquear=false){
 const [[r]]=await c.execute(`SELECT p.rol,p.rol_wms,p.telefono,p.cambiar_clave,p.version FROM ims_cm_perfil p WHERE p.actor_id=? ${bloquear?'FOR UPDATE':'FOR SHARE'}`,[p.actorId]);
 exigir(r,'SIN_PERMISO','Tu cuenta aún no tiene un perfil del Centro de Mando.');
 if(p.autenticacion==='GOOGLE')r.cambiar_clave=0;
 const [as]=await c.execute('SELECT sede FROM ims_cm_acceso WHERE actor_id=?',[p.actorId]);
 const {politica,version}=await leerPoliticaUI(c),modulos=modulosEfectivos(politica,r.rol,p.actorId),per=permisos(r.rol);for(const [k,m]of Object.entries({consolidar:'reportes',contar:'conteo',solicitar:'notificaciones',carpetas:'crear',planillas:'reportes',crear:'crear',usuarios:'usuarios',analitica:'analitica',exportar:'reportes',recordatorios:'notificaciones'}))per[k]=per[k]&&modulos[m];return {...r,sedes:as.map(x=>x.sede),permisos:per,modulos,politicaVersion:version};
}
const marcador=a=>a.map(()=>'?').join(',');
// Ordenar solo claves antes de leer el LONGTEXT. La última lectura puede
// corresponder a otra sede, así que se continúa hasta encontrar UIO.
async function ultimaAgenda(c){
 let offset=0;
 for(;;){
  const limite=offset===0?1:64;
  const [ids]=await c.execute(`SELECT id FROM ims_cm_trabajo WHERE tipo='GOOGLE_ESTADOS' AND estado='COMPLETO'
    ORDER BY creado_en DESC,id DESC LIMIT ${limite} OFFSET ${offset}`);
  if(!ids.length)return null;
  const [[fila]]=await c.execute(`SELECT resultado,actualizado_en FROM ims_cm_trabajo
    WHERE id IN (${marcador(ids)}) AND JSON_CONTAINS(resultado,JSON_QUOTE('UIO'),'$.sedesConsultadas')
    ORDER BY creado_en DESC,id DESC LIMIT 1`,ids.map(x=>x.id));
  if(fila||ids.length<limite)return fila||null;
  offset+=ids.length;
 }
}
function porEvento(filas){
 const grupos=new Map();
 for(const x of filas){
  if(!grupos.has(x.evento_id))grupos.set(x.evento_id,[]);
  grupos.get(x.evento_id).push(x);
 }
 return grupos;
}
async function cargarEventos(c,pf){
 if(!pf.sedes.length)return [];
 const [es]=await c.execute(`SELECT * FROM ims_cm_evento WHERE sede IN (${marcador(pf.sedes)}) AND eliminado=0 ORDER BY fecha_inicio,id LIMIT 20000`,pf.sedes);
 for(const e of es){e.fecha_inicio=date(e.fecha_inicio);e.fecha_fin=date(e.fecha_fin);e.version=String(e.version);e.eliminado=!!e.eliminado;}
 return es;
}
async function personas(c,pf){
 if(!pf.sedes.length)return [];
 const [ps]=await c.execute(`SELECT DISTINCT u.actor_id,u.correo,u.nombre,p.rol,p.rol_wms,p.cambiar_clave,a.activo,p.telefono FROM ims_auth_usuario u JOIN ims_op_actor a ON a.id=u.actor_id JOIN ims_cm_perfil p ON p.actor_id=u.actor_id JOIN ims_cm_acceso ac ON ac.actor_id=u.actor_id WHERE ac.sede IN (${marcador(pf.sedes)}) ORDER BY u.nombre,u.actor_id LIMIT 1000`,pf.sedes);
 const [as]=await c.execute('SELECT actor_id,sede FROM ims_cm_acceso');return ps.map(x=>({...x,activo:!!x.activo,sedes:as.filter(a=>a.actor_id===x.actor_id).map(a=>a.sede)}));
}
export async function consultarCentro(pool,p,recurso,query={}){
 return transaccionOperativa(pool,p,async c=>{
 let pf=await perfilCentro(c,p);if(['dashboard','eventos','analitica'].includes(recurso)&&query.sede){exigir(pf.sedes.includes(query.sede),'SIN_PERMISO','Sede no autorizada.');pf={...pf,sedes:[query.sede]};}
 if(recurso==='consulta-clientes')return consultarClientes(c,p,pf,query);
 exigir(!lector(pf.rol)||recurso==='perfil','SIN_PERMISO','Usa la consulta de clientes asignados.');
 if(recurso==='avisos'){
  exigir(pf.modulos.notificaciones!==false,'SIN_PERMISO','Notificaciones deshabilitadas.');
  const [trabajos]=await c.execute('SELECT id,tipo,estado,progreso,actualizado_en FROM ims_cm_trabajo WHERE actor_id=? ORDER BY actualizado_en DESC LIMIT 12',[p.actorId]);
  const [solicitudes]=await c.execute(`SELECT a.operacion_id id,a.resultado,u.nombre,a.creado_en,
   EXISTS(SELECT 1 FROM ims_cm_auditoria x WHERE x.tipo='atender' AND JSON_UNQUOTE(JSON_EXTRACT(x.resultado,'$.solicitudId'))=a.operacion_id AND JSON_UNQUOTE(JSON_EXTRACT(x.resultado,'$.autor'))=a.actor_id) atendida
   FROM ims_cm_auditoria a JOIN ims_auth_usuario u ON u.actor_id=a.actor_id
   JOIN ims_cm_acceso ac ON ac.actor_id=? AND ac.sede=JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.sede'))
   WHERE a.tipo='solicitud' AND (a.actor_id=? OR ?=1) ORDER BY atendida,a.creado_en DESC LIMIT 50`,[p.actorId,p.actorId,Number(pf.permisos.crear)]);
  const [tareas]=await c.execute(`SELECT e.id,e.sede,e.titulo,e.estado,e.fecha_inicio FROM ims_cm_evento e JOIN ims_cm_acceso a ON a.actor_id=? AND a.sede=e.sede
   WHERE e.eliminado=0 AND e.estado IN ('Pendiente','En curso','Pausado') AND ${pendienteSQL} AND (e.responsable_id=? OR EXISTS(SELECT 1 FROM ims_cm_equipo q WHERE q.actor_id=? AND q.evento_id=e.id AND q.estado='ACTIVO')) ORDER BY e.fecha_inicio LIMIT 20`,[p.actorId,p.actorId,p.actorId]);
  const [disponibles]=pf.permisos.solicitar&&pf.permisos.contar&&pf.rol_wms!=='AUDITOR'?await c.execute(`SELECT DISTINCT i.id,i.codigo_operativo,i.sede,
    EXISTS(SELECT 1 FROM ims_cm_auditoria t WHERE t.tipo='tomar' AND t.actor_id=a.actor_id AND JSON_UNQUOTE(JSON_EXTRACT(t.resultado,'$.inventarioId'))=i.id) tomado FROM ims_op_inventario i
   JOIN ims_cm_acceso a ON a.actor_id=? AND a.sede=i.sede JOIN ims_nat_inventario n ON n.inventario_id=i.id AND n.borrador=0
   JOIN ims_op_permiso pe ON pe.actor_id=a.actor_id AND pe.inventario_id=i.id AND pe.puede_contar=1
   WHERE i.estado='EN_PROCESO' ORDER BY i.codigo_operativo DESC LIMIT 100`,[p.actorId]):[[]];
  const plazos=(await plazosAbiertos(c,pf.sedes)).filter(x=>['LIDER','ADMIN'].includes(pf.rol)||x.autor===p.actorId||x.responsable_id===p.actorId)
   .map(x=>({clase:x.inventarioId?'INVENTARIO':'EVENTO',...(['ADMIN','LIDER'].includes(pf.rol)&&pf.permisos.crear?{plazo:x.id,id:x.inventarioId||x.eventoId}:{}),titulo:x.titulo,sede:x.sede,limite:x.limite,vencido:vencido(x)}));
  return {asignaciones:pf.rol==='OPERARIO'&&pf.permisos.contar?await misAsignaciones(c,p.actorId):[],plazos,trabajos,tareas,disponibles,solicitudes:solicitudes.map(({resultado,...x})=>({...x,...parse(resultado)}))};
 }
 if(recurso==='auditoria-inventarios')return auditoriaInventarios(c,p,pf);
 if(recurso==='conteos-google-estado'){
  const id=uuid(query.inventario),[[i]]=await c.execute('SELECT i.sede FROM ims_op_inventario i WHERE i.id=? AND EXISTS(SELECT 1 FROM ims_op_permiso p WHERE p.inventario_id=i.id AND p.actor_id=?)',[id,p.actorId]);exigir(i&&pf.sedes.includes(i.sede),'SIN_PERMISO','Inventario no autorizado.');
  const [[a]]=await c.execute("SELECT resultado,creado_en FROM ims_cm_auditoria WHERE tipo='conteos-google' AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.inventarioId'))=? ORDER BY creado_en DESC LIMIT 1",[id]);const r=a?parse(a.resultado):null;let detalle;
  const [[ultima]]=await c.execute("SELECT operacion_id FROM ims_nat_evento WHERE inventario_id=? AND tipo IN ('nota','reiniciar') ORDER BY creado_en DESC,operacion_id DESC LIMIT 1",[id]);
  const pendienteCorreccion=!!ultima&&(r?.ultimaCorreccion!==ultima.operacion_id||!!r.correccionesPendientes);
  if(query.detalle==='1'){const {datosReporteAutorizado}=await import('./reportes.mjs'),d=await datosReporteAutorizado(c,p,id);exigir(!d.ciego,'SIN_PERMISO','El detalle de diferencias requiere acceso autorizado a resultados.');detalle=r?.incidencias||[];}
  return {...(detalle?{detalle}:{}),puedeRevisar:pf.permisos.analitica,confirmadoEn:a?.creado_en instanceof Date?a.creado_en.toISOString():a?.creado_en?String(a.creado_en).replace(' ','T')+'Z':null,incidencias:r?.totalIncidencias??0,pendiente:pendienteCorreccion||!r||!!r.error||!!r.equipo?.pendiente||!!r.publicacionPendiente||r.pendientesEntrada>0||r.pendientesSalida>0||r.auxiliares?.pendientes>0,mensaje:pendienteCorreccion?'Cambios guardados en IMS. Falta verificar la actualización en Sheets.':r?.auxiliares?.pendientes>0?'Hay series físicas o adicionales pendientes de publicar en Sheets; revisa el detalle con el líder.':r?.equipo?.pendiente?'Conteos revisados; Google no confirmó todos los permisos del equipo.':r?.pendientesEntrada>0||r?.pendientesSalida>0?'Sincronización parcial; quedan capturas para el siguiente ciclo.':r?.error?'Sincronización pendiente; se conservan las capturas de IMS.':!r?'Sin confirmación de sincronización con Sheets.':r.totalIncidencias?'Hay diferencias entre IMS y Sheets. Revisa el análisis con el líder.':'Última revisión de Sheets confirmada. Los archivos se revisan por turnos; el plazo depende de la cola y de Google.'};
 }
 if(recurso==='documentos-inventario'){
  const {datosReporteAutorizado}=await import('./reportes.mjs'),d=await datosReporteAutorizado(c,p,uuid(query.inventario)),[clientes]=await c.execute('SELECT cl.nombre FROM ims_op_inventario_cliente ic JOIN ims_op_cliente cl ON cl.id=ic.cliente_id WHERE ic.inventario_id=?',[d.inventario.id]);const [[j]]=await c.execute("SELECT resultado,actualizado_en FROM ims_cm_trabajo WHERE tipo='REPORTES_CLIENTES' AND estado='COMPLETO' ORDER BY actualizado_en DESC LIMIT 1");const rs=j?parse(j.resultado).reportes||[]:[];const [[origen]]=await c.execute('SELECT archivo FROM ims_cm_origen_google WHERE inventario_id=? UNION SELECT origen_drive archivo FROM ims_op_linea WHERE inventario_id=? AND origen_drive IS NOT NULL LIMIT 1',[d.inventario.id,d.inventario.id]);const [[copia]]=await c.execute("SELECT resultado FROM ims_cm_trabajo WHERE tipo='PLANILLA_GOOGLE' AND estado='COMPLETO' AND JSON_UNQUOTE(JSON_EXTRACT(parametros,'$.inventarioId'))=? ORDER BY actualizado_en DESC LIMIT 1",[d.inventario.id]);const url=copia?parse(copia.resultado).url:null;return {origenSheets:d.ciego?null:/^[A-Za-z0-9_-]{20,120}$/.test(origen?.archivo||'')?'https://docs.google.com/spreadsheets/d/'+origen.archivo+'/edit':/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,120}\/edit$/.test(url||'')?url:null,inventarioId:d.inventario.id,codigo:d.inventario.codigo_operativo,estado:d.inventario.estado,lineas:d.filas.length,conteoCiego:d.ciego,clientes:clientes.map(x=>x.nombre),enlacesSheets:d.ciego||d.inventario.sede!=='UIO'?[]:rs.filter(r=>clientes.some(c=>c.nombre===r.cliente)&&/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]{20,120}\/edit#gid=\d+$/.test(r.url)).map(r=>({cliente:r.cliente,url:r.url,filas:r.filas,confirmadoEn:j.actualizado_en})),notaSheets:'Los enlaces corresponden al último consolidado confirmado de inventarios entregados. La consulta no publica ni comparte archivos.'};
 }
 if(recurso==='politica-ui'){exigir(pf.rol==='ADMIN'&&['UIO','GYE'].every(s=>pf.sedes.includes(s)),'SIN_PERMISO','La política global requiere administración de UIO y GYE.');return {...await leerPoliticaUI(c),usuarios:await personas(c,pf)};}
 if(recurso==='sincronizacion'){
  exigir(pf.rol==='ADMIN','SIN_PERMISO','El estado de fuentes corresponde al administrador.');
  const cuentas=await cuentasOperacion(c,pf.sedes);
  const {jobs,incorporacionGoogle}=await leerEstadoGoogle(c,{hoy:diaEcuador(),sedes:pf.sedes});const utc=v=>v instanceof Date?v.toISOString():v?String(v).replace(' ','T')+'Z':null;return {incorporacionGoogle:{...incorporacionGoogle,cuentasOperacion:Object.fromEntries(Object.entries(cuentas).map(([k,v])=>[k,Number(v||0)]))},operaciones:jobs.map(j=>{let d={};try{d=parse(j.resultado);}catch{}return {tipo:j.tipo,estado:j.estado,ultimoIntento:utc(j.actualizado_en),ultimaConfirmacion:utc(j.ultima_confirmacion),incidencias:d.incidencias?.length||0,conflictos:(d.grupos||[]).reduce((n,g)=>n+Number(g.conflictos||0),0),gruposAplicables:(d.grupos||[]).filter(g=>g.aplicable).length,archivosConfirmados:d.archivosConfirmados??null,capturasAgregadas:d.capturasAgregadas??null};}),nota:'Leer no equivale a incorporar. Las capturas nuevas de Sheets requieren revisar y aplicar sus grupos; se conservan las capturas locales.'};
 }
 if(recurso==='trazabilidad-inventario')return leerConsolidado(c,pf,query,{actorId:p.actorId,inventario:query.inventario});
 if(recurso==='consolidado-mysql')return leerConsolidado(c,pf,query);
 if(recurso==='cierre'){
  exigir(pf.rol==='ADMIN','SIN_PERMISO','El informe de cierre corresponde al administrador.');
  return consultarCierreOperativo(c,{sedes:pf.sedes});
 }
 if(recurso==='revision-google'){
  exigir(pf.rol==='ADMIN','SIN_PERMISO','La validación de fuentes corresponde al administrador.');
  const [[j]]=await c.execute("SELECT id,actor_id,resultado,creado_en>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 HOUR) vigente FROM ims_cm_trabajo WHERE tipo='GOOGLE_DELTA' AND estado='COMPLETO' AND actor_id=? ORDER BY creado_en DESC,id DESC LIMIT 1",[p.actorId]);
  if(!j)return {lectura:null};const r=parse(j.resultado);
  if(!Array.isArray(r?.grupos)||!r.grupos.every(g=>pf.sedes.includes(g.sede)))return {lectura:null};
  const [apps]=await c.execute("SELECT resultado FROM ims_cm_auditoria WHERE actor_id=? AND tipo='google-delta-aplicar' AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.planId'))=? LIMIT 1001",[j.actor_id,j.id]);
  exigir(apps.length<=1000,'SOLICITUD_INVALIDA','Prepara una nueva lectura para actualizar esta revisión.');
  const confirmados=apps.flatMap(a=>parse(a.resultado).gruposAplicados||[]).filter(g=>pf.sedes.includes(g.sede));
  const aplicados=[...new Set(confirmados.map(g=>g.grupoId))];
  r.grupos=r.grupos.map(g=>{const confirmado=confirmados.find(x=>x.grupoId===g.grupoId);return confirmado?{...g,inventarioId:confirmado.inventarioId,estadoActual:confirmado.estadoDestino||g.estadoActual}:g;});
  const campos=['planId','creadoEn','grupos','incidencias','lecturaCompleta','gruposConConflictos','totalConflictos','gruposAplicables','archivosIntentados','archivosConfirmados','archivosLeidos','cerradosConservados','lineas','datosOperativosModificados','fuentesGoogleModificadas'];
  return {lectura:Object.fromEntries(campos.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]])),aplicados,soloConsulta:!Number(j.vigente),motivo:!Number(j.vigente)?'LECTURA_ANTERIOR':null};
 }
 if(recurso==='contexto'){
  const [clientes]=await c.execute('SELECT id,nombre FROM ims_op_cliente ORDER BY nombre');
  if(pf.permisos.crear){
   const [asociaciones]=await c.execute(`SELECT DISTINCT ic.cliente_id id,i.sede FROM ims_op_inventario_cliente ic JOIN ims_op_inventario i ON i.id=ic.inventario_id
    UNION SELECT f.cliente_id,c.sede FROM ims_cm_catalogo_fila f JOIN ims_cm_catalogo c ON c.id=f.catalogo_id WHERE f.cliente_id IS NOT NULL
    UNION SELECT cl.id,k.sede FROM ims_cm_codigo k JOIN ims_op_cliente cl ON cl.nombre COLLATE utf8mb4_0900_ai_ci=k.cliente COLLATE utf8mb4_0900_ai_ci`);
   const mapa=new Map(clientes.map(x=>[x.id,x]));
   for(const x of clientes)x.sedes=[];
   for(const a of asociaciones)if(pf.sedes.includes(a.sede)&&mapa.has(a.id))mapa.get(a.id).sedes.push(a.sede);
  }
  const [carpetas]=pf.sedes.length?await c.execute(`SELECT * FROM ims_cm_carpeta WHERE sede IN (${marcador(pf.sedes)}) ORDER BY nombre`,pf.sedes):[[]];
  const [fuentes]=await c.execute('SELECT clave,filas,metadatos,importado_en FROM ims_cm_fuente ORDER BY importado_en,clave');
  return {perfil:pf,clientes,carpetas,personas:pf.rol==='OPERARIO'?[]:await personas(c,pf),fuentes:fuentes.map(x=>({...x,metadatos:parse(x.metadatos)})),hoy:diaEcuador()};
 }
 if(recurso==='inventario'){
  const id=uuid(query.inventario),[[i]]=await c.execute('SELECT DISTINCT i.id,i.sede,i.codigo_operativo,i.estado FROM ims_op_inventario i JOIN ims_op_permiso a ON a.inventario_id=i.id AND a.actor_id=? WHERE i.id=?',[p.actorId,id]);exigir(i&&pf.sedes.includes(i.sede),'SIN_PERMISO','Inventario no autorizado.');return {inventario:i};
 }
 if(recurso==='perfil')return {usuario:p.usuario,perfil:pf};
 if(recurso==='usuarios'){exigir(pf.permisos.usuarios,'SIN_PERMISO','Tu rol no administra usuarios.');const ps=await personas(c,pf);
 if(pf.rol==='ADMIN'){
  for(const u of ps)u.editable=administraCuenta(pf,u.sedes);
  const permisos=await asignaciones(c,ps.filter(u=>u.editable&&lector(u.rol)).map(u=>u.actor_id));
  for(const u of ps)if(u.editable&&lector(u.rol))u.clientesLectura=permisos.get(u.actor_id)||[];
 }
 return {usuarios:ps,roles:['ADMIN','COORDINADOR','LIDER','OPERARIO','AUDITOR'].filter(x=>puedeCrearRol(pf.rol,x))};}
 if(['dashboard','eventos','analitica'].includes(recurso)){
  let es=await cargarEventos(c,pf);
  const [eq]=pf.sedes.length?await c.execute(`SELECT q.*,u.nombre FROM ims_cm_equipo q JOIN ims_cm_evento e ON e.id=q.evento_id JOIN ims_auth_usuario u ON u.actor_id=q.actor_id WHERE e.eliminado=0 AND e.sede IN (${marcador(pf.sedes)})`,pf.sedes):[[]];
  const [vs]=pf.sedes.length?await c.execute(`SELECT v.*,i.codigo_operativo,i.estado,n.borrador,n.version,(SELECT MIN(l.origen_drive) FROM ims_op_linea l WHERE l.inventario_id=i.id) origen_drive FROM ims_cm_vinculo v JOIN ims_cm_evento e ON e.id=v.evento_id JOIN ims_op_inventario i ON i.id=v.inventario_id LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE e.sede IN (${marcador(pf.sedes)})`,pf.sedes):[[]];
  const equipos=porEvento(eq),vinculos=porEvento(vs);
  for(const e of es){e.equipo=equipos.get(e.id)||[];e.inventarios=(vinculos.get(e.id)||[]).map(x=>({...x,version:String(x.version??'0')}));e.cerradoSinConsolidar=e.inventarios.length>0&&e.inventarios.every(i=>i.estado==='CERRADO_SIN_CONSOLIDAR');}
  if(pf.permisos.crear&&recurso!=='analitica'){
   const plazos=new Map((await plazosAbiertos(c,pf.sedes,null,null,true)).filter(x=>x.eventoId).map(x=>[x.eventoId,x.limite]));
   for(const e of es)if(plazos.has(e.id))e.limiteEvento=plazos.get(e.id);
  }
  const lecturaAgenda=await ultimaAgenda(c);
  const agendaGoogle=(parse(lecturaAgenda?.resultado)?.agenda||[]).filter(e=>pf.sedes.includes(e.sede));
  es=conciliarAgenda(es,agendaGoogle);
  if(pf.rol==='OPERARIO')es=es.filter(e=>e.responsable_id===p.actorId||e.equipo?.some(q=>q.actor_id===p.actorId&&q.estado!=='EXCLUIDO'));
  if(recurso==='eventos')return {eventos:query.desde?calendario(es,query.desde,query.hasta):es};
  if(recurso==='analitica'){
   exigir(pf.permisos.analitica,'SIN_PERMISO','Tu rol no consulta la analítica del equipo.');
   const ps=await personas(c,pf),cargas=ps.map(u=>{const propios=es.filter(e=>e.responsable_id===u.actor_id||e.equipo.some(q=>q.actor_id===u.actor_id&&['ACTIVO','FINALIZADO'].includes(q.estado)));return {actorId:u.actor_id,nombre:u.nombre,responsabilidades:propios.filter(e=>e.responsable_id===u.actor_id).length,apoyos:propios.filter(e=>e.equipo.some(q=>q.actor_id===u.actor_id&&q.papel==='APOYO'&&['ACTIVO','FINALIZADO'].includes(q.estado))).length,exclusiones:es.filter(e=>e.equipo.some(q=>q.actor_id===u.actor_id&&q.estado==='EXCLUIDO')).length,asignados:propios.length,entregados:propios.filter(e=>e.estado==='Entregado').length,enCurso:propios.filter(e=>e.estado==='En curso').length,pendientes:propios.filter(e=>['Pendiente','Pausado'].includes(e.estado)).length};});
   return {usuarios:cargas,clientes:await kpisClientes(c,p,pf),alcance:'Inventarios operativos autorizados, separados por estado. El histórico permanece en reportes consolidados.'};
  }
  const [panel]=pf.sedes.length?await c.execute(`SELECT * FROM ims_cm_panel WHERE sede IN (${marcador(pf.sedes)}) ORDER BY origen_fila`,pf.sedes):[[]];for(const r of panel){r.fecha_inicio=date(r.fecha_inicio);r.fecha_fin=date(r.fecha_fin);}
  const [panelGoogle]=pf.sedes.length?await c.execute(`SELECT archivo,datos,actualizado_en FROM ims_cm_panel_google WHERE vigente=1 AND sede IN (${marcador(pf.sedes)})`,pf.sedes):[[]];
  const actualesGoogle=new Map(panelGoogle.map(f=>[f.archivo,parse(f.datos)]));
  for(const f of actualesGoogle.values()){
   const row=panel.find(r=>r.archivo_drive===f.archivo);
   const valores={archivo_drive:f.archivo,cliente:f.cliente,estado:f.estadoOrigen,sede:f.sede,fecha_inicio:f.fechaInicio,fecha_fin:f.fechaFin,responsable:f.responsable,ordenGoogle:f.ordenAsunto,efectividadGoogle:f.efectividades,unidades:f.unidades,referencias:f.referencias,posiciones:f.posiciones};
   if(row)Object.assign(row,valores);else panel.push({id:f.archivo,...valores});
  }
  const [hist]=pf.sedes.length?await c.execute(`SELECT DISTINCT i.id,i.codigo_operativo,l.origen_drive FROM ims_op_inventario i JOIN ims_op_linea l ON l.inventario_id=i.id LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE n.inventario_id IS NULL AND i.sede IN (${marcador(pf.sedes)})`,pf.sedes):[[]];
  for(const row of panel)row.inventarios=hist.filter(h=>h.origen_drive===row.archivo_drive).map(h=>({id:h.id,codigo:h.codigo_operativo,nativo:false}));
  // El panel capturado se conserva. Para archivos operativos, la vista usa el estado actual de MySQL.
  const [nativos]=pf.sedes.length?await c.execute(`SELECT i.id,i.sede,i.codigo_operativo,i.estado,n.fecha_inicio,n.fecha_entrega,n.responsable,COALESCE(MIN(l.origen_drive),MIN(og.archivo)) archivo_drive,SUM(x.depot) unidades,COUNT(DISTINCT l.sku) referencias,COUNT(DISTINCT d.posicion) posiciones FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id ${pf.rol==='ADMIN'?'':'AND n.borrador=0'} LEFT JOIN ims_cm_origen_google og ON og.inventario_id=i.id LEFT JOIN ims_op_linea l ON l.inventario_id=i.id LEFT JOIN ims_nat_linea x ON x.linea_id=l.id LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE i.sede IN (${marcador(pf.sedes)}) GROUP BY i.id`,pf.sedes):[[]];
  const [unicos]=pf.sedes.length?await c.execute(`SELECT COALESCE(NULLIF(l.origen_drive,''),og.archivo,i.id) grupo,COUNT(DISTINCT l.sku) referencias,COUNT(DISTINCT d.posicion) posiciones FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id ${pf.rol==='ADMIN'?'':'AND n.borrador=0'} LEFT JOIN ims_cm_origen_google og ON og.inventario_id=i.id LEFT JOIN ims_op_linea l ON l.inventario_id=i.id LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE i.sede IN (${marcador(pf.sedes)}) GROUP BY grupo`,pf.sedes):[[]];
  const [nombresClientes]=await c.execute('SELECT ic.inventario_id,c.nombre FROM ims_op_inventario_cliente ic JOIN ims_op_cliente c ON c.id=ic.cliente_id ORDER BY c.nombre');
  const grupos=new Map();for(const n of nativos){const key=n.archivo_drive||n.id;if(!grupos.has(key))grupos.set(key,[]);grupos.get(key).push(n);}
  for(const [key,ns] of grupos){const row=panel.find(r=>r.archivo_drive===key),m=ns[0];const total=ns.reduce((a,n)=>{const [v,f='']=String(n.unidades||'0').split('.');return a+BigInt(v+f.padEnd(9,'0'));},0n),unidades=String(total/1000000000n)+'.'+String(total%1000000000n).padStart(9,'0');
   const vista={...(row||{id:m.id,archivo_drive:'',cliente:[...new Set(ns.flatMap(n=>nombresClientes.filter(c=>c.inventario_id===n.id).map(c=>c.nombre)))].join(' · '),sede:m.sede}),inventarios:ns.map(n=>({id:n.id,codigo:n.codigo_operativo,nativo:true,estado:n.estado})),fecha_inicio:row?.fecha_inicio||ns.map(n=>date(n.fecha_inicio)).sort()[0],fecha_fin:ns.every(n=>n.estado==='ENTREGADO')?ns.map(n=>date(n.fecha_entrega)).sort().at(-1):null,estado:ns.every(n=>n.estado==='ENTREGADO')?'Entregado':ns.every(n=>n.estado==='CERRADO_SIN_CONSOLIDAR')?'Cerrado sin consolidar':ns.every(n=>n.estado==='CANCELADO')?'Cancelado':ns.every(n=>n.estado==='EN_VALIDACION')?'Pendiente de validación':'En proceso',responsable:m.responsable||row?.responsable,unidades:actualesGoogle.get(key)?.unidades??unidades,referencias:actualesGoogle.get(key)?.referencias??Number(unicos.find(u=>u.grupo===key)?.referencias??0),posiciones:actualesGoogle.get(key)?.posiciones??Number(unicos.find(u=>u.grupo===key)?.posiciones??0)};
   if(row)Object.assign(row,vista);else panel.push(vista);
  }
  const [ordenes]=pf.sedes.length?await c.execute(`SELECT o.inventario_id,o.asunto,o.remitente,o.enlace,u.nombre titular,u.correo cuenta FROM ims_cm_orden o JOIN ims_auth_usuario u ON u.actor_id=o.cuenta_id
   JOIN ims_op_inventario i ON i.id=o.inventario_id WHERE i.sede IN (${marcador(pf.sedes)})
   AND (? OR o.registrado_por=? OR o.cuenta_id=? OR EXISTS(SELECT 1 FROM ims_op_permiso pe WHERE pe.actor_id=? AND pe.inventario_id=i.id))`,[...pf.sedes,pf.permisos.administrar,p.actorId,p.actorId,p.actorId]):[[]];
  const porId=new Map(ordenes.map(o=>[o.inventario_id,o]));
  const [publicadas]=pf.sedes.length&&pf.permisos.exportar?await c.execute(`SELECT k.inventario_id,k.resultado FROM ims_cm_publicacion k JOIN ims_op_inventario i ON i.id=k.inventario_id WHERE i.estado='ENTREGADO' AND i.sede IN (${marcador(pf.sedes)})`,pf.sedes):[[]];
  const kpis=new Map(publicadas.map(k=>[k.inventario_id,parse(k.resultado)?.kpis]));
  const notasInventario=await observacionesInventarios(c,pf.sedes);
  for(const row of panel){
   row.cliente=nombreCliente(row.cliente);
   const celdas=parse(row.datos)?.celdas||[], celda=n=>celdas.find(c=>c.columna===n);
   row.ordenOriginal=row.ordenGoogle||String(celda(8)?.visible||celda(8)?.valor||'');
   for(const i of row.inventarios||[]){i.orden=porId.get(i.id);i.kpis=kpis.get(i.id);i.observacion=notasInventario.get(i.id)||null;}
   if(pf.permisos.exportar)row.efectividadPanel=[13,14,15].map(n=>{
    if(actualesGoogle.has(row.archivo_drive))return row.efectividadGoogle?.[n-13]||null;
    const c=celda(n),v=String(c?.visible||c?.valor||'').trim();
    if(/^-?[\d.,]+\s*%$/.test(v))return v;
    if(c?.tipo==='n'&&c.valor!==''&&c.valor!=null&&String(c.formato||'').includes('%')&&Number.isFinite(Number(c.valor)))return (Number(c.valor)*100).toLocaleString('es-EC',{maximumFractionDigits:2})+' %';
    return null;
   });
  }
  const [trabajos]=await c.execute('SELECT j.id,j.tipo,j.estado,j.progreso,j.resultado,j.actualizado_en FROM (SELECT id,creado_en FROM ims_cm_trabajo WHERE actor_id=? ORDER BY creado_en DESC,id DESC LIMIT 10) t JOIN ims_cm_trabajo j ON j.id=t.id ORDER BY t.creado_en DESC,t.id DESC',[p.actorId]);
  const [[pub]]=await c.execute('SELECT COUNT(*) AS n FROM ims_cm_publicacion');
  const sedesGoogle=new Set([...actualesGoogle.values()].map(f=>f.sede));
  const panelMetricas=[...panel.filter(r=>!sedesGoogle.has(r.sede)),...[...actualesGoogle.values()].map(f=>({cliente:f.cliente,sede:f.sede,estado:f.estadoOrigen,fecha_inicio:f.fechaInicio,fecha_fin:f.fechaFin,unidades:f.unidades,referencias:f.referencias,posiciones:f.posiciones}))];
  return {monitor:await monitorEnConexion(c,p,pf),indicadores:indicadores(es.filter(e=>!e.cerradoSinConsolidar),panelMetricas),eventos:es,actualizadoEn:new Date().toISOString(),publicados:Number(pub.n),detalleIndicadores:Object.fromEntries(['vencidos','hoy','proximos'].map(k=>[k,tareasIndicador(es,k,diaEcuador()).map(e=>e.id)])),ultimaLecturaAgenda:lecturaAgenda?.actualizado_en||null,trabajos:trabajos.map(x=>{
   const resultado=parse(x.resultado);
   // El panel ya incluye los eventos conciliados. Evitar diez copias de la agenda.
   if(x.tipo==='GOOGLE_ESTADOS'&&resultado&&typeof resultado==='object')delete resultado.agenda;
   return {...x,resultado};
  }),panel:panel.filter(x=>pf.rol!=='OPERARIO'||x.inventarios?.some(i=>es.some(e=>e.inventarios?.some(y=>y.inventario_id===i.id)))).map(({datos,...r})=>r),kpiOrigen:panelGoogle.length?'PANEL_GOOGLE_ACTUAL':'PANEL_DEL_CORTE_ELEGIDO',ultimaLecturaPanel:panelGoogle.map(f=>f.actualizado_en).sort().at(-1)||null};
 }
 if(recurso==='calidad'){
  exigir(pf.rol==='ADMIN','SIN_PERMISO','La revisión de datos corresponde al administrador.');
  const sedes=pf.sedes.length?pf.sedes:['SIN_SEDE'];const [[inventarios]]=await c.execute(`SELECT COUNT(DISTINCT i.id) total,COUNT(DISTINCT CASE WHEN n.inventario_id IS NULL THEN i.id END) historicos,COUNT(DISTINCT n.inventario_id) nativos FROM ims_op_inventario i LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.sede IN (${marcador(sedes)})`,sedes);
  const [[lineas]]=await c.execute('SELECT COUNT(*) total,SUM(l.conteo_1 IS NOT NULL) c1,SUM(l.conteo_2 IS NOT NULL) c2,SUM(l.conteo_final IS NOT NULL) c3,SUM((l.conteo_1 IS NULL AND (l.conteo_2 IS NOT NULL OR l.conteo_final IS NOT NULL)) OR (l.conteo_2 IS NULL AND l.conteo_final IS NOT NULL)) etapasHeredadasParaRevisar FROM ims_op_linea l JOIN ims_op_inventario i ON i.id=l.inventario_id WHERE i.sede IN ('+marcador(sedes)+')',sedes);
  const [sinVinculo]=await c.execute('SELECT i.id,i.sede,i.codigo_operativo FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.sede IN ('+marcador(sedes)+') AND NOT EXISTS(SELECT 1 FROM ims_cm_vinculo v WHERE v.inventario_id=i.id) ORDER BY i.sede,i.codigo_operativo',sedes);
  const [clientes]=await c.execute(`SELECT cl.id,cl.nombre,i.sede,COUNT(DISTINCT i.id) inventarios,COUNT(DISTINCT CASE WHEN i.estado='ENTREGADO' THEN i.id END) entregados,COUNT(l.id) lineas,SUM(l.conteo_1 IS NOT NULL) c1,COUNT(DISTINCT pub.inventario_id) kpiPublicados FROM ims_op_inventario i JOIN ims_op_inventario_cliente ic ON ic.inventario_id=i.id JOIN ims_op_cliente cl ON cl.id=ic.cliente_id LEFT JOIN ims_op_linea l ON l.inventario_id=i.id AND l.cliente_id=ic.cliente_id LEFT JOIN ims_cm_publicacion pub ON pub.inventario_id=i.id WHERE i.sede IN (${marcador(sedes)}) GROUP BY cl.id,cl.nombre,i.sede ORDER BY i.sede,cl.nombre`,sedes);const [[ultimoReporte]]=await c.execute("SELECT resultado,actualizado_en FROM ims_cm_trabajo WHERE tipo='REPORTES_CLIENTES' AND estado='COMPLETO' ORDER BY actualizado_en DESC LIMIT 1");const reportes=ultimoReporte?parse(ultimoReporte.resultado).reportes||[]:[];for(const cl of clientes){const r=cl.sede==='UIO'?reportes.find(r=>r.hoja!=='IMS_EN_PROCESO'&&r.cliente===cl.nombre):null;cl.sheetsConfirmado=!!r;cl.sheetsFilas=r?.filas??null;cl.sheetsFecha=r?ultimoReporte.actualizado_en:null;}const [fuentes]=await c.execute('SELECT clave,filas,metadatos FROM ims_cm_fuente ORDER BY clave');return {inventarios,lineas,clientes,sinVinculo,fuentes:pf.sedes.includes('UIO')&&pf.sedes.includes('GYE')?fuentes.map(x=>({...x,metadatos:parse(x.metadatos)})):[],datosModificados:false,nota:'Las etapas heredadas se conservan como fueron capturadas. Un inventario sin vínculo puede ser una creación independiente válida.'};
 }
 if(recurso==='codigos'){
  exigir(pf.sedes.includes(query.sede),'SIN_PERMISO','Sede no autorizada.');
  const q=texto(query.buscar??'',255),cli=texto(query.cliente??'',255),mes=query.mes?Number(query.mes):0;exigir(Number.isInteger(mes)&&mes>=0&&mes<=12);
  const [cs]=await c.execute('SELECT id,cliente,sku,abc,meses FROM ims_cm_codigo WHERE sede=? AND (?=\'\' OR cliente=?) AND (?=\'\' OR LOCATE(?,sku)>0) ORDER BY cliente,sku LIMIT 20001',[query.sede,cli,cli,q,q]);
  exigir(cs.length<=20000,'SOLICITUD_INVALIDA','Hay más de 20.000 códigos; selecciona un cliente o filtra el SKU.');const datos=cs.map(x=>({...x,abc:letraABC(x.abc)||'C',meses:parse(x.meses)}));return {datos:datos.filter(x=>!mes||x.meses.includes(mes)).slice(0,300),totalCoincidencias:datos.filter(x=>!mes||x.meses.includes(mes)).length,totalCodigos:datos.length,totalesPorMes:Array.from({length:12},(_,i)=>datos.filter(x=>x.meses.includes(i+1)).length),limite:300};
 }
 if(recurso==='archivo-legado'){const [[i]]=await c.execute('SELECT sede FROM ims_op_inventario WHERE id=?',[uuid(query.inventario)]);exigir(i&&pf.sedes.includes(i.sede),'SIN_PERMISO','Sede no autorizada.');return archivoLegado(c,p,query.inventario,query.hoja,Number(query.desde||0));}
 if(recurso==='legado'){
  exigir(pf.permisos.administrar,'SIN_PERMISO','La revisión del respaldo corresponde al administrador.');
  const fuente=texto(query.fuente??'',255,true),desde=Number(query.desde||0);exigir(Number.isInteger(desde)&&desde>=0&&desde<=1000000);
  const [[f]]=await c.execute('SELECT metadatos FROM ims_cm_fuente WHERE clave=?',[fuente]);exigir(f,'SOLICITUD_INVALIDA','Fuente no reconocida.');
  const [rows]=await c.execute('SELECT fila,contenido FROM ims_cm_legado WHERE fuente=? AND fila>? ORDER BY fila LIMIT 51',[fuente,desde]);
  return {nombre:parse(f.metadatos).nombre,filas:rows.slice(0,50).map(x=>({fila:x.fila,celdas:parse(x.contenido).celdas.map(c=>({columna:c.columna,valor:c.valor}))})),siguiente:rows.length>50?rows[49].fila:null};
 }
 if(recurso==='auditoria'){
  exigir(pf.permisos.administrar,'SIN_PERMISO','Auditoría administrativa reservada.');
  const [a]=await c.execute('SELECT actor_id,operacion_id,tipo,resultado,creado_en FROM ims_cm_auditoria ORDER BY creado_en DESC LIMIT 100');return {datos:a.map(x=>({...x,resultado:parse(x.resultado)}))};
 }
 exigir(false);
 });
}
async function asignarEquipo(c,id,actor,papel){
 const [[u]]=await c.execute('SELECT a.activo FROM ims_op_actor a JOIN ims_cm_acceso ac ON ac.actor_id=a.id JOIN ims_cm_evento e ON e.sede=ac.sede WHERE a.id=? AND e.id=? FOR SHARE',[uuid(actor),id]);exigir(u?.activo,'SOLICITUD_INVALIDA','El integrante debe tener una cuenta activa.');
 await c.execute(`INSERT INTO ims_cm_equipo(evento_id,actor_id,papel,estado) VALUES (?,?,?,'ACTIVO') ON DUPLICATE KEY UPDATE papel=VALUES(papel),estado='ACTIVO'`,[id,actor,papel]);
}
export async function permisosEquipo(c,id){
 const [es]=await c.execute(`SELECT q.actor_id,q.papel,v.inventario_id,ic.cliente_id FROM ims_cm_equipo q JOIN ims_cm_vinculo v ON v.evento_id=q.evento_id JOIN ims_nat_inventario n ON n.inventario_id=v.inventario_id JOIN ims_op_inventario_cliente ic ON ic.inventario_id=v.inventario_id
 JOIN ims_op_inventario i ON i.id=v.inventario_id
 JOIN ims_cm_acceso ac ON ac.actor_id=q.actor_id AND ac.sede=i.sede
 WHERE q.evento_id=? AND q.estado='ACTIVO' FOR SHARE`,[id]);
 for(const q of es){
  const [[pf]]=await c.execute('SELECT rol,rol_wms FROM ims_cm_perfil WHERE actor_id=?',[q.actor_id]);if(lector(pf?.rol))continue;const rol=!pf||pf.rol_wms==='AUDITOR'?'AUDITOR':q.papel==='RESPONSABLE'&&pf.rol!=='OPERARIO'?'SUPERVISOR':'OPERADOR';
  // Nunca revoca ni reduce una autorización existente al vincular un evento.
  await c.execute('INSERT INTO ims_op_permiso(actor_id,inventario_id,cliente_id,puede_contar) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE puede_contar=GREATEST(puede_contar,VALUES(puede_contar))',[q.actor_id,q.inventario_id,q.cliente_id,rol==='AUDITOR'?0:1]);
  await c.execute("INSERT INTO ims_nat_perfil(actor_id,inventario_id,cliente_id,rol) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE rol=CASE WHEN rol='SUPERVISOR' OR VALUES(rol)='SUPERVISOR' THEN 'SUPERVISOR' WHEN rol='OPERADOR' OR VALUES(rol)='OPERADOR' THEN 'OPERADOR' ELSE VALUES(rol) END",[q.actor_id,q.inventario_id,q.cliente_id,rol]);
 }
}
export async function mutarCentro({pool,principal:p,tipo,solicitud:s,conexion,claveCentro}){
 exigir(s&&typeof s==='object'&&!Array.isArray(s));uuid(s.operacionId);
 // No se guarda contraseña ni su resumen criptográfico en la bitácora.
 const digest=hash({tipo,...s,contrasena:undefined,actual:undefined});
 const ejecutar=conexion?(_pool,_p,fn)=>fn(conexion):transaccionOperativa;
 return ejecutar(pool,p,async c=>{
  const pf=await perfilCentro(c,p,true);
  const [[prev]]=await c.execute('SELECT hash,resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=? FOR SHARE',[p.actorId,s.operacionId]);
  if(prev){exigir(prev.hash===digest,'OPERACION_REUTILIZADA','Esta operación ya se usó para otros datos.');const r=parse(prev.resultado);
   if(['usuario','clave','usuario-clave'].includes(tipo)&&s.contrasena){const [[u]]=await c.execute('SELECT password_hash FROM ims_auth_usuario WHERE actor_id=?',[tipo==='clave'?p.actorId:r.actorId]);exigir(u&&await verificarPassword(s.contrasena,u.password_hash),'OPERACION_REUTILIZADA','La operación fue confirmada con otra contraseña.');}
   return {...r,repetida:true};
  }
  let resultado={},antes=null,despues=null;
  exigir(!pf.permisos.soloConsulta||['perfil','clave'].includes(tipo),'SIN_PERMISO','Perfil de consulta.');
  exigir(pf.rol!=='OPERARIO'||['perfil','clave','accion','solicitud','tomar'].includes(tipo),'SIN_PERMISO','Operación reservada al líder.');
  if(['usuario-rol','usuario-clave','usuario-estado'].includes(tipo)&&!ambasSedes(pf.sedes)){
   exigir(pf.rol==='ADMIN','SIN_PERMISO','Se requiere administración.');
   uuid(s.actorId);
   await c.execute('SELECT actor_id FROM ims_cm_perfil WHERE actor_id=? FOR UPDATE',[s.actorId]);
   const [accesos]=await c.execute('SELECT sede FROM ims_cm_acceso WHERE actor_id=? FOR UPDATE',[s.actorId]);
   exigir(administraCuenta(pf,accesos.map(a=>a.sede)),'SIN_PERMISO','La cuenta requiere administración de todas sus sedes.');
  }
  if(tipo==='solicitud'){
   exigir(pf.permisos.solicitar&&pf.sedes.includes(s.sede),'SIN_PERMISO','Solicitud fuera de tu sede.');
   exigir(['INVENTARIO','EVENTO'].includes(s.clase));
   resultado={sede:s.sede,clase:s.clase,detalle:texto(s.detalle,400,true),autor:p.actorId};
  }else if(tipo==='cambiar-plazo'){
   ({resultado,antes,despues}=await cambiarPlazo(c,pf,s));
  }else if(tipo==='atender'){
   exigir(pf.permisos.crear&&pf.modulos.notificaciones,'SIN_PERMISO','Solo los responsables pueden atender solicitudes.');
   await c.execute("SELECT actor_id FROM ims_cm_perfil WHERE actor_id=? FOR UPDATE",[uuid(s.autor)]);
   const [[a]]=await c.execute("SELECT resultado FROM ims_cm_auditoria WHERE tipo='solicitud' AND actor_id=? AND operacion_id=? FOR SHARE",[uuid(s.autor),uuid(s.solicitudId)]);
   exigir(a&&pf.sedes.includes(parse(a.resultado).sede),'SIN_PERMISO','Solicitud no autorizada.');
   const [[previa]]=await c.execute("SELECT 1 FROM ims_cm_auditoria WHERE tipo='atender' AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.solicitudId'))=? AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.autor'))=? LIMIT 1 FOR SHARE",[s.solicitudId,s.autor]);
   exigir(!previa,'VERSION_DESACTUALIZADA','La solicitud ya fue atendida.');
   resultado={solicitudId:s.solicitudId,autor:s.autor,sede:parse(a.resultado).sede};
  }else if(tipo==='tomar'){
   exigir(pf.rol==='OPERARIO'&&pf.permisos.contar&&pf.rol_wms!=='AUDITOR','SIN_PERMISO','Perfil sin captura.');
   const [filas]=await c.execute(`SELECT i.sede,pe.cliente_id FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id
    JOIN ims_op_permiso pe ON pe.inventario_id=i.id AND pe.actor_id=? AND pe.puede_contar=1
    WHERE i.id=? AND i.estado='EN_PROCESO' AND n.borrador=0 FOR UPDATE`,[p.actorId,uuid(s.inventarioId)]);
   exigir(filas.length&&pf.sedes.includes(filas[0].sede),'SIN_PERMISO','Inventario no autorizado o cerrado.');
   for(const x of filas)await c.execute("INSERT IGNORE INTO ims_nat_perfil(actor_id,inventario_id,cliente_id,rol) VALUES (?,?,?,'OPERADOR')",[p.actorId,s.inventarioId,x.cliente_id]);
   resultado={inventarioId:s.inventarioId,sede:filas[0].sede};
  }else if(tipo==='politica-ui'){
   exigir(pf.rol==='ADMIN'&&['UIO','GYE'].every(s=>pf.sedes.includes(s)),'SIN_PERMISO','La política global requiere administración de UIO y GYE.');const politica=validarPoliticaUI(s.politica),[[old]]=await c.execute('SELECT version,datos FROM ims_cm_politica_ui WHERE id=1 FOR UPDATE');exigir(String(old.version)===String(s.version),'VERSION_DESACTUALIZADA','La política cambió. Vuelve a abrir Administración antes de guardar.');const ids=[...Object.keys(politica.usuarios),...politica.grupos.flatMap(g=>g.miembros)];const disponibles=new Set((await personas(c,pf)).map(u=>u.actor_id));exigir(ids.every(id=>disponibles.has(id)),'SIN_PERMISO','Hay cuentas fuera de las sedes administradas.');antes=parse(old.datos);despues=politica;await c.execute('UPDATE ims_cm_politica_ui SET datos=?,version=version+1,actualizado_por=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=1',[JSON.stringify(politica),p.actorId]);resultado={guardado:true,version:String(BigInt(old.version)+1n)};
  }else if(tipo==='observacion-inventario'){
   exigir(pf.permisos.crear&&['ADMIN','COORDINADOR','LIDER'].includes(pf.rol),'SIN_PERMISO','Solo líderes y administración registran el seguimiento.');
   const id=uuid(s.inventarioId),[[i]]=await c.execute('SELECT sede FROM ims_op_inventario WHERE id=? FOR UPDATE',[id]);exigir(i&&pf.sedes.includes(i.sede),'SIN_PERMISO');
   const [[pe]]=await c.execute('SELECT 1 n FROM ims_op_permiso WHERE inventario_id=? AND actor_id=? LIMIT 1',[id,p.actorId]);exigir(pe,'SIN_PERMISO');
   const notas=await observacionesInventarios(c,[i.sede]),prev=notas.get(id);exigir((s.version||'')===(prev?.version||''),'VERSION_DESACTUALIZADA','Otra persona actualizó la observación. Recarga antes de guardar.');
   const observacion=texto(s.observacion,4000,true),responsable=texto(s.responsable,255,true);exigir(observacion.length>=10,'SOLICITUD_INVALIDA','Explica la diferencia o el seguimiento pendiente.');
   antes=prev||null;despues={inventarioId:id,observacion,responsable};resultado={...despues,version:s.operacionId};
  }else if(tipo==='responsable'){
   exigir(pf.permisos.crear&&['ADMIN','COORDINADOR','LIDER'].includes(pf.rol),'SIN_PERMISO','Solo líderes y administración asignan responsables.');
   const [[e]]=await c.execute('SELECT * FROM ims_cm_evento WHERE id=? AND eliminado=0 FOR UPDATE',[uuid(s.eventoId)]);exigir(e&&pf.sedes.includes(e.sede),'SIN_PERMISO','Tarea fuera de tu sede.');exigir(String(e.version)===String(s.version),'VERSION_DESACTUALIZADA','Actualiza el inventario antes de asignar.');
   const [[u]]=await c.execute('SELECT u.nombre FROM ims_auth_usuario u JOIN ims_op_actor a ON a.id=u.actor_id JOIN ims_cm_acceso ac ON ac.actor_id=u.actor_id WHERE u.actor_id=? AND a.activo=1 AND ac.sede=?',[uuid(s.responsableId),e.sede]);exigir(u,'SIN_PERMISO','El responsable debe estar activo y autorizado para la sede.');
   antes={responsableId:e.responsable_id,responsableNombre:e.responsable_nombre};await c.execute('UPDATE ims_cm_evento SET responsable_id=?,responsable_nombre=?,version=version+1 WHERE id=?',[s.responsableId,u.nombre,e.id]);
   await c.execute("UPDATE ims_cm_equipo SET estado='EXCLUIDO' WHERE evento_id=? AND papel='RESPONSABLE' AND actor_id<>?",[e.id,s.responsableId]);await asignarEquipo(c,e.id,s.responsableId,'RESPONSABLE');await permisosEquipo(c,e.id);despues={responsableId:s.responsableId,responsableNombre:u.nombre};resultado={eventoId:e.id,version:String(BigInt(e.version)+1n),...despues};
  }else if(tipo==='evento'){
   exigir(pf.permisos.crear,'SIN_PERMISO','Tu rol no crea eventos.');const e=evento(s);exigir(pf.sedes.includes(e.sede),'SIN_PERMISO','Sede no autorizada.');
   if(s.eventoId){uuid(s.eventoId);const [[old]]=await c.execute('SELECT * FROM ims_cm_evento WHERE id=? AND eliminado=0 FOR UPDATE',[s.eventoId]);exigir(old&&pf.sedes.includes(old.sede),'SIN_PERMISO','Evento no autorizado.');exigir(['ADMIN','LIDER'].includes(pf.rol)||old.responsable_id===p.actorId||!old.responsable_id&&pf.permisos.crear,'SIN_PERMISO','Solo líderes y administración pueden modificar esta tarea y sus colaboradores.');exigir(String(old.version)===String(s.version),'VERSION_DESACTUALIZADA','El evento cambió. Actualiza antes de guardar.');exigir(old.estado!=='Entregado','INVENTARIO_NO_EDITABLE','La entrega ya está registrada.');
    if(old.sede!==e.sede||old.cliente!==e.cliente){const [[v]]=await c.execute('SELECT COUNT(*) n FROM ims_cm_vinculo WHERE evento_id=?',[s.eventoId]);exigir(Number(v.n)===0,'INVENTARIO_NO_EDITABLE','El evento vinculado conserva su sede y cliente. Crea otro evento para una operación distinta.');}
    if(!Object.hasOwn(s,'fechaFin'))e.fecha_fin=date(old.fecha_fin);
    exigir(!e.fecha_fin||e.fecha_fin>=e.fecha_inicio,'SOLICITUD_INVALIDA','Revisa la fecha de finalización.');
    if(s.limite||Object.hasOwn(s,'fechaFin')&&e.fecha_fin!==date(old.fecha_fin)){
     exigir(!['Cancelado','Cerrado sin consolidar'].includes(old.estado),'INVENTARIO_NO_EDITABLE','La actividad está cerrada.');
    }
    if(s.limite){
     const [[previo]]=await c.execute("SELECT 1 FROM ims_cm_auditoria WHERE tipo='plazo' AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.eventoId'))=? LIMIT 1 FOR SHARE",[s.eventoId]);
     exigir(!previo,'SOLICITUD_INVALIDA','Este evento ya tuvo un plazo. Gestiona los plazos vigentes desde Avisos.');
     const [[v]]=await c.execute("SELECT COUNT(*) total, SUM(i.estado IN ('EN_PROCESO','EN_VALIDACION')) abiertos FROM ims_cm_vinculo v JOIN ims_op_inventario i ON i.id=v.inventario_id WHERE v.evento_id=?",[s.eventoId]);
     exigir(!Number(v.total)||Number(v.abiertos)>0,'INVENTARIO_NO_EDITABLE','Los inventarios vinculados ya están cerrados.');
    }
    antes=old;await c.execute(`UPDATE ims_cm_evento SET ${Object.keys(e).map(k=>'`'+k+'`=?').join(',')},version=version+1 WHERE id=?`,[...Object.values(e),s.eventoId]);resultado={eventoId:s.eventoId,version:String(BigInt(old.version)+1n)};
   }else{const id=randomUUID();await c.execute(`INSERT INTO ims_cm_evento(id,${Object.keys(e).join(',')},origen,creado_por) VALUES (${Array(Object.keys(e).length+3).fill('?').join(',')})`,[id,...Object.values(e),'NATIVO',p.actorId]);resultado={eventoId:id,version:'0'};}
   await c.execute("UPDATE ims_cm_equipo SET estado='EXCLUIDO' WHERE evento_id=? AND papel='RESPONSABLE' AND (? IS NULL OR actor_id<>?)",[resultado.eventoId,e.responsable_id,e.responsable_id]);
   if(e.responsable_id)await asignarEquipo(c,resultado.eventoId,e.responsable_id,'RESPONSABLE');
   if(s.apoyos!==undefined){exigir(Array.isArray(s.apoyos)&&s.apoyos.length<=30);await c.execute("UPDATE ims_cm_equipo SET estado='EXCLUIDO' WHERE evento_id=? AND papel='APOYO' AND estado='ACTIVO'",[resultado.eventoId]);for(const actor of new Set(s.apoyos))if(actor!==e.responsable_id)await asignarEquipo(c,resultado.eventoId,actor,'APOYO');}
   if(s.limite)await guardarPlazo(c,p,pf,s.limite,e.fecha_inicio,{eventoId:resultado.eventoId});
   await permisosEquipo(c,resultado.eventoId);despues=e;
  }else if(tipo==='accion'){
   const [[e]]=await c.execute('SELECT * FROM ims_cm_evento WHERE id=? AND eliminado=0 FOR UPDATE',[uuid(s.eventoId)]);exigir(e,'SIN_PERMISO','Evento no disponible.');exigir(String(e.version)===String(s.version),'VERSION_DESACTUALIZADA','El evento cambió. Actualiza antes de continuar.');
   const cambios=transicion(e,s.accion,pf,p.actorId);if(cambios.responsable_id&&!e.responsable_id){const [[u]]=await c.execute('SELECT nombre FROM ims_auth_usuario WHERE actor_id=?',[cambios.responsable_id]);cambios.responsable_nombre=u?.nombre||e.responsable_nombre;}antes=e;
   if(pf.rol==='OPERARIO'){
    const [[asignado]]=await c.execute("SELECT 1 FROM ims_cm_equipo WHERE evento_id=? AND actor_id=? AND estado='ACTIVO'",[e.id,p.actorId]);
    exigir(pf.permisos.contar&&pf.rol_wms!=='AUDITOR'&&(asignado||e.responsable_id===p.actorId),'SIN_PERMISO','Solo puedes participar en tareas asignadas.');
   }
   if(s.accion==='apoyar')await asignarEquipo(c,e.id,p.actorId,'APOYO');
   if(s.accion==='preentrega'||(s.accion==='finalizar'&&e.categoria?.trim().toUpperCase()==='SLOTTING')){
    const [[v]]=await c.execute('SELECT 1 vinculado FROM ims_cm_vinculo WHERE evento_id=? LIMIT 1',[e.id]);
    if(s.accion==='preentrega')exigir(!v,'SOLICITUD_INVALIDA','Gestiona la pre-entrega en el inventario vinculado.');
    else if(!v)exigir(['completo','diferencias'].includes(s.calidadSlotting),'SOLICITUD_INVALIDA','Indica el resultado de Slotting antes de entregar.');
   }
   if(s.accion==='finalizar'){
    evidenciaEntrega(s);const fin=fecha(s.fechaFin);exigir(fin>=date(e.fecha_inicio),'SOLICITUD_INVALIDA','La entrega no puede ser anterior al inicio.');cambios.fecha_fin=fin;
    const [[n]]=await c.execute(`SELECT COUNT(*) n FROM ims_cm_vinculo v JOIN ims_nat_inventario n ON n.inventario_id=v.inventario_id JOIN ims_op_inventario i ON i.id=n.inventario_id WHERE v.evento_id=? AND i.estado<>'ENTREGADO'`,[e.id]);
    exigir(Number(n.n)===0,'INVENTARIO_NO_EDITABLE','Entrega primero los inventarios vinculados desde Operación, después de revisar el análisis y las líneas pendientes.');
    await c.execute("UPDATE ims_cm_equipo SET estado='FINALIZADO' WHERE evento_id=? AND estado='ACTIVO'",[e.id]);
   }
   if(s.accion==='eliminar')await c.execute("UPDATE ims_cm_equipo SET estado='EVENTO_ELIMINADO' WHERE evento_id=? AND estado='ACTIVO'",[e.id]);
   if(Object.keys(cambios).length)await c.execute(`UPDATE ims_cm_evento SET ${Object.keys(cambios).map(k=>'`'+k+'`=?').join(',')},version=version+1 WHERE id=?`,[...Object.values(cambios),e.id]);
   else await c.execute('UPDATE ims_cm_evento SET version=version+1 WHERE id=?',[e.id]);
   if(cambios.responsable_id)await asignarEquipo(c,e.id,cambios.responsable_id,'RESPONSABLE');await permisosEquipo(c,e.id);
   despues={...cambios,...(s.accion==='finalizar'?evidenciaEntrega(s):{})};resultado={eventoId:e.id,version:String(BigInt(e.version)+1n),accion:s.accion,...(s.calidadSlotting?{calidadSlotting:s.calidadSlotting}:{}),...(s.accion==='finalizar'?evidenciaEntrega(s):{})};
  }else if(tipo==='vincular'){
   exigir(pf.permisos.crear,'SIN_PERMISO','Tu rol no vincula inventarios.');
   const [[e]]=await c.execute('SELECT * FROM ims_cm_evento WHERE id=? AND eliminado=0 FOR UPDATE',[uuid(s.eventoId)]);
   const [[n]]=await c.execute(`SELECT i.id,i.sede FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=?`,[uuid(s.inventarioId)]);
   exigir(e&&e.estado!=='Entregado'&&n&&e.sede===n.sede&&pf.sedes.includes(n.sede),'SIN_PERMISO','El evento y el inventario deben pertenecer a una sede autorizada.');
   const [[cli]]=await c.execute('SELECT COUNT(*) n FROM ims_op_inventario_cliente ic JOIN ims_op_cliente c ON c.id=ic.cliente_id WHERE ic.inventario_id=? AND c.nombre=?',[n.id,e.cliente]);const [[erp]]=await c.execute("SELECT JSON_UNQUOTE(JSON_EXTRACT(seleccion,'$.modo')) modo FROM ims_erp_inventario WHERE inventario_id=?",[n.id]);exigir(Number(cli.n)>0||erp?.modo==='POSICIONES','SOLICITUD_INVALIDA','El cliente del evento debe pertenecer al inventario, salvo una extracción ERP por posiciones.');
   const [[falta]]=await c.execute('SELECT COUNT(*) n FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=? AND NOT EXISTS(SELECT 1 FROM ims_nat_perfil p WHERE p.inventario_id=ic.inventario_id AND p.cliente_id=ic.cliente_id AND p.actor_id=? AND p.rol=\'SUPERVISOR\')',[n.id,p.actorId]);exigir(Number(falta.n)===0,'SIN_PERMISO','Se requiere supervisión de todos los clientes para vincular.');
   await c.execute('INSERT IGNORE INTO ims_cm_vinculo VALUES (?,?)',[e.id,n.id]);await permisosEquipo(c,e.id);resultado={eventoId:e.id,inventarioId:n.id};
  }else if(tipo==='carpeta'){
   exigir(pf.permisos.crear&&pf.sedes.includes(s.sede),'SIN_PERMISO','Sede no autorizada.');const nombre=texto(s.nombre,255,true);exigir(!/[\\/\u0000-\u001f]/.test(nombre)&&!['.','..'].includes(nombre));
   if(s.padreId){const [[r]]=await c.execute('SELECT sede FROM ims_cm_carpeta WHERE id=?',[uuid(s.padreId)]);exigir(r?.sede===s.sede,'SIN_PERMISO','Carpeta no autorizada.');}
   const id=randomUUID();await c.execute('INSERT INTO ims_cm_carpeta VALUES (?,?,?,?)',[id,s.padreId||null,s.sede,nombre]);resultado={carpetaId:id};
  }else if(tipo==='archivar'){
   exigir(pf.permisos.crear,'SIN_PERMISO','Tu rol no organiza inventarios.');
   const [[n]]=await c.execute(`SELECT i.sede FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id JOIN ims_nat_perfil p ON p.inventario_id=i.id AND p.actor_id=? AND p.rol='SUPERVISOR' WHERE i.id=?`,[p.actorId,uuid(s.inventarioId)]);
   const [[f]]=await c.execute('SELECT sede FROM ims_cm_carpeta WHERE id=?',[uuid(s.carpetaId)]);exigir(n&&f&&n.sede===f.sede&&pf.sedes.includes(n.sede),'SIN_PERMISO','Carpeta no autorizada.');await c.execute('INSERT INTO ims_cm_documento VALUES (?,?) ON DUPLICATE KEY UPDATE carpeta_id=VALUES(carpeta_id)',[s.inventarioId,s.carpetaId]);resultado={inventarioId:s.inventarioId,carpetaId:s.carpetaId};
  }else if(tipo==='perfil'){
   const nombre=texto(s.nombre,255,true),telefono=texto(s.telefono??'',80);await c.execute('UPDATE ims_auth_usuario SET nombre=? WHERE actor_id=?',[nombre,p.actorId]);await c.execute('UPDATE ims_cm_perfil SET telefono=?,version=version+1 WHERE actor_id=?',[telefono,p.actorId]);resultado={guardado:true};
  }else if(tipo==='clave'){
   const [[u]]=await c.execute('SELECT password_hash FROM ims_auth_usuario WHERE actor_id=? FOR UPDATE',[p.actorId]);exigir(await verificarPassword(s.actual,u.password_hash),'SIN_PERMISO','La contraseña actual no coincide.');
   const h=await crearHashPassword(s.contrasena);await c.execute('UPDATE ims_auth_usuario SET password_hash=? WHERE actor_id=?',[h,p.actorId]);await c.execute('UPDATE ims_cm_perfil SET cambiar_clave=0 WHERE actor_id=?',[p.actorId]);
   // La sesión actual continúa; todas las otras se revocan en la misma transacción.
   await c.execute('UPDATE ims_auth_sesion SET revocada=1 WHERE actor_id=? AND sesion_hash<>?',[p.actorId,p.sesionHash??'']);resultado={guardado:true};
  }else if(tipo==='usuario'){
   exigir(s.cambiarClaveInicial===undefined||typeof s.cambiarClaveInicial==='boolean','SOLICITUD_INVALIDA','Indica si la clave inicial debe cambiarse.');
   exigir(pf.permisos.usuarios&&puedeCrearRol(pf.rol,s.rol),'SIN_PERMISO','Solo puedes crear perfiles de menor nivel que el tuyo.');
   const correo=identificadorIMS(s.correo,s.rol),nombre=texto(s.nombre,255,true);exigir(Array.isArray(s.sedes)&&s.sedes.length&&s.sedes.length<=2&&new Set(s.sedes).size===s.sedes.length&&s.sedes.every(x=>pf.sedes.includes(x)),'SIN_PERMISO','Sedes no autorizadas.');
   const [[old]]=await c.execute('SELECT actor_id FROM ims_auth_usuario WHERE correo=? FOR SHARE',[correo]);exigir(!old,'SOLICITUD_INVALIDA','El usuario o correo ya existe. No se reemplazan cuentas ni claves.');const clave=await crearHashPassword(s.contrasena),id=randomUUID();
   await c.execute('INSERT INTO ims_op_actor(id,activo) VALUES (?,1)',[id]);await c.execute('INSERT INTO ims_auth_usuario(actor_id,correo,nombre,password_hash) VALUES (?,?,?,?)',[id,correo,nombre,clave]);await c.execute('INSERT INTO ims_cm_perfil(actor_id,rol,rol_wms,telefono,cambiar_clave) VALUES (?,?,?,?,?)',[id,s.rol,['ADMIN','LIDER'].includes(s.rol)?'ADMIN':s.rol==='OPERARIO'?'OPERADOR':'AUDITOR',texto(s.telefono??'',80),!correo.includes('@')||s.cambiarClaveInicial===true?1:0]);
   for(const sede of s.sedes){await c.execute('INSERT INTO ims_cm_acceso VALUES (?,?)',[id,sede]);if(['ADMIN','LIDER'].includes(s.rol))await c.execute('INSERT INTO ims_nat_ambito VALUES (?,?,?)',[id,sede,s.rol==='ADMIN'?'ADMIN':'SUPERVISOR']);}
   if(lector(s.rol))await guardarClientes(c,p,pf,s,id);
   resultado={actorId:id,correo};
  }else if(tipo==='usuario-clave'){
   exigir(pf.rol==='ADMIN'&&s.actorId!==p.actorId,'SIN_PERMISO','Usa Mi perfil para cambiar tu propia contraseña.');uuid(s.actorId);
   const h=await crearHashPassword(s.contrasena);const [[u]]=await c.execute('SELECT actor_id FROM ims_cm_perfil WHERE actor_id=? FOR UPDATE',[s.actorId]);exigir(u,'SOLICITUD_INVALIDA','Cuenta no reconocida.');
   await c.execute('UPDATE ims_auth_usuario SET password_hash=? WHERE actor_id=?',[h,s.actorId]);await c.execute('UPDATE ims_cm_perfil SET cambiar_clave=1 WHERE actor_id=?',[s.actorId]);await c.execute('UPDATE ims_auth_sesion SET revocada=1 WHERE actor_id=?',[s.actorId]);resultado={actorId:s.actorId,guardado:true};
  }else if(tipo==='usuario-rol'){
   exigir(pf.rol==='ADMIN'&&s.actorId!==p.actorId&&['ADMIN','COORDINADOR','LIDER','OPERARIO','AUDITOR'].includes(s.rol),'SIN_PERMISO','Solo el administrador modifica otros perfiles.');uuid(s.actorId);
   exigir(Array.isArray(s.sedes)&&s.sedes.length>0&&s.sedes.length<=2&&new Set(s.sedes).size===s.sedes.length&&s.sedes.every(x=>pf.sedes.includes(x)),'SIN_PERMISO','Sedes no autorizadas.');
   const [[u]]=await c.execute('SELECT u.correo,pf.rol,pf.rol_wms FROM ims_cm_perfil pf JOIN ims_auth_usuario u ON u.actor_id=pf.actor_id WHERE pf.actor_id=? FOR UPDATE',[s.actorId]);exigir(u,'SOLICITUD_INVALIDA','Cuenta no reconocida.');
   const [previas]=await c.execute('SELECT sede FROM ims_cm_acceso WHERE actor_id=? FOR SHARE',[s.actorId]);
   antes={actorId:s.actorId,rol:u.rol,rolWms:u.rol_wms,sedes:previas.map(x=>x.sede)};
   if(s.sedesAnteriores!==undefined)exigir(Array.isArray(s.sedesAnteriores)&&JSON.stringify([...s.sedesAnteriores].sort())===JSON.stringify([...antes.sedes].sort()),'VERSION_DESACTUALIZADA','Las sedes cambiaron. Actualiza Usuarios antes de editar.');
   if(lector(u.rol)||lector(s.rol))await guardarClientes(c,p,pf,s,s.actorId);
   exigir(s.rol==='OPERARIO'||u.correo.includes('@'),'SOLICITUD_INVALIDA','Los perfiles distintos de operario requieren correo.');
   exigir(['ADMIN','OPERADOR','AUDITOR'].includes(s.rolWms),'SOLICITUD_INVALIDA','Selecciona un rol WMS válido.');await c.execute('UPDATE ims_cm_perfil SET rol=?,rol_wms=?,version=version+1 WHERE actor_id=?',[s.rol,['COORDINADOR','AUDITOR'].includes(s.rol)?'AUDITOR':s.rol==='OPERARIO'&&s.rolWms==='ADMIN'?'OPERADOR':s.rolWms,s.actorId]);await c.execute('DELETE FROM ims_cm_acceso WHERE actor_id=?',[s.actorId]);await c.execute('DELETE FROM ims_nat_ambito WHERE actor_id=?',[s.actorId]);
   for(const sede of s.sedes){await c.execute('INSERT INTO ims_cm_acceso VALUES (?,?)',[s.actorId,sede]);if(['ADMIN','LIDER'].includes(s.rol))await c.execute('INSERT INTO ims_nat_ambito VALUES (?,?,?)',[s.actorId,sede,s.rol==='ADMIN'?'ADMIN':'SUPERVISOR']);}
   await c.execute('DELETE p FROM ims_nat_perfil p JOIN ims_op_inventario i ON i.id=p.inventario_id WHERE p.actor_id=? AND i.sede NOT IN ('+s.sedes.map(()=>'?').join(',')+')',[s.actorId,...s.sedes]);
   await c.execute('DELETE p FROM ims_op_permiso p JOIN ims_op_inventario i ON i.id=p.inventario_id JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE p.actor_id=? AND i.sede NOT IN ('+s.sedes.map(()=>'?').join(',')+')',[s.actorId,...s.sedes]);
   const rolWms=['COORDINADOR','AUDITOR'].includes(s.rol)?'AUDITOR':s.rol==='OPERARIO'&&s.rolWms==='ADMIN'?'OPERADOR':s.rolWms;const rol=rolWms==='ADMIN'?'SUPERVISOR':rolWms==='OPERADOR'?'OPERADOR':'AUDITOR';await c.execute('UPDATE ims_nat_perfil SET rol=? WHERE actor_id=?',[rol,s.actorId]);await c.execute('UPDATE ims_op_permiso p JOIN ims_nat_inventario n ON n.inventario_id=p.inventario_id SET p.puede_contar=? WHERE p.actor_id=?',[rol==='AUDITOR'?0:1,s.actorId]);
   await c.execute('UPDATE ims_auth_sesion SET revocada=1 WHERE actor_id=?',[s.actorId]);resultado={actorId:s.actorId,rol:s.rol,rolWms,sedes:s.sedes};despues=resultado;
  }else if(tipo==='usuario-estado'){
   exigir(pf.rol==='ADMIN'&&s.actorId!==p.actorId&&typeof s.activo==='boolean','SIN_PERMISO','Solo el administrador modifica otras cuentas.');uuid(s.actorId);
   const [[u]]=await c.execute('SELECT actor_id FROM ims_cm_perfil WHERE actor_id=?',[s.actorId]);exigir(u,'SOLICITUD_INVALIDA','Cuenta no reconocida.');await c.execute('UPDATE ims_op_actor SET activo=? WHERE id=?',[s.activo?1:0,s.actorId]);await c.execute('UPDATE ims_auth_sesion SET revocada=1 WHERE actor_id=?',[s.actorId]);resultado={actorId:s.actorId,activo:s.activo};
  }else if(tipo==='codigos'){
   exigir(pf.rol==='ADMIN'&&pf.sedes.includes(s.sede),'SIN_PERMISO','Carga de códigos reservada al administrador.');const cliente=texto(s.cliente,255,true);
   if(s.alcance){const [actuales]=await c.execute('SELECT id,sku,abc,meses FROM ims_cm_codigo WHERE sede=? AND cliente=? ORDER BY sku FOR UPDATE',[s.sede,cliente]),plan=planificarCodigos({...s,cliente},actuales);exigir(plan.firma===s.firmaEsperada,'VERSION_DESACTUALIZADA','La programación o la tabla cambió. Revisa de nuevo la vista previa antes de aplicar.');for(const f of plan.propuestas)await c.execute(`INSERT INTO ims_cm_codigo(id,sede,cliente,sku,abc,meses,origen) VALUES (?,?,?,?,?,?,'NATIVO') ON DUPLICATE KEY UPDATE abc=VALUES(abc),meses=VALUES(meses),origen='NATIVO'`,[randomUUID(),s.sede,cliente,f.sku,f.abc,JSON.stringify(f.meses)]);resultado={...plan.resumen,cargados:plan.resumen.codigosCargados};antes={totalesPorMes:plan.resumen.antes};despues={totalesPorMes:plan.resumen.despues};}
   else{const filas=codigosDesdeFilas(s.filas,s.mes);
   for(const f of filas){const [[old]]=await c.execute('SELECT meses FROM ims_cm_codigo WHERE sede=? AND cliente=? AND sku=? FOR UPDATE',[s.sede,cliente,f.sku]);const meses=[...new Set([...(old?parse(old.meses):[]).filter(x=>!filas.mesesAfectados.includes(x)),...f.meses])].sort((a,b)=>a-b);await c.execute(`INSERT INTO ims_cm_codigo(id,sede,cliente,sku,abc,meses,origen) VALUES (?,?,?,?,?,?,'NATIVO') ON DUPLICATE KEY UPDATE abc=VALUES(abc),meses=VALUES(meses),origen='NATIVO'`,[randomUUID(),s.sede,cliente,f.sku,f.abc,JSON.stringify(meses)]);}resultado={cargados:filas.length};}
  }else exigir(false);
  if(['evento','accion','vincular','responsable'].includes(tipo)&&resultado.eventoId)await encolarCambioCalendario(c,resultado.eventoId,claveCentro);
  await c.execute('INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,?,?,?,?,?)',[p.actorId,s.operacionId,tipo,digest,JSON.stringify(resultado),JSON.stringify(antes),JSON.stringify(despues)]);
  return {...resultado,repetida:false};
 });
}

export async function accesoWmsNuevo(c,id){
 const [us]=await c.execute('SELECT p.actor_id,p.rol,p.rol_wms,ic.cliente_id FROM ims_cm_perfil p JOIN ims_cm_acceso a ON a.actor_id=p.actor_id JOIN ims_op_inventario i ON i.sede=a.sede JOIN ims_op_inventario_cliente ic ON ic.inventario_id=i.id WHERE i.id=? AND p.rol NOT IN (\'COORDINADOR\',\'AUDITOR\')',[id]);
 for(const u of us){const rol=['COORDINADOR','AUDITOR'].includes(u.rol)?'AUDITOR':u.rol_wms==='ADMIN'&&u.rol!=='OPERARIO'?'SUPERVISOR':u.rol_wms==='OPERADOR'?'OPERADOR':'AUDITOR';await c.execute('INSERT IGNORE INTO ims_op_permiso VALUES (?,?,?,?)',[u.actor_id,id,u.cliente_id,rol==='AUDITOR'?0:1]);await c.execute('INSERT IGNORE INTO ims_nat_perfil VALUES (?,?,?,?)',[u.actor_id,id,u.cliente_id,rol]);}
}

export async function previsualizarCodigos(pool,p,s){return transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.sedes.includes(s.sede),'SIN_PERMISO','La programación corresponde al administrador de la sede.');const cliente=texto(s.cliente,255,true),[actuales]=await c.execute('SELECT id,sku,abc,meses FROM ims_cm_codigo WHERE sede=? AND cliente=? ORDER BY sku',[s.sede,cliente]),plan=planificarCodigos({...s,cliente},actuales);return {firma:plan.firma,resumen:plan.resumen,muestra:plan.propuestas.slice(0,30)};});}

// El bloqueo de perfil coincide con mutarCentro. Si se retira una solicitud,
// el mismo UUID queda reservado y una petición tardía no puede aplicarla.
export async function resolverCuenta(pool,p,s){
 uuid(s.operacionId);
 exigir(['usuario','clave','usuario-clave'].includes(s.tipo)&&['CONSULTAR','RETIRAR'].includes(s.accion));
 return transaccionOperativa(pool,p,async c=>{
  await perfilCentro(c,p,true);
  return estadoSolicitudCuenta(c,p.actorId,s);
 });
}
export async function estadoSolicitudCuenta(c,actor,s){
 const clave=[actor,s.operacionId];
 const [[prev]]=await c.execute('SELECT tipo FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=? FOR SHARE',clave);
 if(prev){
  if(prev.tipo==='retirar-'+s.tipo)return {estado:'RETIRADA'};
  exigir(prev.tipo===s.tipo,'OPERACION_REUTILIZADA','El guardado corresponde a otra operación.');
  return {estado:'CONFIRMADA'};
 }
 if(s.accion==='CONSULTAR')return {estado:'SIN_CONFIRMAR'};
 exigir(s.accion==='RETIRAR');
 const r={estado:'RETIRADA'};
 await c.execute("INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,?,?,?,'null','null')",[...clave,'retirar-'+s.tipo,hash({retirada:s.operacionId}),JSON.stringify(r)]);
 return r;
}
