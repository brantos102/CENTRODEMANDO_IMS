import {chromium} from 'playwright-core';
import {test} from 'node:test';
import assert from 'node:assert/strict';
async function terminalDemo(b){
const p=await b.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true});p.setDefaultTimeout(12000);
const errores=[],envios=[],fotos=[];let drive=0;p.on('pageerror',e=>errores.push(e.message));
const id='11111111-1111-4111-8111-111111111111',inv={id,codigo_operativo:'261215_DEMO',sede:'GYE',estado:'EN_PROCESO'},row={id,cliente_id:id,inventario_id:id,cliente:'CLIENTE DEMO',sku:'AB123',descripcion:'Producto de prueba',version:'0',puede_contar:true,posicion:'B2G6-G-56-2',lote:'BTC',conteo_1:null,conteo_2:null,conteo_final:null};
const perfil={rol:'OPERARIO',sedes:['GYE'],permisos:{contar:true},modulos:{}};
const api={'mapa-inventario':{posiciones:[{posicion:row.posicion,lineas:1,c1:0,c2:0,c3:0}]},ean:{coincidencias:[]},sesion:{usuario:{actorId:id,nombre:'Operario Demo',correo:'demo'},csrf:'abc',centroDisponible:true,operacionNativa:true,soloLectura:false},perfil:{perfil},inventario:{inventario:inv},inventarios:{datos:[inv],siguiente:null},lineas:{datos:[row],siguiente:null},resumen:{totales:{conteos:'0',lineas:'0',clientes:'0',sedes:'0'},clientes:[],consultado_en:new Date().toISOString()},avance:{conteoCiego:true},presencia:{usuarios:[]}};
await p.route('**/*',r=>{let path=new URL(r.request().url()).pathname,key=path.split('/').pop();if(path==='/api/conteos'){
 const body=r.request().postDataJSON();envios.push(body);row[['conteo_1','conteo_2','conteo_final'][body.etapa-1]]=body.cantidad;row.version=String(+row.version+1);
 return r.fulfill({json:{...body,ok:true,version:row.version}});
}
const params=new URL(r.request().url()).searchParams;
if(key==='avance'&&params.has('detalle'))return r.fulfill({json:{capturadas:'2',unidades:null,referencias:{completas:1,total:1},posiciones:{completas:1,total:1}}});
if(params.has('rutaConteo'))return r.fulfill({json:{total:1,contadas:1,tareas:[{estado:'Recontar',posicion:row.posicion,cliente:row.cliente,sku:row.sku}]}});
if(params.has('sugerir'))return r.fulfill({json:{sugerencias:[row]}});
if(path==='/api/centro/evidencias'){
 if(r.request().method()==='GET')return r.fulfill({json:{fotos}});
 const {operacionId:id,nota}=r.request().postDataJSON();fotos.push({id,nota});
 return r.fulfill({json:{guardada:true,id}});
}
if(path.endsWith('/drive'))return r.fulfill(++drive===1?{status:503,json:{mensaje:'Fallo simulado'}}:{json:{id:fotos[0].id,drive:'SUBIDO'}});
if(params.has('lineaConteo'))return r.fulfill({json:{datos:[{...row,versionOrigen:row.version}],siguiente:null}});
if(params.get('lectura')==='SN888')return r.fulfill({json:{datos:[{...row,serie:'SN888',posicion:'B2G6-G-77-1'}],siguiente:null}});
if(params.get('lectura')==='SN555')return r.fulfill({json:{datos:[{...row,serie:'SN555'}],siguiente:null}});
return path.startsWith('/api/')||path==='/salud'?r.fulfill({json:api[key]||{}}):r.fulfill({path:'public/'+(path==='/ims'?'index.html':path.slice(8))}).catch(()=>r.abort())});
await p.goto('http://localhost/ims?inventario='+id);

 const el=s=>p.locator(s);
 const codigo=el('#ims-scan-codigo');
 return {p,id,row,api,errores,envios,codigo,el,fotos,vecesDrive:()=>drive};
}
test('terminal móvil con lector, teclado reducido, captura manual y giro',async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
try{
 const {p,id,row,api,errores,envios,codigo,el,fotos,vecesDrive}=await terminalDemo(b);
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
 const selector=el('#captura-tabla .ims-columnas'),panel=el('.ims-columnas-panel');
 await selector.click();
 assert.equal(await el('#ims-visibilidad-stock').count(),0);assert.ok(await el('#ims-ojo-modo').isHidden());
 assert.equal(await panel.getByText('Stock teórico').count(),0);
 await panel.getByText('Conteo 2',{exact:true}).click();
 await panel.getByText('Aplicar').click();
 assert.ok(await el('#lineas tr td').nth(3).isHidden());
 assert.ok(await el('#captura-tabla thead').isHidden());
 assert.equal(await el('#lineas .cantidad-comparativa').count(),0);
 api.lineas.puedeVerTeorico=true;api.avance.conteoCiego=false;
 Object.assign(row,{depot:'324',fisico:'318',desfase:'-6'});
 await el('#ims-tabs [data-vista=conteo]').click();
 const valores=el('#lineas .cantidad-comparativa');
 await valores.first().waitFor();
 assert.ok(await el('#lineas tr td').nth(3).isHidden());
 await selector.click();await panel.getByText('Mostrar todas').click();await panel.getByText('Aplicar').click();
 assert.ok(await el('#lineas tr td').nth(3).isVisible());
 assert.deepEqual(await valores.allTextContents(),['324','318','-6']);
 assert.equal(await valores.first().evaluate(e=>getComputedStyle(e,'::before').content),'"Stock teórico"');
 api.lineas.puedeVerTeorico=false;api.avance.conteoCiego=true;
 await el('#ims-tabs [data-vista=conteo]').click();
 await valores.first().waitFor({state:'detached'});
 await el('#ims-movil-mas').click();await el('#ims-tema').waitFor();
 await el('#ims-movil-mas').click();assert.ok(await el('#ims-tema').isHidden());
 await el('#ims-movil-hardware').click();
 assert.equal(await codigo.getAttribute('inputmode'),'none');
 await p.keyboard.type('SN888');await p.keyboard.press('Enter');
 const dialog=el('#ims-revisar-lectura');
 await dialog.waitFor();assert.match(await dialog.innerText(),/B2G6-G-77-1/);
 assert.match(await dialog.innerText(),/B2G6-G-56-2/);
 assert.equal(await dialog.locator('button').count(),1);
 await dialog.locator('button').click();await p.waitForFunction(()=>!document.querySelector('#ims-revisar-lectura'));
 await p.keyboard.type('SN555');await p.keyboard.press('Enter');await dialog.waitFor();
 assert.match(await dialog.innerText(),/1 unidad/);await p.keyboard.press('Enter');assert.ok(await dialog.isVisible());
 await dialog.getByText('Cancelar',{exact:true}).click();await p.waitForFunction(()=>!document.querySelector('#ims-revisar-lectura'));
 assert.equal(envios.length,0);
 for(const n of [1,2]){
  await p.keyboard.type('AB123');await p.keyboard.press('Enter');
  assert.equal(await dialog.count(),0);
  await p.waitForFunction(n=>document.querySelector('#ims-resultado-captura').innerText.includes('C1: '+n),n);
  assert.ok(await codigo.evaluate(e=>e===document.activeElement));
 }
 assert.equal(envios.length,0);
 await el('#ims-scan-cantidad').fill('8');await codigo.fill('AB123');await codigo.press('Enter');
 await dialog.waitFor();assert.equal(await dialog.locator('.ims-total-lector').innerText(),'8');
 assert.match(await dialog.innerText(),/Total anterior · 2/);
 await dialog.getByText('Cancelar',{exact:true}).click();
 await p.waitForFunction(()=>!document.querySelector('#ims-revisar-lectura'));
 assert.equal(await el('[data-borrador]').first().inputValue(),'2');assert.equal(envios.length,0);
 await el('#ims-scan-cantidad').fill('1');
 await el('#ims-movil-hardware').click();
 assert.equal(await codigo.getAttribute('inputmode'),null);
 await codigo.fill('AB');await el('datalist option[value=AB123]').first().waitFor({state:'attached'});await codigo.fill('');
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
 const contar=el('#tabla-planilla').getByText('Contar aquí',{exact:true});await contar.waitFor();
 await el('#planilla-vista .ims-columnas').click();
 await panel.getByText('Lote',{exact:true}).click();await panel.getByText('Aplicar').click();
 assert.ok(await el('#tabla-planilla td[data-campo=lote]').isHidden());
 await contar.scrollIntoViewIfNeeded();
 await el('#tabla-planilla .foto-linea').click();
 const foto=el('.evidencias-dialogo');
 const buffer=Buffer.from(await p.evaluate(()=>document.createElement('canvas').toDataURL().split(',')[1]),'base64');
 assert.equal(await foto.locator('input').getAttribute('capture'),'environment');
 await foto.locator('input').setInputFiles({name:'foto.png',mimeType:'image/png',buffer});
 await foto.getByText('Guardar foto',{exact:true}).click();
 await foto.getByText('Enviar a Drive',{exact:true}).click();
 await foto.getByText('En Drive ✓',{exact:true}).waitFor();
 assert.equal(fotos.length,1);assert.equal(vecesDrive(),2);assert.equal(envios.length,1);
 await foto.getByText('Cerrar',{exact:true}).click();
 await el('#tabla-planilla .ims-ver-notas').click();
 assert.ok(await el('#tabla-planilla [data-nota=observacion]').isVisible());
 await el('#tabla-planilla .ims-ver-notas').click();
 assert.ok(await el('#tabla-planilla').evaluate(t=>t.scrollWidth<=t.clientWidth));
 await el('.ims-alternar-tabla').click();assert.ok(await el('#tabla-planilla thead').isVisible());
 await el('.ims-alternar-tabla').click();await el('.cantidad-tabla').fill('45');assert.ok(await el('tr.ims-fila-elegida [data-campo=conteo_2] .cantidad-tabla').isVisible());
 await el('#tabla-planilla .ims-ver-notas').click();
 await el('#tabla-planilla [data-nota=observacion]').fill('Caja abierta');
 await el('.cantidad-tabla').press('Enter');
 await p.waitForFunction(()=>document.querySelector('#ims-resultado-captura').innerText.includes('C2: 45'));
 assert.equal(envios.length,2);assert.equal(envios[1].etapa,2);
 assert.equal(envios[1].observacion,'Caja abierta');
 assert.ok(await el('#modal-conteo').isHidden());
 await p.waitForFunction(()=>document.querySelector('#tabla-planilla td[data-campo=conteo_2]')?.textContent==='45');
 assert.ok(await el('[data-campo=conteo_final] .cantidad-tabla').isVisible());assert.equal(await el('#tabla-planilla td[data-campo=abc]').textContent(),'C');
 await p.evaluate(()=>{
  window.BarcodeDetector=class{async detect(){return [{rawValue:'SN555'}]}};
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia:async()=>new MediaStream()}});
  Object.defineProperties(document.querySelector('#producto-video'),{readyState:{value:3},play:{value:async()=>{}}});
 });
 await el('#ims-ver-lector').click();await el('#ims-camara-rapida').click();await dialog.waitFor();

 assert.equal(envios.length,2);await dialog.locator('.primario').click();
 await p.waitForFunction(()=>document.querySelector('#ims-resultado-captura.resultado-confirmado')?.innerText.includes('C3: 1'));
 assert.equal(envios.length,3);assert.equal(envios[2].serieEscaneada,'SN555');
 await el('#ims-tabs [data-vista=analisis]').click();
 await el('#ims-avance-ciego details button').first().click();
 await el('#ims-scan-form').waitFor();
 await p.setViewportSize({width:1366,height:820});
 await el('#ims-movil-mas').waitFor({state:'hidden'});
 assert.ok(await el('#ims-tema').isVisible());
 for(const actorId of [id,'22222222-2222-4222-8222-222222222222']){
  api.sesion.usuario.actorId=actorId;
  await p.reload();
  await el('#ims-tabs [data-vista=tabla]').click();
  const lote=el('#tabla-planilla td[data-campo=lote]');
  await lote.waitFor({state:'attached'});
  assert.equal(await lote.isHidden(),actorId===id);
 }
 assert.deepEqual(errores,[]);
}finally{await b.close()}
});

