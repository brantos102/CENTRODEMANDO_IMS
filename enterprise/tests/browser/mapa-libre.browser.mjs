import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {csvPosiciones} from '../fixtures/catalogos-csv.mjs';
import {leerCatalogo} from '../../public/catalogos-csv.mjs';

test('visor BM libre, controles fuera del lienzo y sin tarjeta inicial',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 t.after(()=>browser.close());
 const filas=leerCatalogo(csvPosiciones(['01','02','70'].map(n=>({POSICION_COD:'BM-F-'+n+'-1',BODEGA:'BM',CALLE:'F',COLUMNA:n,TIPO_POS:'RACK',LARGO:'100',ANCHO:'120',ALTO:'140'}))),'WTW');
 const p=await browser.newPage();
 p.on('pageerror',e=>console.error(e.message));
 await p.route('**/*',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><link rel="stylesheet" href="/ims.css"><body class="ims-terminal ims-seleccionado"><main id="ims-home"><div class="ims-home-grid"><aside class="ims-home-lateral"></aside><div class="ims-mapa"><div id="ims-mapa"></div></div></div></main>'});
  return r.fulfill({path:'public'+path});
 });
 for(const [width,height] of [[1280,720],[360,640]]){
  await p.setViewportSize({width,height});await p.goto('http://localhost/');
  await p.evaluate(async filas=>{
   const {crearVisorAlmacen}=await import('/visor-almacen-3d.mjs');
   crearVisorAlmacen(document.querySelector('#ims-mapa')).establecerDatos(filas);
  },filas);
  const canvas=p.locator('#mapa-canvas');
  await p.waitForSelector('#mapa-canvas[data-dibujadas="3"]',{timeout:5000});
  assert.equal(await p.locator('.almacen-orientacion').isVisible(),false);
  const box=await canvas.boundingBox(),barra=await p.locator('.almacen-controles').boundingBox();
  assert.ok(barra.y>=box.y+box.height-1);
  const antes=await canvas.getAttribute('data-giro');
  await p.getByLabel('Caminar a la derecha',{exact:true}).click();
  await p.waitForFunction(x=>document.querySelector('canvas').dataset.giro!==x,antes,{timeout:3000});
 }
});
