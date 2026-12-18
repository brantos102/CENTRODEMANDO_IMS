import {createHash} from 'node:crypto';
import {ETAPAS,identidadConteo} from '../dominio/grupos-conteo.mjs';

export async function permisoSeries(c,id){
 const [[e]]=await c.execute("SELECT actor_id,operacion_id,resultado FROM ims_nat_evento WHERE inventario_id=? AND tipo='modo_series' ORDER BY CAST(JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.version')) AS UNSIGNED) DESC LIMIT 1",[id]);
 return e&&JSON.parse(e.resultado).activo===true?e:null;
}
const clave=r=>identidadConteo({...r,serie:''});
export function loteSeries(grupos,base,permiso){
 if(!permiso||!base.posicion?.trim()||!base.sku?.trim())return null;
 const k=clave(base);
 const miembros=grupos.flatMap(g=>g.miembros).filter(r=>r.inventario_id===base.inventario_id&&clave(r)===k).sort((a,b)=>a.id.localeCompare(b.id));
 if(miembros.length<2||miembros.length>1000)return null;
 const primero=miembros[0],idx=ETAPAS.findIndex(k=>primero[k]===null);
 const series=new Set();
 if(idx<0)return null;
 for(const r of miembros){
  const s=String(r.serie??'').trim().toUpperCase();
  if(!r.puede_contar||['','0','N/A'].includes(s)||series.has(s)||ETAPAS.some((k,i)=>(r[k]===null)!==(i>=idx)))return null;
  series.add(s);
 }
 const firmaGrupo=createHash('sha256').update(JSON.stringify([base.inventario_id,k,permiso.actor_id,permiso.operacion_id,idx,miembros.map(r=>[r.id,r.serie,String(r.version)])])).digest('hex');
 const version=miembros.reduce((v,r)=>v+BigInt(r.version),0n).toString();
 const {id,cliente_id,cliente,sku,posicion,lote}=primero;
 return {miembros,vista:{id,cliente_id,cliente,sku,posicion,lote,etapa:idx+1,version,firmaGrupo}};
}
