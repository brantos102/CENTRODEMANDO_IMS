import test from 'node:test';
import assert from 'node:assert/strict';
import {comparar} from '../tools/conciliar-cortes.mjs';
const l={cliente:'HYCITE',sku:'001',posicion:'A',categoria:'DISPONIBLE',depot:'12.000000000',conteo_1:null,conteo_2:null,conteo_final:null};
const g={...l,conteo_1:'0.000000000',ajuste:l.depot,motivo:'UBICACION ERRONEA',justificacion:'RESUELTO GESTION INVENTARIOS'};
test('conciliación distingue cero, vacíos, categorías y repetición',()=>{
 const b={...l,categoria:'BLOQUEADO',conteo_1:l.depot};
 const [plan]=comparar([l,b],[b,g]);
 assert.deepEqual(plan.entradas,[{etapa:1,cantidad:'0.000000000'}]);
 assert.equal(plan.ajuste,true);
 assert.deepEqual(comparar([g],[g]),[]);
});
test('detiene ambigüedad, capturas distintas y ajustes previos',()=>{
 assert.throws(()=>comparar([l,l],[g,g]));
 for(const cambio of [{conteo_1:'1.000000000'},{ajuste:'-2.000000000'},{cliente:'OTRO'},{categoria:'OTRA'},{depot:'15'}])assert.throws(()=>comparar([{...l,...cambio}],[g]));
});
test('las notas se completan sin sobrescribir una nota local',()=>{
 const hoja={...g,observacion:'Pallet observado',nueva_posicion:'BM-G-57-4'};
 assert.deepEqual(comparar([g],[hoja])[0].notas,{observacion:hoja.observacion,nueva_posicion:hoja.nueva_posicion});
 assert.throws(()=>comparar([{...g,observacion:'Otra'}],[hoja]));
 assert.deepEqual(comparar([hoja],[hoja]),[]);
});
test('conciliación explícita limitada a los conflictos identificados',()=>{
 const local={...l,numero:95,conteo_1:'9.000000000'};
 const hoja={...l,conteo_1:l.depot};
 assert.throws(()=>comparar([local],[hoja],'261222_HYCITE'));
 const [plan]=comparar([local],[hoja],'261215_HYCITE');
 assert.equal(plan.corregir,true);
 assert.deepEqual(plan.entradas,[{etapa:1,cantidad:l.depot}]);
 for(const cambio of [{numero:96},{conteo_2:'0.000000000'},{ajuste:'1'}])
  assert.throws(()=>comparar([{...local,...cambio}],[hoja],'261215_HYCITE'));
 const anterior={...hoja,numero:162,observacion:'anterior'};
 const nueva={...anterior,observacion:'verificada'};
 assert.throws(()=>comparar([anterior],[nueva],'261215_HYCITE'));
 assert.equal(comparar([anterior],[nueva],'261222_HYCITE')[0].notas.observacion,'verificada');
});
