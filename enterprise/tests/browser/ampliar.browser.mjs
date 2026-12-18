import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('Revisar ERP y agregar al inventario seleccionado',async t=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const page=await b.newPage(),id=crypto.randomUUID(),clienteId=crypto.randomUUID(),errores=[];
 const inventario={id,estado:'EN_PROCESO',version:'2',sede:'GYE',codigo:'FINI',puedeAjustar:true,perfiles:[{rol:'SUPERVISOR',cliente_id:clienteId}]};
 page.on('pageerror',e=>errores.push(e.message));
 let envio,consultaId;
 await page.route('**/*',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path==='/operacion')return r.fulfill({path:'public/operacion.html'});
  if(path.startsWith('/assets/'))return r.fulfill({path:'public/'+path.slice(8)});
  let json={datos:[],personas:[]};
  if(path==='/api/sesion')json={operacionNativa:true,usuario:{actorId:'a'}};
  if(path==='/api/operacion')json={ambitos:[],inventarios:[inventario],clientes:[{id:clienteId,nombre:'FINI'}]};
  if(path.endsWith(id))json={inventario,lineas:[]};
  if(path.endsWith('/conexiones'))json={conexiones:[{sede:'GYE',clienteId,referencia:'ref'}]};
  if(path.endsWith('/consultas'))consultaId=r.request().postDataJSON().consultaId;
  if(consultaId&&path.endsWith(consultaId))json={consultaId,estado:'LISTA',totales:{lineas:1},filas:[{sku:'001',depot:'5.000000000'}]};
  if(path.endsWith('/ampliar')){envio=r.request().postDataJSON();json={ok:true,inventarioId:id,operacionId:envio.operacionId};}
  return r.fulfill({json});
 });
 page.setDefaultTimeout(3500);
 await page.goto('http://localhost/operacion?inventario='+id);
 await page.waitForTimeout(250);
 assert.deepEqual(errores,[],await page.innerText('#op-aviso')+errores);
 await page.click('#ampliacion summary');
 await page.fill('#amp-sku','001');await page.click('#amp-leer');
 await page.waitForSelector('#amp-confirmar');
 await page.fill('#amp-motivo','Solicitud adicional cliente');
 page.on('dialog',d=>d.accept());
 await page.click('#amp-confirmar');await page.waitForTimeout(200);
 assert.equal(envio?.inventarioId,id);assert.equal(envio.consultaId,consultaId);
 assert.equal(envio.unidades,'5.000000000');assert.deepEqual(errores,[]);
});
