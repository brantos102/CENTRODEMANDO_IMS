/** Escaneo con una posición activa y anulación de un conteo, contra navegador
    y MySQL reales. Son las dos cosas que un operario y un líder hacen a diario
    y donde un fallo silencioso falsea el inventario. */
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {crearPoolConteos} from '../../src/mysql/conteos.mjs';
import {fixtureCentro,esquemaCentro,ERP_PASSWORD,ERP_ORIGIN} from '../fixtures/centro.mjs';
import {crearDesdeCentro} from '../../src/centro/crear.mjs';
if(process.env.IMS_MYSQL_PRUEBAS!=='1'||!/^centromando_ims_pruebas(?:_[a-z0-9]+)?$/.test(process.env.MYSQL_DATABASE||''))throw Error('Solo base sintética propia.');
const CHROMIUM=process.env.IMS_CHROMIUM||'/usr/bin/chromium';
let pool,browser;
before(async()=>{pool=await crearPoolConteos(process.env);await esquemaCentro(pool);
 browser=await chromium.launch({executablePath:CHROMIUM,headless:true,
  args:['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-proxy-server']});});
after(async()=>{await browser?.close();await pool?.end();});

async function fixture(t){
 const f=await fixtureCentro(pool,t),context=await browser.newContext({viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];let cerrar=false;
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
// El mismo SKU en dos posiciones, que es el caso que confunde al operario.
const FILAS=f=>[
 {numero:1,clienteId:f.cli.id,sku:'000900',depot:'4',posicion:'AV-A-01-1',serie:'',lote:'L-1',descripcion:'DARK INOX',unidad:'UN',abc:'A',despacho:'D-1',partida:'P-1',categoria:'CAT_0',estadoMercancia:'DISPONIBLE'},
 {numero:2,clienteId:f.cli.id,sku:'000900',depot:'7',posicion:'AV-D-16-5',serie:'',lote:'L-2',descripcion:'DARK INOX',unidad:'UN',abc:'A',despacho:'D-2',partida:'P-2',categoria:'CAT_0',estadoMercancia:'DISPONIBLE'},
 {numero:3,clienteId:f.cli.id,sku:'000901',depot:'2',posicion:'AV-A-01-1',serie:'',lote:'L-1',descripcion:'CAMPANA 60CM',unidad:'UN',abc:'B',despacho:'D-1',partida:'P-1',categoria:'CAT_1',estadoMercancia:'DISPONIBLE'},
];
const entrar=async(p,correo)=>{
 await p.locator('#correo').fill(correo);await p.locator('#contrasena').fill(ERP_PASSWORD);
 await p.locator('#entrar').click();await p.locator('#operacion').waitFor({state:'visible'});
};
const abrirTabla=async(p,id,correo)=>{
 await p.goto(ERP_ORIGIN+'/ims?inventario='+id);
 if(await p.locator('#acceso').isVisible())await entrar(p,correo);
 await p.locator('#ims-tabs [data-vista=tabla]').click();
 await p.waitForFunction(()=>document.querySelector('#lineas')?.getAttribute('aria-busy')==='false');
 await p.waitForFunction(()=>document.querySelectorAll('#lineas tr[data-linea]').length>0);
};
const crear=async(f,codigo)=>(await crearDesdeCentro({pool,principal:{actorId:f.actor},
 solicitud:{...f.solicitud,codigo,filas:FILAS(f)}})).inventarioId;
/** Activa una posición como lo hace el mapa o el buscador de ubicaciones. */
const elegirPosicion=async(p,id,posicion)=>{
 await p.evaluate(([id,posicion])=>document.dispatchEvent(new CustomEvent('ims:contar-posicion',{detail:{inventarioId:id,posicion}})),[id,posicion]);
 await p.waitForFunction(()=>document.querySelector('#lineas')?.getAttribute('aria-busy')==='false');
};
const lineasDe=p=>p.$$eval('#lineas tr[data-linea]',rs=>rs.map(r=>r.cells[0].textContent));
const conteosEnBase=async(inventarioId)=>{
 const [rs]=await pool.execute('SELECT l.sku,d.posicion,l.conteo_1,l.conteo_2,l.conteo_final FROM ims_op_linea l LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=? ORDER BY d.posicion,l.sku',[inventarioId]);
 return rs.map(r=>[r.sku,r.posicion,r.conteo_1,r.conteo_2,r.conteo_final]);
};

test('escanear un codigo que esta en otra posicion avisa donde esta y no cuenta nada',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'171226_ESC_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 await elegirPosicion(p,id,'AV-D-16-5');
 assert.equal((await lineasDe(p)).length,1,'solo la linea de la posicion elegida');
 const antes=await conteosEnBase(id);

 // 000901 solo existe en AV-A-01-1.
 await p.locator('#ims-scan-codigo').fill('000901');
 await p.locator('#ims-scan-form button.primario').click();
 const caja=p.locator('#ims-scan-coincidencias');
 await caja.getByText('no pertenece a AV-D-16-5',{exact:false}).waitFor();
 const texto=await caja.textContent();
 assert.match(texto,/AV-A-01-1/,'dice en que posicion esta: '+texto);
 assert.match(texto,/Falta contar/,'y en que estado esta alli');
 assert.match(texto,/No se registro ninguna captura/);
 assert.deepEqual(await conteosEnBase(id),antes,'no se toco ningun conteo');

 // El boton lleva a contar donde si esta.
 await caja.getByRole('button',{name:'Contar en AV-A-01-1',exact:true}).click();
 await p.waitForFunction(()=>document.querySelector('#lineas')?.getAttribute('aria-busy')==='false');
 await p.waitForFunction(()=>document.querySelectorAll('#lineas tr[data-linea]').length===2);
 assert.equal(await caja.textContent(),'','el aviso se retira al cambiar de posicion');

 // Y alli el mismo codigo si se cuenta.
 await p.locator('#ims-scan-codigo').fill('000901');
 await p.locator('#ims-scan-form button.primario').click();
 await p.waitForFunction(()=>/Lectura preparada|Captura confirmada/.test(document.querySelector('#ims-resultado-captura')?.textContent||''));
});

test('un codigo que no esta en ningun sitio del inventario se dice tal cual',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'171226_AUS_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 await elegirPosicion(p,id,'AV-A-01-1');
 const antes=await conteosEnBase(id);
 await p.locator('#ims-scan-codigo').fill('999999');
 await p.locator('#ims-scan-form button.primario').click();
 await p.locator('#aviso').getByText('ni en ninguna otra ubicacion',{exact:false}).waitFor();
 assert.equal(await p.locator('#ims-scan-coincidencias').textContent(),'','no se ofrece ir a ninguna parte');
 assert.deepEqual(await conteosEnBase(id),antes);
});

