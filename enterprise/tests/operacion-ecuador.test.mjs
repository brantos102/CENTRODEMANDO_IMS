import test from 'node:test';
import assert from 'node:assert/strict';
import {prorroga,programarViernes,enviarViernes} from '../src/centro/seguimiento.mjs';
import {codigoSede} from '../public/sede-inventario.mjs';
import {validarNombreSede} from '../src/mysql/nombre-inventario.mjs';
import {calendarioEvento} from '../src/centro/conectores.mjs';
test('nombres de clientes compartidos, colisión en históricos',async()=>{
 for(const [nombre,u,g] of [['mirgor','MIRGOR_UIO','MIRGOR'],['SG','SG','SAINT GOBAINT']]){
  for(const [s,alias] of [['UIO',u],['GYE',g]]){
   const codigo=codigoSede(s,nombre,'261230_'+nombre);
   assert.equal(codigo,'261230_'+alias);
   await validarNombreSede({},s,nombre,codigo);
  }
 }
 await assert.rejects(validarNombreSede({execute:async()=>[[{usado:1}]]},'GYE','OTRO','261230_OTRO'),/OTRO_GYE/);
});
test('dos días calendario incluso en cambio de año, sin repetición',()=>{
 const e={fecha_inicio:'2026-12-31',duracion:1,estado:'En curso'};
 assert.deepEqual(prorroga(e,'2027-01-01'),{fin:'2026-12-31',nuevo:'2027-01-02',duracion:3});
 for(const extra of [{prorrogado:true},{eliminado:true},{estado:'Finalizado'}])assert.equal(prorroga({...e,...extra},'2027-01-01'),null);
 for(const fecha of ['2026-12-31','2027-01-03'])assert.equal(prorroga(e,fecha),null);
});
test('viernes por sede, idempotencia y descarte al cerrar',async()=>{
 const hoy='2027-01-01',pf={sedes:['UIO'],permisos:{recordatorios:true}},ids=[];
 const u={actor_id:'lider',correo:'lider@example.com'},c={execute:async(q,a)=>{
 if(q.startsWith('INSERT'))return ids.push(a[0]);
 return [q.includes('ims_cm_acceso')?[u]:[]];
 }};
 for(const d of [hoy,hoy,'2027-01-02'])await programarViernes(c,{actorId:'admin'},pf,d);
 assert.equal(ids.length,2);assert.equal(ids[0],ids[1]);
 const s={hoy,sede:'UIO',actor:'lider'};
 assert.ok((await enviarViernes(c,{},s,pf,assert.fail,hoy)).omitido);
 assert.ok((await enviarViernes(c,{},s,pf,assert.fail,'2027-01-02')).omitido);
});
test('calendario UIO conserva eventos existentes, GYE mantiene destino',async()=>{
 const cfg={calendario:'primary',calendarioUio:'uio@example.com'},e={id:'abc',sede:'UIO'};
 assert.equal(await calendarioEvento(cfg,{...e,sede:'GYE'},assert.fail),cfg);
 for(const status of [200,404]){
 const r=await calendarioEvento(cfg,e,async url=>url.includes('oauth2')?Response.json({access_token:'test',expires_in:3600}):new Response(null,{status}));
 assert.equal(r.calendario,status===200?'primary':cfg.calendarioUio);
 }
});
import {transicion} from '../src/centro/dominio.mjs';
test('Slotting en pre-entrega no se marca entregado',()=>{
 const pf={rol:'LIDER',sedes:['UIO']},e={sede:'UIO',estado:'En curso',categoria:'Slotting'};
 assert.deepEqual(transicion(e,'preentrega',pf,'lider'),{estado:'Pausado'});
 assert.throws(()=>transicion({...e,estado:'Entregado'},'preentrega',pf,'lider'));
 assert.throws(()=>transicion({...e,categoria:'WTW'},'preentrega',pf,'lider'));
});
test('GYE rechaza el calendario UIO incluso con configuración antigua',async()=>{
 for(const calendario of ['inventariosuio@itsanet.com','uio@example.com'])
  await assert.rejects(calendarioEvento({calendario,calendarioUio:'uio@example.com'},{sede:'GYE'},assert.fail),/calendarios por sede/);
});
