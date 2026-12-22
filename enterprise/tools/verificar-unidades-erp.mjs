import {pathToFileURL} from 'node:url';
import {crearPoolConteos} from '../src/mysql/conteos.mjs';
import {decimal,textoDecimal} from '../src/dominio/analisis-wms.mjs';
import {formatearCantidad} from '../public/cantidades.mjs';
/** Lectura de los snapshots ERP contra su stock persistido, nunca de conteos físicos. */
export async function verificarUnidadesERP(pool){
 const [[db]]=await pool.query('SELECT DATABASE() AS nombre,CURRENT_USER() AS usuario');
 if(!/^centromando_ims_(?:ensayo|pruebas(?:_[a-z0-9]+)?)$/.test(db.nombre||'')||!/^ims_cm_operacion@(?:127\.0\.0\.1|%)$/.test(db.usuario||''))throw Object.assign(Error('Perfil propio incompatible.'),{motivo:'PERFIL_SQL'});
 const [rows]=await pool.query(`SELECT h.inventario_id,h.filas,h.unidades,
  COUNT(n.linea_id) AS lineas_actuales,SUM(n.depot) AS unidades_actuales,COUNT(e.linea_id) AS origenes_actuales
  FROM ims_erp_inventario h
  LEFT JOIN ims_erp_linea e ON e.inventario_id=h.inventario_id
  LEFT JOIN ims_nat_linea n ON n.inventario_id=h.inventario_id AND n.linea_id=e.linea_id
  GROUP BY h.inventario_id,h.filas,h.unidades`);
 const [extras]=await pool.query(`SELECT n.inventario_id,n.linea_id,n.depot
  FROM ims_nat_linea n JOIN ims_erp_inventario h ON h.inventario_id=n.inventario_id
  LEFT JOIN ims_erp_linea e ON e.inventario_id=n.inventario_id AND e.linea_id=n.linea_id
  WHERE e.linea_id IS NULL`);
 const [eventos]=await pool.query(`SELECT a.inventario_id,a.resultado FROM ims_nat_evento a
  JOIN ims_erp_inventario h ON h.inventario_id=a.inventario_id WHERE a.tipo='ampliar'`);
 const pendientes=new Map(rows.map(r=>[r.inventario_id,new Map()]));
 for(const x of extras)pendientes.get(x.inventario_id).set(x.linea_id,x.depot);
 const errores=new Set();
 for(const evento of eventos){
  const id=evento.inventario_id,grupo=pendientes.get(id);
  try{
   const ev=JSON.parse(evento.resultado);
   if(ev.inventarioId!==id||!Array.isArray(ev.lineas)||!ev.lineas.length||ev.lineas.length>500)throw Error();
   let suma=0n;
   for(const clave of ev.lineas){
    if(!grupo.has(clave))throw Error();
    suma+=decimal(grupo.get(clave));
    grupo.delete(clave);
   }
   if(suma!==decimal(ev.unidades))throw Error();
  }catch{errores.add(id);}
 }
 let lineas=0,unidades=0n;const diferencias=[];
 for(const r of rows){
  const motivos=[];
  if(errores.has(r.inventario_id))motivos.push('AMPLIACION_INCONSISTENTE');
  if(pendientes.get(r.inventario_id).size)motivos.push('FILAS_SIN_AMPLIACION');
  const filas=Number(r.filas);
  if(!Number.isSafeInteger(filas)||filas<1)motivos.push('CABECERA');
  if(filas!==Number(r.lineas_actuales))motivos.push('FILAS');
  if(filas!==Number(r.origenes_actuales))motivos.push('ORIGENES');
  try{
   if(decimal(r.unidades)===null||decimal(r.unidades_actuales)!==decimal(r.unidades))motivos.push('UNIDADES');
  }catch{motivos.push('FORMATO_DECIMAL');}
  if(motivos.length){
   const id=/^[0-9a-f-]{36}$/i.test(r.inventario_id)?r.inventario_id:null;
   diferencias.push({id,motivos,filas,sin_respaldo_evento:pendientes.get(r.inventario_id).size,actuales:Number(r.lineas_actuales),origenes:Number(r.origenes_actuales)});
   continue;
  }
  lineas+=Number(r.filas);unidades+=decimal(r.unidades);
 }
 if(diferencias.length)throw Object.assign(Error('El stock guardado no coincide con el corte ERP. No se cambia ninguna cantidad.'),{motivo:'CORTE_ERP',diferencias});
 return {ok:true,ampliaciones_verificadas:eventos.length,filas_ampliadas:extras.length,inventarios_erp_verificados:rows.length,lineas_erp_verificadas:lineas,unidades_de_cortes_erp:formatearCantidad(textoDecimal(unidades)),cantidades_exactas_verificadas:true,base_de_datos_modificada:false};
}
async function main(){
 let raw='';for await(const parte of process.stdin){raw+=parte;if(Buffer.byteLength(raw)>16384)throw Error();}
 const s=JSON.parse(raw),pool=await crearPoolConteos(s.config);try{
  const c=await pool.getConnection();
  try{
   await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
   await c.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
   const informe=await verificarUnidadesERP(c);
   await c.commit();
   console.log(JSON.stringify(informe));
  }finally{c.destroy();}
 }finally{await pool.end();}
}
export function diagnostico(e){
 const permitidos=['ER_ACCESS_DENIED_ERROR','ER_TABLEACCESS_DENIED_ERROR','ER_BAD_FIELD_ERROR','ER_NO_SUCH_TABLE','ECONNREFUSED','ETIMEDOUT','ER_LOCK_WAIT_TIMEOUT'];
 if(e?.motivo==='CORTE_ERP')return {motivo:e.motivo,total:e.diferencias.length,primeros:e.diferencias.slice(0,15)};
 return {motivo:e?.motivo==='PERFIL_SQL'?'PERFIL_SQL':permitidos.includes(e?.code)?e.code:'CONSULTA_O_CONEXION'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{
 console.log(JSON.stringify(diagnostico(e)));process.exitCode=1;
});
