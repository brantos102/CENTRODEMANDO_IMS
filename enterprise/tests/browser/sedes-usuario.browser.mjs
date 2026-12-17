import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('Editar perfil conserva solo UIO y verifica lo guardado',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const p=await browser.newPage();p.setDefaultTimeout(3000);
 const src=await readFile('public/centro.mjs','utf8');
 await p.route('**/*',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path.startsWith('/assets/'))return r.fulfill({path:'public/'+path.slice(8)});
  if(path.startsWith('/api/'))return r.fulfill({json:{}});
  return r.fulfill({contentType:'text/html',body:`<dialog id="dialog-detalle"></dialog><p id="aviso"></p>
  <script type="module">
  import {$,nodo,opciones,boton,aviso} from '/assets/comun-centro.mjs';
  const ctx={perfil:{rol:'ADMIN',sedes:['UIO','GYE']},clientes:[]};
  const detalle=(_,d)=>{$('dialog-detalle').append(d);$('dialog-detalle').showModal()};
  const mutar=async(path,body)=>{window.enviado=body;};
  const usuarios=async()=>{ctx.personas=[{actor_id:'u',sedes:['UIO']}]};
  ${src.slice(src.indexOf('function esConsulta('),src.indexOf('let altaLectura'))}
  ${src.slice(src.indexOf('function editarUsuario('),src.indexOf('function claveUsuario('))}
  editarUsuario({nombre:'Operario',actor_id:'u',correo:'usuario',rol:'OPERARIO',rol_wms:'OPERADOR',sedes:['UIO','GYE']});
  </script>`});
 });
 await p.goto('http://localhost/centro');
 await p.getByLabel('GYE').uncheck();
 await p.getByLabel('UIO').uncheck();
 assert.ok(await p.getByText('Guardar permisos').isDisabled());
 await p.getByLabel('UIO').check();
 await p.getByText('Guardar permisos').click();
 await p.getByText(/Acceso confirmado en UIO/).waitFor();
 assert.deepEqual(await p.evaluate(()=>enviado.sedes),['UIO']);
});
