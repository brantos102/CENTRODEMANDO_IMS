/** El manual por rango en un navegador real: que se lea entero sin elegir nada,
    que al elegir un rango desaparezca lo ajeno, que el buscador acote y que,
    abierto desde la aplicación, reconozca el rango de quien entró. */
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {crearPoolConteos} from '../../src/mysql/conteos.mjs';
import {fixtureCentro,esquemaCentro,ERP_PASSWORD,ERP_ORIGIN} from '../fixtures/centro.mjs';
if(process.env.IMS_MYSQL_PRUEBAS!=='1'||!/^centromando_ims_pruebas(?:_[a-z0-9]+)?$/.test(process.env.MYSQL_DATABASE||''))throw Error('Solo base sintética propia.');
const CHROMIUM=process.env.IMS_CHROMIUM||'/usr/bin/chromium';
let pool,browser;
before(async()=>{pool=await crearPoolConteos(process.env);await esquemaCentro(pool);
 browser=await chromium.launch({executablePath:CHROMIUM,headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server']});});
after(async()=>{await browser?.close();await pool?.end();});

async function fixture(t){
 const f=await fixtureCentro(pool,t),context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),errors=[];let cerrar=false;
 page.setDefaultTimeout(45000);page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
  try{
   const r=route.request(),u=new URL(r.url());if(u.origin!==ERP_ORIGIN)return route.abort();
   const h={...await r.allHeaders()};for(const k of ['host','connection','content-length','accept-encoding'])delete h[k];
   const res=await fetch(f.base+u.pathname+u.search,{method:r.method(),headers:h,body:['GET','HEAD'].includes(r.method())?undefined:r.postDataBuffer()});
   const hd=Object.fromEntries(res.headers);for(const k of ['connection','content-length','transfer-encoding','keep-alive'])delete hd[k];
   await route.fulfill({status:res.status,headers:hd,body:Buffer.from(await res.arrayBuffer())});
  }catch(e){if(!cerrar)errors.push(e.message);await route.abort().catch(()=>{});}
 });
 t.after(async()=>{cerrar=true;await context.close();assert.deepEqual(errors,[]);});
 return {...f,page,context};
}
const visibles=p=>p.$$eval('main > section',ss=>ss.filter(s=>!s.hidden).map(s=>s.id));

test('sin elegir rango se ve el manual entero, y las imagenes cargan',async t=>{
 const f=await fixture(t),p=f.page;
 await p.goto(ERP_ORIGIN+'/manual.html');
 await p.locator('#tabla-permisos').waitFor();
 const todas=await visibles(p);
 for(const id of ['que-es','entrar','operario','lider','coordinador','administrador','matriz','errores','glosario'])
  assert.ok(todas.includes(id),'falta la seccion '+id);
 // Las imagenes son parte de la explicacion: si no cargan, el manual miente.
 await p.waitForTimeout(600);
 const rotas=await p.$$eval('main img',is=>is.filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.getAttribute('src')));
 assert.deepEqual(rotas,[],'imagenes que no cargan');
 assert.ok(await p.locator('main img').count()>=8);
});

test('al elegir un rango desaparece lo que no es suyo',async t=>{
 const f=await fixture(t),p=f.page;
 await p.goto(ERP_ORIGIN+'/manual.html');
 await p.locator('#tabla-permisos').waitFor();
 await p.getByRole('button',{name:'Operario',exact:true}).click();
 const delOperario=await visibles(p);
 assert.ok(delOperario.includes('operario'));
 for(const ajena of ['lider','coordinador','administrador'])
  assert.ok(!delOperario.includes(ajena),'el operario no deberia ver '+ajena);
 assert.ok(delOperario.includes('glosario')&&delOperario.includes('errores'),'lo comun se queda');
 // Los avisos que no le tocan tampoco.
 assert.equal(await p.locator('.fallo[data-error=CODIGO_EXISTENTE]:visible').count(),0,'CODIGO_EXISTENTE es del lider');
 assert.equal(await p.locator('.fallo[data-error=SIN_PERMISO]:visible').count(),1,'SIN_PERMISO le toca a todos');

 await p.getByRole('button',{name:'Líder de conteo',exact:true}).click();
 const delLider=await visibles(p);
 assert.ok(delLider.includes('lider')&&!delLider.includes('operario'));
 assert.equal(await p.locator('.funcion[data-permiso=conexionesErp]:visible').count(),1,'el lider si da de alta credenciales');

 await p.getByRole('button',{name:'Coordinador · auditor',exact:true}).click();
 assert.equal(await p.locator('.funcion[data-permiso=conexionesErp]:visible').count(),0,'el coordinador no');
 assert.equal(await p.locator('.funcion[data-permiso=exportar]:visible').count(),1,'pero si exporta');

 await p.getByRole('button',{name:'Todos los rangos',exact:true}).click();
 const todas=await visibles(p);
 for(const id of ['operario','lider','coordinador','administrador'])
  assert.ok(todas.includes(id),'con «todos» vuelve a verse '+id);
});

