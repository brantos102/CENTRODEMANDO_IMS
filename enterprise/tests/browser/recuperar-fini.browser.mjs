import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

test('FINI recupera sin duplicar y mantiene otros guardados',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 let confirmado=false,disponible=false;
 const envios=[],acciones=[];
 await page.route('**/*',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.startsWith('/assets/'))return r.fulfill({path:'public/'+path.slice(8),contentType:'text/javascript'});
  if(path==='/api/centro/carpeta')return r.fulfill({status:502,json:{}});
  if(path==='/api/centro/inventarios'){
   envios.push(r.request().postDataJSON());
   return r.fulfill({status:502,json:{}});
  }
  if(path==='/api/centro/resolver-creacion'){
   const {accion}=r.request().postDataJSON();acciones.push(accion);if(!disponible)return r.fulfill({status:502,json:{}});
   return r.fulfill({json:confirmado?{estado:'CONFIRMADA',inventarioId:'fin'}:{estado:accion==='RETIRAR'?'RETIRADA':'SIN_CONFIRMAR'}});
  }
  if(path.startsWith('/api/'))return r.fulfill({json:{}});
  return r.fulfill({contentType:'text/html',body:`<div id="aviso"></div><button hidden id="recuperar"></button>
   <script type="module">import * as cm from '/assets/comun-centro.mjs';
   cm.estado.sesion={usuario:{actorId:'uno'}};window.cm=cm;await cm.prepararRecuperacion()</script>`});
 });
 await page.goto('http://localhost/crear');
 page.setDefaultTimeout(4000);
 await page.waitForFunction(()=>window.cm);
 await page.evaluate(()=>cm.mutar('/api/centro/carpeta',{}).catch(()=>{}));
 const alta=()=>page.evaluate(()=>cm.mutar('/api/centro/inventarios',{codigo:'261216_FINI',sede:'GYE'}).catch(()=>{}));
 await alta();await alta();
 assert.equal(envios.length,1);
 assert.match(await page.innerText('#recuperar'),/261216_FINI/);
 await page.reload();
 await page.getByText('Anular intento · GYE · 261216_FINI').waitFor();
 disponible=true;
 await page.getByText('Anular intento · GYE · 261216_FINI').click();
 await page.waitForFunction(()=>!cm.estado.creacionPendiente);
 assert.equal(await page.isVisible('#recuperar'),true);
 await alta();assert.equal(envios.length,2);
 assert.notEqual(envios[0].operacionId,envios[1].operacionId);
 assert.equal(await page.evaluate(()=>cm.estado.creacionPendiente),'');
 confirmado=true;
 const r=await page.evaluate(()=>cm.mutar('/api/centro/inventarios',{codigo:'261216_FINI',sede:'GYE'}));
 assert.equal(r.inventarioId,'fin');
 assert.equal(envios.length,3);
 assert.deepEqual(acciones,['RETIRAR','RETIRAR','RETIRAR','RETIRAR']);
});
