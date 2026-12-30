import {diaEcuador,finalEvento,sumarDias,hash} from './dominio.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
import {encolarCambioCalendario} from './agenda-automatica.mjs';

const fecha=x=>x instanceof Date?x.toISOString().slice(0,10):x;
export const viernes=hoy=>new Date(hoy+'T12:00Z').getUTCDay()===5;
export const pendienteSQL=`(NOT EXISTS(SELECT 1 FROM ims_cm_vinculo sv WHERE sv.evento_id=e.id)
 OR EXISTS(SELECT 1 FROM ims_cm_vinculo sv JOIN ims_op_inventario si ON si.id=sv.inventario_id
 WHERE sv.evento_id=e.id AND si.sede=e.sede AND si.estado IN ('EN_PROCESO','EN_VALIDACION')))`;
export function prorroga(e,hoy){
 if(e.eliminado||e.estado!=='En curso'||e.prorrogado)return null;
 const fin=finalEvento({...e,fecha_inicio:fecha(e.fecha_inicio),fecha_fin:fecha(e.fecha_fin)});
 const nuevo=sumarDias(fin,2);
 if(fin>=hoy||nuevo<hoy)return null;
 const duracion=1+(Date.parse(nuevo)-Date.parse(fecha(e.fecha_inicio)))/86400000;
 return duracion<=3660?{fin,nuevo,duracion}:null;
}
export async function extenderEventos(c,p,pf,clave,hoy){
 if(pf.rol!=='ADMIN'||!pf.sedes.length)return;
 // No reprogramar en masa el histórico anterior a la ventana de prórroga.
 const [eventos]=await c.execute(`SELECT e.id,e.fecha_inicio,e.fecha_fin,e.duracion,e.estado,e.version FROM ims_cm_evento e
 WHERE e.sede IN (${pf.sedes.map(()=>'?')}) AND e.eliminado=0 AND e.estado='En curso'
 AND COALESCE(e.fecha_fin,DATE_ADD(e.fecha_inicio,INTERVAL (e.duracion-1) DAY)) BETWEEN ? AND ?
 AND ${pendienteSQL} ORDER BY e.id FOR UPDATE`,[...pf.sedes,sumarDias(hoy,-2),sumarDias(hoy,-1)]);
 for(const e of eventos){
  const plan=prorroga(e,hoy);if(!plan)continue;
  const id=uuidEstable('prorroga-calendario',e.id);
  const [[prev]]=await c.execute("SELECT 1 FROM ims_cm_auditoria WHERE tipo='prorroga-calendario' AND operacion_id=? LIMIT 1",[id]);
  if(prev)continue;
  const [r]=await c.execute("UPDATE ims_cm_evento SET fecha_fin=?,duracion=?,version=version+1 WHERE id=? AND version=? AND estado='En curso' AND eliminado=0",[plan.nuevo,plan.duracion,e.id,e.version]);
  if(!r.affectedRows)continue;
  const dato={eventoId:e.id,...plan};
  await c.execute("INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,'prorroga-calendario',?,?,?,?)",[p.actorId,id,hash(dato),JSON.stringify(dato),JSON.stringify({fin:plan.fin}),JSON.stringify({fin:plan.nuevo})]);
  await encolarCambioCalendario(c,e.id,clave);
 }
}
const lideres=`SELECT DISTINCT u.actor_id,u.correo FROM ims_cm_acceso a JOIN ims_cm_perfil p ON p.actor_id=a.actor_id
 JOIN ims_op_actor o ON o.id=a.actor_id JOIN ims_auth_usuario u ON u.actor_id=o.id
 WHERE a.sede=? AND (a.sede='UIO' OR LOWER(TRIM(u.correo))<>'inventariosuio@itsanet.com') AND o.activo=1 AND p.rol='LIDER' AND u.correo LIKE '%@%'`;
export async function programarViernes(c,p,pf,hoy){
 if(!viernes(hoy)||!pf.permisos.recordatorios)return;
 for(const sede of pf.sedes){
  const [us]=await c.execute(lideres,[sede]);
  for(const u of us){
   const id=uuidEstable('resumen-viernes',[hoy,sede,u.actor_id]);
   await c.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,parametros,resultado) VALUES (?,?,'RESUMEN_VIERNES',?,'{}') ON DUPLICATE KEY UPDATE id=id",[id,p.actorId,JSON.stringify({hoy,sede,actor:u.actor_id})]);
  }
 }
}
export async function enviarViernes(c,job,s,pf,correo,hoy=diaEcuador()){
 const omitir={omitido:true,motivo:'SIN_PENDIENTES_VIGENTES'};
 if(!viernes(hoy)||s.hoy!==hoy||!pf.permisos.recordatorios||!pf.sedes.includes(s.sede))return omitir;
 const [[u]]=await c.execute(lideres+' AND u.actor_id=?',[s.sede,s.actor]);if(!u)return omitir;
 const [rs]=await c.execute(`SELECT i.codigo_operativo titulo,IF(i.estado='EN_VALIDACION','Pre-entrega','En proceso') situacion
 FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id
 WHERE i.sede=? AND i.estado IN ('EN_PROCESO','EN_VALIDACION') AND n.borrador=0 AND n.fecha_inicio<=?
 UNION ALL SELECT e.titulo,e.estado FROM ims_cm_evento e WHERE e.sede=? AND e.eliminado=0 AND e.estado IN ('En curso','Pausado')
 AND e.fecha_inicio<=? AND NOT EXISTS(SELECT 1 FROM ims_cm_vinculo v WHERE v.evento_id=e.id) ORDER BY titulo`,[s.sede,hoy,s.sede,hoy]);
 if(!rs.length)return omitir;
 const texto=['Pendientes de entrega · '+s.sede+' · '+hoy,'Los inventarios abiertos no entran al consolidado de entregados.',
 ...rs.map(r=>r.titulo+' · '+r.situacion),'En IMS abre el análisis, revisa faltantes, sobrantes y pendientes. Completa el conteo o confirma Entregado con los resultados actuales. Finaliza las tareas de Slotting concluidas.'].join('\n');
 return correo({id:job.id,destinatarios:[u.correo],asunto:'IMS · Pendientes de entrega · '+s.sede+' · '+hoy,texto});
}
