import {ErrorAuth} from '../auth/credenciales.mjs';
export const CAMPOS_PLANILLA=['cliente','sku','descripcion','posicion','serie','lote','unidad','abc','despacho','partida','categoria','estado_mercancia','conteo_1','conteo_2','conteo_final','depot','ajuste','fisico','desfase','resultado','observacion','nueva_posicion','usuarios','motivo','justificacion'];
export const canonPlanilla=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
export function filtrosPlanilla(raw,visible){
 let f={};try{f=raw?JSON.parse(raw):{};}catch{throw new ErrorAuth('SOLICITUD_INVALIDA','Filtros de planilla inválidos.',400);}
 if(!f||Array.isArray(f)||typeof f!=='object'||Object.keys(f).length>30||Object.entries(f).some(([k,v])=>!CAMPOS_PLANILLA.includes(k)||!(typeof v==='string'?v.length<=120:Array.isArray(v)&&v.length>0&&v.length<=30&&v.every(x=>typeof x==='string'&&x.length>0&&x.length<=120))))throw new ErrorAuth('SOLICITUD_INVALIDA','Filtros de planilla inválidos.',400);
 if(!visible&&Object.keys(f).some(k=>['depot','ajuste','fisico','desfase','resultado'].includes(k)))throw new ErrorAuth('SIN_PERMISO','El conteo ciego no permite filtrar por stock o diferencias.',403);
 const numericas=new Set(['conteo_1','conteo_2','conteo_final','depot','ajuste','fisico','desfase']);
 const clave=(k,x)=>numericas.has(k)?canonPlanilla(x).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,''):canonPlanilla(x);
 const condiciones=Object.entries(f).map(([k,v])=>{
  if(!Array.isArray(v)){const q=canonPlanilla(v);return r=>canonPlanilla(r[k]).includes(q);}
  const elegidos=new Set(v.map(x=>clave(k,x)));
  return r=>elegidos.has(clave(k,r[k]??'—'));
 });
 return r=>condiciones.every(c=>c(r));
}