test('series físicas advierte otra posición y exige comprobarla para registrar',async t=>{
 const {readFile}=await import('node:fs/promises');
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:360,height:640}});
 const html=await readFile('public/operacion.html','utf8'),js=await readFile('public/operacion.mjs','utf8');
 const inicio=html.indexOf('<p id="op-serie-informe"');
 await p.setContent('<div id="ims-series-dialog" data-posicion="A-01"></div><input id="op-series-cliente" value="c"><input id="op-serie" value="SN1">'+html.slice(inicio,html.indexOf('</form>',inicio)+7));
 await p.addScriptTag({content:[
  "const $=id=>document.getElementById(id),state={inv:{id:'i'}},formulario=(_,fn)=>window.enviar=fn,mutar=async(_,b)=>window.envio=b,detalle=async()=>{},cargarHistorial=async()=>{};let consultaSerie={mensaje:'Una unidad',clienteId:'c',inventarioId:'i',serie:'SN1',parecidas:[],coincidencias:[{id:'l',posicion:'B-02',version:'0'}]};",
  js.slice(js.indexOf('function informarPosicionSerie'),js.indexOf('function limpiarSerie')),
  js.slice(js.indexOf("formulario('op-serie-guardar'"),js.indexOf("formulario('op-hallazgo'")),
  "$('op-serie-guardar').hidden=false;$('op-serie-linea').add(new Option('B-02','l'));$('op-serie-linea').dispatchEvent(new Event('change'));"
 ].join('\n')});
 assert.match(await p.innerText('#op-serie-informe'),/A-01.*B-02/);
 assert.equal(await p.inputValue('#op-serie-posicion'),'');
 await assert.rejects(p.evaluate(()=>window.enviar()),/Confirma la diferencia/);
 await p.check('#op-serie-verificada');await p.fill('#op-serie-posicion','A-01');
 await p.evaluate(()=>window.enviar());
 assert.equal(await p.evaluate(()=>window.envio.posicion),'A-01');
});

