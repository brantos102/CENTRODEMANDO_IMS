import {chromium} from 'playwright-core';
import {test} from 'node:test';
import assert from 'node:assert/strict';
test('terminal móvil con lector, teclado reducido, captura manual y giro',async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
try{
const p=await b.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true});p.setDefaultTimeout(12000);
const errores=[],envios=[];p.on('pageerror',e=>errores.push(e.message));
const id='11111111-1111-4111-8111-111111111111',inv={id,codigo_operativo:'261215_DEMO',sede:'GYE',estado:'EN_PROCESO'},row={id,cliente_id:id,inventario_id:id,cliente:'CLIENTE DEMO',sku:'AB123',descripcion:'Producto de prueba',version:'0',puede_contar:true,posicion:'B2G6-G-56-2',lote:'BTC',conteo_1:null,conteo_2:null,conteo_final:null};
const perfil={rol:'OPERARIO',sedes:['GYE'],permisos:{contar:true},modulos:{}};
const api={'mapa-inventario':{posiciones:[{posicion:row.posicion,lineas:1,c1:0,c2:0,c3:0}]},ean:{coincidencias:[]},sesion:{usuario:{actorId:id,nombre:'Operario Demo',correo:'demo'},csrf:'abc',centroDisponible:true,operacionNativa:true,soloLectura:false},perfil:{perfil},inventario:{inventario:inv},inventarios:{datos:[inv],siguiente:null},lineas:{datos:[row],siguiente:null},resumen:{totales:{conteos:'0',lineas:'0',clientes:'0',sedes:'0'},clientes:[],consultado_en:new Date().toISOString()},avance:{conteoCiego:true},presencia:{usuarios:[]}};
await p.route('**/*',r=>{let path=new URL(r.request().url()).pathname,key=path.split('/').pop();if(path==='/api/conteos'){
 const body=r.request().postDataJSON();envios.push(body);row.conteo_1=body.cantidad;row.version='1';
 return r.fulfill({json:{...body,ok:true,version:'1'}});
}
return path.startsWith('/api/')||path==='/salud'?r.fulfill({json:api[key]||{}}):r.fulfill({path:'public/'+(path==='/ims'?'index.html':path.slice(8))}).catch(()=>r.abort())});
await p.goto('http://localhost/ims?inventario='+id);

 const el=s=>p.locator(s);
 const codigo=el('#ims-scan-codigo');
 await el('#ims-posiciones button').first().click();
 assert.equal(await el('#ims-ubicacion-nombre').innerText(),row.posicion);
 await el('[data-borrador]').first().waitFor({state:'attached'});
 for(const [width,height] of [[320,480],[360,640],[390,844],[640,360],[844,390]]){
  await p.setViewportSize({width,height});
  await el('#ims-movil-mas').waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  assert.ok((await codigo.boundingBox()).y<height);
  assert.equal(await el('#ims-scan-form').evaluate(e=>getComputedStyle(e).position),'static');
 }
 await p.setViewportSize({width:360,height:640});
 await el('#ims-movil-mas').click();await el('#ims-tema').waitFor();
 await el('#ims-movil-mas').click();assert.ok(await el('#ims-tema').isHidden());
 await el('#ims-movil-hardware').click();
 assert.equal(await codigo.getAttribute('inputmode'),'none');
 for(const n of [1,2]){
  await p.keyboard.type('AB123');await p.keyboard.press('Enter');
  await p.waitForFunction(n=>document.querySelector('#ims-resultado-captura').innerText.includes('C1: '+n),n);
  assert.ok(await codigo.evaluate(e=>e===document.activeElement));
 }
 assert.equal(envios.length,0);
 await el('#ims-movil-hardware').click();
 assert.equal(await codigo.getAttribute('inputmode'),null);
 await el('#ims-movil-filas').click();
 const manual=el('[data-borrador]').first();
 await manual.fill('');
 await p.keyboard.type('4');
 await p.setViewportSize({width:360,height:305});
 assert.ok(await manual.evaluate(e=>document.activeElement===e));
 await p.keyboard.type('4');assert.equal(await manual.inputValue(),'44');
 await manual.press('Enter');
 await p.waitForFunction(()=>document.querySelector('#ims-resultado-captura').innerText.includes('44'));
 assert.equal(envios.length,1);assert.equal(Number(envios[0].cantidad),44);
 await p.setViewportSize({width:360,height:640});
 await el('#ims-tabs [data-vista=tabla]').click();
 await el('#planilla-vista').waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
 await p.setViewportSize({width:1366,height:820});
 await el('#ims-movil-mas').waitFor({state:'hidden'});
 assert.ok(await el('#ims-tema').isVisible());
 assert.deepEqual(errores,[]);
}finally{await b.close()}
});

test('acceso a 320 px con fallo de Centro y sin cargar el visor 3D',async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const p=await b.newPage({viewport:{width:320,height:480},isMobile:true,hasTouch:true});
  p.setDefaultTimeout(4000);
  let bloquear=true,visor=false;
  await p.route('**/*',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path.endsWith('/visor-almacen-3d.mjs'))visor=true;
   if(bloquear&&path.endsWith('/centro.mjs'))return r.abort();
   if(path.startsWith('/api/'))return r.fulfill({status:401,json:{error:'NO_AUTENTICADO'}});
   const file=({'/centro':'centro.html','/ims':'index.html'})[path]||path.slice(8);
   return r.fulfill({path:'public/'+file}).catch(()=>r.abort());
  });
  await p.goto('http://localhost/centro');
  await p.locator('#inicio-terminal a[href="/ims"]').click();
  await p.locator('#form-login input[type=password]').waitFor();
  assert.equal(visor,false);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  bloquear=false;
  await p.goto('http://localhost/centro');
  await p.locator('#login').waitFor();
  assert.equal(await p.locator('#inicio-terminal').isVisible(),false);
 }finally{await b.close();}
});
