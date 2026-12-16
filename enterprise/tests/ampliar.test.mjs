import {prepararAmpliacion} from '../src/mysql/operacion-nativa.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const clienteId='11111111-1111-4111-8111-111111111111',n={sede:'GYE',perfiles:[{cliente_id:clienteId}]};
const f={sku:'001',posicion:'A1',clienteId,depot:'4.000000000'},s={filas:[f],unidades:f.depot};
test('ampliación conserva capturas y asigna número al final',()=>{
 const anterior={...f,numero:44,posicion:'A2',conteo_1:'3'};
 const [r]=prepararAmpliacion(n,s,null,[anterior]);
 assert.equal(r.numero,45);assert.equal(r.sku,'001');assert.equal(anterior.conteo_1,'3');
 assert.throws(()=>prepararAmpliacion(n,s,null,[r]));
 assert.throws(()=>prepararAmpliacion(n,{...s,filas:[f,f]},null,[]));
 assert.throws(()=>prepararAmpliacion(n,{...s,unidades:'5'},null,[]));
});
test('ERP solo admite selección revisada de la sede y cliente',()=>{
 const vista={sede:'GYE',seleccion:{modo:'SKU',skus:['001']},filas:[f]};
 const b={consultaId:'x',indices:[0],unidades:f.depot};
 assert.equal(prepararAmpliacion(n,b,vista,[])[0].depot,f.depot);
 assert.throws(()=>prepararAmpliacion(n,b,{...vista,sede:'UIO'},[]));
 assert.throws(()=>prepararAmpliacion({...n,perfiles:[]},b,vista,[]));
 assert.throws(()=>prepararAmpliacion(n,{...b,indices:[1]},vista,[]));
});