test('líder consulta ERP por sede sin modificar el corte ni las capturas',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:360,height:640},isMobile:true});
 p.setDefaultTimeout(6000);
 const id='11111111-1111-4111-8111-111111111111',inv={id,codigo_operativo:'DEMO',sede:'GYE',estado:'EN_PROCESO'};
 const posts=[],errores=[];p.on('pageerror',e=>errores.push(e.message));
 const api={resumen:{totales:{conteos:'0',lineas:'0',clientes:'0',sedes:'0'},clientes:[],consultado_en:new Date().toISOString()},sesion:{usuario:{actorId:id,nombre:'Líder'},csrf:'abc',centroDisponible:true,operacionNativa:true,erpDisponible:true},perfil:{perfil:{rol:'LIDER',sedes:['GYE'],permisos:{contar:true},modulos:{}}},inventario:{inventario:inv},inventarios:{datos:[inv],siguiente:null},'mapa-inventario':{posiciones:[]},ean:{coincidencias:[]},lineas:{datos:[],siguiente:null,clientes:[{id,nombre:'Cliente'}],puedeVerTeorico:true},avance:{inventarioId:id,puedeConfigurarCantidades:true,stockVisibleOperarios:false,conteoCiego:false},presencia:{usuarios:[]},conexiones:{conexiones:['UIO','GYE'].map(sede=>({sede,referencia:sede,clienteId:id}))}};
 await p.route('**/*',r=>{
  const {pathname:path,searchParams:q}=new URL(r.request().url());
  if(r.request().method()==='POST')posts.push([path,r.request().postDataJSON()]);
  if(path.endsWith('/inventarios/'+id))return r.fulfill({json:{inventario:{...inv,version:'4',mostrarDepot:false,puedeConfigurarCantidades:true}}});
  if(path.endsWith('/operacion/depot')){
   const {operacionId,inventarioId,visible}=r.request().postDataJSON();
   api.avance.stockVisibleOperarios=visible;
   return r.fulfill({json:{ok:true,operacionId,inventarioId,mostrarDepot:visible}});
  }
  if(q.has('revisionSku'))return r.fulfill({json:{codigos:['001','002'].map((sku,i)=>({sku,unidad:'UN',corte:'3',fisico:i?'4':'2',diferencia:i?'1':'-1'}))}});
  if(path.endsWith('/lineas')&&q.has('planilla')&&!q.has('revisionSku')){
   const primera=!q.has('cursor'),linea={id:primera?id:id.replace(/^1/,'2'),inventario_id:id,cliente_id:id,cliente:'Cliente',sku:'001',posicion:primera?'BM-F-10-1':'BM-F-02-1',version:'1',puede_contar:false,conteo_1:null,conteo_2:null,conteo_final:null};
   return r.fulfill({json:{...api.lineas,datos:[linea],siguiente:primera?id:null}});
  }
  if(q.has('saldos'))return r.fulfill({json:{sede:'GYE',consultaId:path.split('/').pop(),estado:'LISTA',saldos:[{sku:'001',total:'2',unidad:'UN'}],ubicaciones:[{sku:'001',posicion:'BM-F-02-1',total:'2',unidad:'UN'}]}});
  return path.startsWith('/api/')||path==='/salud'?r.fulfill({json:api[path.split('/').pop()]||{}}):r.fulfill({path:'public/'+(path==='/ims'?'index.html':path.slice(8))}).catch(()=>r.abort());
 });
 await p.goto('http://localhost/ims?inventario='+id);
 await p.click('#ims-tabs [data-vista=conteo]');
 assert.equal(await p.locator('#ims-ojo-modo').textContent(),'');
 await p.click('#ims-ojo-modo');
 await p.getByRole('button',{name:'Cancelar',exact:true}).click();
 assert.ok(!posts.some(([path])=>path.endsWith('/depot')));
 await p.click('#ims-ojo-modo');
 await p.getByRole('button',{name:'Mostrar stock',exact:true}).click();
 await p.locator('#modo-dialogo').getByText('Cerrar').click();
 assert.equal(posts.filter(([path])=>path.endsWith('/depot')).length,1);
 await p.getByRole('button',{name:'Ocultar stock a los operarios'}).waitFor();
 await p.click('#ims-tabs [data-vista=tabla]');
 await p.waitForSelector('#tabla-planilla tbody tr:nth-child(2)',{state:'attached'});
 assert.match(await p.locator('#tabla-planilla tbody tr').first().textContent(),/BM-F-02-1/);
 assert.equal(await p.isVisible('#mas-lineas'),false);
 await p.click('#ims-stock-vivo');
 await p.selectOption('.ims-revision-stock select',id);
 await p.getByText('Ver diferencias',{exact:true}).click();
 await p.getByText('Buscar posibles cruces',{exact:true}).first().click();
 await p.getByText(/coincide la cantidad/).waitFor();
 await p.getByText('Usar estos códigos').click();
 await p.getByText('Consultar stock actual',{exact:true}).click();
 await p.locator('.ims-stock-detalle tfoot').getByText('Total ERP').waitFor();
 const consultas=posts.filter(([path])=>path==='/api/erp/consultas');
 assert.equal(consultas.length,1);
 assert.deepEqual(consultas[0][1].referencias,['GYE']);
 assert.deepEqual(consultas[0][1].skus,['001','002']);
 await p.locator('.ims-stock-detalle tbody').getByText('BM-F-02-1').waitFor();
 await p.getByLabel('Consultar por',{exact:true}).selectOption('POSICIONES');
 await p.fill('.ims-revision-stock textarea','BM-F-02-1');
 await p.getByText('Consultar stock actual',{exact:true}).click();
 await p.locator('.ims-stock-detalle tbody').getByText('BM-F-02-1').waitFor();
 const body=posts.filter(([path])=>path==='/api/erp/consultas').at(-1)[1];
 assert.deepEqual(body.posiciones,['BM-F-02-1']);assert.deepEqual(body.skus,[]);
 assert.ok(!posts.some(([path])=>path.includes('/conteos')));
 assert.deepEqual(errores,[]);
});

