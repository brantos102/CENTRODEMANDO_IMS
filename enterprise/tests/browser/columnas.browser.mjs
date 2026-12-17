/** La tabla de conteo contra un navegador real: que la vista de planilla traiga
    las columnas del Excel, que el filtro de encabezado oculte filas al marcar
    valores y que apagar una columna no desalinee las celdas. */
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {randomUUID} from 'node:crypto';
import {crearPoolConteos} from '../../src/mysql/conteos.mjs';
import {fixtureCentro,esquemaCentro,ERP_PASSWORD,ERP_ORIGIN} from '../fixtures/centro.mjs';
import {crearDesdeCentro} from '../../src/centro/crear.mjs';
if(process.env.IMS_MYSQL_PRUEBAS!=='1'||!/^centromando_ims_pruebas(?:_[a-z0-9]+)?$/.test(process.env.MYSQL_DATABASE||''))throw Error('Solo base sintética propia.');
const CHROMIUM=process.env.IMS_CHROMIUM||'/usr/bin/chromium';
let pool,browser;
before(async()=>{pool=await crearPoolConteos(process.env);await esquemaCentro(pool);
 // --no-proxy-server: todas las peticiones las resuelve context.route contra
 // el servidor local. Sin esto, un proxy del entorno intentaria salir a la red.
 browser=await chromium.launch({executablePath:CHROMIUM,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server']});});
after(async()=>{await browser?.close();await pool?.end();});

async function fixture(t){
 const f=await fixtureCentro(pool,t),context=await browser.newContext({viewport:{width:1600,height:1050}}),page=await context.newPage(),errors=[];let cerrar=false;
 page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  try{
   const r=route.request(),u=new URL(r.url());if(u.origin!==ERP_ORIGIN)return route.abort();
   const h={...await r.allHeaders()};for(const k of ['host','connection','content-length','accept-encoding'])delete h[k];
   const response=await fetch(f.base+u.pathname+u.search,{method:r.method(),headers:h,body:['GET','HEAD'].includes(r.method())?undefined:r.postDataBuffer()});
   const headers=Object.fromEntries(response.headers);for(const k of ['connection','content-length','transfer-encoding','keep-alive'])delete headers[k];
   await route.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
  }catch(e){if(!cerrar)errors.push(e.message);await route.abort().catch(()=>{});}
 });
 t.after(async()=>{cerrar=true;await context.close();assert.deepEqual(errors,[]);});
 return {...f,page,context};
}
const FILAS=[
 // Una serie física corresponde a una unidad: solo la primera fila la lleva.
 {numero:1,sku:'000123',depot:'1',posicion:'AV-01-01',serie:'S-1',lote:'L-7',descripcion:'Caja grande',unidad:'UN',abc:'A',despacho:'D-1',partida:'P-1',categoria:'CAT-X',estadoMercancia:'BUENO'},
 {numero:2,sku:'000124',depot:'3',posicion:'AV-01-02',serie:'',lote:'L-7',descripcion:'Caja chica',unidad:'UN',abc:'B',despacho:'D-2',partida:'P-2',categoria:'CAT-Y',estadoMercancia:'BUENO'},
 {numero:3,sku:'000125',depot:'9',posicion:'JV2-03-01',serie:'',lote:'L-8',descripcion:'Pallet',unidad:'PAL',abc:'C',despacho:'D-3',partida:'P-3',categoria:'CAT-X',estadoMercancia:'AVERIADO'},
];
const entrar=async(p,correo)=>{
 await p.locator('#correo').fill(correo);
 await p.locator('#contrasena').fill(ERP_PASSWORD);
 await p.locator('#entrar').click();
 await p.locator('#operacion').waitFor({state:'visible'});
};
const abrirTabla=async(p,inventarioId,correo)=>{
 await p.goto(ERP_ORIGIN+'/ims?inventario='+inventarioId);
 if(await p.locator('#acceso').isVisible())await entrar(p,correo);
 await p.locator('#ims-tabs [data-vista=tabla]').click();
 await p.waitForFunction(()=>document.querySelector('#lineas')?.getAttribute('aria-busy')==='false');
 await p.waitForFunction(()=>document.querySelectorAll('#lineas tr[data-linea]').length>0);
};
const encabezados=p=>p.$$eval('#lineas-encabezado th',ths=>ths.map(t=>t.dataset.titulo));
const crear=async(f,codigo)=>(await crearDesdeCentro({pool,principal:{actorId:f.actor},
 solicitud:{...f.solicitud,codigo,filas:FILAS.map(r=>({...r,clienteId:f.cli.id}))}})).inventarioId;

test('la vista de planilla trae las columnas del Excel y cada celda queda bajo la suya',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'161226_COL_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 // Vista operativa: la de siempre, con producto y posición agrupados.
 const operativa=await encabezados(p);
 assert.equal(operativa[0],'Producto / cliente');
 assert.equal(operativa.includes('PRODUCTO'),false,'la vista compacta no abre una columna por campo');
 await p.locator('#vista-columnas').selectOption('PLANILLA');
 await p.waitForFunction(()=>[...document.querySelectorAll('#lineas-encabezado th')].some(t=>t.dataset.titulo==='DESCRIPCIÓN DEL PRODUCTO'));
 const planilla=await encabezados(p);
 for(const titulo of ['N de línea','CLIENTE','ABC','PRODUCTO','DESCRIPCIÓN DEL PRODUCTO','SERIE','LOTE',
  'N DESPACHO','N PARTIDA','CAT_LOG','EST_MER','POSICIÓN','UNI','DEPOT','CONTEO FISICO','DESFASE',
  'RESULTADO UNIDADES','CONTEO No. 1','CONTEO No. 2','CONTEO FINAL','AJUSTE','MOTIVO','JUSTIFICACION',
  'OBSERVACION','NUEVA POSICION'])assert.ok(planilla.includes(titulo),'falta la columna '+titulo);
 // Cada fila tiene tantas celdas como columnas: si se desalinean, los datos
 // aparecen bajo otro encabezado y el conteo se registra mal.
 const celdas=await p.$$eval('#lineas tr[data-linea]',rs=>rs.map(r=>r.cells.length));
 assert.deepEqual(celdas,celdas.map(()=>planilla.length));
 // Cada valor bajo su columna. Las filas no llegan en el orden de carga, asi
 // que se leen como registros y se comparan por SKU.
 const filas=Object.fromEntries((await p.$$eval('#lineas tr[data-linea]',
  (rs,cols)=>rs.map(r=>Object.fromEntries(cols.map((c,i)=>[c,r.cells[i].textContent.trim()]))),planilla))
  .map(r=>[r['PRODUCTO'],r]));
 assert.deepEqual(Object.keys(filas).sort(),['000123','000124','000125']);
 assert.equal(filas['000123']['N de línea'],'1');
 assert.equal(filas['000123']['DESCRIPCIÓN DEL PRODUCTO'],'Caja grande');
 assert.equal(filas['000123']['SERIE'],'S-1');
 assert.equal(filas['000123']['LOTE'],'L-7');
 assert.equal(filas['000123']['POSICIÓN'],'AV-01-01');
 assert.equal(filas['000123']['DEPOT'],'1');
 assert.equal(filas['000123']['EST_MER'],'BUENO');
 assert.equal(filas['000123']['UNI'],'UN');
 assert.equal(filas['000123']['ABC'],'A');
 assert.equal(filas['000125']['N de línea'],'3');
 assert.equal(filas['000125']['DESCRIPCIÓN DEL PRODUCTO'],'Pallet');
 assert.equal(filas['000125']['EST_MER'],'AVERIADO');
 assert.equal(filas['000125']['POSICIÓN'],'JV2-03-01');
 assert.equal(filas['000125']['DEPOT'],'9');
 assert.equal(filas['000125']['UNI'],'PAL');
 assert.equal(filas['000124']['SERIE'],'—','lo que no trae serie queda vacío, no en blanco ambiguo');
 for(const sku of Object.keys(filas))
  assert.equal(filas[sku]['CONTEO No. 1'],'—','sin contar, la etapa queda vacía y no en cero');
});

test('el filtro de encabezado oculta filas al destildar valores y se quita sin recargar',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'161226_FIL_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 await p.locator('#vista-columnas').selectOption('PLANILLA');
 await p.waitForFunction(()=>[...document.querySelectorAll('#lineas-encabezado th')].some(t=>t.dataset.titulo==='LOTE'));
 const visibles=()=>p.$$eval('#lineas tr[data-linea]',rs=>rs.filter(r=>!r.hidden).length);
 assert.equal(await visibles(),3);
 // El panel de LOTE ofrece los dos valores que traen las filas, con su conteo.
 const thLote=p.locator('#lineas-encabezado th[data-col=lote]');
 await thLote.locator('.tabla-filtro-boton').click();
 const panel=thLote.locator('.tabla-filtro-panel');
 await panel.waitFor({state:'visible'});
 assert.deepEqual(await panel.locator('.tabla-filtro-lista label').allTextContents(),['L-7 (2)','L-8 (1)']);
 const cuantas=n=>p.waitForFunction(n=>[...document.querySelectorAll('#lineas tr[data-linea]')].filter(r=>!r.hidden).length===n,n);
 // Destildar todo no deja pasar nada: el usuario ve que el filtro está puesto
 // en lugar de una tabla que parece sin filtrar.
 await panel.locator('.tabla-filtro-todo').uncheck();
 await cuantas(0);
 await panel.locator('.tabla-filtro-todo').check();
 await cuantas(3);
 // Un valor suelto deja sus filas y marca el encabezado.
 await panel.locator('.tabla-filtro-lista label').filter({hasText:'L-8'}).locator('input').uncheck();
 await cuantas(2);
 assert.equal(await thLote.locator('.tabla-filtro-boton.activo').count(),1,'el encabezado avisa de que está filtrado');
 // Con una selección parcial la casilla general vuelve a marcarlo todo, como
 // en una hoja de cálculo; no se queda sin salida.
 assert.equal(await panel.locator('.tabla-filtro-todo').evaluate(e=>e.indeterminate),true);
 await panel.locator('.tabla-filtro-todo').check();
 await cuantas(3);
 await panel.locator('.tabla-filtro-lista label').filter({hasText:'L-8'}).locator('input').uncheck();
 await cuantas(2);
 await panel.locator('.tabla-filtro-limpiar').click();
 await cuantas(3);
 assert.equal(await thLote.locator('.tabla-filtro-boton.activo').count(),0);
 // Un segundo filtro se combina con el primero, no lo reemplaza.
 await p.locator('#lineas-encabezado th[data-col=categoria] .tabla-filtro-boton').click();
 const cat=p.locator('#lineas-encabezado th[data-col=categoria] .tabla-filtro-panel');
 await cat.locator('.tabla-filtro-lista label').filter({hasText:'CAT-Y'}).locator('input').uncheck();
 await cuantas(2);
 await p.locator('#lineas-encabezado th[data-col=estado_mercancia] .tabla-filtro-boton').click();
 const est=p.locator('#lineas-encabezado th[data-col=estado_mercancia] .tabla-filtro-panel');
 await est.locator('.tabla-filtro-lista label').filter({hasText:'AVERIADO'}).locator('input').uncheck();
 await cuantas(1);
 const queda=await p.$$eval('#lineas tr[data-linea]',rs=>rs.filter(r=>!r.hidden).map(r=>r.dataset.linea));
 assert.equal(queda.length,1,'CAT-X y BUENO dejan solo la primera línea');
});