test('un lider anula un conteo con motivo y justificacion, y queda en la auditoria',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'171226_ANU_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 await elegirPosicion(p,id,'AV-D-16-5');
 // Se cuenta con la propia pantalla, para anular algo de verdad.
 await p.locator('#ims-scan-codigo').fill('000900');
 await p.locator('#ims-scan-cantidad').fill('7');
 await p.locator('#ims-scan-form button.primario').click();
 // Se espera la confirmacion, no un 7 en cualquier celda: el teorico de esta
 // posicion tambien es 7 y la espera terminaria antes de guardar.
 await p.waitForFunction(()=>/Captura confirmada/.test(document.querySelector('#ims-resultado-captura')?.textContent||''));
 const [[contado]]=await pool.execute("SELECT conteo_1 FROM ims_op_linea l JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=? AND d.posicion='AV-D-16-5'",[id]);
 assert.equal(String(contado.conteo_1).startsWith('7'),true,'el conteo quedo registrado: '+contado.conteo_1);

 // Anular: el boton aparece junto al estado de la linea.
 const anular=p.locator('#lineas .anular-conteo').first();
 await anular.waitFor({state:'visible'});
 await anular.click();
 const dlg=p.locator('dialog.anulacion-dialog');
 await dlg.waitFor({state:'visible'});
 assert.match(await dlg.textContent(),/C1: 7/,'dice que se va a borrar');
 // Sin elegir del catalogo no deja seguir.
 await dlg.getByRole('button',{name:'Anular el conteo',exact:true}).click();
 await dlg.getByText('Elige el motivo de la anulación',{exact:false}).waitFor();
 await dlg.locator('#anular-motivo').selectOption('OMISION DE CONTEO');
 await dlg.getByRole('button',{name:'Anular el conteo',exact:true}).click();
 await dlg.getByText('Elige la justificación de la anulación',{exact:false}).waitFor();
 await dlg.locator('#anular-justificacion').selectOption('PENDIENTE GESTION ADM');
 await dlg.locator('#anular-nota').fill('Se conto el pallet vecino');
 await dlg.getByRole('button',{name:'Anular el conteo',exact:true}).click();
 await dlg.waitFor({state:'detached'});

 // La pantalla lo refleja sin recargar; se espera a eso antes de mirar la base,
 // porque la peticion y el repintado van despues de cerrar el dialogo.
 await p.waitForFunction(()=>[...document.querySelectorAll('#lineas .estado-conteo')].some(e=>/Falta contar/.test(e.textContent)),
  undefined,{timeout:20000}).catch(async()=>{throw Error('no se anulo. Aviso en pantalla: '+await p.locator('#aviso').textContent());});
 const [[tras]]=await pool.execute("SELECT conteo_1,conteo_2,conteo_final FROM ims_op_linea l JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=? AND d.posicion='AV-D-16-5'",[id]);
 assert.deepEqual([tras.conteo_1,tras.conteo_2,tras.conteo_final],[null,null,null],'la linea vuelve a quedar por contar');
 const [[evento]]=await pool.execute("SELECT resultado,antes FROM ims_nat_evento WHERE inventario_id=? AND tipo='reiniciar'",[id]);
 assert.ok(evento,'la anulacion quedo auditada');
 assert.match(evento.resultado,/OMISION DE CONTEO · PENDIENTE GESTION ADM · Se conto el pallet vecino/);
 assert.match(evento.antes,/"conteo_1"/,'y con los conteos que tenia antes');
});