test('creación empieza vacía y limpia principal y adicionales al cambiar de sede',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:360,height:640},isMobile:true});p.setDefaultTimeout(5000);
 const errores=[];p.on('pageerror',e=>errores.push(e.message));
 const sedes=['UIO','GYE'],clientes=sedes.map(s=>({id:s,nombre:'Cliente '+s,sedes:[s]}));
 const api={sesion:{usuario:{actorId:'a',nombre:'Líder'},csrf:'abc',centroDisponible:true},contexto:{perfil:{sedes,permisos:{crear:true}},personas:[],carpetas:[],clientes,hoy:'2026-12-16'},eventos:{eventos:[]}};
 await p.route('**/*',r=>{
  const path=new URL(r.request().url()).pathname;
  return path.startsWith('/api/')?r.fulfill({json:api[path.split('/').pop()]||{}}):r.fulfill({path:'public/'+(path==='/crear'?'crear.html':path.slice(8))}).catch(()=>r.abort());
 });
 await p.goto('http://localhost/crear');
 await p.waitForSelector('#crear-form');
 for(const sede of sedes){
  await p.selectOption('#crear-sede',sede);
  assert.equal(await p.inputValue('#crear-cliente-buscar'),'');
  assert.equal(await p.inputValue('#crear-cliente'),'');
  assert.deepEqual(await p.locator('#crear-clientes option').allTextContents(),['Cliente '+sede]);
  await p.fill('#crear-cliente-buscar','Cliente '+sede);
  assert.equal(await p.inputValue('#crear-cliente'),sede);
 }
 let terminar,envios=0;
 const espera=new Promise(resolve=>{terminar=resolve;});
 await p.route('**/api/centro/inventarios',async r=>{
  envios++;await espera;await r.fulfill({status:400,json:{mensaje:'Prueba de rechazo'}});
 });
 const enviar=()=>p.dispatchEvent('#crear-form','submit');
 await enviar();await p.waitForSelector('#creacion-progreso[open]');
 await enviar();await p.keyboard.press('Escape');
 assert.ok(await p.isVisible('#creacion-progreso'));
 terminar();await p.waitForSelector('#creacion-progreso',{state:'hidden'});
 assert.equal(envios,1);assert.equal(await p.inputValue('#crear-cliente'),'GYE');
 assert.deepEqual(errores,[]);
});

