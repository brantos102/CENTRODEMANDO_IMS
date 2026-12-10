import test from 'node:test';
import assert from 'node:assert/strict';
import {guardarConsolidadoTabular,columnasConsolidado} from '../src/centro/consolidado-tabular.mjs';
test('consolidado tabular conserva ceros, vacíos, códigos y filas repetidas entre bloques',async()=>{
 const calls=[],c={execute:async(sql,params)=>{calls.push({sql,params});}};
 const filas=Array.from({length:201},()=>['2026-12-10','', '00123', '', 'CLIENTE',null,'00001',...Array(9).fill(''),0]);
 await guardarConsolidadoTabular(c,'cliente',filas,'fecha','firma');assert.equal(columnasConsolidado.length,30);assert.equal(calls.length,4);
 assert.deepEqual(calls[0].params,['cliente']);assert.equal(calls[1].params[2],'00123');assert.equal(calls[1].params[3],'');assert.equal(calls[1].params[5],null);assert.equal(calls[1].params[16],'0');assert.equal(calls[3].params[31],201);
});
test('corte vacío retira filas anteriores solo del cliente indicado',async()=>{const calls=[];await guardarConsolidadoTabular({execute:async(s,p)=>calls.push([s,p])},'cliente',[],'fecha','firma');assert.equal(calls.length,1);assert.deepEqual(calls[0][1],['cliente']);});
test('un error de escritura se propaga para revertir la transacción del corte',async()=>{let n=0;await assert.rejects(guardarConsolidadoTabular({execute:async()=>{if(++n===2)throw Error('fallo');}},'cliente',[['fila']],'fecha','firma'),/fallo/);});
