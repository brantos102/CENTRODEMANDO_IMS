import {inflateRawSync} from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import {resumenCodigos,construirPlanilla,analisisExcel} from '../src/centro/planilla.mjs';
import {xlsxLibro} from '../src/centro/archivos.mjs';
import {tablaInventario} from '../src/centro/reportes.mjs';
import {resultadoWms} from '../src/dominio/analisis-wms.mjs';
const fila={id:'1',sku:'001',abc:'A',posicion:'P1',depot:'12.50',conteo_1:'10',ajuste:'2.5',unidad:'UN'};
test('resumen por código conserva decimales, pendientes y diferencias compensadas',()=>{
 const filas=[fila,{...fila,posicion:'P2',ajuste:'0'},{...fila,posicion:'P3',ajuste:'5'}];
 const [a]=resumenCodigos(filas);
 assert.equal(a.fisico,'37.5');assert.equal(a.depot,'37.5');assert.equal(a.resultado,'DIFERENCIAS');
 assert.equal(resumenCodigos([...filas,{...fila,conteo_1:null}])[0].resultado,'PENDIENTE');
 assert.equal(resumenCodigos([fila,{...fila,cliente_id:'otro'},{...fila,inventario_id:'otro'},{...fila,unidad:'BX'}]).length,4);
});
test('libro respeta cantidades, totales y conteo ciego',async()=>{
 const n={sede:'UIO',codigo_operativo:'Prueba',estado:'EN_PROCESO'},filas=[{...fila,resultado:resultadoWms(fila)}],tabla=tablaInventario(n,filas);
 const hojas=construirPlanilla(n,filas,tabla);
 const a=analisisExcel(hojas[0]);
 assert.deepEqual(a[12].slice(1,6),['001','A','12.5','12.5','CORRECTO']);
 assert.equal(a[9][2],'100.00 %');assert.equal(a.at(-1)[3],'12.5');
 const libro=await xlsxLibro(hojas);
 const ruta='xl/drawings/drawing1.xml',inicio=libro.indexOf(ruta);
 assert.ok(inicio>=30);
 const dibujo=inflateRawSync(libro.subarray(inicio+ruta.length+libro.readUInt16LE(inicio-2))).toString();
 assert.ok(dibujo.includes('<xdr:from><xdr:col>1</xdr:col><xdr:colOff>285750</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>180975</xdr:rowOff></xdr:from>'));
 assert.equal(construirPlanilla(n,filas,tabla,[],[],{ciego:true})[0].codigos,undefined);
});

test('efectividad real de 68.675 unidades con siete faltantes en seis SKU y seis posiciones',async()=>{
 const {analisisWms}=await import('../src/dominio/analisis-wms.mjs');
 const filas=Array.from({length:432},(_,i)=>{
  const depot=i===0?68244:1;
  return {id:String(i),sku:'S'+i,posicion:'P'+i%183,depot:String(depot),conteo_1:String(depot-(i===0?2:i<6?1:0))};
 });
 for(const f of filas)f.resultado=resultadoWms(f);
 const r=analisisWms(filas);
 assert.deepEqual(r.avance,{lineas:432,contadas:432,porcentaje:100});
 const n={sede:'GYE',codigo_operativo:'Prueba',estado:'EN_PROCESO'};
 const [hoja]=construirPlanilla(n,filas,tablaInventario(n,filas));
 const excel=analisisExcel(hoja);
 for(const [clave,col,detalle,validas,total,dif,pct] of [
  ['uni',2,'unidades',68668,68675,7,'99.99'],
  ['ref',7,'referencias',426,432,6,'98.61'],
  ['pos',12,'posiciones',177,183,6,'96.72']
 ]){
  const d=r.detalleEfectividad[detalle];
  assert.equal(Number(d.validadas),validas);
  assert.equal(Number(d.total),total);
  assert.equal(Number(d.conDiferencia),dif);
  assert.equal(Number(r.kpis[clave+'Validadas']),validas);
  assert.equal(r.kpis[{uni:'efectividadUnidades',ref:'efectividadRef',pos:'efectividadPos'}[clave]],pct);
  assert.equal(Number(excel[7][col]),validas);
  assert.equal(Number(excel[8][col]),dif);
  assert.equal(excel[9][col],pct+' %');
 }
});
