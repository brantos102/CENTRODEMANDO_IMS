import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicarAuxiliaresGoogle} from '../src/centro/auxiliares-google.mjs';
import {googleAuxiliares,celdaAux} from './fixtures/auxiliares-google.mjs';
const inventario={id:'inv-sintetico',codigo_operativo:'261208_FLUKE'};
const hallazgo={id:'h1',sku:'00077',descripcion:'Producto adicional',serie:'000009',lote:'L1',posicion:'A-2',cantidad:'1.000000000',observacion:'Encontrado',justificacion:'Fuera de stock',creado_en:new Date('2026-12-09T01:00:00Z')};
const ejecutar=(g,opts={})=>publicarAuxiliaresGoogle({base:'https://sheets.googleapis.com/v4/spreadsheets/sintetico',json:g.json,headers:{},inventario,series:[],adicionales:[],...opts});
test('series se publican únicamente en B como texto; conserva ceros, fórmulas y filas manuales',async()=>{
 const g=googleAuxiliares();g.series.rows[1][1]=celdaAux('MANUAL');const formula=structuredClone(g.series.rows[1]);
 const r=await ejecutar(g,{series:[{id:'s1',serie:'000009'},{id:'s2',serie:'=123'}]});
 assert.equal(r.seriesConfirmadas,2);assert.equal(r.pendientes,0);assert.deepEqual(g.series.rows[1],formula);
 assert.equal(g.series.rows[2][1].userEnteredValue.stringValue,'000009');assert.equal(g.series.rows[3][1].userEnteredValue.stringValue,'=123');
 assert.ok(g.lotes.flat().filter(x=>x.updateCells).every(x=>x.updateCells.range.startColumnIndex===1));
 const n=g.lotes.length;const repetida=await ejecutar(g,{series:[{id:'s1',serie:'000009'},{id:'s2',serie:'=123'}]});assert.equal(repetida.seriesConfirmadas,2);assert.equal(g.lotes.length,n);
});
test('adicional va a ALTERNA con C1, una serie equivale a uno; no escribe reconteos J/K',async()=>{
 const g=googleAuxiliares(),r=await ejecutar(g,{series:[{id:'s1',serie:'000009'}],adicionales:[hallazgo]});assert.equal(r.adicionalesConfirmados,1);assert.equal(r.seriesConfirmadas,1);assert.equal(r.pendientes,0);
 const row=g.alterna.rows[1];assert.equal(row[1].effectiveValue.stringValue,'261208_FLUKE');assert.equal(row[3].effectiveValue.stringValue,'00077');assert.equal(row[5].effectiveValue.stringValue,'000009');assert.equal(row[8].effectiveValue.numberValue,1);assert.match(row[0].effectiveValue.stringValue,/08.*12.*2026/);assert.equal(row[12].effectiveValue.stringValue,hallazgo.justificacion);assert.equal(row[9],undefined);assert.equal(row[10],undefined);
 const n=g.lotes.length;assert.equal((await ejecutar(g,{adicionales:[hallazgo]})).pendientes,0);assert.equal(g.lotes.length,n);
});
test('recupera respuesta perdida sin duplicar y denuncia edición manual de una captura publicada',async()=>{
 const g=googleAuxiliares();g.perderRespuesta();const a=await ejecutar(g,{adicionales:[hallazgo]});assert.equal(a.pendientes,1);assert.ok(a.incidencias.length);
 const n=g.lotes.length,b=await ejecutar(g,{adicionales:[hallazgo]});assert.equal(b.pendientes,0);assert.equal(g.lotes.length,n);
 g.alterna.rows[1][8]=celdaAux('7');const c=await ejecutar(g,{adicionales:[hallazgo]});assert.equal(c.pendientes,1);assert.equal(c.incidencias[0].motivo,'CAPTURA_AUXILIAR_MODIFICADA_EN_GOOGLE');assert.equal(g.lotes.length,n);
});
test('adopta una serie manual coincidente sin sobrescribir ni duplicar; bloquea coincidencias ambiguas',async()=>{
 const g=googleAuxiliares();g.series.rows[1][1]=celdaAux('000009');const r=await ejecutar(g,{series:[{id:'s1',serie:'000009'}]});assert.equal(r.pendientes,0);assert.ok(g.lotes.flat().every(x=>x.createDeveloperMetadata));
 const otra=googleAuxiliares();otra.series.rows[1][1]=celdaAux('000009');otra.series.rows[2]=[{},celdaAux('000009')];const b=await ejecutar(otra,{series:[{id:'s1',serie:'000009'}]});assert.equal(b.incidencias[0].motivo,'CAPTURA_MANUAL_NO_UNIVOCA');assert.equal(otra.lotes.length,0);
 const dup=await ejecutar(googleAuxiliares(),{series:[{id:'s1',serie:'000009'},{id:'s2',serie:'000009'}]});assert.equal(dup.pendientes,2);assert.equal(dup.incidencias.length,2);
});
test('cabecera o permisos incompatibles conservan capturas pendientes y no escriben datos',async()=>{
 const g=googleAuxiliares();g.series.rows[0][1]=celdaAux('OTRA COLUMNA');const a=await ejecutar(g,{series:[{id:'s1',serie:'000009'}]});assert.equal(a.incidencias[0].motivo,'GOOGLE_CABECERA_DISTINTA');assert.equal(g.lotes.length,0);
 const h=googleAuxiliares(),b=await ejecutar(h,{series:[{id:'s1',serie:'000009'}],autorizar:async()=>{throw Object.assign(Error('revocado'),{codigo:'SIN_PERMISO'});}});assert.equal(b.incidencias[0].motivo,'SIN_PERMISO');assert.equal(h.lotes.length,0);
 h.hojas.splice(1,1);const c=await ejecutar(h,{adicionales:[hallazgo]});assert.equal(c.incidencias[0].motivo,'GOOGLE_HOJA_AUXILIAR_AUSENTE');
});
test('limita cada lote, amplía filas y rechaza cantidades que Sheets no representa exactamente',async()=>{
 const g=googleAuxiliares(),ss=Array.from({length:201},(_,i)=>({id:'s'+i,serie:'00'+i}));const r=await ejecutar(g,{series:ss});assert.equal(r.seriesConfirmadas,200);assert.equal(r.pendientes,1);assert.equal(g.series.properties.gridProperties.rowCount,201);assert.equal((await ejecutar(g,{series:ss})).pendientes,0);
 const h=googleAuxiliares(),b=await ejecutar(h,{adicionales:[{...hallazgo,serie:null,cantidad:'1234567890123456.000000000'}]});assert.equal(b.incidencias[0].motivo,'GOOGLE_PRECISION_INVALIDA');assert.equal(h.lotes.length,0);
 const c=await ejecutar(h,{adicionales:[{...hallazgo,serie:null,cantidad:'0.000000001'}]});assert.equal(c.pendientes,0);assert.equal((await ejecutar(h,{adicionales:[{...hallazgo,serie:null,cantidad:'0.000000001'}]})).pendientes,0);
});

test('amplía la tabla nativa de series y alterna conservando columnas y fórmulas',async()=>{
 const g=googleAuxiliares();for(const h of g.hojas)h.tables=[{tableId:'tabla'+h.properties.sheetId,range:{sheetId:h.properties.sheetId,startRowIndex:0,endRowIndex:2,startColumnIndex:0,endColumnIndex:h.properties.gridProperties.columnCount}}];
 const a=await ejecutar(g,{series:[{id:'s1',serie:'0001'},{id:'s2',serie:'0002'}],adicionales:[hallazgo,{...hallazgo,id:'h2',sku:'OTRO'}]});
 assert.equal(a.completo,true,JSON.stringify(a));assert.equal(g.series.tables[0].range.endRowIndex,3);assert.equal(g.alterna.tables[0].range.endRowIndex,3);assert.ok(g.lotes.flat().filter(r=>r.updateTable).every(r=>r.updateTable.fields==='range'));
 assert.ok(g.series.rows[1][2].userEnteredValue.formulaValue);
});
