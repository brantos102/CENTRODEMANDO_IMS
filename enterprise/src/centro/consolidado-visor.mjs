import {exigir,uuid} from './dominio.mjs';
export const columnasConsolidado=['FECHA INICIO','FECHA FINAL','ID','N de línea','CLIENTE','ABC','PRODUCTO','DESCRIPCIÓN DEL PRODUCTO','SERIE','LOTE','N DESPACHO','N PARTIDA','CAT_LOG','EST_MER','POSICIÓN','UNI','DEPOT','CONTEO FISICO','DESFASE','RESULTADO UNIDADES','RESULTADO SERIES','CONTEO No. 1','CONTEO No. 2','CONTEO FINAL','AJUSTE','MOTIVO','JUSTIFICACION','OBSERVACION','NUEVA POSICION','ACTUALIZACION DEPOT'];
export async function leerConsolidado(c,pf,q={}){
 exigir(pf.permisos.analitica&&['ADMIN','COORDINADOR'].includes(pf.rol)&&pf.sedes.length,'SIN_PERMISO','El consolidado requiere administración o coordinación de la sede.');
 const args=[...pf.sedes],where=['sede IN ('+pf.sedes.map(()=>'?').join(',')+')'];
 for(const k of ['sede','estado_inventario','origen'])if(q[k]){exigir(typeof q[k]==='string'&&q[k].length<=50);where.push('`'+k+'`=?');args.push(q[k]);}
 if(q.cliente){uuid(q.cliente);where.push('cliente_id_ims=?');args.push(q.cliente);}
 if(q.buscar){exigir(columnasConsolidado.includes(q.columna)&&typeof q.buscar==='string'&&q.buscar.length<=200,'SOLICITUD_INVALIDA','Selecciona una columna y hasta 200 caracteres.');where.push('LOCATE(?,`'+q.columna+'`)>0');args.push(q.buscar);}
 let filtros={};if(q.columnas){try{filtros=JSON.parse(q.columnas);}catch{exigir(false,'SOLICITUD_INVALIDA','Filtros inválidos.');}}
 exigir(filtros&&typeof filtros==='object'&&!Array.isArray(filtros)&&Object.keys(filtros).length<=33,'SOLICITUD_INVALIDA','Filtros inválidos.');
 for(const [k,v] of Object.entries(filtros)){exigir([...columnasConsolidado,'sede','estado_inventario','origen'].includes(k)&&typeof v==='string'&&v.length<=200,'SOLICITUD_INVALIDA','Filtro de columna inválido.');if(v){where.push('LOCATE(?,`'+k+'`)>0');args.push(v);}}
 if(q.novedades==='1')where.push("(COALESCE(`RESULTADO UNIDADES`,'')<>'CORRECTO' OR COALESCE(`RESULTADO SERIES`,'') NOT IN ('','CORRECTO'))");
 const base=where.join(' AND ');
 const [[resumen]]=await c.execute('SELECT COUNT(*) total,CAST(MAX(consolidado_en) AS CHAR) corte FROM ims_indicadores.inventarios_consolidado WHERE '+base,args);
 if(q.corte)exigir(q.corte===resumen.corte,'SOLICITUD_INVALIDA','El corte cambió. Pulsa Actualizar para comenzar nuevamente.');
 if(q.cursor){uuid(q.cursor);where.push('linea_id_ims>?');args.push(q.cursor);}
 const [rows]=await c.execute('SELECT '+columnasConsolidado.map(x=>'`'+x+'`').join(',')+',linea_id_ims,sede,estado_inventario,origen FROM ims_indicadores.inventarios_consolidado WHERE '+where.join(' AND ')+' ORDER BY linea_id_ims LIMIT 101',args);
 const hayMas=rows.length>100,filas=rows.slice(0,100);
 return {columnas:columnasConsolidado,filas,total:Number(resumen.total),corte:resumen.corte,cursor:hayMas?filas.at(-1).linea_id_ims:null,fuente:'ims_indicadores.inventarios_consolidado',nota:'Corte diario de MySQL · 18:00 Ecuador. No equivale a datos en tiempo real.'};
}
