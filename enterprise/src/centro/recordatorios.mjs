import {readFile} from 'node:fs/promises';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {uuid,exigir} from './dominio.mjs';
/** La agenda no convierte a todos los integrantes en destinatarios de correo.
 * Solo líderes activos, autorizados para la sede y asignados a esta tarea.
 */
export async function lideresRecordatorio(c,eventoId){
 uuid(eventoId);
 const [us]=await c.execute(`SELECT DISTINCT u.actor_id,u.nombre,u.correo FROM ims_cm_evento e
 JOIN ims_cm_acceso ac ON ac.sede=e.sede
 JOIN ims_op_actor a ON a.id=ac.actor_id AND a.activo=1
 JOIN ims_cm_perfil pf ON pf.actor_id=a.id AND pf.rol='LIDER'
 JOIN ims_auth_usuario u ON u.actor_id=a.id
 WHERE e.id=? AND e.eliminado=0 AND (e.responsable_id=a.id OR EXISTS(
 SELECT 1 FROM ims_cm_equipo q WHERE q.evento_id=e.id AND q.actor_id=a.id AND q.estado='ACTIVO'))
 ORDER BY u.correo LIMIT 101`,[eventoId]);return us;
}
export async function destinatariosRecordatorio(pool,p,eventoId){
 uuid(eventoId);return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p),[[e]]=await c.execute('SELECT sede FROM ims_cm_evento WHERE id=? AND eliminado=0',[eventoId]);
  exigir(pf.permisos.recordatorios&&e&&pf.sedes.includes(e.sede),'SIN_PERMISO','Tarea no autorizada.');
  return {destinatarios:await lideresRecordatorio(c,eventoId),alcance:'LIDERES_ASIGNADOS_ACTIVOS'};
 });
}

export async function contenidoRecordatorio(evento,introduccion,opciones={}){
 const {cliente,titulo,sede,fecha_inicio,responsable_nombre,estado,observacion}=evento;
 const campos=[['Cliente',cliente],['Sede',sede],['Fecha programada',fecha_inicio],['Responsable',responsable_nombre||'Sin asignar'],['Estado',estado]];
 const pie=opciones.pie||'Antes del conteo: confirma tus accesos, el equipo asignado y las posiciones a revisar.';
 const marca='Centro de Mando · ITSANET IMS';
 const texto=[introduccion,'',titulo,...campos.map(([k,v])=>k+': '+v),observacion,'',pie,marca].filter(x=>x!=null).join('\n');
 const escapar=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const filas=campos.map(([k,v])=>'<tr><th align="left" style="padding:7px 12px;color:#0e2c6b">'+k+'</th><td style="padding:7px 12px">'+escapar(v)+'</td></tr>').join('');
 const html='<div lang="es" style="max-width:560px;margin:auto;font:16px Arial,sans-serif;color:#172e51">'+
  '<div style="border-bottom:4px solid #1c58d7;padding:18px 0"><img src="cid:marca-ims" width="140" alt="ITSANET"> <strong>IMS · Centro de Mando</strong></div>'+
  '<p style="color:#0e2c6b">'+escapar(opciones.titulo||'Recordatorio de inventario')+'</p><h2>'+escapar(titulo)+'</h2><p>'+escapar(introduccion)+'</p>'+
  '<table style="width:100%;background:#edf3ff;border-collapse:collapse">'+filas+'</table>'+
  (observacion?'<p>'+escapar(observacion)+'</p>':'')+'<p>'+escapar(pie)+'</p></div>';
 const logo=await readFile(new URL('./itsa-correo.png',import.meta.url),'base64');
 return {texto,html,logo};
}
