import {resumenVisible} from '../mysql/alcance-inventario.mjs';
import {avanceDetalle} from '../dominio/avance-detalle.mjs';
import {consolidadoAsignado} from './consolidado-visor.mjs';
import {construirPlanilla,resumenCodigos} from './planilla.mjs';
import {tablaInventario} from './reportes.mjs';
import {resultadoWms,analisisWms} from '../dominio/analisis-wms.mjs';
import {posicionesWms} from '../dominio/posiciones-wms.mjs';
import {destinoReporte} from './destinos-reportes.mjs';
import {completarABC} from '../mysql/abc.mjs';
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
function completarHistorico(f){
 if(f.legado){
  const h=JSON.parse(f.legado);
  for(const k of ['numero','abc','despacho','partida','categoria','estado_mercancia','motivo','justificacion','resultado_series'])f[k]=h[k]??'';
 }
 delete f.legado;
}
export async function consultarClientes(c,p,pf,q){
 if(q.vista==='libro')return libroAlcance(c,p,pf,q);
 exigir(lector(pf.rol)&&pf.modulos.centro!==false&&!pf.cambiar_clave,'SIN_PERMISO','Consulta no autorizada.');
 const ids=(await asignaciones(c,[p.actorId])).get(p.actorId)||[];
 if(!ids.length||!pf.sedes.length){exigir(!q.inventario&&!q.cliente,'SIN_PERMISO','Sin clientes asignados.');return {inventarios:[],clientes:[]};}
 const detalle=!!q.inventario,excel=q.excel==='1';
 if(excel)exigir(pf.modulos.reportes!==false&&q.cliente&&!q.cursor&&(!q.buscar||q.vista==='consolidado')&&!q.resumenSKU&&!q.agenda&&(detalle||q.entregados==='1'),'SIN_PERMISO','Descarga no autorizada.');
 if(detalle){uuid(q.inventario);uuid(q.cliente);}
 if(q.cliente)exigir(ids.includes(q.cliente),'SIN_PERMISO','Cliente no autorizado.');
 if(q.vista==='consolidado'){
  exigir(q.cliente&&!detalle,'SIN_PERMISO','Selecciona un cliente autorizado.');
  return consolidadoAsignado(c,pf,q,q.cliente);
 }
 if(q.entregados==='1'){
  exigir(q.cliente&&!detalle&&pf.modulos.analitica!==false,'SIN_PERMISO','Selecciona una cuenta autorizada.');
  if(q.cursor)uuid(q.cursor);
  const [rs]=await c.execute(`SELECT t.linea_id_ims,t.sede,t.consolidado_en,t.\`FECHA FINAL\` fecha,
   LEFT(t.inventario_id_ims,8) referencia,t.PRODUCTO sku,t.ABC abc,t.DEPOT teorico,
   t.\`CONTEO FISICO\` fisico,t.DESFASE diferencia,t.\`RESULTADO UNIDADES\` resultado
   FROM ims_indicadores.inventarios_consolidado t
   JOIN ims_op_inventario i ON i.id=t.inventario_id_ims AND i.sede=t.sede AND i.estado='ENTREGADO'
   WHERE t.estado_inventario='ENTREGADO' AND t.cliente_id_ims=? AND t.sede IN (${pf.sedes.map(()=>'?').join(',')})
   AND t.linea_id_ims>? ORDER BY t.linea_id_ims LIMIT ${excel?100001:101}`,[q.cliente,...pf.sedes,q.cursor||'']);
  if(excel)exigir(rs.length<=100000,'SOLICITUD_INVALIDA','El consolidado excede las 100.000 filas.');
  for(const sede of pf.sedes)await completarABC(c,sede,rs.filter(f=>f.sede===sede).map(f=>Object.assign(f,{cliente_id:q.cliente})));
  if(excel)return {filas:rs};
  return {filas:rs.slice(0,100),siguiente:rs.length>100?rs[99].linea_id_ims:null};
 }
 const clientes=q.cliente?[q.cliente]:ids;
 const valores=[...pf.sedes,...clientes];
 if(q.agenda==='1'){
  // El cronograma usa el nombre. No asociar automáticamente nombres ambiguos.
  const [eventos]=await c.execute(`SELECT e.sede,cl.id cliente_id,cl.nombre cliente,e.titulo,e.fecha_inicio,e.fecha_fin,
   e.duracion,e.estado,e.avance,e.responsable_nombre,e.prioridad
   FROM ims_cm_evento e JOIN ims_op_cliente cl ON HEX(TRIM(e.cliente))=HEX(TRIM(cl.nombre))
   WHERE e.eliminado=0 AND e.sede IN (${pf.sedes.map(()=>'?').join(',')})
   AND cl.id IN (${clientes.map(()=>'?').join(',')})
   AND NOT EXISTS (SELECT 1 FROM ims_op_cliente otro WHERE otro.id<>cl.id AND HEX(TRIM(otro.nombre))=HEX(TRIM(cl.nombre)))
   ORDER BY e.fecha_inicio DESC,e.sede,cl.nombre`,valores);
  return {eventos};
 }
 const base=`FROM ims_op_inventario i JOIN ims_op_inventario_cliente ic ON ic.inventario_id=i.id
 JOIN ims_op_cliente cl ON cl.id=ic.cliente_id
 LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id
 JOIN ims_op_linea l ON l.inventario_id=i.id AND l.cliente_id=ic.cliente_id`;
 const alcance=`i.sede IN (${pf.sedes.map(()=>'?').join(',')}) AND ic.cliente_id IN (${clientes.map(()=>'?').join(',')}) AND COALESCE(n.borrador,0)=0`;
 if(detalle){
  if(q.vista){
   exigir(!excel&&['mapa','analisis','series','adicionales','avance'].includes(q.vista),'SOLICITUD_INVALIDA','Vista inválida.');
   const campos=q.vista==='avance'
    ? 'l.id,CAST(l.version AS CHAR) version,l.conteo_2,l.conteo_final,x.ajuste,l.cliente_id,l.sku,d.posicion,x.categoria,COALESCE(x.depot,h.depot) depot,h.datos legado,l.conteo_1'
    : 'i.sede,i.estado,l.cliente_id,l.sku,d.posicion,d.descripcion,d.serie,d.lote,x.abc,x.categoria,COALESCE(x.depot,h.depot) depot,COALESCE(x.ajuste,h.ajuste) ajuste,h.datos legado,l.conteo_1,l.conteo_2,l.conteo_final';
   const [filas]=await c.execute(`SELECT ${campos}
    ${base} LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id LEFT JOIN ims_nat_linea x ON x.linea_id=l.id LEFT JOIN ims_cm_linea_historica h ON h.linea_id=l.id
    WHERE ${alcance} AND i.id=?`,[...valores,q.inventario]);
   exigir(filas.length,'SIN_PERMISO','Inventario no disponible.');
   filas.forEach(completarHistorico);
   if(q.vista==='avance'){
    const ciego=pf.modulos.analitica===false;
    return {...avanceDetalle(filas,ciego),...await resumenVisible(c,q.inventario,filas,ciego)};
   }
   const avance={total:filas.length};
   for(const [k,campo] of [['contadas','conteo_1'],['recontadas','conteo_2'],['finales','conteo_final']])
    avance[k]=filas.filter(f=>f[campo]!=null).length;
   avance.estado=filas[0].estado;
   if(q.vista==='adicionales'){
    if(q.cursor)uuid(q.cursor);
    const [items]=await c.execute('SELECT id,sku,descripcion,posicion,serie,lote,cantidad,observacion,creado_en FROM ims_nat_hallazgo WHERE inventario_id=? AND cliente_id=? AND id>? ORDER BY id LIMIT 101',[q.inventario,q.cliente,q.cursor||'']);
    return {avance,items:items.slice(0,100),siguiente:items.length>100?items[99].id:null};
   }
   if(q.vista==='series'){
    if(q.cursor)uuid(q.cursor);
    const [series]=await c.execute(`SELECT s.id,s.serie,s.posicion,s.creado_en,l.sku FROM ims_nat_serie s
     LEFT JOIN ims_op_linea l ON l.id=s.linea_id AND l.inventario_id=s.inventario_id AND l.cliente_id=s.cliente_id
     WHERE s.inventario_id=? AND s.cliente_id=? AND s.id>? ORDER BY s.id LIMIT 101`,[q.inventario,q.cliente,q.cursor||'']);
    return {avance,series:series.slice(0,100),siguiente:series.length>100?series[99].id:null};
   }
   const posiciones=posicionesWms(filas);
   if(q.vista==='analisis')return {avance,posiciones,analisis:analisisWms(filas),detalle:filas.map(f=>({...f,...resultadoWms(f)}))};
   const sede=filas[0].sede,permitidas=new Set(posiciones.map(p=>p.posicion).filter(Boolean));
   const [catalogo]=await c.execute(`SELECT f.datos FROM ims_cm_catalogo_actual a JOIN ims_cm_catalogo_fila f
    ON f.catalogo_id=a.catalogo_id WHERE a.sede=? AND a.tipo='WTW' ORDER BY f.numero`,[sede]);
   const geometria=[];
   for(const fila of catalogo){
    const {posicion,almacen,bodega,calle,columna,nivel,profundidad,zona,descripcion,origen}=JSON.parse(fila.datos);
    if(!permitidas.has(posicion))continue;
    const {LARGO,ANCHO,ALTO,CALLE,COLUMNA,NIVEL,PROFUNDIDAD,TIPO_POS}=origen?.datos||{};
    geometria.push({sede,posicion,almacen,bodega,calle,columna,nivel,profundidad,zona,descripcion,
     origen:{datos:{LARGO,ANCHO,ALTO,CALLE,COLUMNA,NIVEL,PROFUNDIDAD,TIPO_POS}}});
   }
   const [[layout]]=await c.execute('SELECT l.datos FROM ims_cm_layout_actual a JOIN ims_cm_layout l ON l.id=a.layout_id WHERE a.sede=? AND a.almacen=?',
    [sede,sede==='UIO'?'CD_QUITO1':'CD_GUAYAQUIL1']);
   const personas=await presenciaCoordinador(c,pf,q,geometria,avance.estado);
   return {avance,posiciones,geometria,...(pf.rol==='COORDINADOR'?{personas}:{}),perfil:layout?JSON.parse(layout.datos):null};
  }
  if(q.resumenSKU==='1'){
   exigir(pf.rol==='COORDINADOR','SIN_PERMISO','Solo coordinación.');
   const [incluidos]=await c.execute(`SELECT DISTINCT l.sku,i.sede,cl.nombre,n.fecha_inicio ${base} WHERE ${alcance} AND i.id=? ORDER BY l.sku`,[...valores,q.inventario]);
   exigir(incluidos.length,'SIN_PERMISO','Sin líneas autorizadas.');
   const {sede,nombre,fecha_inicio}=incluidos[0];
   const mes=Number(String(fecha_inicio).slice(5,7));
   const [programados]=await c.execute('SELECT sku,meses FROM ims_cm_codigo WHERE sede=? AND cliente=? ORDER BY sku',[sede,nombre]);
   const sku=new Set(incluidos.map(x=>x.sku));
   const plan=programados.filter(x=>JSON.parse(x.meses).map(Number).includes(mes));
   const [detalle]=await c.execute(`SELECT l.sku,l.cliente_id,l.conteo_1,l.conteo_2,l.conteo_final,d.unidad,x.abc,COALESCE(x.depot,h.depot) depot,x.categoria,COALESCE(x.ajuste,h.ajuste) ajuste,h.datos legado
    ${base} LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id LEFT JOIN ims_nat_linea x ON x.linea_id=l.id LEFT JOIN ims_cm_linea_historica h ON h.linea_id=l.id
    WHERE ${alcance} AND i.id=?`,[...valores,q.inventario]);
   detalle.forEach(completarHistorico);
   await completarABC(c,sede,detalle);
   return {codigos:resumenCodigos(detalle),analisis:analisisWms(detalle),incluidos:[...sku],programados:plan.length,fuera:plan.filter(x=>!sku.has(x.sku)).map(x=>x.sku)};
  }
  if(q.cursor)uuid(q.cursor);
  const buscar=(q.buscar||'').trim();
  exigir(buscar.length<=120);
  const [rows]=await c.execute(`SELECT i.sede,cl.nombre cliente,i.estado,
   CASE WHEN EXISTS(SELECT 1 FROM ims_op_inventario_cliente otro WHERE otro.inventario_id=i.id AND otro.cliente_id<>ic.cliente_id)
   THEN NULL ELSE i.codigo_operativo END codigo,h.fecha_inicio legado_inicio,h.fecha_fin legado_fin,x.numero,x.despacho,x.partida,x.categoria,x.estado_mercancia,x.motivo,x.justificacion,l.observacion,l.nueva_posicion,d.unidad,l.cliente_id,l.id,l.sku,d.descripcion,d.posicion,d.lote,d.serie,x.abc,COALESCE(x.depot,h.depot) depot,COALESCE(x.ajuste,h.ajuste) ajuste,h.datos legado,l.conteo_1,l.conteo_2,l.conteo_final
   ${base} LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id LEFT JOIN ims_nat_linea x ON x.linea_id=l.id LEFT JOIN ims_cm_linea_historica h ON h.linea_id=l.id
   WHERE ${alcance} AND i.id=? AND l.id>?${q.posicion?' AND d.posicion=?':''} ${buscar?"AND (LOCATE(?,l.sku)>0 OR LOCATE(?,d.posicion)>0 OR LOCATE(?,d.serie)>0)":''}
   ORDER BY l.id LIMIT ${excel?100001:101}`,[...valores,q.inventario,q.cursor||'',...(q.posicion?[q.posicion]:[]),...(buscar?[buscar,buscar,buscar]:[])]);
  rows.forEach(completarHistorico);
  for(const fila of rows)fila.codigo??='Mixto · '+q.inventario.slice(0,8);
  if(excel){
   exigir(rows.length,'SIN_PERMISO','No hay líneas autorizadas para descargar.');
   exigir(rows.length<=100000,'SOLICITUD_INVALIDA','El inventario excede las 100.000 filas.');
   await completarABC(c,rows[0].sede,rows);
   const [[fechas]]=await c.execute('SELECT fecha_inicio,fecha_entrega FROM ims_nat_inventario WHERE inventario_id=?',[q.inventario]);
   const n={...fechas,codigo_operativo:rows[0].codigo,sede:rows[0].sede,estado:rows[0].estado};
   const [series]=await c.execute('SELECT serie,posicion,linea_id FROM ims_nat_serie WHERE inventario_id=? AND cliente_id=? ORDER BY creado_en,id LIMIT 100001',[q.inventario,q.cliente]);
   const [extras]=await c.execute('SELECT sku,descripcion,posicion,serie,lote,cantidad,observacion,creado_en FROM ims_nat_hallazgo WHERE inventario_id=? AND cliente_id=? ORDER BY creado_en,id LIMIT 100001',[q.inventario,q.cliente]);
   exigir(series.length<=100000&&extras.length<=100000,'SOLICITUD_INVALIDA');
   rows.sort((a,b)=>Number(a.numero)-Number(b.numero));
   for(const f of rows)f.resultado=resultadoWms(f);
   const hojas=construirPlanilla(n,rows,tablaInventario(n,rows),series,extras);
   hojas[3].nombre='ADICIONALES';
   return {lineas:rows,hojas};
  }
  for(const fila of rows)Object.assign(fila,resultadoWms(fila));
  if(rows.length){
   await completarABC(c,rows[0].sede,rows);
   const porId=new Map(rows.slice(0,100).map(l=>[l.id,l]));
   const [acciones]=await c.execute(`SELECT o.linea_id,o.creado_en,u.nombre FROM ims_op_operacion o
    LEFT JOIN ims_auth_usuario u ON u.actor_id=o.actor_id
    WHERE o.inventario_id=? AND o.linea_id IN (${[...porId.keys()].map(()=>'?').join(',')})
    ORDER BY o.creado_en DESC,o.operacion_id DESC`,[q.inventario,...porId.keys()]);
   for(const a of acciones){
    const l=porId.get(a.linea_id);
    if(l&&!l.ultimaOperacion)l.ultimaOperacion={fecha:a.creado_en,usuario:a.nombre};
   }
  }
  const [[avance]]=await c.execute(`SELECT i.estado, COUNT(*) total, COUNT(l.conteo_1) contadas,
   COUNT(l.conteo_2) recontadas, COUNT(l.conteo_final) finales
   ${base} WHERE ${alcance} AND i.id=? GROUP BY i.estado`,[...valores,q.inventario]);
  if(!avance)return {lineas:[],siguiente:null};
  return {avance,lineas:rows.slice(0,100),siguiente:rows.length>100?rows[99].id:null};
 }
 // Solo se agregan las líneas de la sede y el cliente autorizados. Igual criterio que fisicoWms.
 const fisico='(CASE WHEN l.conteo_2 IS NULL OR l.conteo_final IS NULL OR l.conteo_1=l.conteo_2 THEN l.conteo_1 ELSE l.conteo_final END + COALESCE(mx.ajuste,mh.ajuste,0))';
 const evaluable="l.conteo_1 IS NOT NULL AND TRIM(l.sku)<>'' AND UPPER(TRIM(COALESCE(mx.categoria,'')))<>'DIF_INV'";
 const resumen=pf.rol==='COORDINADOR'&&pf.modulos.analitica!==false;
 // El código operativo de un documento mixto puede contener nombres ajenos.
 const [inventarios]=await c.execute(`SELECT i.id,i.sede,i.estado,ic.cliente_id,cl.nombre cliente,n.fecha_inicio,n.fecha_entrega,
 CASE WHEN EXISTS(SELECT 1 FROM ims_op_inventario_cliente otro WHERE otro.inventario_id=i.id AND otro.cliente_id<>ic.cliente_id)
 THEN NULL ELSE i.codigo_operativo END codigo,
 COUNT(*) total,COUNT(l.conteo_1) contadas,COUNT(l.conteo_2) recontadas,COUNT(l.conteo_final) finales
 ${resumen?`, SUM(CASE WHEN ${evaluable} AND ${fisico}<COALESCE(mx.depot,mh.depot) THEN 1 ELSE 0 END) faltantes,
 SUM(CASE WHEN ${evaluable} AND ${fisico}>COALESCE(mx.depot,mh.depot) THEN 1 ELSE 0 END) sobrantes`:''}
 ${base} ${resumen?'LEFT JOIN ims_nat_linea mx ON mx.linea_id=l.id LEFT JOIN ims_cm_linea_historica mh ON mh.linea_id=l.id':''} WHERE ${alcance} GROUP BY i.id,i.sede,i.estado,ic.cliente_id,cl.nombre,n.fecha_inicio,n.fecha_entrega,i.codigo_operativo
 ORDER BY n.fecha_inicio DESC,i.id,cl.nombre`,valores);
 for(const fila of inventarios)fila.codigo??='Mixto · '+fila.id.slice(0,8);
 const [catalogo]=await c.execute('SELECT id,nombre FROM ims_op_cliente WHERE id IN ('+ids.map(()=>'?').join(',')+') ORDER BY nombre',ids);
 if(pf.sedes.includes('UIO')&&pf.modulos.analitica!==false){
  for(const cliente of catalogo){
   const destino=destinoReporte(cliente.nombre);
   if(destino)cliente.hoja='https://docs.google.com/spreadsheets/d/'+destino.archivo+'/edit';
  }
 }
 return {inventarios,clientes:catalogo};
}

