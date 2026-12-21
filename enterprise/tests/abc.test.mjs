import test from 'node:test';
import assert from 'node:assert/strict';
import {completarABC} from '../src/mysql/abc.mjs';
test('ABC por cliente y sede conserva origen, ceros y no inventa faltantes',async()=>{
 const filas=['001','1','001','001'].map((sku,i)=>({sku,clienteId:i===2?'otro':'h',abc:i===3?'B':''}));
 const c={execute:async(sql,[id,sede])=>{assert.equal(sede,'UIO');return [[{sku:'001',abc:id==='h'?'A':'C'}]];}};
 await completarABC(c,'UIO',filas);
 assert.deepEqual(filas.map(x=>x.abc),['A','','C','B']);
});
