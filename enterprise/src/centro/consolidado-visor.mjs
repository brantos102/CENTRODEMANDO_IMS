import {politicaConteo} from '../mysql/politica-conteo.mjs';
import {exigir,uuid} from './dominio.mjs';
export const columnasConsolidado=['FECHA INICIO','FECHA FINAL','ID','N de línea','CLIENTE','ABC','PRODUCTO','DESCRIPCIÓN DEL PRODUCTO','SERIE','LOTE','N DESPACHO','N PARTIDA','CAT_LOG','EST_MER','POSICIÓN','UNI','DEPOT','CONTEO FISICO','DESFASE','RESULTADO UNIDADES','RESULTADO SERIES','CONTEO No. 1','CONTEO No. 2','CONTEO FINAL','AJUSTE','MOTIVO','JUSTIFICACION','OBSERVACION','NUEVA POSICION','ACTUALIZACION DEPOT'];
export async function leerConsolidado(c,pf,q={},contexto=null){
 if(!contexto)exigir(pf.permisos.analitica&&['ADMIN','COORDINADOR','LIDER','AUDITOR'].includes(pf.rol)&&pf.sedes.length,'SIN_PERMISO','No tienes acceso al consolidado de esta sede.');
 else{
  uuid(contexto.inventario);exigir(pf.sedes.length&&['ADMIN','COORDINADOR','LIDER','OPERARIO','AUDITOR'].includes(pf.rol),'SIN_PERMISO','Perfil no autorizado.');
  const [[inv]]=await c.execute('SELECT i.sede,n.mostrar_depot FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=?',[contexto.inventario]);
  const [roles]=await c.execute('SELECT z.rol FROM ims_nat_perfil z JOIN ims_op_permiso p ON p.inventario_id=z.inventario_id AND p.cliente_id=z.cliente_id AND p.actor_id=z.actor_id WHERE z.inventario_id=? AND z.actor_id=?',[contexto.inventario,contexto.actorId]);
  exigir(inv&&pf.sedes.includes(inv.sede)&&roles.length,'SIN_PERMISO','Inventario no autorizado.');
  const politica=await politicaConteo(c,{actorId:contexto.actorId,centroHabilitado:true},{perfiles:roles,mostrar_depot:inv.mostrar_depot});
  exigir(!politica.conteoCiego,'SIN_PERMISO','La trazabilidad con cantidades requiere visibilidad de stock autorizada por el líder.');contexto={...contexto,sede:inv.sede};
  exigir(q.historico||(['PRODUCTO','POSICIÓN'].includes(q.columna)&&typeof q.buscar==='string'&&q.buscar.trim().length>0),'SOLICITUD_INVALIDA','Escribe un SKU o una posición.');
 }

 return consultarFilas(c,pf,q,contexto);
}
export function consolidadoAsignado(c,pf,q,cliente){
 uuid(cliente);
 exigir(pf.sedes.length&&pf.modulos.analitica!==false&&['COORDINADOR','AUDITOR'].includes(pf.rol),'SIN_PERMISO','Sin acceso.');
 return consultarFilas(c,pf,{...q,cliente,estado_inventario:'ENTREGADO'},null,true);
}
async function consultarFilas(c,pf,q,contexto,lector=false){
 const campo=k=>lector&&k==='ID'?"(CASE WHEN EXISTS(SELECT 1 FROM ims_op_inventario_cliente o WHERE o.inventario_id=consolidado.inventario_id_ims AND o.cliente_id<>consolidado.cliente_id_ims) THEN 'Mixto' ELSE consolidado.`ID` END)":'`'+k+'`';
 const args=[...pf.sedes],where=['sede IN ('+pf.sedes.map(()=>'?').join(',')+')'];
 if(lector)where.push("EXISTS(SELECT 1 FROM ims_op_inventario i JOIN ims_op_inventario_cliente ic ON ic.inventario_id=i.id WHERE i.id=consolidado.inventario_id_ims AND i.sede=consolidado.sede AND ic.cliente_id=consolidado.cliente_id_ims AND i.estado='ENTREGADO')");
 if(contexto){where.push("sede=? AND estado_inventario='ENTREGADO' AND inventario_id_ims<>? AND EXISTS(SELECT 1 FROM ims_op_permiso permiso WHERE permiso.inventario_id=? AND permiso.actor_id=? AND permiso.cliente_id=consolidado.cliente_id_ims)");args.push(contexto.sede,contexto.inventario,contexto.inventario,contexto.actorId);if(q.historico){uuid(q.historico);where.push('inventario_id_ims=?');args.push(q.historico);}}
 for(const k of ['sede','estado_inventario','origen'])if(q[k]){exigir(typeof q[k]==='string'&&q[k].length<=50);where.push('`'+k+'`=?');args.push(q[k]);}
 if(q.cliente){uuid(q.cliente);where.push('cliente_id_ims=?');args.push(q.cliente);}
 if(q.buscar){exigir(columnasConsolidado.includes(q.columna)&&typeof q.buscar==='string'&&q.buscar.length<=200,'SOLICITUD_INVALIDA','Selecciona una columna y hasta 200 caracteres.');where.push(contexto?'`'+q.columna+'`=?':'LOCATE(?,'+campo(q.columna)+')>0');args.push(q.buscar);}
 let filtros={};if(q.columnas){try{filtros=JSON.parse(q.columnas);}catch{exigir(false,'SOLICITUD_INVALIDA','Filtros inválidos.');}}
 exigir(filtros&&typeof filtros==='object'&&!Array.isArray(filtros)&&Object.keys(filtros).length<=33,'SOLICITUD_INVALIDA','Filtros inválidos.');
 for(const [k,v] of Object.entries(filtros)){exigir([...columnasConsolidado,'sede','estado_inventario','origen'].includes(k)&&(typeof v==='string'?v.length<=200:Array.isArray(v)&&v.length>0&&v.length<=30&&v.every(x=>typeof x==='string'&&x.length>0&&x.length<=200)),'SOLICITUD_INVALIDA','Filtro de columna inválido.');if(Array.isArray(v)){where.push(campo(k)+' IN ('+v.map(()=>'?').join(',')+')');args.push(...v);}else if(v){where.push('LOCATE(?,'+campo(k)+')>0');args.push(v);}}
 if(q.novedades==='1')where.push("(COALESCE(`RESULTADO UNIDADES`,'')<>'CORRECTO' OR COALESCE(`RESULTADO SERIES`,'') NOT IN ('','CORRECTO'))");
 const base=where.join(' AND ');
 const entregados=!contexto&&q.estado_inventario==='ENTREGADO'&&pf.sedes.includes(q.sede);
 const indicadores=entregados?",COUNT(DISTINCT inventario_id_ims) inventarios,SUM(`RESULTADO UNIDADES`='CORRECTO') correctas,SUM(`RESULTADO UNIDADES`='FALTANTE') faltantes,SUM(`RESULTADO UNIDADES`='SOBRANTE') sobrantes,SUM(`RESULTADO UNIDADES`='PENDIENTE') pendientes":"";
 const [[resumen]]=await c.execute('SELECT COUNT(*) total,CAST(MAX(consolidado_en) AS CHAR) corte'+indicadores+' FROM ims_indicadores.inventarios_consolidado consolidado WHERE '+base,args);
 if(q.corte)exigir(q.corte===resumen.corte,'SOLICITUD_INVALIDA','El corte cambió. Pulsa Actualizar para comenzar nuevamente.');
 const ordenar=q.ordenar||'',direccion=q.direccion||'ASC';exigir(!ordenar||[...columnasConsolidado,'sede','estado_inventario','origen'].includes(ordenar),'SOLICITUD_INVALIDA','Orden inválido.');exigir(['ASC','DESC'].includes(direccion));
 let offset=0;if(ordenar&&q.cursor){exigir(/^p:[0-9]{1,7}$/.test(q.cursor));offset=Number(q.cursor.slice(2));exigir(offset<=1000000);}
 if(!ordenar&&q.cursor){uuid(q.cursor);where.push('linea_id_ims>?');args.push(q.cursor);}
 const numericas=['N de línea','DEPOT','CONTEO FISICO','DESFASE','CONTEO No. 1','CONTEO No. 2','CONTEO FINAL','AJUSTE'];
 const expr=ordenar?(numericas.includes(ordenar)?`CASE WHEN TRIM(\`${ordenar}\`) REGEXP '^-?[0-9]+([.][0-9]+)?$' THEN CAST(\`${ordenar}\` AS DECIMAL(65,9)) ELSE NULL END`:campo(ordenar)):null;
 const orden=expr?expr+' '+direccion+',linea_id_ims':'linea_id_ims';
 const descarga=lector&&q.excel==='1';
 if(descarga)exigir(Number(resumen.total)<=100000,'SOLICITUD_INVALIDA','Filtra el consolidado a 100.000 filas o menos.');
 const [rows]=await c.execute('SELECT '+columnasConsolidado.map(x=>lector&&x==='ID'?campo(x)+' AS `ID`':campo(x)).join(',')+',linea_id_ims,inventario_id_ims,sede,estado_inventario,origen FROM ims_indicadores.inventarios_consolidado consolidado WHERE '+where.join(' AND ')+' ORDER BY '+orden+' LIMIT '+(descarga?100001:101)+' OFFSET '+offset,args);
 if(descarga)return {columnas:columnasConsolidado,filas:rows};
 const hayMas=rows.length>100,filas=rows.slice(0,100);
 return {...(entregados?{resumenSede:resumen}:{}),columnas:columnasConsolidado,filas,total:Number(resumen.total),corte:resumen.corte,cursor:hayMas?(ordenar?'p:'+(offset+100):filas.at(-1).linea_id_ims):null,fuente:'ims_indicadores.inventarios_consolidado',nota:'Corte diario de MySQL · 18:00 Ecuador. No equivale a datos en tiempo real.'};
}
