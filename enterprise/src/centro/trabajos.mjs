import {extenderEventos,programarViernes,enviarViernes,viernes,pendienteSQL} from './seguimiento.mjs';
import {enviarAsignacion} from './asignaciones.mjs';
import {programarPlazos,avisarPlazo} from './plazos.mjs';
import {diagnosticoTrabajador} from './trabajador-diagnostico.mjs';
import {sincronizarConteosGoogle} from './conteos-google.mjs';
import {consolidadoEnProceso} from './consolidado-proceso.mjs';
import {actualizarMetricasPanel} from './plantilla-operativa.mjs';
import {crearPlanillaGoogle} from './planilla-google.mjs';
import {refrescarGoogle} from './refresco-google.mjs';
import {leerPoliticaUI} from './politica-ui.mjs';
import {sincronizarCronogramaGoogle} from './cronograma-google.mjs';
import {actualizarAvanceAgenda} from './avance-agenda.mjs';
import {invitables,puedeAvisar,tareaAbierta,requiereInicio,sinAsignarSQL,contenidoRecordatorio,equipoRecordatorio} from './recordatorios.mjs';
import {eventoCerradoSinConsolidar} from './agenda-automatica.mjs';
import {prepararMigracionCentro,aplicarMigracionCentro} from './migracion-centro.mjs';
import {publicarReportesClientes} from './reportes-google.mjs';
import {prepararDeltaGoogle,aplicarDeltaGoogle} from './google-delta.mjs';
import {cuentaCorreo,enviarCorreoConfigurado} from './google-oauth.mjs';
import {randomUUID} from 'node:crypto';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir,hash,uuid,diaEcuador,sumarDias} from './dominio.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
import {correoCanonico} from '../auth/credenciales.mjs';
import {consolidarCentro,reporteInventario} from './reportes.mjs';
import {zip} from './archivos.mjs';
import {obtenerConector,sincronizarAgendaVerificada} from './conectores.mjs';
const parse=x=>typeof x==='string'?JSON.parse(x):x;
export async function solicitarTrabajo(pool,p,s){
 uuid(s.operacionId);exigir(['AUDITORIA','PUBLICACION','RECORDATORIO','CALENDARIO','CALENDARIO_LOTE','PLANILLA_GOOGLE','CONSOLIDADO_PROCESO','ZIP','REPORTE','CONTEOS_GOOGLE','GOOGLE_DELTA','GOOGLE_ESTADOS','GOOGLE_APLICAR','PANEL_METRICAS','REPORTES_CLIENTES','CENTRO_REVISION','CENTRO_APLICAR'].includes(s.tipo));
 return transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p,true),per=pf.permisos;exigir(s.tipo==='REPORTES_CLIENTES'?(pf.rol==='ADMIN'||pf.rol==='LIDER'&&pf.sedes.includes('UIO')&&per.exportar&&!per.soloConsulta&&s.clientesSeleccionados===undefined):s.tipo==='AUDITORIA'?per.consolidar:['PUBLICACION','CONTEOS_GOOGLE','GOOGLE_DELTA','GOOGLE_ESTADOS','GOOGLE_APLICAR','PANEL_METRICAS','REPORTES_CLIENTES','CENTRO_REVISION','CENTRO_APLICAR'].includes(s.tipo)?pf.rol==='ADMIN':s.tipo==='PLANILLA_GOOGLE'?per.planillas:['ZIP','REPORTE','CONSOLIDADO_PROCESO'].includes(s.tipo)?per.exportar&&!per.soloConsulta:per.recordatorios||s.tipo==='RECORDATORIO'&&pf.rol==='OPERARIO','SIN_PERMISO','Tu rol no tiene este permiso.');
 if(s.tipo==='PLANILLA_GOOGLE'){uuid(s.inventarioId);const {datosReporteAutorizado}=await import('./reportes.mjs');const r=await datosReporteAutorizado(c,p,s.inventarioId,{soloAcceso:true});exigir(!r.ciego,'SIN_PERMISO','El conteo ciego no permite crear planillas con stock.');}
 if(s.tipo==='GOOGLE_ESTADOS')exigir(pf.sedes.some(s=>['UIO','GYE'].includes(s))&&/^20\d\d$/.test(String(s.anio)),'SOLICITUD_INVALIDA','Selecciona un año y una sede autorizada.');
 if(s.tipo==='GOOGLE_DELTA')exigir(pf.sedes.some(s=>['UIO','GYE'].includes(s)),'SIN_PERMISO','Se requiere una sede autorizada.');if(s.tipo==='GOOGLE_DELTA'&&s.archivos!==undefined)exigir(Array.isArray(s.archivos)&&s.archivos.length>0&&s.archivos.length<=200&&new Set(s.archivos).size===s.archivos.length&&s.archivos.every(id=>/^[A-Za-z0-9_-]{20,120}$/.test(id)),'SOLICITUD_INVALIDA','Selección de archivos inválida.');if(s.tipo==='GOOGLE_APLICAR'){uuid(s.planId);exigir(pf.sedes.some(s=>['UIO','GYE'].includes(s))&&Array.isArray(s.grupos)&&s.grupos.length>0&&s.grupos.length<=1000&&s.grupos.every(x=>/^[a-f0-9]{64}$/.test(x)));}
 if(s.tipo==='CENTRO_REVISION')exigir(pf.sedes.includes('UIO')&&/^20\d\d$/.test(String(s.anio)),'SOLICITUD_INVALIDA','Selecciona el año del cronograma UIO.');if(s.tipo==='CENTRO_APLICAR'){uuid(s.planId);exigir(pf.sedes.includes('UIO')&&(s.cronograma===true||s.usuarios===true),'SIN_PERMISO','Selecciona qué datos del maestro UIO incorporar.');}
 const d=hash(s),[[prev]]=await c.execute('SELECT hash,resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=?',[p.actorId,s.operacionId]);if(prev){exigir(prev.hash===d,'OPERACION_REUTILIZADA','La operación corresponde a otra solicitud.');return parse(prev.resultado);}
 if(s.tipo==='PLANILLA_GOOGLE'){
  const [[activo]]=await c.execute("SELECT id,estado FROM ims_cm_trabajo WHERE actor_id=? AND tipo='PLANILLA_GOOGLE' AND estado IN ('PENDIENTE','EJECUTANDO') AND JSON_UNQUOTE(JSON_EXTRACT(parametros,'$.inventarioId'))=? ORDER BY creado_en LIMIT 1",[p.actorId,s.inventarioId]);
  if(activo)return {trabajoId:activo.id,estado:activo.estado};
 }
 if(['RECORDATORIO','CALENDARIO'].includes(s.tipo)){uuid(s.eventoId);const [[e]]=await c.execute('SELECT sede,estado,eliminado,responsable_id FROM ims_cm_evento WHERE id=?',[s.eventoId]);exigir(e&&pf.sedes.includes(e.sede)&&(s.tipo!=='RECORDATORIO'||puedeAvisar(pf,p.actorId,e)&&tareaAbierta(e)),'SIN_PERMISO','Evento no autorizado.');}
 if(s.tipo==='REPORTE'&&s.comunicacion){
  exigir(['INICIO','ENTREGA'].includes(s.comunicacion)&&s.inventarios?.length===1);
  if(s.referencia){const url=URL.canParse(s.referencia)?new URL(s.referencia):null;exigir(url?.protocol==='https:'&&!url.username&&!url.password&&s.referencia.length<=2048,'SOLICITUD_INVALIDA','Usa un enlace HTTPS al correo.');}
 }
 if(s.tipo==='RECORDATORIO'&&s.invitados!==undefined){
  exigir(!s.automatico&&Array.isArray(s.invitados)&&Array.isArray(s.destinatarios)&&s.invitados.length+s.destinatarios.length<=30);
  const ids=new Set((await invitables(c,s.eventoId)).map(u=>u.actor_id));
  exigir(s.invitados.every(id=>ids.has(id)),'SIN_PERMISO','Invitado no autorizado en esta sede.');
 }
 if(['RECORDATORIO','REPORTE'].includes(s.tipo))exigir(Array.isArray(s.destinatarios)&&(s.destinatarios.length>0||s.tipo==='RECORDATORIO'&&s.invitados?.length>0)&&s.destinatarios.length<=30&&s.destinatarios.every(c=>correoCanonico(c)===c),'SOLICITUD_INVALIDA','Revisa los correos destinatarios.');
 if(s.tipo==='RECORDATORIO'){const permitidos=new Set((await equipoRecordatorio(c,s.eventoId)).map(u=>u.correo));exigir(new Set(s.destinatarios).size===s.destinatarios.length&&s.destinatarios.every(c=>permitidos.has(c)),'SIN_PERMISO','Los recordatorios solo se envían al equipo activo autorizado y asignado a la tarea.');}
 if(s.tipo==='CALENDARIO_LOTE'){exigir((!s.sede||pf.sedes.includes(s.sede))&&/^\d{4}-\d{2}-\d{2}$/.test(s.desde||'')&&/^\d{4}-\d{2}-\d{2}$/.test(s.hasta||'')&&s.hasta>=s.desde,'SOLICITUD_INVALIDA','Revisa la sede y las fechas de la agenda.');}
 if(['ZIP','REPORTE'].includes(s.tipo)){exigir(Array.isArray(s.inventarios)&&s.inventarios.length>0&&s.inventarios.length<=50);s.inventarios.forEach(uuid);}
 const id=randomUUID(),resultado={trabajoId:id,estado:'PENDIENTE'};await c.execute('INSERT INTO ims_cm_trabajo(id,actor_id,tipo,parametros,resultado) VALUES (?,?,?,?,\'{}\')',[id,p.actorId,s.tipo,JSON.stringify(s)]);await c.execute('INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,?,?,?,\'null\',\'null\')',[p.actorId,s.operacionId,'trabajo:'+s.tipo,d,JSON.stringify(resultado)]);return resultado;
 });
}
export async function consultarTrabajo(pool,p,id){uuid(id);return transaccionOperativa(pool,p,async c=>{const [[r]]=await c.execute('SELECT id,tipo,estado,progreso,resultado FROM ims_cm_trabajo WHERE id=? AND actor_id=?',[id,p.actorId]);exigir(r,'SIN_PERMISO','Trabajo no autorizado.');if(r.tipo==='PLANILLA_GOOGLE'){exigir((await perfilCentro(c,p)).permisos.planillas,'SIN_PERMISO','Se revocó el permiso de planillas.');const [[j]]=await c.execute('SELECT parametros FROM ims_cm_trabajo WHERE id=?',[id]);const {datosReporteAutorizado}=await import('./reportes.mjs');const d=await datosReporteAutorizado(c,p,parse(j.parametros).inventarioId,{soloAcceso:true});exigir(!d.ciego,'SIN_PERMISO','Se revocó el acceso a la planilla.');}if(['CENTRO_REVISION','CENTRO_APLICAR'].includes(r.tipo)){const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.sedes.includes('UIO'),'SIN_PERMISO','La revisión de cronograma y cuentas requiere administración de UIO.');}if(['CONTEOS_GOOGLE','GOOGLE_DELTA','GOOGLE_ESTADOS','GOOGLE_APLICAR'].includes(r.tipo)){const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.sedes.some(s=>['UIO','GYE'].includes(s)),'SIN_PERMISO','La revisión de Google requiere administración de la sede.');const d=parse(r.resultado),gs=r.tipo==='CONTEOS_GOOGLE'?d.inventarios:r.tipo==='GOOGLE_DELTA'?d.grupos:r.tipo==='GOOGLE_ESTADOS'?d.agenda:d.gruposAplicados;exigir((gs||[]).every(g=>pf.sedes.includes(g.sede)),'SIN_PERMISO','Se revocó una sede del resultado.');}return {...r,resultado:parse(r.resultado)};});}
export async function descargarTrabajo(pool,p,id){uuid(id);return transaccionOperativa(pool,p,async c=>{
 const [[r]]=await c.execute('SELECT tipo,estado,parametros,resultado FROM ims_cm_trabajo WHERE id=? AND actor_id=?',[id,p.actorId]);exigir(r&&['ZIP','CONSOLIDADO_PROCESO'].includes(r.tipo)&&r.estado==='COMPLETO','SIN_PERMISO','El reporte no está disponible.');const pf=await perfilCentro(c,p);exigir(pf.permisos.exportar,'SIN_PERMISO','Tu rol no exporta.');
 // Un archivo ya generado tampoco concede acceso después de revocar permisos.
 for(const inventario of (r.tipo==='CONSOLIDADO_PROCESO'?parse(r.resultado).inventarios:parse(r.parametros).inventarios)){const [[i]]=await c.execute('SELECT i.sede FROM ims_op_inventario i WHERE i.id=? AND NOT EXISTS(SELECT 1 FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=i.id AND NOT EXISTS(SELECT 1 FROM ims_op_permiso p WHERE p.inventario_id=ic.inventario_id AND p.cliente_id=ic.cliente_id AND p.actor_id=?))',[inventario,p.actorId]);exigir(i&&pf.sedes.includes(i.sede),'SIN_PERMISO','Se revocó el acceso al inventario del reporte.');}
 const [bs]=await c.execute('SELECT contenido FROM ims_cm_archivo WHERE trabajo_id=? ORDER BY parte',[id]);exigir(bs.length,'SOLICITUD_INVALIDA','El reporte ya expiró. Solicita una nueva descarga.');return Buffer.concat(bs.map(b=>b.contenido));
 });}