test('Análisis identifica cada cantidad en móvil y conserva encabezados en escritorio',async t=>{
 const {readFile}=await import('node:fs/promises');
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const p=await b.newPage();
 await p.setContent('<body class="suite-ims ims-terminal"><div id="detalle"><section class="ims-resultados"><div class="tabla-scroll"></div></section></div></body>');
 for(const name of ['estilos','interfaz','ims'])await p.addStyleTag({path:'public/'+name+'.css'});
 const js=await readFile('public/operacion.mjs','utf8');
 const inicio=js.indexOf("const reporte=crear('section'),busqueda=");
 await p.evaluate(code=>{
  const crear=(tag,v)=>{const e=document.createElement(tag);e.textContent=v??'';return e;};
  const datos={resultados:[{sku:'001',posicion:'G-1',resultado:'FALTANTE',conteo_1:10,conteo_2:12,depot:15,fisico:12,desfase:-3}]};
  const state={},id='i',formatearCantidad=x=>x??'—';
  eval(code);
 },js.slice(inicio,js.indexOf('let sec=0',inicio))+js.slice(js.indexOf('for(const f of datos.resultados',inicio),js.indexOf('cursor=datos.siguienteResultados',inicio))+"document.querySelector('.tabla-scroll').append(tabla)");
 for(const width of [320,390,700,1280]){
  await p.setViewportSize({width,height:700});
  const datos=await p.evaluate(()=>[...document.querySelectorAll('td')].slice(4,10).map((e,i)=>innerWidth<=700?getComputedStyle(e,'::before').content:document.querySelectorAll('th')[i+4].innerText));
  for(const [i,k]of ['C1','C2','C3','Stock teórico','Físico','Diferencia'].entries())assert.ok(datos[i].toLowerCase().includes(k.toLowerCase()),datos[i]);
 }
 await p.addScriptTag({type:'module',path:'public/tablas.mjs'});
 await p.locator('th .tabla-orden').first().waitFor();
 for(const claro of [true,false]){
  await p.evaluate(v=>document.body.classList.toggle('claro',v),claro);
  for(const selector of ['th','th .tabla-orden','th summary','th input']){
   const colores=await p.locator(selector).first().evaluate(e=>[getComputedStyle(e).color,getComputedStyle(e).backgroundColor]);
   assert.deepEqual(colores,selector==='th input'?['rgb(21, 56, 94)','rgb(245, 248, 252)']:['rgb(255, 255, 255)','rgb(21, 56, 94)']);
  }
 }

});

