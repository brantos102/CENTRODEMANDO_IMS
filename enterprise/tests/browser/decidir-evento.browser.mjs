import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright-core';

test('SCHNEIDER distingue dos eventos, muestra rechazo y recupera la misma entrega',async t=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 const p=await b.newPage(),solicitudes=[];
 const fuente=await readFile('public/centro.mjs','utf8');
 const funcion=nombre=>fuente.split('\n').find(x=>x.startsWith('function '+nombre+'('));
 const fragmento=fuente.slice(fuente.indexOf('function referenciaEvento('),fuente.indexOf("\n}",fuente.indexOf('function finalizar('))+2);
 await p.route('**/*',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.startsWith('/assets/'))return r.fulfill({path:'public/'+path.slice(8)});
  if(path==='/api/centro/accion'){
   const s=r.request().postDataJSON();solicitudes.push(s);
   if(solicitudes.length===2)return r.fulfill({status:409,json:{mensaje:'Entrega primero los inventarios vinculados.'}});
   return r.fulfill({json:{eventoId:s.eventoId,accion:s.accion,version:'2'}});
  }
  if(path.startsWith('/api/'))return r.fulfill({json:{}});
  return r.fulfill({contentType:'text/html',body:`<p id="aviso"></p><dialog id="dialog-detalle"><h2 id="detalle-titulo"></h2><div id="detalle-contenido"></div></dialog><script type="module">
  import {$,estado,nodo,aviso,boton,enlace,decidirEvento} from '/assets/comun-centro.mjs';
  estado.sesion={usuario:{actorId:'a'}};
  let seqDashboard=0;const hoy=()=>'2026-12-16',calendario=()=>{},cronograma=()=>{},actividades=()=>{},actualizar=async()=>{};
  ${funcion('detalle')}
  ${funcion('camposEntrega')}
  ${fragmento}
  const datos=window.datos={eventos:['uno','dos'].map(id=>({id,cliente:'SCHNEIDER',titulo:'Inventario de práctica',sede:'GYE',fecha_inicio:hoy(),inventarios:[],version:'1'}))};
  const ctx={},icono=()=>nodo('span'),datosEvento=()=>nodo('div');
  ${funcion('puedeGestionarEvento')}
  ${fuente.slice(fuente.indexOf('function detalleEvento('),fuente.indexOf('function referenciaEvento('))}
  window.mostrar=(rol,sedes,crear)=>{
   ctx.perfil={rol,sedes,permisos:{crear}};
   detalleEvento({...datos.eventos[0],equipo:[],responsable_id:'otro'});
  };
  mostrar('LIDER',['GYE'],true);
  window.abrir=()=>finalizar(datos.eventos[0]);
  </script>`});
 });
 p.setDefaultTimeout(3000);
 p.on('dialog',d=>d.accept());
 await p.goto('http://localhost');
 const eliminar=p.getByRole('button',{name:'Eliminar evento',exact:true});
 await eliminar.waitFor();
 for(const [rol,sedes,crear,visible] of [['OPERARIO',['GYE'],false,false],['COORDINADOR',['GYE'],false,false],['LIDER',['UIO'],true,false],['ADMIN',['GYE'],false,false],['ADMIN',['GYE'],true,true],['LIDER',['GYE'],true,true]]){
  await p.evaluate(args=>mostrar(...args),[rol,sedes,crear]);
  assert.equal(await eliminar.isVisible(),visible);
 }
 await eliminar.click();await p.waitForSelector('dialog',{state:'hidden'});
 assert.deepEqual(await p.evaluate(()=>datos.eventos.map(e=>e.id)),['dos']);
 await p.evaluate(()=>abrir());await p.fill('textarea','Entrega verificada por responsable');
 await p.click('button');await p.getByText('Entrega primero los inventarios vinculados.').waitFor();
 await p.click('button');await p.waitForSelector('dialog',{state:'hidden'});
 assert.equal(solicitudes[1].operacionId,solicitudes[2].operacionId);
 assert.equal(solicitudes[1].eventoId,'dos');
});
