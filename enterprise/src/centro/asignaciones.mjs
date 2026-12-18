import {leerPoliticaUI,modulosEfectivos} from './politica-ui.mjs';
import {randomUUID} from 'node:crypto';
import {exigir,uuid,hash} from './dominio.mjs';

const acceso=`JOIN ims_op_inventario i ON i.id=e.inventario_id
 JOIN ims_nat_inventario n ON n.inventario_id=i.id AND n.borrador=0
 JOIN ims_cm_acceso ac ON ac.sede=i.sede
 JOIN ims_cm_perfil p ON p.actor_id=ac.actor_id AND p.rol='OPERARIO' AND p.rol_wms='OPERADOR'
 JOIN ims_op_actor a ON a.id=p.actor_id AND a.activo=1
 JOIN ims_auth_usuario u ON u.actor_id=a.id`;
const vigente=`e.tipo='asignacion-directa' AND i.estado='EN_PROCESO'
 AND JSON_CONTAINS(e.resultado,JSON_QUOTE(a.id),'$.operarios')
 AND EXISTS(SELECT 1 FROM ims_op_permiso pe JOIN ims_nat_perfil np ON np.inventario_id=pe.inventario_id AND np.actor_id=pe.actor_id AND np.cliente_id=pe.cliente_id
 WHERE pe.actor_id=a.id AND pe.inventario_id=i.id AND pe.puede_contar=1 AND np.rol='OPERADOR')`;

export async function asignarDirectos(c,actor,s,r){
 const ids=s.operarios??[];
 exigir(Array.isArray(ids)&&ids.length<=100&&new Set(ids).size===ids.length);
 if(!ids.length)return;
 exigir(s.vinculacion==='NINGUNO','SOLICITUD_INVALIDA','Usa el equipo del evento si existe un vínculo.');
 const [usuarios]=await c.execute(`SELECT p.actor_id FROM ims_cm_perfil p JOIN ims_op_actor a ON a.id=p.actor_id
 JOIN ims_cm_acceso ac ON ac.actor_id=a.id JOIN ims_op_inventario i ON i.sede=ac.sede AND i.id=?
 WHERE a.activo=1 AND p.rol='OPERARIO' AND p.rol_wms='OPERADOR'
 AND p.actor_id IN (${ids.map(()=>'?').join(',')}) FOR SHARE`,[r.inventarioId,...ids.map(uuid)]);
 exigir(usuarios.length===ids.length,'SOLICITUD_INVALIDA','Verifica que cada operario esté activo, autorizado en la sede y tenga permiso de captura.');
 const {politica}=await leerPoliticaUI(c);
 exigir(ids.every(id=>{
  const m=modulosEfectivos(politica,'OPERARIO',id);
  return m.conteo&&m.notificaciones;
 }),'SOLICITUD_INVALIDA','El equipo seleccionado requiere conteo y notificaciones habilitados.');
 const datos={operarios:ids};
 await c.execute("INSERT INTO ims_nat_evento(actor_id,operacion_id,tipo,inventario_id,payload_sha256,resultado,antes,despues) VALUES (?,?,'asignacion-directa',?,?,?,'null',?)",[actor,randomUUID(),r.inventarioId,hash(datos),JSON.stringify(datos),JSON.stringify(datos)]);
 if(!r.borrador)await encolarAsignaciones(c,r.inventarioId);
}

export async function encolarAsignaciones(c,id){
 const [filas]=await c.execute(`SELECT e.actor_id,a.id destinatario FROM ims_nat_evento e ${acceso}
 WHERE e.inventario_id=? AND u.correo LIKE '%@%' AND ${vigente}`,[id]);
 for(const f of filas)await c.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,parametros,resultado) VALUES (?,?,'ASIGNACION_DIRECTA',?,'{}')",[randomUUID(),f.actor_id,JSON.stringify({inventarioId:id,destinatario:f.destinatario})]);
}

export async function misAsignaciones(c,actor){
 const [filas]=await c.execute(`SELECT i.id,i.codigo_operativo,i.sede,e.creado_en FROM ims_nat_evento e ${acceso}
 WHERE a.id=? AND ${vigente} ORDER BY e.creado_en DESC,i.id LIMIT 100`,[actor]);
 return filas;
}

export async function enviarAsignacion(pool,job,s,publicUrl,correo){
 const [[r]]=await pool.execute(`SELECT i.codigo_operativo,i.sede,u.correo FROM ims_nat_evento e ${acceso}
 WHERE e.inventario_id=? AND a.id=? AND e.actor_id=? AND u.correo LIKE '%@%' AND ${vigente}`,[s.inventarioId,s.destinatario,job.actor_id]);
 if(!r)return {omitido:true,motivo:'ASIGNACION_NO_VIGENTE'};
 const {politica}=await leerPoliticaUI(pool);
 const m=modulosEfectivos(politica,'OPERARIO',s.destinatario);
 if(!m.conteo||!m.notificaciones)return {omitido:true,motivo:'MODULO_DESACTIVADO'};
 const codigo=r.codigo_operativo.replace(/[\r\n]/g,' '),url=new URL('/ims?inventario='+encodeURIComponent(s.inventarioId),publicUrl);
 return correo({id:job.id,destinatarios:[r.correo],asunto:'Inventario asignado · '+r.sede+' · '+codigo,
  texto:'Se te asignó el conteo de '+codigo+' en la sede '+r.sede+'.\n\nAbre el inventario con tu cuenta de IMS.\n'+url.href});
}
