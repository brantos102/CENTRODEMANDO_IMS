import {createCipheriv,createDecipheriv,randomBytes,createHmac} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {perfilCentro} from './servicio.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {correoCanonico} from '../auth/credenciales.mjs';
import {exigir,uuid,texto,finalEvento} from './dominio.mjs';
import {permisos} from './dominio.mjs';
import {SEDES} from '../dominio/sedes.mjs';
import {validarRegistroRuntimeERP,metadatosConexionesERP,referenciaERP} from '../conexiones/registro-runtime.mjs';
function clave(k){exigir(typeof k==='string'&&/^[a-f0-9]{64}$/.test(k),'NO_CONFIGURADO','No se preparó el almacenamiento privado de conexiones.');return Buffer.from(k,'hex');}
export function cifrar(datos,k){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',clave(k),iv),body=Buffer.concat([c.update(JSON.stringify(datos),'utf8'),c.final()]);return JSON.stringify({v:1,iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),body:body.toString('base64')});}
export function descifrar(v,k){const d=JSON.parse(v);exigir(d.v===1);const c=createDecipheriv('aes-256-gcm',clave(k),Buffer.from(d.iv,'base64'));c.setAuthTag(Buffer.from(d.tag,'base64'));return JSON.parse(Buffer.concat([c.update(Buffer.from(d.body,'base64')),c.final()]).toString('utf8'));}
export function servidorOcupacion(valor,instancia='DEPOTWMS'){
 const partes=texto(valor,400,true).split('\\');exigir(partes.length===1||partes.length===2&&partes[1].toUpperCase()===instancia,'SOLICITUD_INVALIDA',`Usa la IP o nombre del servidor, opcionalmente seguido de \\${instancia}. El puerto TCP se indica por separado.`);const host=partes[0];exigir(host.length<=253&&/^[A-Za-z0-9.-]+$/.test(host),'SOLICITUD_INVALIDA','Revisa la IP o nombre del servidor SQL.');return host;
}
export function validarConector(tipo,s){
 exigir(s&&typeof s==='object');
 if(['OCUPACION_SQL_GYE','OCUPACION_SQL_UIO'].includes(tipo)){
 const gye=tipo==='OCUPACION_SQL_GYE',instancia=gye?'DEPOTWMSGGTWV400':'DEPOTWMS';
 const host=servidorOcupacion(s.host,instancia),puerto=gye&&(s.puerto==null||s.puerto==='')?null:Number(s.puerto??1433),usuario=texto(s.usuario,255,true);exigir(/^[A-Za-z0-9.-]+$/.test(host)&&(puerto===null||Number.isInteger(puerto)&&puerto>0&&puerto<=65535)&&!['sa','root'].includes(usuario.toLowerCase()),'SOLICITUD_INVALIDA','Revisa el servidor, puerto y la cuenta de solo lectura.');if(gye)exigir(!s.base||s.base==='GGTWV400','SOLICITUD_INVALIDA','Base de GYE incorrecta.');
 return {host,puerto,instancia,base:gye?'GGTWV400':texto(s.base||'',255),usuario,password:texto(s.password,8192,true),certificadoInterno:s.certificadoInterno===true,automatico:s.automatico===true};}
 if(tipo==='SMTP'){const host=texto(s.host,253,true),puerto=Number(s.puerto);exigir(/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/.test(host)&&[465,587,2525].includes(puerto),'SOLICITUD_INVALIDA','Usa SMTP con STARTTLS en 587 o 2525, o TLS directo en 465.');return {host,puerto,usuario:texto(s.usuario,254,true),password:texto(s.password,8192,true),remitente:correoCanonico(s.remitente),automaticos:s.automaticos===true};}
 if(tipo==='GOOGLE_CALENDAR'){return {clienteId:texto(s.clienteId,255,true),clienteSecreto:texto(s.clienteSecreto,8192,true),refreshToken:texto(s.refreshToken,8192,true),calendario:correoCanonico(s.calendario),automatico:s.automatico===true};}
 if(tipo==='GOOGLE_APP'){
  const clienteId=texto(s.clienteId,255,true);exigir(/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clienteId),'SOLICITUD_INVALIDA','Revisa el ID del cliente OAuth de Google.');
  return {ingresoUsuarios:s.ingresoUsuarios===true,clienteId,clienteSecreto:texto(s.clienteSecreto,8192,true),correo:correoCanonico(s.correo),calendario:s.calendario==='primary'?'primary':correoCanonico(s.calendario),automaticos:s.automaticos===true,permitirScripts:s.permitirScripts===true,plantillasInventario:s.plantillasInventario===true,permitirDrive:s.permitirDrive===true,permitirHojas:s.permitirHojas===true,reportesSheets:s.reportesSheets===true,sincronizarAgenda:s.sincronizarAgenda===true,notificarEquipo:s.notificarEquipo===true,invitarMandos:s.invitarMandos===true,lecturaProgramada:s.lecturaProgramada===true};
 }
 exigir(false);
}
export async function consultarConectores(pool,p,k){return transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN','SIN_PERMISO','Conexiones reservadas al administrador.');const [rows]=await c.execute('SELECT tipo,cifrado FROM ims_cm_conector');return {conexiones:rows.filter(r=>!r.tipo.startsWith('OCUPACION_SQL_')||pf.sedes.includes(r.tipo.slice(-3))).map(r=>{const d=descifrar(r.cifrado,k);return r.tipo.startsWith('OCUPACION_SQL_')?{tipo:r.tipo,configurada:true,host:d.host,puerto:d.puerto,base:d.base,usuario:d.usuario,instancia:d.instancia,certificadoInterno:d.certificadoInterno,automatico:d.automatico}:r.tipo==='SMTP'?{tipo:r.tipo,configurada:true,host:d.host,puerto:d.puerto,usuario:d.usuario,remitente:d.remitente,automaticos:d.automaticos}:r.tipo==='GOOGLE_APP'?{tipo:r.tipo,configurada:true,ingresoUsuarios:d.ingresoUsuarios===true,permitirScripts:d.permitirScripts===true,plantillasInventario:d.plantillasInventario===true,permitirDrive:d.permitirDrive===true,permitirHojas:d.permitirHojas===true,reportesSheets:d.reportesSheets===true,sincronizarAgenda:d.sincronizarAgenda===true,notificarEquipo:d.notificarEquipo===true,invitarMandos:d.invitarMandos===true,lecturaProgramada:d.lecturaProgramada===true,clienteId:d.clienteId,correo:d.correo,calendario:d.calendario,automaticos:d.automaticos}:{tipo:r.tipo,configurada:true,calendario:d.calendario,cuenta:d.cuenta,correoAutorizado:d.correo===true,plantillasInventario:d.plantillasInventario===true,driveArchivos:d.driveArchivos===true,hojasLectura:d.hojasLectura===true,reportesSheets:d.reportesSheets===true,sincronizarAgenda:d.sincronizarAgenda===true,notificarEquipo:d.notificarEquipo===true,invitarMandos:d.invitarMandos===true,lecturaProgramada:d.lecturaProgramada===true,autorizadoEn:d.autorizadoEn,automaticos:d.automaticos===true};})};});}
export async function guardarConector(pool,p,s,k){uuid(s.operacionId);return transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p,true);exigir(pf.rol==='ADMIN','SIN_PERMISO','Conexiones reservadas al administrador.');let config=s.config;if(s.tipo==='SMTP'&&!config?.password){const [[old]]=await c.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='SMTP'");exigir(old,'SOLICITUD_INVALIDA','Introduce la contraseña SMTP en la primera configuración.');const prev=descifrar(old.cifrado,k);exigir(config?.host===prev.host&&config?.usuario===prev.usuario,'SOLICITUD_INVALIDA','Cambiar servidor o usuario SMTP requiere su contraseña.');config={...config,password:prev.password};}if(['OCUPACION_SQL_UIO','OCUPACION_SQL_GYE'].includes(s.tipo)){
 const instancia=s.tipo==='OCUPACION_SQL_GYE'?'DEPOTWMSGGTWV400':'DEPOTWMS';
 exigir(pf.sedes.includes(s.tipo.slice(-3)),'SIN_PERMISO','Se requiere administración de la sede.');if(!config?.password){const [[old]]=await c.execute('SELECT cifrado FROM ims_cm_conector WHERE tipo=?',[s.tipo]);exigir(old,'SOLICITUD_INVALIDA','Introduce la contraseña de solo lectura en la primera configuración.');const prev=descifrar(old.cifrado,k);exigir(servidorOcupacion(config.host,instancia)===servidorOcupacion(prev.host,instancia)&&texto(config.usuario,255,true)===prev.usuario,'SOLICITUD_INVALIDA','Cambiar servidor o usuario requiere su contraseña.');config={...config,password:prev.password};}}if(s.tipo==='GOOGLE_APP'&&!config?.clienteSecreto){const [[old]]=await c.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='GOOGLE_APP'");exigir(old,'SOLICITUD_INVALIDA','Introduce el secreto del cliente OAuth en la primera configuración.');const prev=descifrar(old.cifrado,k);exigir(config?.clienteId===prev.clienteId,'SOLICITUD_INVALIDA','Un cliente OAuth nuevo requiere su secreto.');config={...config,clienteSecreto:prev.clienteSecreto};}const datos=validarConector(s.tipo,config),h=createHmac('sha256',clave(k)).update(JSON.stringify({tipo:s.tipo,datos})).digest('hex');const [[prev]]=await c.execute('SELECT hash,resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=?',[p.actorId,s.operacionId]);if(prev){exigir(prev.hash===h,'OPERACION_REUTILIZADA','La operación corresponde a otra configuración.');return JSON.parse(prev.resultado);}await c.execute('INSERT INTO ims_cm_conector(tipo,cifrado,actor_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE cifrado=VALUES(cifrado),actor_id=VALUES(actor_id),actualizado_en=CURRENT_TIMESTAMP(6)',[s.tipo,cifrar(datos,k),p.actorId]);const result={guardado:true,tipo:s.tipo};await c.execute('INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,?,?,?,\'null\',\'null\')',[p.actorId,s.operacionId,'conexion',h,JSON.stringify(result)]);return result;});}
export async function obtenerConector(pool,tipo,k){const [[r]]=await pool.execute('SELECT cifrado FROM ims_cm_conector WHERE tipo=?',[tipo]);exigir(r,'NO_CONFIGURADO','Configura primero la conexión en Centro de Mando → Conexiones.');return descifrar(r.cifrado,k);}
export function enviarSMTP(config,mensaje){
 return new Promise((resolve,reject)=>{const p=spawn('/usr/bin/python3',['-I',fileURLToPath(new URL('../../tools/enviar_smtp.py',import.meta.url))],{stdio:['pipe','pipe','pipe'],env:{PATH:'/usr/bin:/bin',LANG:'C.UTF-8'}});let out='',err=false;const t=setTimeout(()=>{p.kill('SIGKILL');err=true;},45000);p.stdout.on('data',b=>{out+=b;if(out.length>1024){err=true;p.kill('SIGKILL');}});p.stderr.resume();p.on('error',()=>{clearTimeout(t);reject(Error('El envío no se pudo confirmar.'));});p.on('close',code=>{clearTimeout(t);if(code!==0||err||out.trim()!=='OK')reject(Error('El envío no se pudo confirmar. Revisa el estado antes de reenviarlo.'));else resolve({enviado:true});});p.stdin.on('error',()=>{});p.stdin.end(JSON.stringify({config,mensaje}));});
}
const tokensGoogle=new WeakMap();
export async function google(config,path,opciones={},fetchImpl=fetch){
 let d=tokensGoogle.get(config);if(!d||d.expira<Date.now()){
  const token=await fetchImpl('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clienteId,client_secret:config.clienteSecreto,refresh_token:config.refreshToken}),signal:AbortSignal.timeout(15000),redirect:'error'});exigir(token.ok,'CONEXION_RECHAZADA','Google no autorizó la conexión del calendario.');d=await token.json();exigir(typeof d.access_token==='string','CONEXION_RECHAZADA','Google no autorizó la conexión del calendario.');d.expira=Date.now()+Math.max(0,Math.min(3600,Number(d.expires_in)||300)-60)*1000;tokensGoogle.set(config,d);
 }return fetchImpl('https://www.googleapis.com/calendar/v3/calendars/'+encodeURIComponent(config.calendario)+path,{...opciones,headers:{'Content-Type':'application/json',Authorization:'Bearer '+d.access_token},signal:AbortSignal.timeout(20000),redirect:'error'});
}
export async function sincronizarEventoGoogle(config,e,fetchImpl=fetch){
 e={...e,fecha_inicio:e.fecha_inicio instanceof Date?e.fecha_inicio.toISOString().slice(0,10):e.fecha_inicio,fecha_fin:e.fecha_fin instanceof Date?e.fecha_fin.toISOString().slice(0,10):e.fecha_fin};
 const id='ims'+e.id.replaceAll('-',''),prop={private:{imsEvento:e.id}},inicio=e.fecha_inicio,fin=new Date(Date.parse(finalEvento(e)+'T12:00Z')+86400000).toISOString().slice(0,10),body={id,summary:e.cliente+' · '+e.titulo,description:[e.observacion||'','Sede: '+(e.sede||''),'Estado: '+e.estado,'Responsable: '+(e.responsable_nombre||'Sin asignar'),'ITSANET IMS'].join('\n'),reminders:{useDefault:false,overrides:[{method:'popup',minutes:1440},{method:'email',minutes:1440},{method:'popup',minutes:60}]},start:{date:inicio},end:{date:fin},extendedProperties:prop};
 if(e.requiereInicio===false||e.responsable_id||e.responsable_nombre?.trim()||Number(e.avance)>0||e.estado&&e.estado!=='Pendiente')body.reminders={useDefault:false};
 if(config.notificarEquipo){body.attendees=(e.asistentes||[]).map(email=>({email:correoCanonico(email)}));}const aviso=config.notificarEquipo?'all':'none';
 const prev=await google(config,'/events/'+id,{},fetchImpl);if(prev.status===200){const dato=await prev.json();exigir(dato.extendedProperties?.private?.imsEvento===e.id,'CONEXION_RECHAZADA','El evento remoto no pertenece a este Centro de Mando.');if(!config.notificarEquipo&&dato.attendees)body.attendees=dato.attendees;if(!e.eliminado){
 exigir(dato.status!=='cancelled'&&!dato.attendeesOmitted,'CONEXION_RECHAZADA','Evento cancelado o lista de invitados incompleta.');
 if(config.notificarEquipo){
  const previos=new Map((dato.attendees||[]).map(a=>[a.email.toLowerCase(),a]));
  body.attendees=body.attendees.map(a=>previos.get(a.email.toLowerCase())||a);
 }
}
const lista=x=>(x.attendees||[]).map(a=>a.email.toLowerCase()).sort();
const comparable=x=>JSON.stringify([x.summary||'',x.description||'',x.start?.date,x.end?.date,lista(x),x.reminders?.useDefault,(x.reminders?.overrides||[]).map(o=>o.method+':'+o.minutes).sort()]);if(!e.eliminado&&comparable(dato)===comparable(body))return {sincronizado:true,sinCambios:true};// No enviar otra invitación por cambios internos de estado o de recordatorios.
const avisar=e.eliminado||dato.start?.date!==inicio||dato.end?.date!==fin||JSON.stringify(lista(dato))!==JSON.stringify(lista(body))?aviso:'none';
const r=await google(config,'/events/'+id+'?sendUpdates='+avisar,{method:e.eliminado?'DELETE':'PUT',body:e.eliminado?undefined:JSON.stringify(body)},fetchImpl);exigir(r.ok,'CONEXION_RECHAZADA','No se confirmó la actualización del calendario.');}
 else if(prev.status===404){if(!e.eliminado){const r=await google(config,'/events?sendUpdates='+aviso,{method:'POST',body:JSON.stringify(body)},fetchImpl);exigir(r.ok,'CONEXION_RECHAZADA','No se confirmó la creación del evento en el calendario.');}}
 else exigir(false,'CONEXION_RECHAZADA','No se pudo consultar el calendario.');return {sincronizado:true};
}

/* ─── Credenciales ERP por cliente ───────────────────────────────────────────
   El registro ERP vive cifrado en ims_cm_conector con la misma llave que el
   resto de conexiones. Las contraseñas nunca salen de aquí: la interfaz solo
   recibe los metadatos que metadatosConexionesERP deja ver. Cuando la
   instalación no declara IMS_ERP_CREDENCIALES=BASE no existe fila y el
   registro sigue llegando por el entorno privado del servicio. */
const ERP_TIPO='ERP_REGISTRO';
const registroERP=conexiones=>({formato:'ims-erp-runtime-v1',modo:'solo_previsualizacion',conexiones});
function conexionesGuardadas(fila,k){return fila?descifrar(fila.cifrado,k).conexiones:[];}
function permisoERP(pf){exigir(permisos(pf.rol).conexionesErp,'SIN_PERMISO','No tienes autorización para administrar credenciales ERP.');}
const secretoERP=(v,campo)=>{const t=texto(v,8192,true);exigir(!/[\x00-\x1f\x7f]/.test(t),'SOLICITUD_INVALIDA','El '+campo+' del ERP no admite saltos de línea ni caracteres de control.');return t;};
function sedeERP(v){const sede=texto(v,30,true).toUpperCase();exigir(SEDES.includes(sede),'SOLICITUD_INVALIDA','La sede no existe en esta instalación.');return sede;}
export function credencialERP(s,previa){
 exigir(s&&typeof s==='object'&&!Array.isArray(s));
 const sede=sedeERP(s.sede),etiqueta=secretoERP(s.etiqueta,'nombre de la cuenta').toUpperCase();
 const clienteNombre=secretoERP(s.clienteNombre,'nombre del cliente');
 exigir([...etiqueta].length<=255&&[...clienteNombre].length<=255,'SOLICITUD_INVALIDA','La cuenta y el cliente admiten hasta 255 caracteres.');
 exigir(s.clienteId===undefined||s.clienteId===null||typeof s.clienteId==='string','SOLICITUD_INVALIDA','Revisa el cliente enlazado.');
 const clienteId=s.clienteId?uuid(s.clienteId):null;
 exigir(Array.isArray(s.codigosCliente),'SOLICITUD_INVALIDA','Declara al menos un código ERP para la cuenta.');
 const codigosCliente=[...new Set(s.codigosCliente.map(x=>texto(x,255,true).toUpperCase()))];
 exigir(codigosCliente.length>0&&codigosCliente.length<=1000,'SOLICITUD_INVALIDA','Declara entre 1 y 1000 códigos ERP.');
 const userid=s.userid===undefined||s.userid===null||s.userid===''?null:secretoERP(s.userid,'usuario');
 const password=s.password===undefined||s.password===null||s.password===''?null:secretoERP(s.password,'contraseña');
 if(userid===null&&password===null){
  exigir(previa,'SOLICITUD_INVALIDA','Introduce el usuario y la contraseña del ERP en la primera configuración.');
  return {referencia:referenciaERP(sede,etiqueta),sede,etiqueta,userid:previa.userid,password:previa.password,clienteId,clienteNombre,codigosCliente};
 }
 exigir(userid&&password,'SOLICITUD_INVALIDA','El usuario y la contraseña del ERP se cambian juntos.');
 return {referencia:referenciaERP(sede,etiqueta),sede,etiqueta,userid,password,clienteId,clienteNombre,codigosCliente};
}
function registroValidado(conexiones){
 try{return validarRegistroRuntimeERP(registroERP(conexiones),{permitirVacio:true});}
 catch{exigir(false,'SOLICITUD_INVALIDA','Revisa la sede, la etiqueta y los códigos: un código ERP no puede repetirse entre cuentas de la misma sede.');}
}
/** Registro ERP del servicio. Devuelve secretos: no serializar este resultado. */
export async function registroERPDesdeBase(pool,k){
 const [[r]]=await pool.execute('SELECT cifrado FROM ims_cm_conector WHERE tipo=?',[ERP_TIPO]);
 return r?validarRegistroRuntimeERP(descifrar(r.cifrado,k),{permitirVacio:true}):[];
}
export async function consultarCredencialesERP(pool,p,k){
 return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p);permisoERP(pf);
  const [[fila]]=await c.execute('SELECT cifrado,actualizado_en FROM ims_cm_conector WHERE tipo=?',[ERP_TIPO]);
  const conexiones=conexionesGuardadas(fila,k).filter(x=>pf.sedes.includes(x.sede));
  return {sedes:pf.sedes,conexiones:metadatosConexionesERP(conexiones),actualizadoEn:fila?String(fila.actualizado_en):null};
 });
}
async function escribirRegistroERP(pool,p,s,k,transformar){
 uuid(s.operacionId);
 return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p,true);permisoERP(pf);
  const [[fila]]=await c.execute('SELECT cifrado FROM ims_cm_conector WHERE tipo=? FOR UPDATE',[ERP_TIPO]);
  const actuales=conexionesGuardadas(fila,k);
  const conexiones=registroValidado(transformar(actuales,pf));
  const h=createHmac('sha256',clave(k)).update(JSON.stringify({tipo:ERP_TIPO,conexiones})).digest('hex');
  const [[prev]]=await c.execute('SELECT hash,resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=?',[p.actorId,s.operacionId]);
  if(prev){exigir(prev.hash===h,'OPERACION_REUTILIZADA','La operación corresponde a otra credencial.');return JSON.parse(prev.resultado);}
  await c.execute('INSERT INTO ims_cm_conector(tipo,cifrado,actor_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE cifrado=VALUES(cifrado),actor_id=VALUES(actor_id),actualizado_en=CURRENT_TIMESTAMP(6)',[ERP_TIPO,cifrar(registroERP([...conexiones]),k),p.actorId]);
  const result={guardado:true,tipo:ERP_TIPO,conexiones:metadatosConexionesERP(conexiones.filter(x=>pf.sedes.includes(x.sede)))};
  await c.execute('INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,?,?,?,\'null\',\'null\')',[p.actorId,s.operacionId,'credencial_erp',h,JSON.stringify(result)]);
  return result;
 });
}
export function guardarCredencialERP(pool,p,s,k){
 return escribirRegistroERP(pool,p,s,k,(actuales,pf)=>{
  const sede=sedeERP(s.sede);
  exigir(pf.sedes.includes(sede),'SIN_PERMISO','No administras esa sede.');
  const ref=referenciaERP(sede,texto(s.etiqueta,255,true).toUpperCase());
  const nueva=credencialERP(s,actuales.find(x=>x.referencia===ref)||null);
  return [...actuales.filter(x=>x.referencia!==nueva.referencia),nueva];
 });
}
export function eliminarCredencialERP(pool,p,s,k){
 return escribirRegistroERP(pool,p,s,k,(actuales,pf)=>{
  exigir(typeof s.referencia==='string'&&/^[a-f0-9]{24}$/.test(s.referencia),'SOLICITUD_INVALIDA','Referencia de cuenta ERP inválida.');
  const baja=actuales.find(x=>x.referencia===s.referencia);
  exigir(baja,'SOLICITUD_INVALIDA','Esa cuenta ERP ya no está registrada.');
  exigir(pf.sedes.includes(baja.sede),'SIN_PERMISO','No administras esa sede.');
  return actuales.filter(x=>x.referencia!==s.referencia);
 });
}

