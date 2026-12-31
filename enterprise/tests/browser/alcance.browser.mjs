import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('Administración filtra, confirma, conserva el total y reintegra una línea',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:390,height:740}});
 p.setDefaultTimeout(7000);
 await p.route('**/*',r=>r.request().url().endsWith('.mjs')?r.fulfill({path:'public/alcance.mjs',contentType:'text/javascript'}):r.fulfill({body:'<html lang="es"></html>',contentType:'text/html'}));
 await p.goto('http://localhost');
 await p.evaluate(async()=>{
  const {gestionarAlcance}=await import('/alcance.mjs');
  window.enviadas=[];
  await gestionarAlcance('test',async(url,s)=>{
   if(s){enviadas.push(s);return {};}
   const excluida=enviadas.length===1;
   return {codigo:'TEST',version:'1',estado:'EN_PROCESO',resumen:{original:3,contadas:1,stock:50,fuera:excluida?15:0,vigente:excluida?35:50,pendientes:excluida?1:2,excluidas:+excluida},
    pendientes:[{id:'1',numero:1,sku:'01',posicion:'A1',depot:'15',version:'0',elegible:true,excluida},{id:'2',numero:2,posicion:'B2',depot:'10',version:'0',elegible:true,excluida:false}]};
  });
 });
 p.on('dialog',d=>d.accept());
 for(const accion of ['excluir','reintegrar']){
  await p.locator('select').selectOption(accion);
  await p.getByLabel('Línea, cliente, SKU o posición').fill('A1');
  await p.getByText('Seleccionar visibles').click();
  await p.locator('textarea').fill('Cambio aprobado por administración');
  await p.getByText('Revisar y confirmar').click();
  await p.getByText(/Unidades originales 50 · Excluidas/).waitFor();
 }
 assert.deepEqual(await p.evaluate(()=>enviadas.map(s=>[s.accion,s.lineas.map(f=>f.id)])),[['excluir',['1']],['reintegrar',['1']]]);
});