// La sincronización conserva prioridad corta; un trabajo antiguo no queda postergado indefinidamente.
export async function seleccionarTrabajoPendiente(pool){const [[job]]=await pool.execute("SELECT * FROM ims_cm_trabajo WHERE estado='PENDIENTE' ORDER BY (creado_en<=DATE_SUB(CURRENT_TIMESTAMP(6),INTERVAL 1 MINUTE)) DESC,(tipo='PLANILLA_GOOGLE') DESC,(tipo='CONTEOS_GOOGLE') DESC,creado_en,id LIMIT 1");return job;}
// Una sola copia a la vez para serializar las altas del panel compartido.
export function iniciarTrabajadorCentro(opciones){
 if(!opciones.separarPlanillas)return iniciarCola(opciones);
 const general=iniciarCola(opciones);
 const sheets=iniciarCola({...opciones,soloPlanillas:true,intervalo:2000});
 return {ejecutar:()=>Promise.all([general.ejecutar(),sheets.ejecutar()]),cerrar:()=>Promise.all([general.cerrar(),sheets.cerrar()])};
}
const consultaEventoAgenda=`SELECT e.*, ${pendienteSQL} AS sigue_abierto,u.nombre AS creador_ims
 FROM ims_cm_evento e LEFT JOIN ims_auth_usuario u ON u.actor_id=e.creado_por WHERE e.id=?`;