export function hojaLectura(r){
 if(r.columnas&&r.filas)return {nombre:'Entregados',formato:true,filas:[r.columnas,...r.filas.map(f=>r.columnas.map(k=>String(f[k]??'')))]};
 const consolidado=!!r.filas;
 const campos=consolidado?
  ['sede','referencia','fecha','sku','abc','teorico','fisico','diferencia','resultado']:
  ['cliente','sede','estado','codigo','sku','abc','descripcion','posicion','serie','lote','depot','conteo_1','conteo_2','conteo_final'];
 const titulos=consolidado?
  ['Sede','Referencia IMS','Entrega','SKU','ABC','Teórico','Físico','Diferencia','Resultado']:
  ['Cliente','Sede','Estado','Inventario','SKU','ABC','Descripción','Posición','Serie','Lote','Teórico','C1','C2','Final'];
 const cantidades=new Set(['teorico','fisico','diferencia','depot','conteo_1','conteo_2','conteo_final']);
 const filas=(r.filas||r.lineas).map(row=>campos.map(k=>{
  const valor=String(row[k]??'');
  return cantidades.has(k)&&valor&&valor.replace(/[^0-9]/g,'').length<=15?{numero:valor}:valor;
 }));
 return {nombre:consolidado?'Entregados':'Inventario',formato:true,filas:[titulos,...filas]};
}

