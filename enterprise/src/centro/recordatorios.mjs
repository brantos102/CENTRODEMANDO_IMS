import {readFile} from 'node:fs/promises';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {uuid,exigir} from './dominio.mjs';
/** La agenda no convierte a todos los integrantes en destinatarios de correo.
    Quien accede con usuario en vez de correo -operarios sin buzon corporativo-
    queda fuera de los envios: no hay a donde escribirle.
 * Equipo activo y líderes de la sede. Los demás mandos dependen de Calendar.
 */
export async function lideresRecordatorio(c,eventoId){return equipoRecordatorio(c,eventoId,{soloLideres:true});}
export async function equipoRecordatorio(c,eventoId,{soloLideres=false,invitarMandos=false}={}){
 uuid(eventoId);
 const [us]=await c.execute(`SELECT DISTINCT u.actor_id,u.nombre,u.correo,pf.rol FROM ims_cm_evento e
 JOIN ims_cm_acceso ac ON ac.sede=e.sede
 JOIN ims_op_actor a ON a.id=ac.actor_id AND a.activo=1
 JOIN ims_cm_perfil pf ON pf.actor_id=a.id AND pf.rol IN (${soloLideres?"'LIDER'":"'ADMIN','COORDINADOR','LIDER','OPERARIO'"})
 JOIN ims_auth_usuario u ON u.actor_id=a.id
 WHERE e.id=? AND u.correo LIKE '%@%' AND e.eliminado=0 AND (pf.rol='LIDER' OR ${invitarMandos&&!soloLideres?"pf.rol IN ('ADMIN','LIDER','COORDINADOR') OR ":""}e.responsable_id=a.id OR EXISTS(
 SELECT 1 FROM ims_cm_equipo q WHERE q.evento_id=e.id AND q.actor_id=a.id AND q.estado='ACTIVO'))
 ORDER BY u.correo LIMIT 101`,[eventoId]);return filtrarInvitados(c,eventoId,us);
}
export async function destinatariosRecordatorio(pool,p,eventoId){
 uuid(eventoId);return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p),[[e]]=await c.execute('SELECT sede,estado,responsable_id FROM ims_cm_evento WHERE id=? AND eliminado=0',[eventoId]);
  exigir(puedeAvisar(pf,p.actorId,e)&&tareaAbierta(e),'SIN_PERMISO','Tarea no autorizada.');
  return {destinatarios:await equipoRecordatorio(c,eventoId),invitables:(await invitables(c,eventoId)).map(({actor_id,nombre,rol})=>({actor_id,nombre,rol})),alcance:'EQUIPO_Y_LIDERES_SEDE'};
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

// La asignación para notificaciones nunca otorga permisos de inventario.
export function puedeAvisar(pf,actor,e){
 return !!e&&!e.eliminado&&pf.sedes.includes(e.sede)&&pf.modulos?.notificaciones!==false&&
  (pf.permisos.recordatorios||pf.rol==='OPERARIO'&&pf.rol_wms!=='AUDITOR'&&e.responsable_id===actor);
}
export const tareaAbierta=e=>!e.eliminado&&!['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado);
export const sinAsignarSQL=`e.eliminado=0 AND e.estado='Pendiente' AND e.avance=0 AND e.responsable_id IS NULL AND TRIM(e.responsable_nombre)=''
 AND NOT EXISTS(SELECT 1 FROM ims_cm_equipo q WHERE q.evento_id=e.id AND q.estado='ACTIVO')
 AND NOT EXISTS(SELECT 1 FROM ims_cm_vinculo v WHERE v.evento_id=e.id)`;
export async function requiereInicio(c,id){
 const [[fila]]=await c.execute('SELECT e.id FROM ims_cm_evento e WHERE e.id=? AND '+sinAsignarSQL,[id]);
 return !!fila;
}

// Los invitados adicionales reciben una invitación breve sin notas ni acceso al inventario.
export async function invitables(c,eventoId){
 const [rows]=await c.execute(`SELECT u.actor_id,u.nombre,u.correo,pf.rol FROM ims_cm_evento e
 JOIN ims_cm_acceso ac ON ac.sede=e.sede JOIN ims_op_actor a ON a.id=ac.actor_id AND a.activo=1
 JOIN ims_auth_usuario u ON u.actor_id=a.id JOIN ims_cm_perfil pf ON pf.actor_id=a.id
 WHERE e.id=? AND u.correo LIKE '%@%' AND e.eliminado=0 AND pf.rol IN ('ADMIN','COORDINADOR','OPERARIO')
 AND NOT (e.responsable_id <=> a.id)
 AND NOT EXISTS(SELECT 1 FROM ims_cm_equipo q WHERE q.evento_id=e.id AND q.actor_id=a.id AND q.estado='ACTIVO')
 ORDER BY u.nombre`,[eventoId]);
 return filtrarInvitados(c,eventoId,rows);
}

import {lector,asignaciones} from './consulta-clientes.mjs';
async function filtrarInvitados(c,eventoId,usuarios){
 const lectores=usuarios.filter(u=>lector(u.rol));
 if(!lectores.length)return usuarios;
 const permisos=await asignaciones(c,lectores.map(u=>u.actor_id));
 const [clientes]=await c.execute(`SELECT DISTINCT cl.id FROM ims_cm_evento e
 JOIN ims_op_cliente cl ON cl.nombre=e.cliente WHERE e.id=?`,[eventoId]);
 if(clientes.length!==1)return usuarios.filter(u=>!lector(u.rol));
 const [vinculos]=await c.execute(`SELECT DISTINCT ic.cliente_id FROM ims_cm_vinculo v
 LEFT JOIN ims_op_inventario_cliente ic ON ic.inventario_id=v.inventario_id WHERE v.evento_id=?`,[eventoId]);
 const ids=[clientes[0].id,...vinculos.map(i=>i.cliente_id)];
 return usuarios.filter(u=>!lector(u.rol)||ids.every(id=>permisos.get(u.actor_id)?.includes(id)));
}
