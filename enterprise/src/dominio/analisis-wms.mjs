// IMS / WMS V124 para conteo físico. Efectividad por diferencias absolutas.
// Las cantidades usan enteros escalados; nunca parseFloat ni sumas IEEE754.
import {ErrorConteo} from './conteo.mjs';
const ESCALA=1000000000n;
export function decimal(v){
  if(v===null||v===undefined||v==='')return null;
  if(typeof v==='number'){if(!Number.isSafeInteger(v))throw new ErrorConteo('CANTIDAD_INVALIDA','Cantidad no exacta.');v=String(v);}
  if(typeof v!=='string'||!/^-[0-9]+(?:\.[0-9]{1,9})?$|^[0-9]+(?:\.[0-9]{1,9})?$/.test(v)||v.replace(/^-/, '').split('.')[0].length>30)throw new ErrorConteo('CANTIDAD_INVALIDA','Cantidad inválida.');
  const negativo=v.startsWith('-');const [n,d='']=(negativo?v.slice(1):v).split('.');
  return BigInt(n+d.padEnd(9,'0'))*(negativo?-1n:1n);
}
export function textoDecimal(n){
  if(n===null)return null;
  const signo=n<0n?'-':'';if(n<0n)n=-n;
  return signo+(n/ESCALA)+'.'+String(n%ESCALA).padStart(9,'0');
}
export function fisicoWms(r){
  const a=decimal(r.conteo_1),b=decimal(r.conteo_2),c=decimal(r.conteo_final);
  if(a===null)return null;
  return ((b===null||c===null||a===b)?a:c)+(decimal(r.ajuste)??0n);
}
export function resultadoWms(r){
  const fisico=fisicoWms(r),teorico=decimal(r.depot);
  const dif=fisico===null||teorico===null?null:fisico-teorico;
  return {fisico:textoDecimal(fisico),desfase:textoDecimal(dif),
    resultado:dif===null?'PENDIENTE':dif===0n?'CORRECTO':dif>0n?'SOBRANTE':'FALTANTE'};
}
function porcentaje(ok,total){
  if(total<=0n||ok<=0n)return '0.00';
  // Solo un resultado perfecto puede mostrarse como 100,00.
  const redondeado=(ok*20000n+total)/(total*2n);
  const x=ok<total&&redondeado===10000n?9999n:redondeado;
  return (x/100n)+'.'+String(x%100n).padStart(2,'0');
}
export function acumuladorWms(){
  const faltantes={u:0n,refs:new Set(),pos:new Set()},sobrantes={u:0n,refs:new Set(),pos:new Set()};
  let total=0n,teoricasContadas=0n,lineas=0,contadas=0;
  const refs=new Set(),pos=new Set(),rc=new Set(),pc=new Set(),rok=new Set(),pok=new Set(),re=new Set(),pe=new Set();
  return {
    agregar(r){
      const sku=String(r.sku??'').trim(),p=String(r.posicion??'').trim();
      if(!sku||String(r.categoria??'').trim().toUpperCase()==='DIF_INV')return;
      const q=decimal(r.depot)??0n,d=resultadoWms(r),estado=d.resultado;
      lineas++;refs.add(sku);pos.add(p);total+=q;
      if(estado==='PENDIENTE')return;
      const dest=d.resultado==='FALTANTE'?faltantes:d.resultado==='SOBRANTE'?sobrantes:null;if(dest){const dif=decimal(d.desfase);dest.u+=dif<0n?-dif:dif;dest.refs.add(sku);dest.pos.add(p);}
      contadas++;rc.add(sku);pc.add(p);teoricasContadas+=q;
      if(estado==='CORRECTO'){rok.add(sku);pok.add(p);}
      else {re.add(sku);pe.add(p);}
    },
    terminar(){
      for(const k of re)rok.delete(k);for(const k of pe)pok.delete(k);
      // Una falta y una sobra no se compensan. El avance conserva las líneas contadas.
      const diferencia=faltantes.u+sobrantes.u;
      const validas=teoricasContadas>diferencia?teoricasContadas-diferencia:0n;
      return {
        referencia:'ITSANET_IMS_WMS_V124',
        detalleEfectividad:{
          unidades:{total:textoDecimal(total),validadas:textoDecimal(validas),conDiferencia:textoDecimal(diferencia),faltantes:textoDecimal(faltantes.u),sobrantes:textoDecimal(sobrantes.u)},
          referencias:{total:refs.size,validadas:rok.size,conDiferencia:re.size,faltantes:faltantes.refs.size,sobrantes:sobrantes.refs.size},
          posiciones:{total:pos.size,validadas:pok.size,conDiferencia:pe.size,faltantes:faltantes.pos.size,sobrantes:sobrantes.pos.size}
        },
        kpis:{
          efectividadUnidades:porcentaje(validas,total),
          efectividadRef:porcentaje(BigInt(rok.size),BigInt(rc.size)),
          efectividadPos:porcentaje(BigInt(pok.size),BigInt(pc.size)),
          uniValidadas:textoDecimal(validas),uniTotal:textoDecimal(total),
          refValidadas:rok.size,refTotal:refs.size,posValidadas:pok.size,posTotal:pos.size
        },
        avance:{lineas,contadas,porcentaje:lineas?Number((BigInt(contadas)*200n+BigInt(lineas))/(2n*BigInt(lineas))):0}};
    }
  };
}
export function analisisWms(filas){const a=acumuladorWms();for(const f of filas)a.agregar(f);return a.terminar();}
