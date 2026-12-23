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