test('un operario no ve el boton de anular',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'171226_OPE_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 await elegirPosicion(p,id,'AV-D-16-5');
 await p.locator('#ims-scan-codigo').fill('000900');
 await p.locator('#ims-scan-cantidad').fill('7');
 await p.locator('#ims-scan-form button.primario').click();
 await p.waitForFunction(()=>/Captura confirmada/.test(document.querySelector('#ims-resultado-captura')?.textContent||''));
 // El boton aparece cuando la tabla se repinta con el conteo ya confirmado,
 // que puede ser un instante despues del aviso de captura.
 await p.locator('#lineas .anular-conteo').first().waitFor({state:'visible'});
 assert.equal(await p.locator('#lineas .anular-conteo').count(),1,'el lider si lo ve');
 // El mismo usuario, ahora como operario del inventario.
 await pool.execute("UPDATE ims_cm_perfil SET rol='OPERARIO',rol_wms='OPERADOR' WHERE actor_id=?",[f.actor]);
 await pool.execute("UPDATE ims_nat_perfil SET rol='OPERADOR' WHERE actor_id=? AND inventario_id=?",[f.actor,id]);
 await p.reload();
 if(await p.locator('#acceso').isVisible())await entrar(p,f.correo);
 await p.locator('#ims-tabs [data-vista=tabla]').click();
 await p.waitForFunction(()=>document.querySelectorAll('#lineas tr[data-linea]').length>0);
 assert.equal(await p.locator('#lineas .anular-conteo').count(),0,'el operario no puede anular lo que conto');
});

test('un codigo en muchas ubicaciones se elige por ubicacion, sin repetir lo que comparten',async t=>{
 const f=await fixture(t);
 // El mismo SKU en doce ubicaciones, que es el caso que llenaba la pantalla de
 // botones identicos.
 const posiciones=['AV-I-24-5','AV-I-20-3','AV-I-29-2','AV-I-30-2','AV-I-27-2','AV-I-29-6',
  'AV-I-21-5','AV-I-24-2','AV-I-28-2','AV-I-32-4','AV-I-25-3','AV-I-2-6'];
 const id=(await crearDesdeCentro({pool,principal:{actorId:f.actor},solicitud:{...f.solicitud,
  codigo:'171226_MUL_'+f.actor.slice(0,8),
  filas:posiciones.map((posicion,i)=>({numero:i+1,clienteId:f.cli.id,sku:'PIH048258',depot:'3',posicion,
   serie:'',lote:'',descripcion:'DARK INOX',unidad:'UN',abc:'',despacho:'',partida:'',
   categoria:'DISPONIBLE',estadoMercancia:''}))}})).inventarioId;
 const p=f.page;
 await abrirTabla(p,id,f.correo);
 await p.locator('#ims-scan-codigo').fill('PIH048258');
 await p.locator('#ims-scan-form button.primario').click();
 const caja=p.locator('#ims-scan-coincidencias');
 await caja.getByText('Elige la ubicación que estás contando',{exact:false}).waitFor();
 assert.match(await caja.locator('strong').first().textContent(),/12 existencias/);
 // Lo repetido se dice una vez, arriba, y no en cada boton.
 assert.match(await caja.locator('.nota').first().textContent(),/PIH048258 · DISPONIBLE · \w+ · DARK INOX/);
 const botones=caja.locator('.coincidencia');
 assert.equal(await botones.count(),12);
 const primero=await botones.first().textContent();
 assert.match(primero,/AV-I-2-6/,'ordenadas por numero: AV-I-2-6 antes que AV-I-20-3');
 assert.ok(!/DISPONIBLE/.test(primero),'no repite la categoria en cada boton: '+primero);
 assert.match(primero,/Falta contar/,'si dice en que estado esta cada una');
 // El buscador acota.
 await caja.locator('.coincidencias-buscar').fill('29');
 await p.waitForFunction(()=>document.querySelectorAll('#ims-scan-coincidencias .coincidencia').length===2);
 await caja.locator('.coincidencias-buscar').fill('');
 await p.waitForFunction(()=>document.querySelectorAll('#ims-scan-coincidencias .coincidencia').length===12);
 // Elegir una cuenta exactamente en esa.
 await caja.locator('.coincidencia').filter({hasText:'AV-I-27-2'}).click();
 await p.waitForFunction(()=>/Lectura preparada|Captura confirmada/.test(document.querySelector('#ims-resultado-captura')?.textContent||''));
 assert.equal(await caja.textContent(),'','el selector se retira al elegir');
 await p.locator('#ims-guardar-masivo').click();
 await p.waitForFunction(()=>/Captura confirmada/.test(document.querySelector('#ims-resultado-captura')?.textContent||''));
 const [rs]=await pool.execute("SELECT d.posicion,l.conteo_1 FROM ims_op_linea l JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=? AND l.conteo_1 IS NOT NULL",[id]);
 assert.deepEqual(rs.map(r=>r.posicion),['AV-I-27-2'],'solo se conto la ubicacion elegida');
});

