import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir,uuid,texto} from './dominio.mjs';
async function acceso(c,p,id){const pf=await perfilCentro(c,p),[[r]]=await c.execute('SELECT i.sede FROM ims_op_inventario i JOIN ims_op_permiso pe ON pe.inventario_id=i.id AND pe.actor_id=? WHERE i.id=? LIMIT 1',[p.actorId,uuid(id)]);exigir(r&&pf.sedes.includes(r.sede),'SIN_PERMISO','Inventario no autorizado.');return pf;}
export async function presenciaInventario(pool,p,s,{guardar=false}={}){return transaccionOperativa(pool,p,async c=>{await acceso(c,p,s.inventarioId);if(guardar){const pos=texto(s.posicion||'',255);if(pos){const [[r]]=await c.execute('SELECT 1 n FROM ims_op_linea l JOIN ims_op_permiso pe ON pe.inventario_id=l.inventario_id AND pe.cliente_id=l.cliente_id AND pe.actor_id=? JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=? AND TRIM(d.posicion)=? LIMIT 1',[p.actorId,s.inventarioId,pos]);exigir(r,'SIN_PERMISO','Ubicación no autorizada en este inventario.');}await c.execute('INSERT INTO ims_cm_presencia(actor_id,inventario_id,posicion) VALUES (?,?,?) ON DUPLICATE KEY UPDATE posicion=VALUES(posicion),actualizado_en=CURRENT_TIMESTAMP(6)',[p.actorId,s.inventarioId,pos]);
 if(s.lineaId){
  const [[valida]]=await c.execute(`SELECT l.id FROM ims_op_linea l JOIN ims_op_permiso a ON a.inventario_id=l.inventario_id AND a.cliente_id=l.cliente_id AND a.actor_id=? AND a.puede_contar=1
   JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=? AND l.id=? AND TRIM(d.posicion)=?`,[p.actorId,s.inventarioId,uuid(s.lineaId),pos]);
  exigir(valida,'SIN_PERMISO','Línea de conteo no autorizada.');
  await c.execute('INSERT INTO ims_cm_presencia_linea(actor_id,inventario_id,linea_id) VALUES (?,?,?) ON DUPLICATE KEY UPDATE linea_id=VALUES(linea_id)',[p.actorId,s.inventarioId,s.lineaId]);
 }else await c.execute('DELETE FROM ims_cm_presencia_linea WHERE actor_id=? AND inventario_id=?',[p.actorId,s.inventarioId]);
 }
 const [rows]=await c.execute(`SELECT DISTINCT pr.actor_id,u.nombre,pr.posicion,pr.actualizado_en,CASE WHEN permiso.actor_id IS NOT NULL THEN linea.sku END sku FROM ims_cm_presencia pr JOIN ims_op_actor a ON a.id=pr.actor_id AND a.activo=1 JOIN ims_auth_usuario u ON u.actor_id=pr.actor_id LEFT JOIN ims_cm_presencia_linea pl ON pl.actor_id=pr.actor_id AND pl.inventario_id=pr.inventario_id
 LEFT JOIN ims_op_linea linea ON linea.id=pl.linea_id AND linea.inventario_id=pr.inventario_id
 LEFT JOIN ims_op_permiso permiso ON permiso.actor_id=? AND permiso.inventario_id=linea.inventario_id AND permiso.cliente_id=linea.cliente_id
 WHERE pr.inventario_id=? AND pr.actualizado_en>UTC_TIMESTAMP(6)-INTERVAL 90 SECOND AND EXISTS(SELECT 1 FROM ims_op_permiso yo JOIN ims_op_permiso otro ON otro.inventario_id=yo.inventario_id AND otro.cliente_id=yo.cliente_id WHERE yo.actor_id=? AND yo.inventario_id=pr.inventario_id AND otro.actor_id=pr.actor_id) AND (pr.posicion='' OR EXISTS(SELECT 1 FROM ims_op_linea vl JOIN ims_op_permiso vp ON vp.inventario_id=vl.inventario_id AND vp.cliente_id=vl.cliente_id AND vp.actor_id=? JOIN ims_op_detalle_linea vd ON vd.linea_id=vl.id WHERE vl.inventario_id=pr.inventario_id AND TRIM(vd.posicion)=pr.posicion)) ORDER BY u.nombre LIMIT 100`,[p.actorId,s.inventarioId,p.actorId,p.actorId]);const [[avance]]=await c.execute('SELECT COUNT(*) lineas,SUM(l.conteo_1 IS NOT NULL) contadas FROM ims_op_linea l JOIN ims_op_permiso pe ON pe.inventario_id=l.inventario_id AND pe.cliente_id=l.cliente_id AND pe.actor_id=? WHERE l.inventario_id=?',[p.actorId,s.inventarioId]);
 // No exponer cantidades ni observaciones en el canal de conteo ciego.
 const actividad=[];
 for(const captura of [true,false]){
  const [ultimas]=await c.execute(`SELECT DATE_FORMAT(e.creado_en,'%Y-%m-%dT%H:%i:%s.%fZ') creado_en,u.nombre,l.sku,d.posicion,
   ${captura?"CONCAT('C',JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.etapa')))":"CASE WHEN e.tipo='nota' THEN 'Notas actualizadas' WHEN e.tipo='ajustar' THEN 'Ajuste registrado' WHEN JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.desdeEtapa'))='2' THEN 'C2 y C3 anulados' ELSE 'Conteos anulados' END"} accion
   FROM ${captura?'ims_op_operacion':'ims_nat_evento'} e
   JOIN ims_op_linea l ON l.inventario_id=e.inventario_id AND l.id=${captura?'e.linea_id':"JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.lineaId'))"}
   JOIN ims_op_permiso pe ON pe.actor_id=? AND pe.inventario_id=l.inventario_id AND pe.cliente_id=l.cliente_id
   JOIN ims_auth_usuario u ON u.actor_id=e.actor_id LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id
   WHERE e.inventario_id=? ${captura?'':"AND e.tipo IN ('reiniciar','nota','ajustar')"}
   ORDER BY e.creado_en DESC LIMIT 10`,[p.actorId,s.inventarioId]);
  actividad.push(...ultimas);
 }
 actividad.sort((a,b)=>String(b.creado_en).localeCompare(String(a.creado_en)));
 return {inventarioId:s.inventarioId,actividad:actividad.slice(0,10),avance:{lineas:Number(avance.lineas),contadas:Number(avance.contadas||0)},personas:rows,descripcion:'Selección reciente en IMS; no es seguimiento físico ni GPS.'};});}
export async function rankingInventario(pool,p,id){return transaccionOperativa(pool,p,async c=>{await acceso(c,p,id);const [rs]=await c.execute(`SELECT u.actor_id,u.nombre,COUNT(*) capturas,MAX(o.creado_en) ultima_captura FROM ims_op_operacion o JOIN ims_op_linea l ON l.id=o.linea_id AND l.inventario_id=o.inventario_id JOIN ims_op_permiso yo ON yo.actor_id=? AND yo.inventario_id=l.inventario_id AND yo.cliente_id=l.cliente_id JOIN ims_auth_usuario u ON u.actor_id=o.actor_id WHERE o.inventario_id=? GROUP BY u.actor_id,u.nombre ORDER BY capturas DESC,u.nombre LIMIT 100`,[p.actorId,id]);return {inventarioId:id,datos:rs,metrica:'Capturas de productos confirmadas; incluye cantidades cero, no reintentos.'};});}
