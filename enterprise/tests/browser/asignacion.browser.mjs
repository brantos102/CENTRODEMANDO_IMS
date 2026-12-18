import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('Asignación móvil, selector por sede y aviso único',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true});
 await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><select id="crear-sede"><option>UIO</option><option>GYE</option></select><input id="buscar-operario"><div id="operarios-directos"></div><p id="directos-resumen"></p>'}));
 await p.goto('https://ims.example/centro');
 await p.addStyleTag({path:'public/interfaz.css'});
 const ui=await readFile('public/interfaz.mjs','utf8'),crear=await readFile('public/crear.mjs','utf8');
 await p.addScriptTag({content:[
  ui.split('\n').find(l=>l.startsWith('const make=')),
  ui.slice(ui.indexOf('function avisarAsignaciones'),ui.indexOf('function configurarAvisos')),
  "function resumen(){} const $=id=>document.getElementById(id),ctx={personas:['UIO','UIO','GYE'].map((s,i)=>({nombre:'Persona '+i,activo:true,rol:'OPERARIO',rol_wms:'OPERADOR',actor_id:i,sedes:[s],correo:'op'+i}))};",
  crear.slice(crear.indexOf('const directos=new Set();'),crear.indexOf('function resumen(){')),
  "cargarDirectos();const avisos=avisarAsignaciones('actor'),actualizar=()=>avisos.actualizar([{id:'abc',codigo_operativo:'FINI',sede:'GYE'}]);"
 ].join('\n')});
 const checks=p.locator('input[type=checkbox]');
 assert.equal(await checks.count(),2);
 await checks.first().check();await checks.last().check();
 assert.equal(await p.evaluate(()=>directos.size),2);
 await p.selectOption('select','GYE');await p.evaluate(()=>cargarDirectos());
 assert.equal(await checks.count(),1);assert.equal(await p.evaluate(()=>directos.size),0);
 await p.locator('input[type=search],#buscar-operario').focus();await p.evaluate(()=>actualizar());
 const modal=p.locator('dialog[open]');assert.equal(await modal.count(),0);
 await p.evaluate(()=>{document.activeElement.blur();actualizar();});
 assert.deepEqual(await modal.boundingBox(),{x:0,y:0,width:360,height:640});
 assert.equal(await modal.locator('a').getAttribute('href'),'/ims?inventario=abc');
 await modal.locator('button').click();await p.evaluate(()=>actualizar());assert.equal(await modal.count(),0);
});