function iniciarCola({pool,clave,publicUrl,separarPlanillas=false,soloPlanillas=false,actorAutomatico,enviar,google=sincronizarAgendaVerificada,cronograma=sincronizarCronogramaGoogle,clienteHojas,clienteCentro,intervalo=3000,registrar=evento=>console.error(JSON.stringify({trabajadorCentro:evento}))}){
 const enviarAgenda=async(config,e,publicarCronograma=false)=>{if(await eventoCerradoSinConsolidar(pool,e.id))e={...e,estado:'Cerrado sin consolidar'};e={...e,requiereInicio:tareaAbierta(e)&&await requiereInicio(pool,e.id)};
 if((!tareaAbierta(e)||Number(e.sigue_abierto)===0)&&!e.eliminado)config={...config,notificarEquipo:false};
 let asistentes=[];if(config.notificarEquipo){const us=await equipoRecordatorio(pool,e.id,{invitarMandos:config.invitarMandos===true});exigir(us.length<=100,'SOLICITUD_INVALIDA','La tarea supera cien asistentes de Calendar.');asistentes=[...new Set(us.map(u=>u.correo.trim().toLowerCase()))];}if(!publicarCronograma)return google(config,{...e,asistentes});const resultados=await Promise.allSettled([google(config,{...e,asistentes}),cronograma(config,e)]);for(const r of resultados)if(r.status==='rejected')throw r.reason;return {...resultados[0].value,cronograma:resultados[1].value};};
 const correo=async mensaje=>enviar?enviar(await obtenerConector(pool,'SMTP',clave),mensaje):enviarCorreoConfigurado(pool,clave,mensaje);
 let ocupado=false,cerrado=false,enCurso=Promise.resolve(),ultimoPlan='',ultimoConteos=0;
 const diagnostico=diagnosticoTrabajador(registrar);
 const auxiliar=async(etapa,fn)=>{diagnostico.etapa(etapa);try{await fn();}catch(e){diagnostico.error(e);}};
 diagnostico.emitir('INICIADO');
 const ejecutar=async()=>{if(ocupado||cerrado)return;ocupado=true;
 try{
  if(!soloPlanillas){
  if(actorAutomatico&&Date.now()-ultimoConteos>=15000){ultimoConteos=Date.now();await auxiliar('ACTUALIZAR_AVANCE_AGENDA',()=>actualizarAvanceAgenda(pool,{actorId:actorAutomatico},clave));await auxiliar('PROGRAMAR_CONTEOS',()=>programarConteosGoogle(pool,{clave,actorId:actorAutomatico}));}
  await auxiliar('CONTINUAR_SINCRONIZACIONES',()=>continuarSincronizaciones(pool,clave));
  if(actorAutomatico){const ahora=new Date(),hoy=diaEcuador(ahora),hora=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Guayaquil',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(ahora),minuto=hoy+' '+hora;if(minuto!==ultimoPlan){ultimoPlan=minuto;
   if(hora.endsWith(':00'))await auxiliar('PRORROGAR_AGENDA',()=>transaccionOperativa(pool,{actorId:actorAutomatico},async c=>{
    const p={actorId:actorAutomatico};await extenderEventos(c,p,await perfilCentro(c,p),clave,hoy);
   }));
   await auxiliar('PROGRAMAR_SERVICIOS',()=>programarServiciosCentro(pool,{clave,actorId:actorAutomatico,hoy,hora}));}}
  diagnostico.etapa('RECUPERAR_INTERRUMPIDOS');
  // OAuth tiene su propio vencimiento y consumo de un solo uso en el retorno.
  // TIMESTAMP se compara y escribe con la hora de la misma sesión MySQL.
  await pool.execute("UPDATE ims_cm_trabajo SET estado='ERROR',resultado=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE tipo<>'GOOGLE_OAUTH' AND estado='EJECUTANDO' AND actualizado_en<DATE_SUB(CURRENT_TIMESTAMP(6),INTERVAL 15 MINUTE)",[JSON.stringify({mensaje:'No se confirmó este trabajo. Revisa el resultado antes de repetir un envío.'})]);
  }
  diagnostico.etapa(soloPlanillas?'SELECCIONAR_PLANILLA':'SELECCIONAR');
  const job=separarPlanillas?(await pool.execute(soloPlanillas?
    "SELECT * FROM ims_cm_trabajo WHERE estado='PENDIENTE' AND tipo='PLANILLA_GOOGLE' ORDER BY creado_en,id LIMIT 1":
    "SELECT * FROM ims_cm_trabajo WHERE estado='PENDIENTE' AND tipo<>'PLANILLA_GOOGLE' ORDER BY (creado_en<=DATE_SUB(CURRENT_TIMESTAMP(6),INTERVAL 1 MINUTE)) DESC,(tipo='CONTEOS_GOOGLE') DESC,creado_en,id LIMIT 1"))[0][0]:await seleccionarTrabajoPendiente(pool);if(!job)return;
  diagnostico.etapa('TOMAR_TRABAJO',job);
  const [claim]=await pool.execute("UPDATE ims_cm_trabajo SET estado='EJECUTANDO',actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=? AND estado='PENDIENTE'",[job.id]);if(claim.affectedRows!==1)return;const p={actorId:job.actor_id};let r;
  diagnostico.etapa('EJECUTAR',job);diagnostico.emitir('TRABAJO_INICIADO');
  try{
   const s=parse(job.parametros);exigir(s&&typeof s==='object'&&!Array.isArray(s),'SOLICITUD_INVALIDA','El trabajo no contiene una solicitud válida.');
   if(job.tipo==='RESUMEN_VIERNES'){
    const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));
    r=(await cuentaCorreo(pool,clave)).config.automaticos?await enviarViernes(pool,job,s,pf,correo):{omitido:true,motivo:'AVISOS_DESACTIVADOS'};
   }else if(job.tipo==='ASIGNACION_DIRECTA'){
    r=(await cuentaCorreo(pool,clave)).config.automaticos?await enviarAsignacion(pool,job,s,publicUrl,correo):{omitido:true,motivo:'AVISOS_DESACTIVADOS'};
   }else if(job.tipo==='PLAZO'){
    const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));
    exigir(pf.permisos.recordatorios,'SIN_PERMISO','Permiso revocado.');
    r=(await cuentaCorreo(pool,clave)).config.automaticos?await avisarPlazo(pool,job,pf.sedes,correo):{omitido:true,motivo:'AVISOS_DESACTIVADOS'};
   }else if(job.tipo==='GOOGLE_ESTADOS')r=await refrescarGoogle(pool,p,clave,job.id,{anio:s.anio,...(clienteHojas?{cliente:clienteHojas}:{})});
   else if(job.tipo==='CENTRO_REVISION')r=await prepararMigracionCentro(pool,p,clave,job.id,{anio:s.anio,...(clienteCentro?{cliente:clienteCentro}:{})});
   else if(job.tipo==='CENTRO_APLICAR')r=await aplicarMigracionCentro(pool,p,clave,{...s,operacionId:uuidEstable('centro-aplicar-trabajo',job.id)});
   else if(job.tipo==='CONTEOS_GOOGLE')r=await sincronizarConteosGoogle(pool,p,clave,{onProgress:async resultado=>{await pool.execute('UPDATE ims_cm_trabajo SET resultado=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=?',[JSON.stringify(resultado),job.id]);}});
   else if(job.tipo==='GOOGLE_DELTA')r=await prepararDeltaGoogle(pool,p,clave,job.id,{archivos:s.archivos??null,...(clienteHojas?{cliente:clienteHojas}:{}),onProgress:async n=>{await pool.execute('UPDATE ims_cm_trabajo SET progreso=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=?',[n,job.id]);}});
   else if(job.tipo==='GOOGLE_APLICAR')r=await aplicarDeltaGoogle(pool,p,clave,{...s,operacionId:uuidEstable('google-aplicar-trabajo',job.id)});
   else if(job.tipo==='PLANILLA_GOOGLE'){const inicio=Date.now();r=await crearPlanillaGoogle(pool,p,clave,s.inventarioId,{cancelacionPanel:s.cancelacionPanel===true});r.duracionProcesamientoMs=Date.now()-inicio;}
   else if(job.tipo==='CONSOLIDADO_PROCESO')r=await consolidadoEnProceso(pool,p,job.id);
   else if(job.tipo==='PANEL_METRICAS'){const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(pf.rol==='ADMIN'&&pf.sedes.includes('UIO'),'SIN_PERMISO');r=await actualizarMetricasPanel(pool,await obtenerConector(pool,'GOOGLE_CALENDAR',clave));}
   else if(job.tipo==='REPORTES_CLIENTES'){
    const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));
    if(pf.rol==='LIDER'){
     exigir(pf.sedes.includes('UIO')&&pf.permisos.exportar&&!pf.permisos.soloConsulta&&actorAutomatico&&s.clientesSeleccionados===undefined,'SIN_PERMISO');
     // Ejecutar la misma tarea diaria completa. El solicitante solo recibe totales.
     const total=await publicarReportesClientes(pool,{actorId:actorAutomatico},clave,job.id);
     r={resumen:true,cortes:total.consolidados.length,publicadas:total.reportes.length,alertas:total.incidencias.length};
    }else r=await publicarReportesClientes(pool,p,clave,job.id,{clientesSeleccionados:s.clientesSeleccionados});
   }
   else if(['AUDITORIA','PUBLICACION'].includes(job.tipo))r=await consolidarCentro(pool,p,{operacionId:uuidEstable('cm-consolidacion',job.id),publicar:job.tipo==='PUBLICACION'});
   else if(job.tipo==='CALENDARIO_LOTE'){
    const config=await obtenerConector(pool,'GOOGLE_CALENDAR',clave),firma=hash(config),eventos=await transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);exigir(pf.permisos.recordatorios,'SIN_PERMISO','Permiso de calendario revocado.');const sedes=s.sede?[s.sede]:pf.sedes;exigir(sedes.length&&sedes.every(x=>pf.sedes.includes(x)),'SIN_PERMISO','Sede no autorizada.');const [rs]=await c.execute('SELECT * FROM ims_cm_evento WHERE sede IN ('+sedes.map(()=>'?').join(',')+') AND fecha_inicio BETWEEN ? AND ? ORDER BY fecha_inicio,id LIMIT 2001',[...sedes,s.desde,s.hasta]);exigir(rs.length<=2000,'SOLICITUD_INVALIDA','Selecciona un periodo menor de la agenda.');return rs;});
    let confirmados=0;for(const ev of eventos){const actual=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);exigir(hash(actual)===firma,'VERSION_DESACTUALIZADA','La cuenta de calendario cambió. Repite la sincronización con la cuenta nueva.');const fresco=await transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);exigir(pf.permisos.recordatorios&&pf.sedes.includes(ev.sede),'SIN_PERMISO','Permiso de calendario revocado.');const [[e]]=await c.execute(consultaEventoAgenda,[ev.id]);exigir(e&&pf.sedes.includes(e.sede)&&e.sede===ev.sede,'SIN_PERMISO','La sede del evento cambió.');return e;});await enviarAgenda(config,fresco);confirmados++;await pool.execute('UPDATE ims_cm_trabajo SET progreso=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=?',[confirmados,job.id]);}r={sincronizados:confirmados,cuenta:config.cuenta||config.calendario};
   }
   else if(['ZIP','REPORTE'].includes(job.tipo)){
    if(job.tipo==='REPORTE'&&s.comunicacion==='ENTREGA'){
     const [[inventario]]=await pool.execute('SELECT estado FROM ims_op_inventario WHERE id=?',[s.inventarios[0]]);
     exigir(inventario?.estado==='ENTREGADO','INVENTARIO_NO_EDITABLE','Registra la entrega del inventario antes de enviar su correo de entrega.');
    }
    const partes=[];let bytes=0;for(const id of s.inventarios){const f=await reporteInventario(pool,p,id,'excel');bytes+=f.contenido.length;exigir(bytes<=30*1024*1024,'SOLICITUD_INVALIDA','La selección supera 30 MB; divide los inventarios.');partes.push([f.nombre,f.contenido]);await pool.execute('UPDATE ims_cm_trabajo SET progreso=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=?',[partes.length,job.id]);}const b=zip(partes);exigir(b.length<=30*1024*1024,'SOLICITUD_INVALIDA','El ZIP supera 30 MB; divide la selección.');
    if(job.tipo==='REPORTE'){
     exigir(b.length<=10*1024*1024,'SOLICITUD_INVALIDA','El adjunto supera 10 MB. Usa la descarga ZIP.');
     const titulo=s.comunicacion==='INICIO'?'Inicio de inventario':s.comunicacion==='ENTREGA'?'Entrega de inventario':'Reporte de inventarios';
     let codigo='',contenido={texto:'Se adjunta el reporte actual de los '+partes.length+' inventarios seleccionados.'};
     if(s.comunicacion){
      const [[datos]]=await pool.execute(`SELECT i.codigo_operativo titulo,i.sede,i.estado,n.fecha_inicio,
       (SELECT GROUP_CONCAT(c.nombre ORDER BY c.nombre SEPARATOR ', ') FROM ims_op_inventario_cliente ic JOIN ims_op_cliente c ON c.id=ic.cliente_id WHERE ic.inventario_id=i.id) cliente,
       (SELECT e.responsable_nombre FROM ims_cm_vinculo v JOIN ims_cm_evento e ON e.id=v.evento_id WHERE v.inventario_id=i.id ORDER BY e.id LIMIT 1) responsable_nombre
       FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=?`,[s.inventarios[0]]);
      codigo=datos?.titulo||'';if(datos)contenido=await contenidoRecordatorio({...datos,observacion:s.referencia?'Correo asociado: '+s.referencia:''},'Se adjunta el reporte actualizado en formato XLSX dentro del archivo ZIP.',{titulo,pie:s.comunicacion==='ENTREGA'?'La entrega conserva los resultados actuales y sus diferencias pendientes de revisión administrativa.':'Confirma el equipo, los accesos y las posiciones antes de iniciar el conteo.'});
     }
     await correo({id:job.id,destinatarios:s.destinatarios,asunto:titulo+(codigo?' · '+codigo:'')+' · ITSANET IMS',...contenido,adjunto:{nombre:'inventarios.zip',base64:b.toString('base64')}});r={enviado:true,inventarios:partes.length};
    }
    else{const c=await pool.getConnection();try{await c.beginTransaction();for(let i=0;i<b.length;i+=262144)await c.execute('INSERT INTO ims_cm_archivo VALUES (?,?,?)',[job.id,i/262144,b.subarray(i,i+262144)]);await c.commit();}catch(e){await c.rollback();throw e;}finally{c.release();}r={descarga:'/api/centro/trabajos/'+job.id+'/archivo',bytes:b.length,inventarios:partes.length};}
   }else{
    const e=await transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);const [[e]]=await c.execute(consultaEventoAgenda,[s.eventoId]);exigir(job.tipo==='RECORDATORIO'?puedeAvisar(pf,p.actorId,e):pf.permisos.recordatorios&&e&&pf.sedes.includes(e.sede),'SIN_PERMISO','Evento no autorizado.');return e;});
    const date=x=>x instanceof Date?x.toISOString().slice(0,10):x;e.fecha_inicio=date(e.fecha_inicio);e.fecha_fin=date(e.fecha_fin);
    if(job.tipo==='RECORDATORIO'&&(!tareaAbierta(e)||Number(e.sigue_abierto)===0||s.automatico&&!await requiereInicio(pool,e.id)))r={omitido:true,motivo:'INICIO_NO_REQUERIDO'};
    else if(job.tipo==='RECORDATORIO'){exigir(!await eventoCerradoSinConsolidar(pool,e.id),'INVENTARIO_NO_EDITABLE','Esta tarea solo tiene inventarios cerrados sin consolidar; no requiere recordatorio.');const permitidos=new Set((await equipoRecordatorio(pool,e.id)).map(u=>u.correo));
     const extras=s.invitados?.length?(await invitables(pool,e.id)).filter(u=>s.invitados.includes(u.actor_id)).map(u=>u.correo):[];
     const destinatarios=[...new Set([...s.destinatarios.filter(x=>permitidos.has(x)),...extras])];
     exigir(!e.eliminado,'SOLICITUD_INVALIDA','El evento fue eliminado.');const cfgCorreo=(await leerPoliticaUI(pool)).politica.correo,asunto=cfgCorreo.asunto.replace(/\{(cliente|sede|fecha)\}/g,(_,k)=>({cliente:e.cliente,sede:e.sede,fecha:e.fecha_inicio})[k]).replace(/[\r\n]/g,' ').slice(0,240);r=destinatarios.length?await correo({id:job.id,destinatarios,asunto:s.automatico?asunto:'Invitación IMS · '+e.sede+' · '+e.fecha_inicio,...await contenidoRecordatorio(extras.length?{...e,observacion:''}:e,s.automatico?cfgCorreo.introduccion:'El equipo te comparte el estado actual de esta tarea.',s.automatico?{}:{titulo:'Invitación del equipo',pie:'Coordina tu participación con la persona responsable.'})}):{enviado:false,omitido:true,motivo:'SIN_EQUIPO_ASIGNADO_ACTIVO'};if(r.enviado===true)r.destinatariosConfirmados=destinatarios;}
    else{const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);r=job.tipo==='CALENDARIO_CAMBIO'&&!cfg.sincronizarAgenda?{omitido:true,motivo:'SINCRONIZACION_AUTOMATICA_DESACTIVADA'}:await enviarAgenda(cfg,e,job.tipo==='CALENDARIO_CAMBIO');}
   }
   await pool.execute("UPDATE ims_cm_trabajo SET estado='COMPLETO',resultado=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=?",[JSON.stringify(r),job.id]);
   diagnostico.emitir('TRABAJO_COMPLETO');
  }catch(e){diagnostico.error(e);await pool.execute("UPDATE ims_cm_trabajo SET estado='ERROR',resultado=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE id=?",[JSON.stringify({mensaje:e.codigo?e.message:'No se pudo confirmar el trabajo. Revisa su estado antes de repetirlo.'}),job.id]);}
  if(soloPlanillas)return;
  diagnostico.etapa('LIMPIAR_ARCHIVOS');
  await pool.execute("DELETE a FROM ims_cm_archivo a JOIN ims_cm_trabajo t ON t.id=a.trabajo_id WHERE t.creado_en<DATE_SUB(CURRENT_TIMESTAMP(6),INTERVAL 7 DAY) AND (t.tipo<>'GOOGLE_DELTA' OR JSON_EXTRACT(t.parametros,'$.aplicado') IS NULL)");
 }catch(e){diagnostico.error(e);}finally{diagnostico.etapa('ESPERA');ocupado=false;}
 };
 const tick=()=>{if(ocupado)diagnostico.comprobarDemora();else if(!cerrado)enCurso=ejecutar();return enCurso;};
 const timer=setInterval(tick,intervalo);timer.unref();void tick();
 return {ejecutar:tick,cerrar:()=>{cerrado=true;clearInterval(timer);return enCurso;}};
}

