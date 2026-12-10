import {guardarConsolidadoTabular} from './consolidado-tabular.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir,hash} from './dominio.mjs';
const parse=v=>typeof v==='string'?JSON.parse(v):v;
// Cabecera y bloques cambian en la misma transacción. Un fallo conserva el corte previo.
export async function guardarCorteReporte(pool,p,id,estado,filas,meta){
 return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.permisos.exportar&&pf.sedes.includes('UIO'),'SIN_PERMISO');
  exigir(['ENTREGADO','EN_CURSO'].includes(estado)&&filas.length<=200000,'SOLICITUD_INVALIDA');
  const firma=hash(filas),[[prev]]=await c.execute('SELECT metadatos FROM ims_cm_reporte_cliente WHERE cliente_id=? AND estado=? FOR UPDATE',[id,estado]);
  const antes=prev?parse(prev.metadatos):{},consolidadoEn=new Date().toISOString();
  const metadatos={...meta,consolidadoEn,filas:filas.length,publicacion:antes.publicacion||null,incidencia:null};
  await c.execute('INSERT INTO ims_cm_reporte_cliente(cliente_id,estado,firma,metadatos) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE firma=VALUES(firma),metadatos=VALUES(metadatos)',[id,estado,firma,JSON.stringify(metadatos)]);
  await c.execute('DELETE FROM ims_cm_reporte_bloque WHERE cliente_id=? AND estado=?',[id,estado]);
  for(let n=0;n<filas.length;n+=200)await c.execute('INSERT INTO ims_cm_reporte_bloque VALUES (?,?,?,?)',[id,estado,n/200,JSON.stringify(filas.slice(n,n+200))]);
  if(estado==='ENTREGADO')await guardarConsolidadoTabular(c,id,filas,consolidadoEn,firma);
  return {firma,...metadatos};
 });
}
export async function marcarPublicacionReporte(pool,p,id,estado,firma,resultado){
 return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.permisos.exportar&&pf.sedes.includes('UIO'),'SIN_PERMISO');
  const [[r]]=await c.execute('SELECT firma,metadatos FROM ims_cm_reporte_cliente WHERE cliente_id=? AND estado=? FOR UPDATE',[id,estado]);
  exigir(r?.firma===firma,'VERSION_DESACTUALIZADA','El corte cambió durante la publicación.');
  const m=parse(r.metadatos);if(resultado.url)m.publicacion={...resultado,firma,confirmadoEn:new Date().toISOString()};
  m.incidencia=resultado.url?null:resultado;m.intentoEn=new Date().toISOString();
  await c.execute('UPDATE ims_cm_reporte_cliente SET metadatos=? WHERE cliente_id=? AND estado=?',[JSON.stringify(m),id,estado]);
  return m;
 });
}
// El llamador filtra nuevamente las filas según los permisos de inventario actuales.
export async function leerCorteReporte(pool,p,id,estado){return transaccionOperativa(pool,p,async c=>{
 const pf=await perfilCentro(c,p);exigir(pf.permisos.exportar&&pf.sedes.includes('UIO'),'SIN_PERMISO');
 const [[r]]=await c.execute('SELECT firma,metadatos FROM ims_cm_reporte_cliente WHERE cliente_id=? AND estado=?',[id,estado]);if(!r)return null;
 const [bs]=await c.execute('SELECT contenido FROM ims_cm_reporte_bloque WHERE cliente_id=? AND estado=? ORDER BY numero',[id,estado]);
 const filas=bs.flatMap(b=>parse(b.contenido));exigir(hash(filas)===r.firma,'REPORTE_INCOMPLETO','No se confirmó la integridad del consolidado.');return {...parse(r.metadatos),firma:r.firma,filas};
});}