test('«Mostrar info extra» quita y devuelve serie, lote y atributos del ERP',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'171226_EXT_'+f.actor.slice(0,8));
 await abrirTabla(p,id,f.correo);
 // La tabla de captura es la de una posicion; «Todas las ubicaciones» muestra
 // la planilla, que es otra vista y no lleva estos detalles.
 await elegirPosicion(p,id,'AV-D-16-5');
 const detalles=()=>p.locator('#lineas .detalle-extra:visible').count();
 // Sin marcar la opcion, los detalles no estiran la fila.
 assert.equal(await p.locator('#ims-info-extra').isChecked(),false);
 assert.equal(await detalles(),0,'con la opcion apagada no se muestran');
 const altoCompacto=await p.locator('#lineas tr[data-linea]').first().evaluate(e=>e.getBoundingClientRect().height);
 // El interruptor vive dentro de «Opciones de captura y etiquetas».
 await p.locator('#ims-herramientas-conteo summary').click();
 await p.locator('#ims-ojo-info').waitFor({state:'visible'});
 await p.locator('#ims-ojo-info').click();
 await p.waitForFunction(()=>document.body.classList.contains('ims-info-extra'));
 assert.ok(await detalles()>0,'al marcarla si se muestran');
 const altoExtra=await p.locator('#lineas tr[data-linea]').first().evaluate(e=>e.getBoundingClientRect().height);
 assert.ok(altoExtra>altoCompacto,'y la fila crece: '+altoCompacto+' -> '+altoExtra);
 await p.locator('#ims-ojo-info').click();
 await p.waitForFunction(()=>!document.body.classList.contains('ims-info-extra'));
 assert.equal(await detalles(),0,'y vuelven a quitarse');
});

test('con los tres conteos completos el lider ajusta desde la tabla',async t=>{
 const f=await fixture(t),p=f.page,id=await crear(f,'171226_AJU_'+f.actor.slice(0,8));
 // Tres conteos distintos dejan la linea lista para ajuste, no para otra captura.
 const [[linea]]=await pool.execute("SELECT l.id FROM ims_op_linea l JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=? AND d.posicion='AV-D-16-5'",[id]);
 await pool.execute('UPDATE ims_op_linea SET conteo_1=5,conteo_2=6,conteo_final=5,version=version+1 WHERE id=?',[linea.id]);
 await abrirTabla(p,id,f.correo);
 await elegirPosicion(p,id,'AV-D-16-5');
 const ajustar=p.locator('#lineas tr[data-linea="'+linea.id+'"] .ajustar-conteo');
 await ajustar.waitFor({state:'visible'});
 await ajustar.click();
 // Abre el formulario de ajuste que ya existia, con sus listas del catalogo.
 await p.locator('#op-motivo').waitFor({state:'visible'});
 assert.match(await p.locator('#op-ajuste-contexto').textContent(),/AV-D-16-5/);
 const motivos=await p.locator('#op-motivo option').allTextContents();
 assert.ok(motivos.includes('OMISION DE CONTEO'),'las listas son las de la planilla: '+motivos.join(','));
 const justificaciones=await p.locator('#op-justificacion option').allTextContents();
 assert.ok(justificaciones.includes('PENDIENTE GESTION ADM'),justificaciones.join(','));
 // Una linea sin los tres conteos no ofrece ajuste.
 assert.equal(await p.locator('#lineas .ajustar-conteo').count(),1);
 await p.locator('#op-ajuste-contexto').evaluate(e=>e.closest('dialog')?.close());
 await elegirPosicion(p,id,'AV-A-01-1');
 await p.waitForFunction(()=>document.querySelectorAll('#lineas tr[data-linea]').length>0);
 assert.equal(await p.locator('#lineas .ajustar-conteo').count(),0,'otra posicion, sin los tres conteos, no ofrece ajuste');
});
