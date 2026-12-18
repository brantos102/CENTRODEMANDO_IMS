import {test} from 'node:test';
import assert from 'node:assert/strict';
import {politicaConteo} from '../src/mysql/politica-conteo.mjs';
test('visibilidad interpreta 0 de MySQL como oculto y nunca agrega teórico a un inventario histórico',async()=>{
 for(const mostrar_depot of [false,0,'0',null,undefined]){const p=await politicaConteo(null,{},{perfiles:[{rol:'OPERADOR'}],mostrar_depot});assert.equal(p.conteoCiego,true);}
 for(const mostrar_depot of [true,1,'1']){const p=await politicaConteo(null,{},{perfiles:[{rol:'OPERADOR'}],mostrar_depot});assert.equal(p.puedeVerTeorico,true);}
 const h=await politicaConteo(null,{},{perfiles:[{rol:'SUPERVISOR'}],mostrar_depot:'1',esNativo:false});assert.equal(h.puedeVerTeorico,false);
});
test('líder y admin consultan sin heredar ajustes de supervisor',async()=>{
 for(const rol of ['LIDER','ADMIN','OPERADOR','COORDINADOR']){
  const c={execute:async()=>[[{rol}]]};
  const r=await politicaConteo(c,{centroHabilitado:true},{perfiles:[{rol:'OPERADOR'}]});
  assert.equal(r.puedeVerTeorico,rol!=='OPERADOR');
  assert.equal(r.conteoCiego,rol==='OPERADOR');
  assert.equal(r.puedeAjustar||r.puedeConfigurarCantidades||r.puedeReiniciar,false);
 }
});

test('administradores y líderes con supervisión cambian la visibilidad del corte para los operarios',async()=>{
 for(const rol of ['LIDER','ADMIN','COORDINADOR','OPERARIO','AUDITOR']){
  const c={execute:async()=>[[{rol}]]};
  for(const mostrar_depot of [0,1]){
   const r=await politicaConteo(c,{centroHabilitado:true},{perfiles:[{rol:'SUPERVISOR'}],mostrar_depot});
   assert.equal(r.puedeConfigurarCantidades,['ADMIN','LIDER'].includes(rol));
   if(rol==='OPERARIO')assert.equal(r.conteoCiego,!mostrar_depot);
  }
 }
});
