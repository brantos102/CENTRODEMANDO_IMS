import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conciliarAgenda,tareasIndicador} from '../src/centro/agenda-viva.mjs';
const base={sede:'UIO',cliente:'DEGSO',equipo:[],inventarios:[],version:'0',estado:'Pendiente',fecha_inicio:'2026-12-01'};
test('concilia el ciclo aprobado con su inventario y conserva diciembre y referencias',()=>{
 const local=[{...base,id:'fuente',origen:'google',titulo:'Inventario Cíclico - Cliente DEGSO (Noviembre 2026)',origen_fila:425},{...base,id:'programado',origen:'google',titulo:'Inventario Ciclico - DEGSO( Noviembre - 2026 )',fecha_inicio:'2026-12-02'},{...base,id:'auto',origen:'NATIVO',titulo:'261201_DEGSO',observacion:'Importado desde Google',inventarios:[{inventario_id:'i',codigo_operativo:'261201_DEGSO',estado:'ENTREGADO'}]},{...base,id:'futuro',origen:'google',titulo:'Inventario DEGSO Diciembre 2026',fecha_inicio:'2027-01-02'}];
 const fuente=[{...local[0],referenciaArchivo:'261201_DEGSO',estado:'Entregado'}],antes=JSON.stringify(local),r=conciliarAgenda(local,fuente);
 assert.equal(r.length,2);assert.equal(r[0].estado,'Entregado');assert.equal(r[0].referenciasConservadas.length,2);assert.equal(r[1].estado,'Pendiente');assert.equal(JSON.stringify(local),antes);
});
test('indicadores separan hoy y siete días, excluyen entregados y cancelados',()=>{
 const es=[{...base,id:'v',fecha_inicio:'2026-11-30'},{...base,id:'h'},{...base,id:'p',fecha_inicio:'2026-12-08'},{...base,id:'x',estado:'Cancelado',fecha_inicio:'2026-11-20'}];
 assert.deepEqual(tareasIndicador(es,'vencidos','2026-12-01').map(e=>e.id),['v']);assert.deepEqual(tareasIndicador(es,'hoy','2026-12-01').map(e=>e.id),['h']);assert.deepEqual(tareasIndicador(es,'proximos','2026-12-01').map(e=>e.id),['p']);
});
test('referencias vacías o ambiguas no fusionan inventarios ni tareas',()=>{
 const auto={...base,id:'auto',origen:'NATIVO',titulo:'Otro ciclo',observacion:'Importado desde Google',inventarios:[{inventario_id:'i',codigo_operativo:'261201_OTRO',estado:'EN_PROCESO'}]};
 const a={...base,id:'a',origen:'google',titulo:'Otra tarea'},b={...a,id:'b'};
 assert.equal(conciliarAgenda([a,auto]).length,2);
 assert.equal(conciliarAgenda([a,b,auto],[{...a,referenciaArchivo:'261201_OTRO'}]).length,3);
});
test('un cambio local de estado se conserva y un inventario vinculado entregado resuelve su tarea',()=>{
 const e={...base,id:'local',origen:'google',titulo:'Tarea',version:'1',estado:'Pausado'};
 assert.equal(conciliarAgenda([e],[{...e,estado:'Entregado'}])[0].estado,'Pausado');
 assert.equal(conciliarAgenda([{...e,inventarios:[{inventario_id:'i',estado:'EN_PROCESO'}]}])[0].estado,'Pausado');
 assert.equal(conciliarAgenda([{...e,inventarios:[{inventario_id:'i',estado:'ENTREGADO'}]}])[0].estado,'Entregado');
});
test('planificación conserva mes de Sheets y cambios locales; fechas de fin explícitas gobiernan el calendario',async()=>{
 const {interpretarCentroGoogle}=await import('../src/centro/migracion-centro.mjs');
 const {maestroCentroGoogle,celda}=await import('./fixtures/maestro-centro-google.mjs');
 const {finalEvento}=await import('../src/centro/dominio.mjs');
 const raw=maestroCentroGoogle({fecha:'02/01/2027'});raw.cronograma[8][6]=celda('DICIEMBRE');raw.cronograma[8][7]=celda('EMERGENTE');raw.cronograma[8][13]=celda('03/01/2027');raw.cronograma[8][14]=celda(10);
 const f=interpretarCentroGoogle(raw,2026).eventos[0];assert.equal(f.mes,'DICIEMBRE');assert.equal(finalEvento(f),'2027-01-03');
 const e={...f,id:'local',origen:'google',version:'0',prioridad:'Baja',frecuencia:'ANUAL'};
 let r=conciliarAgenda([e],[f])[0];assert.equal(r.prioridad,'Alta');assert.equal(r.frecuencia,'EMERGENTE');assert.equal(r.planificacionGoogle.mes,'DICIEMBRE');assert.match(r.explicacionEstado,/Google Sheets/);
 r=conciliarAgenda([{...e,version:'1',observacion:'Decisión local'}],[f])[0];assert.equal(r.prioridad,'Baja');assert.equal(r.observacion,'Decisión local');assert.equal(r.planificacionGoogle.prioridad,'Alta');assert.match(r.explicacionEstado,/no reemplaza cambios locales/);
 r=conciliarAgenda([{...e,inventarios:[{inventario_id:'i',estado:'ENTREGADO'}]}],[f])[0];assert.equal(r.estado,'Entregado');assert.match(r.explicacionEstado,/no implica/);
});
