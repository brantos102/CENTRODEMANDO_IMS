import {pathToFileURL} from 'node:url';
import {crearPoolConteos} from '../src/mysql/conteos.mjs';
import {decimal,textoDecimal} from '../src/dominio/analisis-wms.mjs';
import {formatearCantidad} from '../public/cantidades.mjs';
/** Lectura de los snapshots ERP contra su stock persistido, nunca de conteos físicos. */
export async function verificarUnidadesERP(pool){
 const [[db]]=await pool.query('SELECT DATABASE() AS nombre,CURRENT_USER() AS usuario');
 if(!/^centromando_ims_(?:ensayo|pruebas(?:_[a-z0-9]+)?)$/.test(db.nombre||'')||!/^ims_cm_operacion@(?:127\.0\.0\.1|%)$/.test(db.usuario||''))throw Object.assign(Error('Perfil propio incompatible.'),{motivo:'PERFIL_SQL'});
 const [rows]=await pool.query(`SELECT h.inventario_id,h.filas,h.unidades,
  (SELECT COUNT(*) FROM ims_nat_linea n WHERE n.inventario_id=h.inventario_id) AS lineas_actuales,
  (SELECT SUM(n.depot) FROM ims_nat_linea n WHERE n.inventario_id=h.inventario_id) AS unidades_actuales,
  (SELECT COUNT(*) FROM ims_erp_linea e WHERE e.inventario_id=h.inventario_id) AS origenes_actuales
  FROM ims_erp_inventario h`);
 let lineas=0,unidades=0n;const diferencias=[];
 for(const r of rows){
  const motivos=[];
  const filas=Number(r.filas);
  if(!Number.isSafeInteger(filas)||filas<1)motivos.push('CABECERA');
  if(filas!==Number(r.lineas_actuales))motivos.push('FILAS');
  if(filas!==Number(r.origenes_actuales))motivos.push('ORIGENES');
  try{
   if(decimal(r.unidades)===null||decimal(r.unidades_actuales)!==decimal(r.unidades))motivos.push('UNIDADES');
  }catch{motivos.push('FORMATO_DECIMAL');}
  if(motivos.length){
   const id=/^[0-9a-f-]{36}$/i.test(r.inventario_id)?r.inventario_id:null;
   diferencias.push({id,motivos,filas,actuales:Number(r.lineas_actuales),origenes:Number(r.origenes_actuales)});
   continue;
  }
  lineas+=Number(r.filas);unidades+=decimal(r.unidades);
 }
 if(diferencias.length)throw Object.assign(Error('El stock guardado no coincide con el corte ERP. No se cambia ninguna cantidad.'),{motivo:'CORTE_ERP',diferencias});
 return {ok:true,inventarios_erp_verificados:rows.length,lineas_erp_verificadas:lineas,unidades_de_cortes_erp:formatearCantidad(textoDecimal(unidades)),cantidades_exactas_verificadas:true,base_de_datos_modificada:false};
}
async function main(){
 let raw='';for await(const parte of process.stdin){raw+=parte;if(Buffer.byteLength(raw)>16384)throw Error();}
 const s=JSON.parse(raw),pool=await crearPoolConteos(s.config);try{console.log(JSON.stringify(await verificarUnidadesERP(pool)));}finally{await pool.end();}
}
export function diagnostico(e){
 const permitidos=['ER_ACCESS_DENIED_ERROR','ER_TABLEACCESS_DENIED_ERROR','ER_BAD_FIELD_ERROR','ER_NO_SUCH_TABLE','ECONNREFUSED','ETIMEDOUT','ER_LOCK_WAIT_TIMEOUT'];
 if(e?.motivo==='CORTE_ERP')return {motivo:e.motivo,total:e.diferencias.length,primeros:e.diferencias.slice(0,15)};
 return {motivo:e?.motivo==='PERFIL_SQL'?'PERFIL_SQL':permitidos.includes(e?.code)?e.code:'CONSULTA_O_CONEXION'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{
 console.log(JSON.stringify(diagnostico(e)));process.exitCode=1;
});
