import test from 'node:test';
import assert from 'node:assert/strict';
import {crearResolverSedeDrive,CARPETAS_INVENTARIOS as raices} from '../src/centro/origen-drive.mjs';

test('resuelve UIO y GYE por ancestros confirmados, con caché compartida',async()=>{
 const mapa={a:['cliente'],b:['cliente'],cliente:['mes'],mes:[raices.UIO],g:[raices.GYE]},lecturas=[];
 const resolver=crearResolverSedeDrive(async id=>{lecturas.push(id);return {parents:mapa[id]};});
 assert.equal(await resolver('a'),'UIO');assert.equal(await resolver('b'),'UIO');assert.equal(await resolver('g'),'GYE');
 assert.equal(lecturas.filter(id=>id==='mes').length,1);
});
test('no adivina sede ante acceso rechazado, archivo eliminado, ciclos o raíces contradictorias',async()=>{
 const mapa={ambigua:{parents:[raices.UIO,raices.GYE]},eliminada:{parents:[raices.UIO],trashed:true},ciclo:{parents:['ciclo']},externa:{parents:[]}};
 const resolver=crearResolverSedeDrive(async id=>{if(!mapa[id])throw Error('403');return mapa[id];});
 for(const id of ['ambigua','eliminada','ciclo','externa','sinPermiso'])assert.equal(await resolver(id),null);
});