test('apagar una columna la quita del encabezado y de todas las filas a la vez',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'161226_SEL_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 await p.locator('#vista-columnas').selectOption('PLANILLA');
 await p.waitForFunction(()=>[...document.querySelectorAll('#lineas-encabezado th')].some(t=>t.dataset.titulo==='LOTE'));
 const antes=(await encabezados(p)).length;
 await p.locator('#columnas-conteo-selector summary').click();
 await p.locator('#columnas-conteo-lista label').filter({hasText:'LOTE'}).locator('input').uncheck();
 await p.waitForFunction(n=>document.querySelectorAll('#lineas-encabezado th').length===n-1,antes);
 assert.equal((await encabezados(p)).includes('LOTE'),false);
 const celdas=await p.$$eval('#lineas tr[data-linea]',rs=>rs.map(r=>r.cells.length));
 assert.deepEqual(celdas,celdas.map(()=>antes-1),'las filas pierden la misma celda que el encabezado');
 // La preferencia sobrevive a recargar y se puede deshacer.
 await p.reload();
 if(await p.locator('#acceso').isVisible())await entrar(p,f.correo);
 await p.locator('#ims-tabs [data-vista=tabla]').click();
 await p.waitForFunction(()=>document.querySelectorAll('#lineas tr[data-linea]').length>0);
 assert.equal((await encabezados(p)).includes('LOTE'),false,'lo apagado se recuerda en este navegador');
 await p.locator('#columnas-conteo-selector summary').click();
 await p.locator('#columnas-conteo-todas').click();
 await p.waitForFunction(()=>[...document.querySelectorAll('#lineas-encabezado th')].some(t=>t.dataset.titulo==='LOTE'));
});

