import {readFile} from 'node:fs/promises';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {uuid,exigir} from './dominio.mjs';
/** La agenda no convierte a todos los integrantes en destinatarios de correo.
 * Solo miembros activos, autorizados para la sede y asignados a esta tarea.
 */
export async function lideresRecordatorio(c,eventoId){return equipoRecordatorio(c,eventoId,{soloLideres:true});}
export async function equipoRecordatorio(c,eventoId,{soloLideres=false,invitarMandos=false}={}){
 uuid(eventoId);
 const [us]=await c.execute(`SELECT DISTINCT u.actor_id,u.nombre,u.correo FROM ims_cm_evento e
 JOIN ims_cm_acceso ac ON ac.sede=e.sede
 JOIN ims_op_actor a ON a.id=ac.actor_id AND a.activo=1
 JOIN ims_cm_perfil pf ON pf.actor_id=a.id AND pf.rol IN (${soloLideres?"'LIDER'":"'ADMIN','COORDINADOR','LIDER','OPERARIO'"})
 JOIN ims_auth_usuario u ON u.actor_id=a.id
 WHERE e.id=? AND e.eliminado=0 AND (${invitarMandos&&!soloLideres?"pf.rol IN ('ADMIN','LIDER','COORDINADOR') OR ":""}e.responsable_id=a.id OR EXISTS(
 SELECT 1 FROM ims_cm_equipo q WHERE q.evento_id=e.id AND q.actor_id=a.id AND q.estado IN ('ACTIVO','FINALIZADO')))
 ORDER BY u.correo LIMIT 101`,[eventoId]);return us;
}
export async function destinatariosRecordatorio(pool,p,eventoId){
 uuid(eventoId);return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p),[[e]]=await c.execute('SELECT sede FROM ims_cm_evento WHERE id=? AND eliminado=0',[eventoId]);
  exigir(pf.permisos.recordatorios&&e&&pf.sedes.includes(e.sede),'SIN_PERMISO','Tarea no autorizada.');
  return {destinatarios:await equipoRecordatorio(c,eventoId),alcance:'EQUIPO_ASIGNADO_ACTIVO'};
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
 const html='<div lang="es" style="background:#edf3fa;padding:24px 12px;font:14px Arial,sans-serif;color:#172e51"><table role="presentation" style="max-width:600px;width:100%;margin:auto;background:#fff;border-collapse:collapse;border:1px solid #dce5f2"><tr><td style="padding:24px;border-top:5px solid #006ed4">'+
  '<img src="cid:marca-ims" width="140" alt="ITSANET"><p style="color:#496183;font-size:12px;letter-spacing:1px">INVENTORY MANAGEMENT SYSTEM</p>'+
  '<h1 style="font-size:22px;line-height:1.3;color:#0e2c6b;margin:16px 0 8px">'+escapar(opciones.titulo||'Inventario pendiente · acción requerida')+'</h1><p style="font-size:18px;font-weight:bold;margin:8px 0">'+escapar(cliente)+' · '+escapar(sede)+'</p><h2 style="font-size:15px;font-weight:normal">'+escapar(titulo)+'</h2><p style="line-height:1.6">'+escapar(introduccion)+'</p>'+
  '<table style="width:100%;background:#edf3ff;border-collapse:collapse;font-size:14px">'+filas+'</table>'+
  (observacion?'<p style="padding:12px;border-left:3px solid #006ed4;background:#f4f7fb"><b>Detalle de la tarea</b><br>'+escapar(observacion)+'</p>':'')+
  '<div style="padding:16px;margin-top:18px;border:1px solid #b9d8ff;border-radius:8px"><strong>Siguiente paso</strong><p style="line-height:1.6;margin-bottom:0">'+escapar(pie)+'</p></div><p style="font-size:12px;color:#496183;margin-top:24px">'+marca+'<br>Consulta el estado actualizado en Centro de Mando → Cronograma operativo.</p></td></tr></table></div>';
 const logo=await readFile(new URL('./itsa-correo.png',import.meta.url),'base64');
 return {texto,html,logo};
}
