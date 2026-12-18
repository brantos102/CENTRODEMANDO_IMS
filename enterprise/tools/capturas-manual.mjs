/** Genera las capturas del manual desde la aplicacion real. No forma parte del
 *  servicio: se ejecuta a mano cuando la interfaz cambia. */
import {chromium} from 'playwright-core';
import {crearPoolConteos} from '../src/mysql/conteos.mjs';
import {fixtureCentro,esquemaCentro,ERP_PASSWORD,ERP_ORIGIN} from '../tests/fixtures/centro.mjs';
import {crearDesdeCentro} from '../src/centro/crear.mjs';
const DIR=new URL('../public/manual/',import.meta.url).pathname;
const pool=await crearPoolConteos(process.env);await esquemaCentro(pool);
const browser=await chromium.launch({executablePath:'/opt/pw-browsers/chromium',headless:true,
 args:['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const f=await fixtureCentro(pool,{after:()=>{}});
const ctx=await browser.newContext({viewport:{width:1180,height:760}});
const p=await ctx.newPage();
await ctx.route('**/*',async route=>{const r=route.request(),u=new URL(r.url());if(u.origin!==ERP_ORIGIN)return route.abort();
 const h={...await r.allHeaders()};for(const k of ['host','connection','content-length','accept-encoding'])delete h[k];
 const res=await fetch(f.base+u.pathname+u.search,{method:r.method(),headers:h,body:['GET','HEAD'].includes(r.method())?undefined:r.postDataBuffer()});
 const hd=Object.fromEntries(res.headers);for(const k of ['connection','content-length','transfer-encoding','keep-alive'])delete hd[k];
 await route.fulfill({status:res.status,headers:hd,body:Buffer.from(await res.arrayBuffer())});});
const POS=['AV-A-01-1','AV-D-16-5','AV-I-20-3','AV-I-24-5','AV-I-27-2','JV2-03-01'];
const filas=POS.flatMap((posicion,i)=>[0,1].map(j=>({numero:i*2+j+1,clienteId:f.cli.id,sku:String(100100+i*3+j),
 depot:String(2+((i*5+j)%30)),posicion,serie:'',lote:'L-'+(i%3),descripcion:['DARK INOX','CAMPANA 60CM ACERO','HORNO ELECTRICO 45L','ANAFE VITROCERAMICO'][(i+j)%4],
 unidad:'UN',abc:'ABC'[(i+j)%3],despacho:'D-'+(1000+i),partida:'P-'+(2000+i),categoria:'CAT_'+(i%2),estadoMercancia:'DISPONIBLE'})));
const r=await crearDesdeCentro({pool,principal:{actorId:f.actor},solicitud:{...f.solicitud,codigo:'171226_MANUAL',filas}});
const id=r.inventarioId;
const foto=async(nombre,sel)=>{const loc=sel?p.locator(sel):null;
 if(loc){await loc.scrollIntoViewIfNeeded();await p.waitForTimeout(250);await loc.screenshot({path:DIR+nombre});}
 else await p.screenshot({path:DIR+nombre});
 console.log('  '+nombre);};
// 1. Acceso
await p.goto(ERP_ORIGIN+'/ims');
await p.locator('#acceso').waitFor({state:'visible'});
await foto('acceso.png','#form-login');
await p.locator('#correo').fill(f.correo);await p.locator('#contrasena').fill(ERP_PASSWORD);
await p.locator('#entrar').click();await p.locator('#operacion').waitFor({state:'visible'});
await p.goto(ERP_ORIGIN+'/ims?inventario='+id);
await p.locator('#operacion').waitFor({state:'visible'});
// 2. Pestanas de la terminal
await foto('pestanas.png','#ims-tabs');
// 3. Tabla operativa
await p.locator('#ims-tabs [data-vista=tabla]').click();
await p.waitForFunction(()=>document.querySelectorAll('#lineas tr[data-linea]').length>0);
await foto('tabla-operativa.png','#tabla-conteo');
// 4. Barra de escaneo
await foto('escaneo.png','#ims-scan-form');
// 5. Vista planilla con el filtro abierto
await p.locator('#vista-columnas').selectOption('PLANILLA');
await p.waitForFunction(()=>[...document.querySelectorAll('#lineas-encabezado th')].some(t=>t.dataset.titulo==='LOTE'));
await p.waitForTimeout(300);
await foto('tabla-planilla.png','#tabla-conteo');
await p.locator('#lineas-encabezado th[data-col=estado_mercancia] .tabla-filtro-boton').click();
await p.waitForTimeout(350);
await foto('filtro-columna.png','#lineas-encabezado th[data-col=estado_mercancia] .tabla-filtro-panel');
await p.keyboard.press('Escape');await p.locator('body').click({position:{x:4,y:4}});
// 6. Selector de existencias
await p.locator('#vista-columnas').selectOption('OPERATIVA');
await p.waitForTimeout(200);
await p.locator('#ims-scan-codigo').fill('100100');
await p.locator('#ims-scan-form button.primario').click();
await p.waitForTimeout(600);
if(await p.locator('#ims-scan-coincidencias .coincidencia').count())await foto('elegir-existencia.png','#ims-scan-coincidencias');
await p.locator('#ims-scan-coincidencias .texto-boton').click().catch(()=>{});
// 7. Anular: se cuenta una linea y se abre el dialogo
await p.evaluate(([id,posicion])=>document.dispatchEvent(new CustomEvent('ims:contar-posicion',{detail:{inventarioId:id,posicion}})),[id,'AV-D-16-5']);
await p.waitForFunction(()=>document.querySelector('#lineas')?.getAttribute('aria-busy')==='false');
await p.locator('#ims-scan-codigo').fill('100103');
await p.locator('#ims-scan-cantidad').fill('5');
await p.locator('#ims-scan-form button.primario').click();
await p.waitForFunction(()=>/Captura confirmada/.test(document.querySelector('#ims-resultado-captura')?.textContent||''),undefined,{timeout:20000}).catch(()=>{});
if(await p.locator('#lineas .anular-conteo').count()){
 await p.locator('#lineas .anular-conteo').first().click();
 await p.locator('dialog.anulacion-dialog').waitFor({state:'visible'});
 await foto('anular.png','dialog.anulacion-dialog');
 await p.locator('dialog.anulacion-dialog').getByRole('button',{name:'Cancelar',exact:true}).click();
}
// 8. Analisis
await p.locator('#ims-tabs [data-vista=analisis]').click();
await p.waitForTimeout(900);
await foto('analisis.png','#ims-panel-analisis, #ims-analisis-ciego, main');
// 9. Centro de Mando
await p.goto(ERP_ORIGIN+'/centro');
await p.locator('#contenido, #login').first().waitFor({state:'visible'});
await p.waitForTimeout(900);
await foto('centro.png');
await browser.close();await pool.end();process.exit(0);
