import test from 'node:test';
import assert from 'node:assert/strict';
import {completarABC} from '../src/mysql/abc.mjs';
test('ABC por cliente y sede conserva origen, ceros y asigna C por defecto',async()=>{
 const filas=['001','1','001','001'].map((sku,i)=>({sku,clienteId:i===2?'otro':'h',abc:i===3?'B':''}));
 const c={execute:async(sql,[id,sede])=>{assert.equal(sede,'UIO');return [[{sku:'001',abc:id==='h'?'A':'C'}]];}};
 await completarABC(c,'UIO',filas);
 assert.deepEqual(filas.map(x=>x.abc),['A','C','C','B']);
});

test('solo A B C, sin cuarta categoría',async()=>{
 const filas=[null,'','Sin clasificar',' d ',' b ','a','c'].map((abc,i)=>({abc,sku:String(i),clienteId:'x'}));
 await completarABC({execute:async()=>[[{sku:'0',abc:' a '},{sku:'1',abc:'X'},{sku:'2',abc:'B'}]]},'GYE',filas);
 assert.deepEqual(filas.map(f=>f.abc),['A','C','B','C','B','A','C']);
});
