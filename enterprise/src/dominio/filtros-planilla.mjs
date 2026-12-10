import {ErrorAuth} from '../auth/credenciales.mjs';
export const CAMPOS_PLANILLA=['cliente','sku','descripcion','posicion','serie','lote','unidad','abc','despacho','partida','categoria','estado_mercancia','conteo_1','conteo_2','conteo_final','depot','ajuste','fisico','desfase','resultado','observacion','nueva_posicion','usuarios','motivo','justificacion'];
export const canonPlanilla=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
export function filtrosPlanilla(raw,visible){
 let f={};try{f=raw?JSON.parse(raw):{};}catch{throw new ErrorAuth('SOLICITUD_INVALIDA','Filtros de planilla inválidos.',400);}
 if(!f||Array.isArray(f)||typeof f!=='object'||Object.keys(f).length>30||Object.entries(f).some(([k,v])=>!CAMPOS_PLANILLA.includes(k)||typeof v!=='string'||v.length>120))throw new ErrorAuth('SOLICITUD_INVALIDA','Filtros de planilla inválidos.',400);
 if(!visible&&Object.keys(f).some(k=>['depot','ajuste','fisico','desfase','resultado'].includes(k)))throw new ErrorAuth('SIN_PERMISO','El conteo ciego no permite filtrar por stock o diferencias.',403);
 return r=>Object.entries(f).every(([k,v])=>canonPlanilla(r[k]).includes(canonPlanilla(v)));
}
