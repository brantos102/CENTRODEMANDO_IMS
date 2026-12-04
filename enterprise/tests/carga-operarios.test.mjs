import {test} from 'node:test';
import assert from 'node:assert/strict';
import {agruparCarga} from '../public/carga-operarios.mjs';

test('carga separa cuentas homónimas, cuenta una tarea por persona y conserva su participación',()=>{
 const q=(id,papel='APOYO',estado='ACTIVO')=>({actor_id:id,nombre:'Persona de prueba',papel,estado});
 const e=(id,equipo,extra={})=>({id,titulo:'Tarea '+id,cliente:'DEMO',sede:'UIO',fecha_inicio:'2026-12-04',estado:'Pendiente',equipo,...extra});
 const eventos=[e('1',[q('a'),q('a','RESPONSABLE'),q('b')],{responsable_id:'a'}),
  e('2',[q('a')],{fecha_inicio:'2026-12-03',estado:'Pausado'}),
  e('3',[q('a')],{estado:'Entregado'}),e('4',[q('a')],{estado:'Cancelado'}),
  e('5',[q('a')],{cerradoSinConsolidar:true}),e('6',[q('a','APOYO','FINALIZADO'),q('c','APOYO','EXCLUIDO')]),
  e('7',[q('a')],{eliminado:true}),e('8',[])];
 const antes=JSON.stringify(eventos),carga=agruparCarga(eventos);
 assert.deepEqual(carga.map(p=>[p.id,p.tareas.map(t=>t.evento.id)]),[['a',['2','1']],['b',['1']]]);
 assert.equal(carga[0].tareas[1].papel,'RESPONSABLE');assert.equal(carga[1].tareas[0].papel,'APOYO');
 assert.equal(JSON.stringify(eventos),antes);
 assert.deepEqual(agruparCarga([]),[]);
});
