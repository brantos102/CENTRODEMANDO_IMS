import test from 'node:test';
import assert from 'node:assert/strict';
import {resolverIntento} from '../src/centro/crear.mjs';

test('Retirar solo el intento propio sin confirmar y respetar una confirmación concurrente',async()=>{
 const filas=new Map();
 const c={async execute(sql,args){
  const key=args.slice(0,2).join('/');
  if(sql.startsWith('SELECT tipo'))return [[filas.get(key)]];
  if(sql.startsWith('SELECT i.codigo'))return [key==='fin/GYE'?[{codigo:'261216_FINI',borrador:1}]:[]];
  assert.match(sql,/^INSERT INTO ims_cm_auditoria/);
  assert.ok(!filas.has(key));
  filas.set(key,{tipo:args[2],resultado:args[4]});
 }};
 const s={operacionId:'op',sede:'GYE',accion:'CONSULTAR'};
 const retirar={...s,accion:'RETIRAR'};
 assert.equal((await resolverIntento(c,'uno',s)).estado,'SIN_CONFIRMAR');
 assert.equal(filas.size,0);
 filas.set('uno/op',{tipo:'crear-inventario',resultado:'{"inventarioId":"fin"}'});
 assert.deepEqual(await resolverIntento(c,'uno',retirar),{estado:'CONFIRMADA',codigo:'261216_FINI',inventarioId:'fin',borrador:true});
 await assert.rejects(resolverIntento(c,'uno',{...s,sede:'UIO'}));
 assert.equal((await resolverIntento(c,'dos',s)).estado,'SIN_CONFIRMAR');
 for(const intento of [retirar,retirar,s])assert.equal((await resolverIntento(c,'dos',intento)).estado,'RETIRADA');
 assert.equal(filas.size,2);
});

import {motivoReversion} from '../src/centro/crear.mjs';
test('Fallo de creación indica la etapa sin exponer datos internos',()=>{
 const texto=motivoReversion({cause:{code:'ER_DUP_ENTRY',message:'datos privados'}},'registrar el stock');
 assert.match(texto,/registrar el stock/);
 assert.match(texto,/ER_DUP_ENTRY/);
 assert.doesNotMatch(texto,/privados/);
});
