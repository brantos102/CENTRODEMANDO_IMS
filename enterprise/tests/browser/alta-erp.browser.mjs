import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';
test('administrador valida y registra MIRGOR sin exponer contraseña en el resultado',async()=>{
 const html=await readFile(new URL('../../public/erp.html',import.meta.url),'utf8'),panel=html.slice(html.indexOf('<details id="erp-alta"'),html.indexOf('<form id="erp-form"'));
 const modulo=await readFile(new URL('../../public/erp-alta.mjs',import.meta.url));let probado=null,guardados=0;
 const server=createServer(async(req,res)=>{
  if(req.url==='/erp-alta.mjs'){res.setHeader('Content-Type','text/javascript');res.end(modulo);return;}
  if(req.url.startsWith('/api/erp/administracion')){
   let raw='';for await(const c of req)raw+=c;res.setHeader('Content-Type','application/json');
   if(req.method==='POST'){assert.equal(req.headers['x-ims-csrf'],'csrf-sintetico');if(req.url.endsWith('/probar')){probado=JSON.parse(raw);res.end(JSON.stringify({pruebaId:'prueba',estado:'VALIDANDO',etapa:'LECTURA_STOCK',segundos:21}));}else{guardados++;res.end(JSON.stringify({guardado:true,clienteNombre:'MIRGOR',sede:'UIO'}));}return;}
   res.end(JSON.stringify(req.url.endsWith('/prueba')?{pruebaId:'prueba',estado:'VALIDADA',cliente:'MIRGOR',sede:'UIO',codigo:'MIRGOR',filas:25}:{sedes:['UIO','GYE'],conexiones:[]}));return;
  }
  res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8">'+panel+'<script type="module">import {iniciarAltaERP} from "/erp-alta.mjs";iniciarAltaERP({csrf:"csrf-sintetico"},async()=>{document.body.dataset.actualizado="si"});</script>');
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#erp-alta:not([hidden]) > summary').click();for(const [k,v]of Object.entries({clienteNombre:'MIRGOR',codigo:'MIRGOR',userid:'usuario-sintetico',password:'clave-privada-sintetica'}))await page.locator('#alta-'+k).fill(v);
  await page.getByRole('button',{name:'Probar conexión',exact:true}).click();await page.waitForFunction(()=>document.getElementById('alta-aviso').textContent.includes('leyendo stock'));assert.match(await page.locator('#alta-aviso').innerText(),/90 segundos.*21 segundos/);assert.equal(await page.locator('#alta-guardar').isDisabled(),true);await page.waitForFunction(()=>!document.getElementById('alta-guardar').disabled);
  assert.equal(probado.sede,'UIO');assert.equal(probado.password,'clave-privada-sintetica');assert.equal(await page.locator('#alta-password').inputValue(),'');assert.ok(!(await page.locator('body').innerText()).includes('clave-privada-sintetica'));
  await page.locator('#alta-guardar').click();await page.waitForFunction(()=>document.body.dataset.actualizado==='si');assert.equal(guardados,1);assert.match(await page.locator('#alta-aviso').innerText(),/registrada/);
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
