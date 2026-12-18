import {decimal,textoDecimal} from '../dominio/analisis-wms.mjs';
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

// La autorización permite contar unidades sin identificar cada serie.
// Las líneas confirmadas participan en el total pero no se vuelven a escribir.
export function totalAutorizado(grupos,base,permiso){
 const canon=v=>String(v??'').trim().toUpperCase();
 if(!permiso||!base.cliente_id||!canon(base.sku)||!canon(base.posicion))return null;
 const pertenece=r=>r.inventario_id===base.inventario_id&&r.cliente_id===base.cliente_id&&
  canon(r.sku)===canon(base.sku)&&canon(r.posicion)===canon(base.posicion);
 const seleccion=grupos.filter(g=>pertenece(g.vista));
 const miembros=seleccion.flatMap(g=>g.miembros).sort((a,b)=>a.id.localeCompare(b.id));
 if(miembros.length<2||miembros.length>1000||!miembros.some(r=>!['','0','N/A'].includes(canon(r.serie))))return null;
 if(miembros.some(r=>!pertenece(r)||!r.puede_contar||canon(r.unidad)!==canon(base.unidad)||
  canon(r.codigo_cliente_erp)!==canon(base.codigo_cliente_erp)||
  ETAPAS.some((k,i)=>r[k]===null&&ETAPAS.slice(i+1).some(x=>r[x]!==null))))return null;
 const idx=ETAPAS.findIndex(k=>miembros.some(r=>r[k]===null));
 if(idx<0)return null;
 const diferencias=[];
 for(const [campo,nombre] of Object.entries({lote:'lote',categoria:'categoría',estado_mercancia:'estado',partida:'partida',despacho:'despacho',descripcion:'descripción',abc:'ABC'})){
  if(miembros.some(r=>r[campo]!==base[campo]))diferencias.push(nombre);
 }
 const series=miembros.map(r=>canon(r.serie));
 if(series.some(s=>['','0','N/A'].includes(s)))diferencias.push('serie ausente');
 if(new Set(series).size!==series.length)diferencias.push('serie repetida');
 const fijas=miembros.filter(r=>r[ETAPAS[idx]]!==null).length;
 const previas=textoDecimal(miembros.reduce((sum,r)=>sum+(decimal(r[ETAPAS[idx]])??0n),0n)).replace(/\.0+$/,'');
 if(!/^\d+$/.test(previas))return null;
 const aviso=['Total autorizado por líder sin validar series',diferencias.length?'Sin separar por atributos: '+diferencias.join(', '):'',fijas?'Se conservan '+previas+' unidades previas de C'+(idx+1)+' ('+fijas+' líneas).':''].filter(Boolean).join(' · ');
 const firmaGrupo=createHash('sha256').update(JSON.stringify(['cantidad-posicion-v1',base.inventario_id,permiso.actor_id,permiso.operacion_id,idx,miembros.map(r=>[r.id,identidadConteo(r),String(r.version)])])).digest('hex');
 const version=miembros.reduce((v,r)=>v+BigInt(r.version),0n).toString();
 const {id,cliente_id,cliente,sku,posicion}=miembros[0];
 return {miembros,idsVista:seleccion.map(g=>g.vista.id),vista:{id,cliente_id,cliente,sku,posicion,etapa:idx+1,version,firmaGrupo,aviso,...(fijas?{previas,pendientes:miembros.length-fijas}:{})}};
}