export function nombreExcelLectura(r){
 const nombre=r.titulo||r.lineas?.[0]?.codigo||'Consolidado de entregados';
 return nombre.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9 _.-]+/g,'_')
  .slice(0,150).replace(/^[. ]+|[. ]+$/g,'')+'.xlsx';
}

async function libroAlcance(c,p,pf,q){
 exigir(q.excel==='1'&&pf.sedes.length&&pf.modulos.centro!==false&&pf.modulos.reportes!==false&&
  !pf.cambiar_clave&&['COORDINADOR','LIDER','ADMIN'].includes(pf.rol)&&pf.permisos.exportar,'SIN_PERMISO','Descarga no autorizada.');
 const lectura=pf.rol==='COORDINADOR';
 const ids=lectura?(await asignaciones(c,[p.actorId])).get(p.actorId)||[]:[];
 if(q.cliente)uuid(q.cliente);
 exigir(!lectura||ids.length&&(!q.cliente||ids.includes(q.cliente)),'SIN_PERMISO','Revisa el cliente asignado.');
 const clientes=q.cliente?[q.cliente]:ids;
 const params=[...pf.sedes,...clientes,...(lectura?[]:[p.actorId])];
 const base=` FROM ims_op_inventario i JOIN ims_op_inventario_cliente ic ON ic.inventario_id=i.id
 JOIN ims_op_cliente cl ON cl.id=ic.cliente_id LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id `;
 const filtro=` WHERE i.sede IN (${pf.sedes.map(()=>'?')}) AND COALESCE(n.borrador,0)=0
 AND i.estado IN ('ENTREGADO','EN_PROCESO','EN_VALIDACION')
 ${clientes.length?'AND ic.cliente_id IN ('+clientes.map(()=>'?')+')':''}
 ${lectura?'':'AND EXISTS(SELECT 1 FROM ims_op_permiso pe WHERE pe.inventario_id=i.id AND pe.cliente_id=ic.cliente_id AND pe.actor_id=?)'}`;
 const [rows]=await c.execute(`SELECT i.id inventario_id,i.sede,i.estado,cl.nombre cliente,ic.cliente_id,
 ${lectura?'CASE WHEN EXISTS(SELECT 1 FROM ims_op_inventario_cliente o WHERE o.inventario_id=i.id AND o.cliente_id<>ic.cliente_id) THEN NULL ELSE i.codigo_operativo END':'i.codigo_operativo'} codigo,
 COALESCE(n.fecha_inicio,h.fecha_inicio) legado_inicio,COALESCE(n.fecha_entrega,h.fecha_fin) legado_fin,h.datos legado,
 l.id,l.sku,l.conteo_1,l.conteo_2,l.conteo_final,l.observacion,l.nueva_posicion,d.descripcion,d.serie,d.posicion,d.lote,d.unidad,
 x.numero,x.abc,x.despacho,x.partida,x.categoria,x.estado_mercancia,COALESCE(x.depot,h.depot) depot,COALESCE(x.ajuste,h.ajuste) ajuste,x.motivo,x.justificacion
 ${base} JOIN ims_op_linea l ON l.inventario_id=i.id AND l.cliente_id=ic.cliente_id
 LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id LEFT JOIN ims_nat_linea x ON x.linea_id=l.id
 LEFT JOIN ims_cm_linea_historica h ON h.linea_id=l.id ${filtro} ORDER BY i.codigo_operativo,i.id,cl.nombre,x.numero,l.id LIMIT 150001`,params);
 exigir(rows.length&&rows.length<=150000,'SOLICITUD_INVALIDA','Sin registros autorizados o más de 150 000 líneas. Selecciona un cliente.');
 const porId=new Map();
 for(const f of rows){
  f.codigo??='Mixto · '+f.inventario_id.slice(0,8);
  porId.set(f.inventario_id,f.codigo);
  completarHistorico(f);f.resultado=resultadoWms(f);
 }
 for(const sede of pf.sedes)await completarABC(c,sede,rows.filter(f=>f.sede===sede));
 const [series]=await c.execute(`SELECT s.linea_id,s.serie,s.posicion,i.id inventario_id,cl.nombre cliente ${base} JOIN ims_nat_serie s ON s.inventario_id=i.id AND s.cliente_id=ic.cliente_id ${filtro} ORDER BY i.id,s.id LIMIT 100001`,params);
 const [extras]=await c.execute(`SELECT h.sku,h.descripcion,h.serie,h.posicion,h.lote,h.observacion,h.cantidad,h.creado_en,i.id inventario_id,cl.nombre cliente ${base} JOIN ims_nat_hallazgo h ON h.inventario_id=i.id AND h.cliente_id=ic.cliente_id ${filtro} ORDER BY i.id,h.id LIMIT 100001`,params);
 exigir(series.length<=100000&&extras.length<=100000,'SOLICITUD_INVALIDA','Demasiados registros auxiliares.');
 for(const lista of [series,extras])for(const f of lista)f.codigo=porId.get(f.inventario_id);
 const titulo='Inventarios '+(q.cliente?rows[0].cliente:'autorizados');
 const n={global:true,codigo_operativo:titulo,sede:pf.sedes.join(' / '),estado:porId.size+' inventarios · activos y entregados'};
 const tabla=tablaInventario(n,rows);
 for(const [i,f]of rows.entries())tabla[i+1][2]=f.codigo;
 const hojas=construirPlanilla(n,rows,tabla,series,extras);
 hojas[3].nombre='ADICIONALES';
 return {hojas,titulo};
}

