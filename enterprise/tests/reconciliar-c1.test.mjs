import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reparar,plan} from '../deploy/reconciliar-c1.mjs';
const filas=Array.from({length:124},(_,id)=>({id,cliente_id:'x',serie:'s'+id,depot:'1',version:'1',escaneada:id<20?1:0,conteo_1:id<66?'1':'0',conteo_2:id<12?'1':null,conteo_final:id<4?'1':null,observacion:id<58?'':'SERIES NO VALIDADAS'}));
const evento={asignaciones:filas.slice(58).map(l=>({lineaId:l.id,cantidad:l.conteo_1,version:l.version}))};
test('rechaza cambios y duplicados',()=>{
 for(const cambio of [{version:2},{conteo_2:1},{conteo_1:null},{escaneada:1},{ajuste:'1'},{serie:'s1'}]){
  const f=structuredClone(filas);Object.assign(f[80],cambio);
  assert.throws(()=>plan(f,evento));
 }
 const e=structuredClone(evento);e.asignaciones[1]=e.asignaciones[0];
 assert.throws(()=>plan(filas,e));
});
test('corrige solo 58, conserva 8 y 58 previas, segunda ejecución bloqueada',async()=>{
 const rows=structuredClone(filas);
 const c={execute:async q=>{
 if(q.includes('l.*,d.serie'))return [structuredClone(rows)];
 if(q.includes('ims_nat_evento'))return [[{resultado:JSON.stringify({sku:'x',posicion:'p',clienteId:'x',etapa:1,cantidad:'66',sinSeries:true,filasOrigen:124}),despues:JSON.stringify(evento)}]];
 return [[{id:'id',archivo:'a',version:'1'}]];
 }};
 let backup=false;
 const api={respaldo(){backup=true;},async ejecutarOperacion({solicitud:s}){
 assert.ok(backup);const l=rows[s.lineaId];assert.equal(l.conteo_1,'0');l.conteo_1=null;l.version='2';return {versionLinea:'2',version:String(+s.versionEsperada+1)};
 },async guardarConteo({solicitud:s}){const l=rows[s.lineaId];assert.equal(l.conteo_1,null);l.conteo_1=s.cantidad;l.version='3';}};
 const run=()=>reparar(c,{}, {sku:'x',pos:'p',archivo:'a'},api);
 assert.equal((await run()).corregidas,58);
 assert.deepEqual(rows.slice(0,66),filas.slice(0,66));
 await assert.rejects(run,/LOTE_MODIFICADO/);
});
