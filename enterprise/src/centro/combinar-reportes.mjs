import {mismosClientes} from './clientes-identidad.mjs';
import {exigir,normal} from './dominio.mjs';
import {INV,normalizar} from '../migracion/modelo.mjs';
import {cantidadExportable} from '../../public/cantidades.mjs';

export const anioFila = r => /(?:^|\D)(20\d{2})(?:\D|$)/.exec(String(r[0]||r[1]||''))?.[1] || '';
export function interpretarReporteOriginal(rows, cliente) {
 exigir(Array.isArray(rows)&&rows.length>0,'GOOGLE_REPORTE_NO_CONFIRMADO','No se confirmó la cabecera del reporte original.');
 const texto=c=>String(c?.formattedValue??c?.effectiveValue?.stringValue??c?.effectiveValue?.numberValue??'').trim();
 for(const i of [0,1,2,4,6,14,16,21,22,23])exigir(normalizar(texto(rows[0][i]))===normalizar(INV[i]),'GOOGLE_CABECERA_DISTINTA','El reporte original no tiene las columnas esperadas.');
 return rows.slice(1).map((r,i)=>({r,fila:i+2})).filter(({r})=>r.some(c=>texto(c))).map(({r,fila})=>{try{
  exigir(!r.some(c=>c?.effectiveValue?.errorValue),'GOOGLE_CELDA_ERROR','El reporte original contiene una celda con error.');
  const out=Array.from({length:30},(_,i)=>texto(r[i]));
  exigir(out[2]&&out[6],'GOOGLE_FILA_INCOMPLETA','Hay una fila sin inventario o producto.');
  // La pertenencia viene del archivo registrado; una celda vacía se conserva vacía.
  exigir(!out[4]||mismosClientes(out[4],cliente),'GOOGLE_CLIENTE_DISTINTO','La fuente contiene un cliente distinto. Revisa la equivalencia antes de consolidar.');
  for(const i of [0,1]){const v=r[i]?.effectiveValue?.numberValue;if(v!==undefined){exigir(Number.isFinite(v)&&v>0&&v<110000,'GOOGLE_FECHA_INVALIDA');out[i]=new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10);}}
  exigir((!out[0]&&!out[1])||anioFila(out),'GOOGLE_FECHA_INVALIDA','El reporte tiene una fecha sin año verificable.');
  for(const i of [16,17,18,21,22,23,24]){const v=r[i]?.effectiveValue;if(v?.numberValue!==undefined){exigir(Number.isFinite(v.numberValue)&&Number.isSafeInteger(Math.trunc(v.numberValue)),'GOOGLE_CANTIDAD_INVALIDA','Una cantidad de Google supera la precisión segura.');out[i]=String(v.numberValue);}out[i]=cantidadExportable(out[i]);}
  return out;
 }catch(e){e.filaReporte=fila;throw e;}});
}

// Reemplaza por inventario completo, nunca por SKU: un SKU puede ocupar varias filas.
// IMS aporta los nativos actuales. Google aporta el histórico original sin duplicarlo.
export function combinarReporte(original, local, estados, {anio='TODOS'}={}) {
 const nativos=new Set(estados.filter(i=>i.nativo).map(i=>normal(i.codigo)));
 const excluidos=new Set(estados.filter(i=>i.estado!=='ENTREGADO').map(i=>normal(i.codigo)));
 const gs=original.filter(r=>!nativos.has(normal(r[2]))&&!excluidos.has(normal(r[2])));
 const originales=new Set(gs.map(r=>normal(r[2])));
 const todas=[...gs,...local.filter(r=>!originales.has(normal(r[2]))&&!excluidos.has(normal(r[2])))];
 const aniosDisponibles=[...new Set(todas.map(anioFila).filter(Boolean))].sort().reverse();
 const filas=todas.filter(r=>anio==='TODOS'||anioFila(r)===String(anio));
 exigir(filas.length<=200000,'SOLICITUD_INVALIDA','Divide el reporte por año.');
 return {filas,aniosDisponibles};
}
