import {exigir,fecha} from './dominio.mjs';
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

export async function plazosAbiertos(c,sedes,id=null){
 if(!sedes.length)return [];
 const [rows]=await c.execute(`SELECT a.operacion_id id,a.actor_id autor,e.responsable_id,
 COALESCE(i.sede,e.sede) sede,COALESCE(i.codigo_operativo,e.titulo) titulo,
 JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.limite')) limite,
 i.id inventarioId,e.id eventoId
 FROM ims_cm_auditoria a
 LEFT JOIN ims_op_inventario i ON i.id=CONVERT(JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.inventarioId')) USING ascii) COLLATE ascii_bin
 LEFT JOIN ims_cm_evento e ON e.id=CONVERT(JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.eventoId')) USING ascii) COLLATE ascii_bin
 WHERE a.tipo='plazo' AND COALESCE(i.sede,e.sede) IN (${sedes.map(()=>'?').join(',')})
 AND ((i.id IS NOT NULL AND i.estado IN ('EN_PROCESO','EN_VALIDACION'))
 OR (i.id IS NULL AND e.eliminado=0 AND e.estado NOT IN ('Entregado','Cancelado','Cerrado sin consolidar')
 AND (NOT EXISTS(SELECT 1 FROM ims_cm_vinculo v WHERE v.evento_id=e.id)
 OR EXISTS(SELECT 1 FROM ims_cm_vinculo v JOIN ims_op_inventario n ON n.id=v.inventario_id WHERE v.evento_id=e.id AND n.estado IN ('EN_PROCESO','EN_VALIDACION')))))
 ${id?'AND a.operacion_id=?':''}`,id?[...sedes,id]:sedes);
 return rows;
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
 const r=await correo({id:job.id,destinatarios,asunto:'Plazo vencido · '+x.sede+' · '+x.titulo.replace(/[\r\n]/g,' ').slice(0,180),texto:[x.inventarioId?'Inventario':'Evento',x.titulo,x.sede,'Límite en Ecuador '+x.limite.replace('T',' '),'Revisa el avance en IMS.'].join('\n')});
 return {...r,...(r.enviado?{destinatariosConfirmados:destinatarios}:{})};
}
