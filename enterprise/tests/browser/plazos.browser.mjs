import test from 'node:test';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('Prórroga y cancelación desde Avisos en móvil',async t=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>browser.close());
 const p=await browser.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true});
 p.setDefaultTimeout(3000);
 const x={clase:'INVENTARIO',id:'i',plazo:'p',titulo:'FINI',sede:'GYE',limite:'2027-01-02T10:00:00'};
 const datos={plazos:[x],solicitudes:[],tareas:[],trabajos:[],disponibles:[]},cambios=[];
 await p.route('**/*',r=>{
  const ruta=new URL(r.request().url()).pathname;
  if(ruta.endsWith('/avisos'))return r.fulfill({json:datos});
  if(ruta.endsWith('/cambiar-plazo')){
   const s=r.request().postDataJSON();cambios.push(s);
   if(s.accion==='EXTENDER'){x.plazo='p2';x.limite=s.limite;}else datos.plazos=[];
   return r.fulfill({json:{limite:s.limite??null}});
  }
  return r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width"><header></header>'});
 });
 await p.goto('https://ims.example/centro');await p.addStyleTag({path:'public/interfaz.css'});
 const ui=await readFile('public/interfaz.mjs','utf8');
 await p.addScriptTag({content:[
  ui.split('\n').find(l=>l.startsWith('const make=')),
  'let bandeja=null;const header=document.querySelector("header");',
  ui.slice(ui.indexOf('function avisarAsignaciones'),ui.indexOf('void cargar();\n}',ui.indexOf('function configurarAvisos'))+16),
  "configurarAvisos({permisos:{crear:true}},{usuario:{actorId:'a'}});"
 ].join('\n')});
 await p.locator('header button').click();
 const click=name=>p.getByRole('button',{name,exact:true}).click();
 await click('Extender plazo');
 await p.locator('input[type=datetime-local]').fill('2027-01-02T11:00');
 await p.locator('textarea').fill('Reconteo');
 await click('Guardar extensión');
 await p.getByText(/FINI.*11:00 EC/).waitFor();
 await click('Cancelar plazo');await p.locator('textarea').fill('Sin límite');await click('Confirmar cancelación');
 await p.getByText(/Plazo cancelado/).waitFor();
 assert.deepEqual(cambios.map(s=>[s.accion,s.plazo]),[['EXTENDER','p'],['CANCELAR','p2']]);
 assert.equal(await p.getByText('Extender plazo').count(),0);
});
