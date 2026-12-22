import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('Editar un evento sin fin ni plazo mantiene al responsable sin asignar',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:360,height:640}});
 const ui=await readFile('public/centro.mjs','utf8'),html=await readFile('public/centro.html','utf8');
 const start=html.indexOf('<dialog id="dialog-evento"');
 await p.setContent(html.slice(start,html.indexOf('</dialog>',start)+9));
 await p.addScriptTag({content:[
  `let editar=null,guardado=null;const $=id=>document.getElementById(id),mutar=async(_,s)=>{guardado=s},actualizar=async()=>{},aviso=()=>{},fallo=e=>{throw e};
  $('evento-sede').add(new Option('GYE','GYE'));
  $('evento-responsable').add(new Option('Sin asignar',''));
  const original={id:'a',version:'3',fecha_inicio:'2027-03-10',titulo:'Conteo',cliente:'Cliente',equipo:[],sede:'GYE'};`,
  ui.slice(ui.indexOf('function sincronizarFinPlan'),ui.indexOf('async function accion(e,')),
  ui.split('\n').find(l=>l.startsWith("$('evento-form').onsubmit")),
  'nuevoEvento(original);'
 ].join('\n')});
 const fin=p.locator('#evento-fin-plan');
 await fin.fill('2027-03-09');
 assert.equal(await fin.evaluate(e=>e.checkValidity()),false);
 await fin.fill('2027-03-12');
 assert.equal(await p.inputValue('#evento-duracion'),'3');
 await p.fill('#evento-inicio-limite','2027-03-12T18:30');
 await p.evaluate(()=>document.getElementById('evento-form').requestSubmit());
 const g=await p.evaluate(()=>guardado);
 assert.equal(g.fechaFin,'2027-03-12');assert.equal(g.limite,'2027-03-12T18:30');assert.equal(g.responsableId,'');
 await p.evaluate(()=>nuevoEvento({...original,fecha_fin:guardado.fechaFin,limiteEvento:guardado.limite}));
 assert.equal(await fin.inputValue(),'2027-03-12');
 assert.equal(await p.isVisible('#evento-inicio-limite'),false);
 assert.match(await p.textContent('#evento-plazo-actual'),/18:30/);
});

test('Entregar propone hoy en Ecuador, admite otra fecha y confirma pendientes sin exigir correo',async t=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:360,height:640}});
 const js=await readFile('public/operacion.mjs','utf8'),html=await readFile('public/operacion.html','utf8');
 await p.setContent(html.match(/<form id="op-estado">[\s\S]*?<\/form>/)[0]);
 await p.evaluate(code=>{
  const $=id=>document.getElementById(id),state={inv:{estado:'EN_PROCESO',codigo:'SG'}};
  const formulario=(_,fn)=>window.enviar=fn,solicitud=()=>({}),contexto=()=>{};
  const mutar=async(_,b)=>{
   window.body=b;
   if(!b.confirmarIncompleto)throw Object.assign(Error(),{codigo:'CONFIRMACION_REQUERIDA'});
  };
  eval(code);
 },js.match(/function sincronizarCierre\(\).*$/m)[0]+js.slice(js.indexOf("formulario('op-estado'"),js.indexOf("formulario('op-retirar'"))+js.slice(js.indexOf('export function abrirEstadoIMS'),js.indexOf('export function abrirVisibilidadIMS')).replace('export ','')+';abrirEstadoIMS();');
 assert.equal(await p.isVisible('#op-destino'),false);
 assert.equal(await p.inputValue('#op-entrega'),new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil'}).format(new Date()));
 await p.fill('#op-entrega','2026-12-23');
 await p.evaluate(()=>window.enviar().catch(e=>e.codigo));
 assert.ok(await p.isVisible('#op-incompleto'));
 await p.check('#op-incompleto');await p.evaluate(()=>window.enviar());
 assert.deepEqual(await p.evaluate(()=>window.body),{estado:'ENTREGADO',fechaEntrega:'2026-12-23',asuntoEntrega:'',justificacionEntrega:'',confirmarIncompleto:true});
});
