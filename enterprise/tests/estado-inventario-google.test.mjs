import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluarEstadoGoogle} from '../src/centro/estado-inventario-google.mjs';
import {interpretarPanelGoogle} from '../src/centro/google-hojas.mjs';
import {indicadores} from '../src/centro/dominio.mjs';
const celda=x=>({effectiveValue:{stringValue:x},formattedValue:x});
test('panel conserva orden de H, responsable de I y cantidades contadas exactas de J:L',()=>{
 const encabezados=['CLIENTE','LINK','ID','FECHA / HORA INICIO','FECHA / HORA FINAL','SEDE','AVANCE','ORDEN ( E-MAIL )','RESPONSABLE','UNIDADES CONTADAS','REFERENCIAS CONTADAS','POSICIONES CONTADAS'];
 const [r]=interpretarPanelGoogle([encabezados.map(celda),['CLIENTE SINTÉTICO','261119_DEMO','archivo_sintetico_1234567890','19/11/2026','20/11/2026','UIO','Entregado','Entrega confirmada','Responsable sintético','331','69','4'].map(celda)]);
 assert.equal(r.ordenAsunto,'Entrega confirmada');assert.equal(r.responsable,'Responsable sintético');assert.equal(r.unidades,'331.000000000');assert.equal(r.fechaFin,'2026-11-20');
});
test('estado de entrega admite fecha pendiente, detecta cronología inválida y protege una entrega frente a una fuente antigua',()=>{
 const g={estadoOrigen:'Entregado',fechaInicio:'2026-12-01'};
 assert.equal(evaluarEstadoGoogle(g).estadoDestino,'ENTREGADO');assert.equal(evaluarEstadoGoogle(g).fechaEntregaPendiente,true);
 assert.equal(evaluarEstadoGoogle({...g,fechaFin:'2026-11-30'}).cambioEstado,false);
 assert.equal(evaluarEstadoGoogle({...g,estadoOrigen:'En proceso'},'ENTREGADO').estadoDestino,'ENTREGADO');
});
test('cumplimiento usa tareas del cronograma y entregados anuales usa inventarios del panel, como Centro Integral',()=>{
 const eventos=[{fecha_inicio:'2026-11-19',estado:'Entregado'},{fecha_inicio:'2026-12-01',estado:'Pendiente'}];
 const panel=[{fecha_inicio:'2026-12-01',estado:'Entregado',cliente:'DEMO',unidades:'331',referencias:69,posiciones:4}];
 const r=indicadores(eventos,panel,'2026-12-01');assert.equal(r.cumplimientoAnio,50);assert.equal(r.entregados,1);assert.equal(r.avanceMes,100);assert.equal(r.unidades,'331.000000000');
});