test('el indice sigue a lo que se ve y la columna del rango se marca',async t=>{
 const f=await fixture(t),p=f.page;
 await p.goto(ERP_ORIGIN+'/manual.html');
 await p.locator('#tabla-permisos').waitFor();
 await p.getByRole('button',{name:'Operario',exact:true}).click();
 const enlaces=await p.$$eval('#indice-enlaces a',as=>as.map(a=>a.getAttribute('href')));
 assert.ok(!enlaces.includes('#lider'),'el indice no enlaza secciones ocultas');
 assert.ok(enlaces.includes('#operario'));
 const marcada=await p.$$eval('#tabla-permisos th[data-rango]',ths=>ths.filter(t=>t.style.background).map(t=>t.dataset.rango));
 assert.deepEqual(marcada,['OPERARIO']);
});

test('el buscador acota dentro del rango elegido',async t=>{
 const f=await fixture(t),p=f.page;
 await p.goto(ERP_ORIGIN+'/manual.html');
 await p.locator('#tabla-permisos').waitFor();
 await p.locator('#buscar').fill('anular');
 await p.waitForFunction(()=>document.querySelectorAll('main > section:not([hidden])').length<9);
 assert.ok((await p.locator('.termino[data-glosario=anular]').isVisible()),'el termino del glosario queda');
 assert.equal(await p.locator('.termino[data-glosario=sku]:visible').count(),0,'lo que no coincide se va');
 await p.locator('#buscar').fill('xyzzy-no-existe');
 await p.waitForFunction(()=>getComputedStyle(document.getElementById('sin-resultados')).display==='block');
 await p.locator('#buscar').fill('');
 await p.waitForFunction(()=>document.querySelectorAll('main > section:not([hidden])').length>=9);
});

test('abierto desde la aplicacion reconoce el rango de quien entro',async t=>{
 const f=await fixture(t),p=f.page;
 // Primero se inicia sesion en la aplicacion; el manual comparte la cookie.
 await p.goto(ERP_ORIGIN+'/ims');
 await p.locator('#correo').fill(f.correo);await p.locator('#contrasena').fill(ERP_PASSWORD);
 await p.locator('#entrar').click();await p.locator('#operacion').waitFor({state:'visible'});
 await p.goto(ERP_ORIGIN+'/manual.html');
 await p.locator('#tabla-permisos').waitFor();
 // El fixture entra como ADMIN del Centro.
 await p.waitForFunction(()=>/Tu rango: Administrador/.test(document.getElementById('ctx-rol')?.textContent||''));
 assert.match(await p.locator('#ctx-sede').textContent(),/Sede: \w/);
 assert.equal(await p.getByRole('button',{name:/Administrador/}).getAttribute('aria-pressed'),'true','se preselecciona su rango');
 assert.ok((await visibles(p)).includes('administrador'));
 // Y aun asi puede mirar el de otro rango.
 await p.getByRole('button',{name:'Operario',exact:true}).click();
 assert.ok((await visibles(p)).includes('operario'));
});

test('un enlace con rango manda sobre lo recordado y sobre la sesion',async t=>{
 const f=await fixture(t),p=f.page;
 await p.goto(ERP_ORIGIN+'/manual.html?rango=COORDINADOR');
 await p.locator('#tabla-permisos').waitFor();
 await p.waitForFunction(()=>document.querySelector('.rango[data-rango=COORDINADOR]')?.getAttribute('aria-pressed')==='true');
 const vistas=await visibles(p);
 assert.ok(vistas.includes('coordinador')&&!vistas.includes('operario'));
});