export async function presenciaCoordinador(c,pf,q,geometria,estado){
 if(pf.rol!=='COORDINADOR'||!['EN_PROCESO','EN_VALIDACION'].includes(estado)||!geometria.length)return [];
 const [rows]=await c.execute(`SELECT pr.actor_id,u.nombre,pr.posicion
 FROM ims_cm_presencia pr JOIN ims_op_actor a ON a.id=pr.actor_id AND a.activo=1
 JOIN ims_auth_usuario u ON u.actor_id=a.id
 JOIN ims_op_permiso pe ON pe.inventario_id=pr.inventario_id AND pe.actor_id=a.id AND pe.cliente_id=? AND pe.puede_contar=1
 LEFT JOIN ims_cm_presencia_linea pl ON pl.actor_id=a.id AND pl.inventario_id=pr.inventario_id
 WHERE pr.inventario_id=? AND pr.actualizado_en>UTC_TIMESTAMP(6)-INTERVAL 90 SECOND
 AND pr.posicion<>'' AND EXISTS(SELECT 1 FROM ims_op_linea l JOIN ims_op_detalle_linea d ON d.linea_id=l.id
 WHERE l.inventario_id=pr.inventario_id AND l.cliente_id=pe.cliente_id AND d.posicion=pr.posicion
 AND (l.id=pl.linea_id OR (pl.linea_id IS NULL AND NOT EXISTS
 (SELECT 1 FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=pr.inventario_id AND ic.cliente_id<>pe.cliente_id))))
 ORDER BY u.nombre,pr.actor_id`,[q.cliente,q.inventario]);
 const visibles=new Set(geometria.map(p=>p.posicion));
 return rows.filter(r=>visibles.has(r.posicion)).map(({nombre,posicion})=>({nombre,posicion}));
}