test('el conteo a ciegas no arma columnas de stock, ni en la vista de planilla',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'161226_CIE_'+f.actor.slice(0,8));
 await pool.execute("UPDATE ims_cm_perfil SET rol='OPERARIO',rol_wms='OPERADOR' WHERE actor_id=?",[f.actor]);
 await pool.execute("UPDATE ims_nat_perfil SET rol='OPERADOR' WHERE actor_id=? AND inventario_id=?",[f.actor,id]);
 await abrirTabla(p,id,f.correo);
 await p.locator('#vista-columnas').selectOption('PLANILLA');
 await p.waitForFunction(()=>[...document.querySelectorAll('#lineas-encabezado th')].some(t=>t.dataset.titulo==='PRODUCTO'));
 const titulos=await encabezados(p);
 for(const prohibida of ['DEPOT','CONTEO FISICO','DESFASE','AJUSTE','MOTIVO','JUSTIFICACION'])
  assert.equal(titulos.includes(prohibida),false,prohibida+' delata el stock teórico a un operario');
 assert.ok(titulos.includes('PRODUCTO'),'el resto de la planilla sí se ve');
 assert.equal(await p.locator('#lineas-encabezado th[data-teorico]').count(),0);
 // y el selector tampoco las ofrece
 await p.locator('#columnas-conteo-selector summary').click();
 assert.equal(await p.locator('#columnas-conteo-lista label').filter({hasText:'DEPOT'}).count(),0);
});

