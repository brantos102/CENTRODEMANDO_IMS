import {exigir,fecha,uuid,texto} from './dominio.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
import {createHash} from 'node:crypto';

export function limiteEcuador(valor,inicio,rol){
 if(valor==null||valor==='')return null;
 exigir(['LIDER','ADMIN'].includes(rol),'SIN_PERMISO','Solo líderes y administración pueden fijar un plazo.');
 exigir(typeof valor==='string'&&/^20\d\d-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(valor),'SOLICITUD_INVALIDA','Fecha u hora límite inválida.');
 exigir(fecha(valor.slice(0,10))>=fecha(inicio),'SOLICITUD_INVALIDA','El límite debe ser igual o posterior a la fecha de inicio.');
 return valor.length===16?valor+':00':valor;
}

// Registro inmutable en la misma transacción de creación. Sin migración de tablas.
export async function guardarPlazo(c,p,pf,valor,inicio,ref){
 const limite=limiteEcuador(valor,inicio,pf.rol);
 if(!limite)return;
 const json=JSON.stringify({...ref,limite});
 await c.execute("INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,'plazo',?,?,'null','null')",
 [p.actorId,uuidEstable('plazo-ims',ref),createHash('sha256').update(json).digest('hex'),json]);
}

export async function plazosAbiertos(c,sedes,id=null,ref=null,incluirCancelados=false){
 if(!sedes.length)return [];
 const [rows]=await c.execute(`SELECT a.tipo,a.operacion_id id,a.actor_id autor,e.responsable_id,
 COALESCE(i.sede,e.sede) sede,COALESCE(i.codigo_operativo,e.titulo) titulo,
 JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.limite')) limite,
 i.id inventarioId,e.id eventoId
 FROM ims_cm_auditoria a
 LEFT JOIN ims_op_inventario i ON i.id=CONVERT(JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.inventarioId')) USING ascii) COLLATE ascii_bin
 LEFT JOIN ims_cm_evento e ON e.id=CONVERT(JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.eventoId')) USING ascii) COLLATE ascii_bin
 WHERE a.tipo IN ('plazo','cambiar-plazo') AND COALESCE(i.sede,e.sede) IN (${sedes.map(()=>'?').join(',')})
 AND ((i.id IS NOT NULL AND i.estado IN ('EN_PROCESO','EN_VALIDACION'))
 OR (i.id IS NULL AND e.eliminado=0 AND e.estado NOT IN ('Entregado','Cancelado','Cerrado sin consolidar')
 AND (NOT EXISTS(SELECT 1 FROM ims_cm_vinculo v WHERE v.evento_id=e.id)
 OR EXISTS(SELECT 1 FROM ims_cm_vinculo v JOIN ims_op_inventario n ON n.id=v.inventario_id WHERE v.evento_id=e.id AND n.estado IN ('EN_PROCESO','EN_VALIDACION')))))
 ${ref?(ref.inventario?'AND i.id=? FOR SHARE OF a':'AND e.id=? AND i.id IS NULL FOR SHARE OF a'):''}`,ref?[...sedes,ref.id]:sedes);
 // Cada prórroga aumenta estrictamente el límite. La cancelación es terminal.
 const base=[],cambios=new Map();
 const clave=x=>x.inventarioId?'i'+x.inventarioId:'e'+x.eventoId;
 for(const x of rows){
  if(x.tipo!=='cambiar-plazo'){base.push(x);continue;}
  const k=clave(x),prev=cambios.get(k);
  if(!prev||x.limite==='null'||(prev.limite!=='null'&&x.limite>prev.limite))cambios.set(k,x);
 }
 return base.flatMap(x=>{
  const cambio=cambios.get(clave(x));
  if(cambio){
   if(!cambio.limite||cambio.limite==='null')return incluirCancelados?[{...x,limite:null}]:[];
   x={...x,limite:cambio.limite,id:uuidEstable('prorroga-ims',[x.id,cambio.limite])};
  }
  return !id||id===x.id?[x]:[];
 });
}

