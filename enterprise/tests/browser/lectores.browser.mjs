import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('panel de solo lectura, asignación única y cuenta vacía',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 for(const rol of ['AUDITOR','COORDINADOR']){
  const p=await b.newPage({viewport:{width:rol==='AUDITOR'?390:1380,height:820}});
  p.setDefaultTimeout(5000);
  const errores=[];p.on('pageerror',e=>errores.push(e.message));
  let asignado=true,fallo=true;
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),path=u.pathname;
   if(!path.startsWith('/api/'))return r.fulfill({path:'public/'+(path==='/centro'?'centro.html':path.slice(8))}).catch(()=>r.abort());
   if(fallo&&path.endsWith('/consulta-clientes'))return r.fulfill({status:500,json:{error:'Error'}});
   const api={sesion:{centroDisponible:true,usuario:{actorId:'demo',nombre:'Demo'}},perfil:{perfil:{rol,sedes:['UIO'],permisos:{},modulos:{}}},
    'consulta-clientes':u.searchParams.has('agenda')?{eventos:[{cliente:'HYCITE',sede:'UIO',titulo:'Cíclico diciembre',fecha_inicio:'2026-12-22'}]}:
     asignado?{clientes:[{id:'a',nombre:'HYCITE'}],inventarios:[{cliente_id:'a',id:'i',codigo:'261222_HYCITE',sede:'UIO',cliente:'HYCITE',total:10,contadas:4,estado:'EN_PROCESO'}]}:{clientes:[],inventarios:[]}};
   return r.fulfill({json:api[path.split('/').pop()]||{}});
  });
  await p.goto('http://localhost/centro');
  await p.getByText(/No se pudo consultar el panel/).waitFor();
  await p.getByPlaceholder('Buscar inventario o cliente').fill('HYCITE');
  assert.equal(await p.locator('.resumen-lector').innerText(),'');
  assert.equal(await p.getByText(/Sin inventarios visibles/).count(),0);
  fallo=false;
  await p.locator('#vista-lectura').getByText('Actualizar',{exact:true}).click();
  await p.locator('td',{hasText:'Cíclico diciembre'}).waitFor();
  assert.equal(await p.getByLabel('Cliente autorizado',{exact:true}).inputValue(),'a');
  assert.match(await p.locator('.resumen-lector').innerText(),/40.0 %/);
  assert.match(await p.locator('a.lector-excel').getAttribute('href'),/cliente=a&inventario=i&excel=1/);
  asignado=false;await p.locator('#vista-lectura').getByText('Actualizar',{exact:true}).click();
  await p.getByText(/Sin asignaciones activas/).waitFor();
  assert.equal(await p.locator('a.lector-excel').count(),0);
  assert.deepEqual(errores,[]);
 }
});