test('manual móvil accesible desde la terminal, con siete capturas y práctica',async t=>{
 const {readFile}=await import('node:fs/promises');
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const p=await b.newPage({viewport:{width:320,height:600},isMobile:true});
 const html=await readFile('public/index.html','utf8');
 assert.match(html,/href="\/manual-usuario.html#movil" target="_blank"/);
 await p.route('http://localhost/manual-usuario.html',r=>r.fulfill({path:'public/manual-usuario.html'}));await p.goto('http://localhost/manual-usuario.html#movil');
 const guia=p.locator('#movil');
 await guia.waitFor({timeout:2500});
 assert.equal(await guia.locator('img').count(),7);
 for(const item of await guia.locator('details').all()){
  if(!await item.evaluate(d=>d.open))await item.locator('summary').click();
  const foto=item.locator('img');
  if(await foto.count()){
   await foto.scrollIntoViewIfNeeded();
   await foto.evaluate(e=>e.decode());
   assert.ok(await foto.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
  }
 }
});
test('EAN en móvil y escritorio separa partidas, conserva el cliente y acumula hasta el masivo',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const {p,id,row,api,errores,envios,codigo,el}=await terminalDemo(b);
 const serie='0000123456789',otra='22222222-2222-4222-8222-222222222222';
 const filas=[{...row,partida:'P-01'},{...row,id:otra,partida:'P-02',despacho:'D-08',pallet:'0005'},
  {...row,id:'33333333-3333-4333-8333-333333333333',posicion:'B-OTRA'},
  {...row,id:'44444444-4444-4444-8444-444444444444',cliente_id:otra,partida:'NO-AUTORIZADA'}];
 api.ean={coincidencias:[{clienteId:id,sku:row.sku}]};
 await p.route('**/lineas?*',async r=>{
  const params=new URL(r.request().url()).searchParams;
  if(params.get('lectura')!==serie)return r.fallback();
  assert.equal(params.get('buscar'),row.sku);
  assert.equal(params.get('cliente'),id);
  return r.fulfill({json:params.has('cursor')?{datos:filas.slice(1),siguiente:null}:{datos:[filas[0]],siguiente:id}});
 });
 await el('#ims-tabs [data-vista=conteo]').click();
 await el('[data-borrador]').first().waitFor({state:'attached'});
 await codigo.fill(serie);await codigo.press('Enter');
 await el('.ims-filas-lectura').waitFor();
 assert.equal(await el('.ims-filas-lectura [data-linea]').count(),3);
 assert.match(await el('.ims-filas-lectura').innerText(),/B-OTRA/);
 await el('.ims-filas-lectura').getByText('Cancelar lectura').click();
 await el('#ims-tabs [data-vista=inicio]').click();
 await el('#ims-posiciones button').first().click();
 await el('[data-borrador]').first().waitFor({state:'attached'});
 const leer=async()=>{
  await codigo.fill(serie);await codigo.press('Enter');
  await el('.ims-filas-lectura').waitFor();
  assert.equal(await el('dialog[open]').count(),0);
 };
 for(const n of [1,2]){
  await leer();
  assert.equal(await el('.ims-filas-lectura [data-linea]').count(),2);
  assert.doesNotMatch(await el('.ims-filas-lectura').innerText(),/NO-AUTORIZADA|B-OTRA/);
  const fila=el('.ims-filas-lectura [data-linea]').filter({hasText:'P-02'});
  assert.match(await fila.innerText(),/Pallet 0005/);await fila.locator('strong').tap();assert.ok(await fila.evaluate(x=>x.classList.contains('elegida')));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),360);
  await fila.getByText('C1 · Sumar 1').tap();
  await p.waitForFunction(n=>document.querySelector('#ims-resultado-captura').textContent.includes('C1: '+n),n);
  assert.equal(envios.length,0);
 }
 await el('#ims-guardar-masivo').click();
 await p.waitForFunction(()=>document.querySelector('#aviso').textContent.includes('1 capturas confirmadas'));
 assert.equal(envios.length,1);assert.equal(envios[0].lineaId,otra);assert.equal(Number(envios[0].cantidad),2);
 await p.setViewportSize({width:1366,height:820});
 await el('#ims-tabs [data-vista=tabla]').click();await el('#tabla-planilla').waitFor();
 await el('#ims-scan-cantidad').fill('7');
 await leer();
 await el('.ims-filas-lectura').getByText('Cancelar lectura').click();
 await el('#tabla-planilla').waitFor();assert.equal(envios.length,1);
 await leer();
 await el('.ims-filas-lectura [data-linea]').filter({hasText:'P-01'}).locator('button').click();
 await p.waitForFunction(()=>document.querySelector('#ims-resultado-captura.resultado-confirmado')?.textContent.includes('C1: 7'));
 assert.equal(envios.length,2);assert.equal(envios[1].lineaId,id);assert.equal(Number(envios[1].cantidad),7);
 assert.deepEqual(errores,[]);
});