export async function cambiarPlazo(c,pf,s,ahora=Date.now()){
 exigir(['ADMIN','LIDER'].includes(pf.rol)&&pf.permisos.crear&&pf.modulos.notificaciones,'SIN_PERMISO','Se requiere un líder o administrador autorizado.');
 exigir(['EXTENDER','CANCELAR'].includes(s.accion)&&['INVENTARIO','EVENTO'].includes(s.clase));
 const inventario=s.clase==='INVENTARIO',id=uuid(s.id),plazo=uuid(s.plazo);
 const motivo=texto(s.motivo,400,true);
 const [[fila]]=await c.execute(inventario?
  "SELECT sede FROM ims_op_inventario WHERE id=? AND estado IN ('EN_PROCESO','EN_VALIDACION') FOR UPDATE":
  "SELECT sede FROM ims_cm_evento WHERE id=? AND eliminado=0 AND estado NOT IN ('Entregado','Cancelado','Cerrado sin consolidar') FOR UPDATE",[id]);
 exigir(fila&&pf.sedes.includes(fila.sede),'SIN_PERMISO','La actividad está cerrada o fuera de tu sede.');
 const [x]=await plazosAbiertos(c,[fila.sede],plazo,{inventario,id});
 exigir(x,'SOLICITUD_INVALIDA','El plazo cambió o ya no está activo. Actualiza los avisos.');
 let limite=null;
 if(s.accion==='EXTENDER'){
  limite=limiteEcuador(s.limite,x.limite.slice(0,10),pf.rol);
  exigir(limite&&limite>x.limite&&Date.parse(limite+'-05:00')>ahora,'SOLICITUD_INVALIDA','El nuevo límite debe superar el anterior y estar en el futuro.');
 }
 const ref=inventario?{inventarioId:id}:{eventoId:id};
 return {resultado:{...ref,sede:fila.sede,accion:s.accion,motivo,limite,plazoAnterior:plazo},antes:{limite:x.limite},despues:{limite}};
}
export const vencido=(x,ahora=Date.now())=>ahora>Date.parse(x.limite+'-05:00');
export async function programarPlazos(c,p,sedes){
 for(const x of await plazosAbiertos(c,sedes)){
  if(!vencido(x))continue;
  const id=uuidEstable('vencimiento-ims',x.id);
  const [[existe]]=await c.execute('SELECT id FROM ims_cm_trabajo WHERE id=?',[id]);
  if(!existe)await c.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,parametros,resultado) VALUES (?,?,'PLAZO',?,'{}') ON DUPLICATE KEY UPDATE id=id",[id,p.actorId,JSON.stringify({plazo:x.id,eventoId:x.eventoId,inventarioId:x.inventarioId})]);
 }
}
export async function avisarPlazo(c,job,sedes,correo){
 const [x]=await plazosAbiertos(c,sedes,JSON.parse(job.parametros).plazo);
 if(!x||!vencido(x))return {omitido:true,motivo:'PLAZO_INACTIVO'};
 const [us]=await c.execute(`SELECT DISTINCT u.correo FROM ims_cm_acceso ac JOIN ims_op_actor a ON a.id=ac.actor_id AND a.activo=1
 JOIN ims_auth_usuario u ON u.actor_id=a.id JOIN ims_cm_perfil pf ON pf.actor_id=a.id
 WHERE ac.sede=? AND pf.rol NOT IN ('COORDINADOR','AUDITOR') AND u.correo LIKE '%@%' AND (pf.rol='LIDER' OR a.id IN (?,?) OR EXISTS(
 SELECT 1 FROM ims_cm_vinculo v JOIN ims_cm_evento e ON e.id=v.evento_id WHERE v.inventario_id=? AND e.eliminado=0 AND e.sede=ac.sede AND e.responsable_id=a.id))`,[x.sede,x.autor,x.responsable_id,x.inventarioId]);
 exigir(us.length,'SIN_PERMISO','Sin destinatarios activos para el vencimiento.');
 const destinatarios=us.map(u=>u.correo);
 const texto=['ITSANET IMS · Plazo vencido','',x.inventarioId?'Inventario '+x.titulo:'Evento '+x.titulo,'Sede '+x.sede,'Fecha límite en Ecuador '+x.limite.replace('T',' '),'','Acciones para el equipo','1. Revisa las capturas pendientes y los reconteos en Análisis.','2. Si el trabajo continúa, solicita al líder actualizar el plazo desde Avisos > Plazos abiertos.','3. Si terminó, comprueba la entrega del inventario y del evento vinculado.','','El vencimiento no cierra el inventario automáticamente.'].join('\n');
 const html='<div lang="es" style="border-top:5px solid #1c58d7;padding:20px;font:15px Arial;color:#13294b">'+texto.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('\n','<br>')+'</div>';
 const r=await correo({id:job.id,destinatarios,asunto:'Plazo vencido · '+x.sede+' · '+x.titulo.replace(/[\r\n]/g,' ').slice(0,180),texto,html});
 return {...r,...(r.enviado?{destinatariosConfirmados:destinatarios}:{})};
}