test('el panel del filtro no lo recorta la tabla ni queda fuera de la pantalla',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'161226_REC_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 await p.locator('#vista-columnas').selectOption('PLANILLA');
 await p.waitForFunction(()=>[...document.querySelectorAll('#lineas-encabezado th')].some(t=>t.dataset.titulo==='LOTE'));
 // Pantalla corta y pocas filas: la tabla queda mas baja que el panel. Dentro
 // del contenedor con desplazamiento, el boton de quitar el filtro se
 // recortaba y los clics los recibia la pagina de debajo.
 await p.setViewportSize({width:1280,height:520});
 for(const col of ['lote','cat_log','nueva_posicion','accion','motivo','sku','posicion']){
  const boton=p.locator('#lineas-encabezado th[data-col='+col+'] .tabla-filtro-boton');
  if(!await boton.count())continue;   // columnas sin filtro
  await boton.click();
  const panel=p.locator('#lineas-encabezado th[data-col='+col+'] .tabla-filtro-panel');
  await panel.waitFor({state:'visible'});
  const estado=await p.evaluate(c=>{
   const panel=document.querySelector('#lineas-encabezado th[data-col='+c+'] .tabla-filtro-panel');
   const b=panel.getBoundingClientRect(),q=panel.querySelector('.tabla-filtro-limpiar').getBoundingClientRect();
   const encima=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2);
   return {dentro:b.left>=0&&b.top>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1,
    alcanzable:!!panel.contains(encima),tapa:encima?.className||encima?.id||null};
  },col);
  assert.equal(estado.dentro,true,'el panel de '+col+' se sale de la pantalla');
  assert.equal(estado.alcanzable,true,'el boton de quitar filtro de '+col+' lo tapa '+estado.tapa);
  await p.keyboard.press('Escape');
 }
});
