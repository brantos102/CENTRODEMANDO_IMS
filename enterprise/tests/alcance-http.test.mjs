import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {leerOperacion} from '../src/http/api.mjs';
import {calcularAlcance,cambiarAlcance} from '../src/mysql/alcance-inventario.mjs';

function peticion(body){
  const bytes=Buffer.from(JSON.stringify(body));
  const req=Readable.from([bytes.subarray(0,16384),bytes.subarray(16384)]);
  req.headers={'content-type':'application/json'};
  return req;
}
const filas=Array.from({length:1001},(_,i)=>({
  id:randomUUID(),numero:i+1,version:'18446744073709551615',depot:'1',conteo_1:null
}));
const p={actorId:randomUUID(),centroHabilitado:true};
function solicitud(n){
  return {inventarioId:randomUUID(),operacionId:randomUUID(),versionEsperada:'1',
    accion:'excluir',motivo:'á'.repeat(500),lineas:filas.slice(0,n).map(({id,version})=>({id,version}))};
}
for(const n of [329,1000])test('Alcance admite excluir y reintegrar '+n+' líneas en bloque',async()=>{
  const body=solicitud(n);
  assert.ok(Buffer.byteLength(JSON.stringify(body))>16384);
  const s=await leerOperacion(peticion(body),'alcance');
  const e=cambiarAlcance(calcularAlcance(filas,[]),s,p);
  assert.equal(e.excluidas.length,n);
  const r=await leerOperacion(peticion({...body,operacionId:randomUUID(),accion:'reintegrar'}),'alcance');
  assert.equal(cambiarAlcance(calcularAlcance(filas,e.excluidas),r,p).excluidas.length,0);
});
test('Se conservan los límites de alcance, de líneas y de otras operaciones',async()=>{
  const s=await leerOperacion(peticion(solicitud(1001)),'alcance');
  assert.throws(()=>cambiarAlcance(calcularAlcance(filas,[]),s,p),/1000/);
  await assert.rejects(leerOperacion(peticion({dato:'a'.repeat(96*1024)}),'alcance'),/demasiado grande/);
  await assert.rejects(leerOperacion(peticion(solicitud(329)),'estado'),/demasiado grande/);
});