export async function programarServiciosCentro(pool,{clave,actorId,hoy=diaEcuador(),hora='00:00'}){
 const p={actorId};if(hora>='18:00')await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-diario',[hoy,'18:00']),tipo:'PUBLICACION'});
 if(hora>='18:00')await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-proceso-diario',[hoy]),tipo:'CONSOLIDADO_PROCESO'});
 let cfg=null;try{cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);}catch{}
 if(cfg?.plantillasInventario&&cfg.reportesSheets){
  const [nuevos]=await pool.execute("SELECT i.id FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE (i.sede='UIO' OR (i.sede='GYE' AND i.estado IN ('EN_PROCESO','EN_VALIDACION'))) AND n.borrador=0 AND i.estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO') AND EXISTS(SELECT 1 FROM ims_cm_auditoria a WHERE a.tipo='crear-inventario' AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.inventarioId'))=i.id) AND NOT EXISTS(SELECT 1 FROM ims_op_linea l WHERE l.inventario_id=i.id AND l.origen_drive IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=i.id AND NOT EXISTS(SELECT 1 FROM ims_op_permiso pe WHERE pe.inventario_id=i.id AND pe.cliente_id=ic.cliente_id AND pe.actor_id=?)) AND (n.mostrar_depot=1 OR NOT EXISTS(SELECT 1 FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=i.id AND NOT EXISTS(SELECT 1 FROM ims_nat_perfil np WHERE np.inventario_id=i.id AND np.cliente_id=ic.cliente_id AND np.actor_id=? AND np.rol='SUPERVISOR'))) AND NOT EXISTS(SELECT 1 FROM ims_cm_origen_google o WHERE o.inventario_id=i.id) AND NOT EXISTS(SELECT 1 FROM ims_cm_trabajo j WHERE j.tipo='PLANILLA_GOOGLE' AND JSON_UNQUOTE(JSON_EXTRACT(j.parametros,'$.inventarioId'))=i.id AND JSON_EXTRACT(j.parametros,'$.plantillaOperativa')=true AND JSON_UNQUOTE(JSON_EXTRACT(j.parametros,'$.cuentaPlantilla'))=?) ORDER BY i.id LIMIT 100",[actorId,actorId,cfg.cuenta]);
  for(const i of nuevos)await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-plantilla-operativa',[i.id,cfg.cuenta]),tipo:'PLANILLA_GOOGLE',inventarioId:i.id,plantillaOperativa:true,cuentaPlantilla:cfg.cuenta});
 }

 if(cfg?.sincronizarAgenda)await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-agenda-diaria',[hoy,cfg.cuenta,cfg.calendario]),tipo:'CALENDARIO_LOTE',desde:hoy.slice(0,4)+'-01-01',hasta:(Number(hoy.slice(0,4))+1)+'-12-31'});
 if(cfg?.lecturaProgramada&&cfg.hojasLectura){
  const franjaRapida=hora;
  const [[lecturaPendiente]]=await pool.execute("SELECT id FROM ims_cm_trabajo WHERE tipo='GOOGLE_ESTADOS' AND actor_id=? AND estado IN ('PENDIENTE','EJECUTANDO') LIMIT 1",[actorId]);
  if(!lecturaPendiente)await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-google-estados',[hoy,franjaRapida,cfg.cuenta]),tipo:'GOOGLE_ESTADOS',sincronizar:true,automatico:true,anio:hoy.slice(0,4)});
  const franja=hora.slice(0,3)+(Number(hora.slice(3))<30?'00':'30');
  const [[activo]]=await pool.execute("SELECT id FROM ims_cm_trabajo WHERE tipo<>'GOOGLE_ESTADOS' AND JSON_EXTRACT(parametros,'$.sincronizar')=true AND (estado IN ('PENDIENTE','EJECUTANDO') OR (estado='COMPLETO' AND JSON_EXTRACT(resultado,'$.sincronizacionContinuada') IS NULL AND creado_en>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 HOUR))) LIMIT 1");
  if(!activo)await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-google-media-hora',[hoy,franja,cfg.cuenta]),tipo:'GOOGLE_DELTA',sincronizar:true,automatico:true,anio:hoy.slice(0,4)});
 }
 if(hora>='18:00'&&(cfg?.reportesSheets||cfg?.hojasLectura))await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-reportes-clientes',[hoy,cfg.cuenta]),tipo:'REPORTES_CLIENTES'});
 let correo=null;try{correo=(await cuentaCorreo(pool,clave)).config;}catch{}if(!correo?.automaticos)return;
 const perfil=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));
 if(viernes(hoy)&&hora>='10:00'&&hora<'17:30'&&hora.endsWith(':00'))await programarViernes(pool,p,perfil,hoy);
 if(perfil.permisos.recordatorios)await programarPlazos(pool,p,perfil.sedes);
 if(hora<'08:00'||hora>='17:30')return;
 const avisoDias=(await leerPoliticaUI(pool)).politica.correo.dias;const es=await transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);if(!pf.permisos.recordatorios||!pf.sedes.length)return [];const [rs]=await c.execute("SELECT id,sede FROM ims_cm_evento e WHERE "+sinAsignarSQL+" AND fecha_inicio BETWEEN ? AND ? AND sede IN ("+pf.sedes.map(()=>'?').join(',')+") ORDER BY fecha_inicio,id LIMIT 200",[sumarDias(hoy,-30),sumarDias(hoy,avisoDias),...pf.sedes]);return rs;});
 for(const e of es){if(await eventoCerradoSinConsolidar(pool,e.id))continue;const us=await equipoRecordatorio(pool,e.id);for(const u of us)await solicitarTrabajo(pool,p,{operacionId:uuidEstable('cm-recordatorio-persona',[hoy,e.id,u.actor_id]),tipo:'RECORDATORIO',eventoId:e.id,destinatarios:[u.correo],automatico:true});}
}