test('Mostrar correctos recupera la fila de la ubicación sin enviar capturas',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const {p,api,row,el,envios,errores}=await terminalDemo(b);
 await el('#ims-posiciones button').first().waitFor();
 api.avance.conteoCiego=false;api.lineas.puedeVerTeorico=true;
 Object.assign(row,{resultado:'CORRECTO',conteo_1:'2',depot:'2',fisico:'2',desfase:'0'});
 await el('#ims-posiciones button').first().click();
 await el('#ims-ver-correctos').waitFor({timeout:4000});
 assert.match(await el('#ims-pos-indice').textContent(),/1 de 1/);
 assert.equal(await el('#lineas tr').filter({hasText:row.sku}).count(),0);
 await el('#ims-ver-correctos').check();
 assert.equal(await el('#lineas tr').filter({hasText:row.sku}).count(),1);
 await el('#ims-ver-correctos').uncheck();
 assert.equal(await el('#lineas tr').filter({hasText:row.sku}).count(),0);
 assert.deepEqual(envios,[]);assert.deepEqual(errores,[]);
});

test('Guardar C1 y C2 en la fila sin diálogo, móvil y escritorio',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const {p,el,envios,errores}=await terminalDemo(b);
 await el('#ims-posiciones button').first().click();
 await el('#ims-movil-filas').click();
 const campo=el('#lineas [data-borrador]').first(),guardar=el('#lineas .conteo-detalle').first();
 await guardar.tap();
 assert.equal(envios.length,0);
 assert.ok(await el('#modal-conteo').isHidden());
 await campo.fill('0');await guardar.tap();
 await p.waitForFunction(()=>document.querySelector('#lineas .conteo-detalle')?.textContent==='Guardar C2');
 assert.equal(envios.length,1);assert.equal(Number(envios[0].cantidad),0);
 await p.setViewportSize({width:1366,height:768});
 await el('#lineas [data-nota=observacion]').fill('Caja abierta');
 await el('#lineas [data-nota=nuevaPosicion]').fill('BM-F-01-1');
 await campo.fill('4');await guardar.click();
 await p.waitForFunction(()=>document.querySelector('#lineas .conteo-detalle')?.textContent==='Guardar C3');
 assert.equal(envios.length,2);assert.equal(envios[1].observacion,'Caja abierta');
 assert.equal(envios[1].nuevaPosicion,'BM-F-01-1');
 assert.ok(await el('#modal-conteo').isHidden());assert.deepEqual(errores,[]);
});

