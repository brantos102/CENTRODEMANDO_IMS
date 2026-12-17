import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {asignarDirectos,encolarAsignaciones,enviarAsignacion} from '../src/centro/asignaciones.mjs';
const actor=randomUUID(),a=randomUUID(),b=randomUUID(),inventarioId=randomUUID();
const s={vinculacion:'NINGUNO',operarios:[a,b]};
test('Asignación opcional, exclusiva de creación sin evento y limitada a operarios válidos',async()=>{
 const c={execute:async()=>[[{actor_id:a}]]};
 await asignarDirectos(null,actor,{}, {});
 for(const datos of [s,{...s,vinculacion:'NUEVO'},{...s,operarios:[a,a]},{...s,operarios:['abc']}]){
  await assert.rejects(asignarDirectos(c,actor,datos,{inventarioId}));
 }
});
test('Dos operarios, un correo individual y espera hasta activar el borrador',async()=>{
 for(const borrador of [true,false]){
  const escrituras=[];
  const c={execute:async(sql,args)=>{
   if(sql.includes('ims_cm_politica_ui'))return [[]];
   if(sql.startsWith('SELECT p.'))return [[{actor_id:a},{actor_id:b}]];
   if(sql.startsWith('SELECT e.'))return [[{actor_id:actor,destinatario:b}]];
   escrituras.push(args);
  }};
  await asignarDirectos(c,actor,s,{inventarioId,borrador});
  assert.deepEqual(JSON.parse(escrituras[0][4]).operarios,[a,b]);
  if(borrador){assert.equal(escrituras.length,1);await encolarAsignaciones(c,inventarioId);}
  assert.equal(escrituras.length,2);
  assert.deepEqual(JSON.parse(escrituras[1][2]),{inventarioId,destinatario:b});
 }
});
test('Revalida antes de enviar y dirige al inventario sin exponer a otros destinatarios',async()=>{
 const destino={inventarioId,destinatario:b},job={id:randomUUID(),actor_id:actor};
 const enviar=rows=>enviarAsignacion({execute:async sql=>[sql.includes('ims_cm_politica_ui')?[]:rows]},job,destino,'https://ims.example:8445',m=>m);
 assert.equal((await enviar([])).omitido,true);
 const m=await enviar([{correo:'op@example.org',codigo_operativo:'FINI',sede:'GYE'}]);
 assert.deepEqual(m.destinatarios,['op@example.org']);
 assert.ok(m.texto.includes('https://ims.example:8445/ims?inventario='+inventarioId));
});
