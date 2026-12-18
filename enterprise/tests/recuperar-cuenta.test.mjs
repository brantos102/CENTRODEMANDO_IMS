import test from 'node:test';
import assert from 'node:assert/strict';
import {estadoSolicitudCuenta} from '../src/centro/servicio.mjs';
test('Consulta y retiro de cuenta por actor y operación sin exponer datos',async()=>{
 const registros=new Map();
 const c={async execute(sql,[actor,id,tipo]){
  if(!tipo)return [[registros.get(actor+id)]];
  assert.match(sql,/^INSERT INTO ims_cm_auditoria/);
  assert.equal(registros.has(actor+id),false);registros.set(actor+id,{tipo});
 }};
 const s={operacionId:'abc',tipo:'usuario',accion:'CONSULTAR'};
 const retirar={...s,accion:'RETIRAR'};
 assert.deepEqual(await estadoSolicitudCuenta(c,'a',s),{estado:'SIN_CONFIRMAR'});
 assert.equal(registros.size,0);
 registros.set('aabc',{tipo:'usuario'});
 assert.deepEqual(await estadoSolicitudCuenta(c,'a',retirar),{estado:'CONFIRMADA'});
 await assert.rejects(estadoSolicitudCuenta(c,'a',{...s,tipo:'clave'}));
 for(const x of [retirar,s,retirar])assert.deepEqual(await estadoSolicitudCuenta(c,'b',x),{estado:'RETIRADA'});
});