// Conserva la continuación si el proceso se reinicia después de confirmar una lectura.
async function continuarSincronizaciones(pool, clave) {
 const [terminados] = await pool.execute(`SELECT id,actor_id,tipo,parametros,resultado FROM ims_cm_trabajo
  WHERE estado='COMPLETO' AND JSON_EXTRACT(parametros,'$.sincronizar')=true
  AND JSON_EXTRACT(resultado,'$.sincronizacionContinuada') IS NULL
  AND creado_en>DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 HOUR) ORDER BY creado_en,id LIMIT 20`);
 for (const job of terminados) {
  const solicitud=parse(job.parametros),resultado=parse(job.resultado),p={actorId:job.actor_id};
  try {
   const perfil=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));
   exigir(perfil.rol==='ADMIN','SIN_PERMISO','La actualización requiere administración.');
   const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);
   const habilitada=!solicitud.automatico||cfg.lecturaProgramada;
   let siguiente=null;
   if(habilitada){
    if(job.tipo==='GOOGLE_ESTADOS'){if(resultado.requiereInventarios||solicitud.urgente){const [[activo]]=await pool.execute("SELECT id FROM ims_cm_trabajo WHERE tipo='GOOGLE_DELTA' AND estado IN ('PENDIENTE','EJECUTANDO') AND actor_id=? LIMIT 1",[p.actorId]);if(!activo||solicitud.urgente)siguiente={tipo:'GOOGLE_DELTA',...(!solicitud.urgente&&resultado.archivosPrioritarios?.length?{archivos:[...new Set(resultado.archivosPrioritarios)].slice(0,200)}:{})};}}else if(job.tipo==='GOOGLE_DELTA'){
     const grupos=(resultado.grupos||[]).filter(g=>g.aplicable&&!g.bloqueo&&!g.entregaPendiente&&(!g.conflictos||g.cambioEstado&&g.estadoDestino==='ENTREGADO')).map(g=>g.grupoId);
     if(grupos.length)siguiente={tipo:'GOOGLE_APLICAR',planId:job.id,grupos,...(resultado.alcance==='ARCHIVOS_PRIORITARIOS'?{prioritaria:true}:{})};
     else if(resultado.alcance!=='ARCHIVOS_PRIORITARIOS')siguiente=perfil.sedes.includes('UIO')?{tipo:'CENTRO_REVISION',anio:solicitud.anio}:{tipo:'PUBLICACION'};
    }else if(job.tipo==='GOOGLE_APLICAR'&&!solicitud.prioritaria)siguiente=!solicitud.soloPublicar&&perfil.sedes.includes('UIO')?{tipo:'CENTRO_REVISION',anio:solicitud.anio}:{tipo:'PUBLICACION'};
    else if(job.tipo==='CENTRO_REVISION')siguiente={tipo:'CENTRO_APLICAR',planId:job.id,cronograma:true,usuarios:false};
    else if(job.tipo==='CENTRO_APLICAR')siguiente={tipo:'PUBLICACION'};
    else if(job.tipo==='PUBLICACION'&&cfg.reportesSheets&&perfil.sedes.includes('UIO'))siguiente={tipo:'PANEL_METRICAS'};
    else if(job.tipo==='PANEL_METRICAS')siguiente={tipo:'REPORTES_CLIENTES'};
   }
   const encolado=siguiente?await solicitarTrabajo(pool,p,{...siguiente,operacionId:uuidEstable('cm-sincronizar-paso',job.id),sincronizar:true,automatico:!!solicitud.automatico,anio:solicitud.anio}):null;
   await pool.execute(`UPDATE ims_cm_trabajo SET resultado=JSON_SET(resultado,'$.sincronizacionContinuada',true,'$.siguienteTrabajo',?) WHERE id=?`,[encolado?.trabajoId||null,job.id]);
  } catch(e) {
   // Reintenta fallos transitorios y muestra revocaciones o problemas de configuración.
   if(e.codigo)await pool.execute(`UPDATE ims_cm_trabajo SET resultado=JSON_SET(resultado,'$.sincronizacionContinuada',true,'$.errorSincronizacion',?) WHERE id=?`,[e.message,job.id]);
  }
 }
}

// Capturas operativas: cola durable independiente del barrido completo del histórico.
export async function programarConteosGoogle(pool,{clave,actorId,ahora=Date.now()}){
 const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);if(!cfg?.lecturaProgramada||!cfg.hojasLectura||!cfg.reportesSheets)return;
 const [[activo]]=await pool.execute("SELECT id FROM ims_cm_trabajo WHERE tipo='CONTEOS_GOOGLE' AND estado IN ('PENDIENTE','EJECUTANDO') LIMIT 1");if(activo)return;
 return solicitarTrabajo(pool,{actorId},{operacionId:uuidEstable('cm-conteos-google',[Math.floor(ahora/15000),cfg.cuenta]),tipo:'CONTEOS_GOOGLE',automatico:true});
}
