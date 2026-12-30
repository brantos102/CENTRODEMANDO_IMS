import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
test('panel de solo lectura, asignación única y cuenta vacía',async t=>{
 const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
 t.after(()=>b.close());
 for(const rol of ['AUDITOR','COORDINADOR']){
  const p=await b.newPage({viewport:{width:rol==='AUDITOR'?390:1380,height:820}});
  p.setDefaultTimeout(12000);await p.clock.install();
  const errores=[];p.on('pageerror',e=>errores.push(e.message));
  let asignado=true,fallo=true,capturas=4,lecturas=0;
  await p.route('**/*',r=>{
   const u=new URL(r.request().url()),path=u.pathname;
   if(!path.startsWith('/api/'))return r.fulfill({path:'public/'+(path==='/centro'?'centro.html':path.slice(8))}).catch(()=>r.abort());
   if(fallo&&path.endsWith('/consulta-clientes'))return r.fulfill({status:500,json:{error:'Error'}});
   if(u.searchParams.get('vista')==='avance')return r.fulfill({json:{capturadas:'8',unidades:{completas:9,total:20},referencias:{completas:48,contadas:224+lecturas++,total:388},posiciones:{completas:2,total:4}}});
   if(u.searchParams.get('vista')==='consolidado')return r.fulfill({json:{total:1,columnas:['ID','PRODUCTO'],filas:[{ID:'261222_HYCITE',PRODUCTO:'ABC123'}]}});
   if(u.searchParams.has('resumenSKU'))return r.fulfill({json:{codigos:[{sku:'XYZ',abc:'A',fisico:'0',depot:'0',resultado:'CORRECTO'}],fuera:['SINCONFIRMAR'],analisis:{kpis:{efectividadUnidades:'100.0',efectividadPos:'100.0',efectividadRef:'100.0'},detalleEfectividad:{unidades:{total:'0',validadas:'0',conDiferencia:'0',faltantes:'0',sobrantes:'0'}},avance:{lineas:1,contadas:1}}}});
   if(u.searchParams.has('inventario'))return r.fulfill({json:{avance:{estado:'EN_PROCESO',total:10,contadas:capturas++,recontadas:0,finales:0},lineas:[{sku:'SKU001',abc:'A',resultado:'FALTANTE',depot:'24.000000000',conteo_1:'0.000000000',conteo_2:'2.500000000'}],
    detalle:[{sku:'SKU002',posicion:'P',resultado:'FALTANTE',depot:'20',conteo_1:'10'},{sku:'SP0081',posicion:'BM-F-59-4',depot:'216.000000000',conteo_1:'36.000000000',ajuste:'180.000000000',fisico:'216.000000000',resultado:'CORRECTO'}],series:[{serie:'IMSTEST'}],posiciones:[{posicion:'BM-F-53-5',lineas:1,c1:1,c2:0,c3:0,correctas:0,faltantes:1,sobrantes:0,pendientes:0,avance:100}],
    personas:rol==='COORDINADOR'?[{nombre:'Ana',posicion:'BM-F-53-5'}]:undefined,geometria:[{posicion:'BM-F-53-5',sede:'UIO',calle:'F',columna:'53',nivel:'5',origen:{datos:{LARGO:100,ANCHO:100,ALTO:120}}}]}});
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
  await p.locator('.monitor-lectura').getByText('Avance detallado').click();
  await p.locator('#avance-detallado').getByText('45 %').waitFor();
  const modal=p.locator('#avance-detallado');
  await modal.getByText('57,73 %').waitFor();
  await modal.getByText('48 completas').waitFor();
  await modal.getByText('176 parciales').waitFor();
  assert.equal(await modal.locator('article b').count(),3);
  assert.ok(await modal.locator('b').first().evaluate(e=>getComputedStyle(e).backgroundImage.includes('conic-gradient')));
  assert.ok(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth));
  await p.clock.fastForward(5100);
  await modal.getByText('225 de 388').waitFor();
  await p.keyboard.press('Escape');
  await p.getByLabel('Mes del cronograma').fill('2026-12');
  await p.locator('.gantt-lector .matriz-barra').click();
  await p.locator('#dialog-detalle').getByText('Cíclico diciembre').waitFor();
  await p.keyboard.press('Escape');
  await p.locator('#vista-lectura').getByLabel('Periodo del cronograma').selectOption('todo');
  await p.locator('td',{hasText:'Cíclico diciembre'}).waitFor();
  assert.equal(await p.getByLabel('Cliente autorizado',{exact:true}).inputValue(),'a');
  assert.match(await p.locator('.resumen-lector').innerText(),/40.0 %/);
  assert.match(await p.locator('a.lector-excel').getAttribute('href'),/cliente=a&inventario=i&excel=1/);
  await p.getByText('Consolidado de entregados',{exact:true}).click();
  await p.locator('.consolidado-hoja tbody').getByText('ABC123').waitFor();
  await p.keyboard.press('Escape');
  if(rol==='COORDINADOR'){
   await p.getByText('Excel de todos mis clientes').waitFor();
   await p.getByText('Preparar correo',{exact:true}).click();
   await p.locator('#dialog-detalle').getByText('SINCONFIRMAR').waitFor();
   assert.equal(await p.locator('#dialog-detalle td').getByText('XYZ',{exact:true}).count(),2);
   await p.keyboard.press('Escape');
  }
  await p.getByText('Abrir IMS',{exact:true}).click();
  await p.locator('#dialog-detalle').getByText(/C1 4 \/ 10/).waitFor();
  await p.clock.fastForward(15100);
  await p.locator('#dialog-detalle').getByText(/C1 5 \/ 10/).waitFor({timeout:20000});
  const dlg=p.locator('#dialog-detalle');
  await dlg.locator('.mapa-claves').getByText('Faltante',{exact:true}).waitFor();
  if(rol==='COORDINADOR')await dlg.locator('.mapa-equipo button').filter({hasText:'Ana'}).click();
  else assert.equal(await dlg.locator('.mapa-equipo button').count(),0);
  await dlg.getByText('Tabla',{exact:true}).click();
  for(const valor of ['24','0','2,5','FALTANTE','A'])await dlg.locator('tbody').getByText(valor,{exact:true}).first().waitFor();
  await dlg.getByRole('button',{name:'Análisis',exact:true}).click();
  await dlg.getByText('FALTANTE · 1').waitFor();
  await dlg.locator('tbody').getByText('180',{exact:true}).waitFor();
  await dlg.getByRole('button',{name:'Filtrar FALTANTE'}).click();
  assert.equal(await dlg.locator('tbody').getByText('SP0081').count(),0);
  await dlg.locator('tbody').getByText('SKU002').waitFor();
  await dlg.getByRole('button',{name:'Filtrar CORRECTO'}).click();
  await dlg.locator('tbody').getByText('SP0081').waitFor();
  await dlg.getByRole('button',{name:'Todos · 2'}).click();
  await dlg.getByText('Series',{exact:true}).click();
  await dlg.locator('tbody').getByText('IMSTEST').waitFor();
  await dlg.getByText('Inicio',{exact:true}).click();
  await dlg.getByText(/Solo posiciones autorizadas/).waitFor();
  await dlg.getByText('Tabla',{exact:true}).click();
  await dlg.locator('tbody').getByText('SKU001',{exact:true}).first().waitFor();
  await p.keyboard.press('Escape');
  asignado=false;await p.locator('#vista-lectura').getByText('Actualizar',{exact:true}).click();
  await p.getByText(/Sin asignaciones activas/).waitFor();
  assert.equal(await p.locator('a.lector-excel').count(),0);
  assert.deepEqual(errores,[]);
 }
});
