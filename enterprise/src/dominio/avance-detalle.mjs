import {decimal,textoDecimal} from './analisis-wms.mjs';

// Cobertura del primer conteo. Un cero registrado también completa una línea.
export function avanceDetalle(filas,ciego=false){
 const conC1=new Set(),refs=new Map(),pos=new Map();
 let total=0n,cubiertas=0n,capturadas=0n,sinStock=false;
 for(const f of filas){
  const sku=String(f.sku??'').trim(),ubicacion=String(f.posicion??'').trim();
  if(!sku||String(f.categoria??'').trim().toUpperCase()==='DIF_INV')continue;
  const hecho=f.conteo_1!=null&&f.conteo_1!=='';
  for(const [map,clave] of [[refs,sku],[pos,ubicacion]])if(clave){
   const k=JSON.stringify([f.cliente_id,clave]);
   if(map===refs&&hecho)conC1.add(k);
   map.set(k,hecho&&map.get(k)!==false);
  }
  if(hecho)capturadas+=decimal(f.conteo_1);
  if(ciego)continue;
  const stock=decimal(f.depot);
  if(stock===null||stock<0n){sinStock=true;continue;}
  total+=stock;if(hecho)cubiertas+=stock;
 }
 const grupo=m=>({completas:[...m.values()].filter(Boolean).length,total:m.size});
 return {referencias:{...grupo(refs),contadas:conC1.size},posiciones:grupo(pos),capturadas:textoDecimal(capturadas),
 unidades:ciego||sinStock?null:{completas:textoDecimal(cubiertas),total:textoDecimal(total)}};
}