// Consulta remota: no crea eventos, invitaciones ni recordatorios.
export async function verificarEventoGoogle(config,eventoId,esperados,fetchImpl=fetch){
 uuid(eventoId);
 const r=await google(config,'/events/ims'+eventoId.replaceAll('-',''),{},fetchImpl);
 if(r.status===404)return {encontrado:false,http:404,invitados:[],faltantes:esperados};
 exigir(r.ok,'CONEXION_RECHAZADA','Google no permitió comprobar el evento.');
 const d=await r.json();exigir(d.extendedProperties?.private?.imsEvento===eventoId,'CONEXION_RECHAZADA','El evento de Google no corresponde a IMS.');
 exigir(!d.attendeesOmitted,'CONEXION_RECHAZADA','Google devolvió invitados incompletos.');
 const invitados=(d.attendees||[]).map(a=>({correo:a.email,respuesta:a.responseStatus||'needsAction'}));
 return {encontrado:true,cancelado:d.status==='cancelled',actualizadoEn:d.updated||null,invitados,faltantes:esperados.filter(x=>!invitados.some(a=>a.correo?.toLowerCase()===x.toLowerCase()))};
}

// El trabajador solo confirma invitaciones tras comprobar el evento de IMS.
export async function sincronizarAgendaVerificada(config,e,fetchImpl=fetch){
 const r=await sincronizarEventoGoogle(config,e,fetchImpl);
 if(e.eliminado||!config.notificarEquipo)return r;
 const esperados=e.asistentes||[];
 if(!esperados.length)return {...r,invitadosConfirmados:0,sinDestinatarios:true};
 if(!r.sinCambios){
  const v=await verificarEventoGoogle(config,e.id,esperados,fetchImpl);
  exigir(v.encontrado&&!v.cancelado&&!v.faltantes.length,'CONEXION_RECHAZADA',
   'Calendar no confirmó todos los invitados. Revisa la tarea antes de reintentar.');
 }
 return {...r,invitadosConfirmados:esperados.length};
}