test('detalle compacto y filtros por ruta sobreviven a recarga en móvil y escritorio',async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const {p,el,errores,row}=await terminalDemo(b);
  await el('#ims-posiciones button').first().click();
  const detalle=el('#lineas .conteo-posicion details');
  await detalle.waitFor({state:'attached'});
  assert.equal(await detalle.evaluate(d=>d.open),false);
  await detalle.locator('summary').click();
  assert.match(await detalle.innerText(),/BTC/);
  const filtro=el('#ims-panel-conteo .ims-ruta-filtros');
  await filtro.locator('summary').click();
  assert.equal(await filtro.locator('fieldset').isVisible(),false);
  const col=filtro.getByPlaceholder('53');
  await col.fill('54');await col.press('Tab');
  assert.equal(await el('#lineas tr[data-linea]').count(),0);
  await col.fill('56');await col.press('Tab');
  await p.setViewportSize({width:1366,height:850});
  await p.reload();
  await detalle.waitFor({state:'attached'});
  assert.equal(await col.inputValue(),'56');
  assert.equal(await el('#ims-ubicacion-nombre').innerText(),row.posicion);
  assert.equal(await p.evaluate(()=>document.body.dataset.imsVista),'conteo');
  assert.deepEqual(errores,[]);
 }finally{await b.close();}
});
test('detalle ciego y regreso a la posición después de una pausa',async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const {p,el,row,envios,errores}=await terminalDemo(b);
  await el('#ims-posiciones button').first().click();
  await el('#ims-detalle-avance').click();
  await p.getByText('Unidades capturadas en C1 · 2').waitFor();
  await p.locator('#avance-detallado').getByText('Cerrar').click();
  await p.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  await p.goto('http://localhost/ims');
  await el('#ims-ubicacion-nombre').filter({hasText:row.posicion}).waitFor();
  assert.deepEqual(envios,[]);
  assert.deepEqual(errores,[]);
 }finally{await b.close();}
});
