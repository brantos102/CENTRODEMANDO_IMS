import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('Recuperar guardado desde Inicio sin formularios de usuarios ni perfil',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const p=await browser.newPage(),envios=[];
 p.setDefaultTimeout(3500);
 let confirmado=false,fallar=true;
 await p.route('**/*',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.startsWith('/assets/'))return r.fulfill({path:'public/'+path.slice(8)});
  if(path==='/api/centro/resolver-cuenta'){
   const datos=r.request().postDataJSON();
   assert.deepEqual(Object.keys(datos).sort(),['accion','operacionId','tipo']);
   return r.fulfill({json:{estado:confirmado?'CONFIRMADA':datos.accion==='RETIRAR'?'RETIRADA':'SIN_CONFIRMAR'}});
  }
  if(['/api/centro/usuario','/api/centro/clave'].includes(path)){
   envios.push(r.request().postDataJSON());return r.fulfill({status:fallar?502:200,json:{guardado:true}});
  }
  if(path.startsWith('/api/'))return r.fulfill({json:{}});
  return r.fulfill({contentType:'text/html',body:`<button id="recuperar" hidden></button><div id="aviso"></div>
  <script type="module">import * as cm from '/assets/comun-centro.mjs';window.cm=cm;cm.estado.sesion={usuario:{actorId:'a'}};await cm.prepararRecuperacion()</script>`});
 });
 await p.goto('http://localhost/centro#dashboard');await p.waitForFunction(()=>window.cm);
 const alta=()=>p.evaluate(()=>cm.mutar('/api/centro/usuario',{nombre:'Prueba',contrasena:'temporal-prueba'}).catch(()=>{}));
 await alta();await p.reload();await p.click('#recuperar');
 await p.getByText('Creación de cuenta · Prueba').waitFor();
 p.on('dialog',d=>d.accept());await p.getByText('Retirar intento pendiente').click();
 await p.waitForSelector('#recuperar',{state:'hidden'});assert.equal(envios.length,1);
 await alta();confirmado=true;await p.click('#recuperar');await p.waitForSelector('#recuperar',{state:'hidden'});assert.equal(envios.length,2);
 confirmado=false;
 await p.evaluate(()=>cm.mutar('/api/centro/clave',{actual:'anterior',contrasena:'nueva-segura'}).catch(()=>{}));
 await p.reload();await p.click('#recuperar');fallar=false;
 const inputs=p.locator('input[type=password]');
 for(const [i,v] of ['anterior','nueva-segura','nueva-segura'].entries())await inputs.nth(i).fill(v);
 await p.getByText('Completar solicitud').click();await p.waitForSelector('#recuperar',{state:'hidden'});
 assert.deepEqual(envios[2],envios[3]);
});
