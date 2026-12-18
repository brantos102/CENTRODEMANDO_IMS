import {exigir,uuid,hash} from './dominio.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';

export const lector=rol=>['COORDINADOR','AUDITOR'].includes(rol);
export function rutaLectura(metodo,ruta){
 return metodo==='GET'&&['perfil','consulta-clientes'].includes(ruta)||metodo==='POST'&&['clave','resolver-cuenta'].includes(ruta);
}

// Un registro por modificación dentro de la transacción de perfil. La ausencia de
// una asignación nunca equivale a acceso a todos los clientes de la sede.
export async function guardarClientes(c,p,pf,s,id){
 const ids=s.clientesLectura??[];
 exigir(Array.isArray(ids)&&new Set(ids).size===ids.length,'SOLICITUD_INVALIDA','Revisa los clientes elegidos.');
 exigir(!ids.length||pf.rol==='ADMIN'&&lector(s.rol),'SIN_PERMISO','Solo administración puede asignar clientes de consulta.');
 if(ids.length){
  ids.forEach(uuid);
  const [clientes]=await c.execute('SELECT id FROM ims_op_cliente WHERE id IN ('+ids.map(()=>'?').join(',')+')',ids);
  exigir(clientes.length===ids.length,'SOLICITUD_INVALIDA','Un cliente ya no existe.');
 }
 const ref={actorId:id,clientes:ids};
 await c.execute("INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,?,?,?,'null','null')",
 [p.actorId,uuidEstable('acceso-clientes',[s.operacionId,id]),'lectura:'+id,hash(ref),JSON.stringify(ref)]);
}
export async function asignaciones(c,actores){
 if(!actores.length)return new Map();
 const [rows]=await c.execute(`SELECT resultado FROM (SELECT resultado,ROW_NUMBER() OVER(PARTITION BY tipo ORDER BY creado_en DESC,operacion_id DESC) orden
 FROM ims_cm_auditoria WHERE tipo IN (${actores.map(()=>'?').join(',')})) a WHERE orden=1`,actores.map(id=>'lectura:'+id));
 return new Map(rows.map(row=>{const {actorId,clientes}=JSON.parse(row.resultado);return [actorId,clientes];}));
}
export async function consultarClientes(c,p,pf,q){
 exigir(lector(pf.rol)&&pf.modulos.centro!==false&&!pf.cambiar_clave,'SIN_PERMISO','Consulta no autorizada.');
 const ids=(await asignaciones(c,[p.actorId])).get(p.actorId)||[];
 if(!ids.length||!pf.sedes.length){exigir(!q.inventario&&!q.cliente,'SIN_PERMISO','Sin clientes asignados.');return {inventarios:[],clientes:[]};}
 const detalle=!!q.inventario;
 if(detalle){uuid(q.inventario);uuid(q.cliente);}
 if(q.cliente)exigir(ids.includes(q.cliente),'SIN_PERMISO','Cliente no autorizado.');
 const clientes=q.cliente?[q.cliente]:ids;
 const valores=[...pf.sedes,...clientes];
 const base=`FROM ims_op_inventario i JOIN ims_op_inventario_cliente ic ON ic.inventario_id=i.id
 JOIN ims_op_cliente cl ON cl.id=ic.cliente_id
 LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id
 JOIN ims_op_linea l ON l.inventario_id=i.id AND l.cliente_id=ic.cliente_id`;
 const alcance=`i.sede IN (${pf.sedes.map(()=>'?').join(',')}) AND ic.cliente_id IN (${clientes.map(()=>'?').join(',')}) AND COALESCE(n.borrador,0)=0`;
 if(detalle){
  if(q.cursor)uuid(q.cursor);
  const buscar=(q.buscar||'').trim();
  exigir(buscar.length<=120);
  const [rows]=await c.execute(`SELECT l.id,l.sku,d.descripcion,d.posicion,d.lote,d.serie,x.depot,l.conteo_1,l.conteo_2,l.conteo_final
   ${base} LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id LEFT JOIN ims_nat_linea x ON x.linea_id=l.id
   WHERE ${alcance} AND i.id=? AND l.id>? ${buscar?"AND (LOCATE(?,l.sku)>0 OR LOCATE(?,d.posicion)>0 OR LOCATE(?,d.serie)>0)":''}
   ORDER BY l.id LIMIT 101`,[...valores,q.inventario,q.cursor||'',...(buscar?[buscar,buscar,buscar]:[])]);
  return {lineas:rows.slice(0,100),siguiente:rows.length>100?rows[99].id:null};
 }
 // El código operativo de un documento mixto puede contener nombres ajenos.
 const [inventarios]=await c.execute(`SELECT i.id,i.sede,i.estado,ic.cliente_id,cl.nombre cliente,n.fecha_inicio,n.fecha_entrega,
 CASE WHEN EXISTS(SELECT 1 FROM ims_op_inventario_cliente otro WHERE otro.inventario_id=i.id AND otro.cliente_id<>ic.cliente_id)
 THEN CONCAT('Mixto · ',LEFT(i.id,8)) ELSE i.codigo_operativo END codigo,
 COUNT(*) total,COUNT(l.conteo_1) contadas,COUNT(l.conteo_2) recontadas,COUNT(l.conteo_final) finales
 ${base} WHERE ${alcance} GROUP BY i.id,i.sede,i.estado,ic.cliente_id,cl.nombre,n.fecha_inicio,n.fecha_entrega,i.codigo_operativo
 ORDER BY n.fecha_inicio DESC,i.id,cl.nombre`,valores);
 const [catalogo]=await c.execute('SELECT id,nombre FROM ims_op_cliente WHERE id IN ('+ids.map(()=>'?').join(',')+') ORDER BY nombre',ids);
 return {inventarios,clientes:catalogo};
}
