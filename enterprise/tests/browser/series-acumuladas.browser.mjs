import {chromium} from 'playwright-core';
import {test} from 'node:test';
import assert from 'node:assert/strict';
for(const [filtro,entrada] of [[true,'500'],[false,'500'],[true,'+66'],[false,'=124']])test('Series '+entrada+' con posición explícita: '+filtro,async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
try{
const p=await b.newPage({viewport:{width:360,height:640},isMobile:true,hasTouch:true});p.setDefaultTimeout(12000);
const errores=[],envios=[],fotos=[];let drive=0;p.on('pageerror',e=>errores.push(e.message));
const id='11111111-1111-4111-8111-111111111111',inv={id,codigo_operativo:'261215_DEMO',sede:'GYE',estado:'EN_PROCESO'},row={id,cliente_id:id,inventario_id:id,cliente:'CLIENTE DEMO',sku:'AB123',descripcion:'Producto de prueba',version:'0',puede_contar:true,posicion:'B2G6-G-56-2',lote:'BTC',conteo_1:null,conteo_2:null,conteo_final:null};
const perfil={rol:'OPERARIO',sedes:['GYE'],permisos:{contar:true},modulos:{}};
const api={'mapa-inventario':{posiciones:[{posicion:row.posicion,lineas:1,c1:0,c2:0,c3:0}]},ean:{coincidencias:[]},sesion:{usuario:{actorId:id,nombre:'Operario Demo',correo:'demo'},csrf:'abc',centroDisponible:true,operacionNativa:true,soloLectura:false},perfil:{perfil},inventario:{inventario:inv},inventarios:{datos:[inv],siguiente:null},lineas:{datos:[row],siguiente:null},resumen:{totales:{conteos:'0',lineas:'0',clientes:'0',sedes:'0'},clientes:[],consultado_en:new Date().toISOString()},avance:{conteoCiego:true},presencia:{usuarios:[]}};
await p.route('**/*',r=>{let path=new URL(r.request().url()).pathname,key=path.split('/').pop();if(path==='/api/conteos/grupo'){
 const body=r.request().postDataJSON();envios.push(body);row[['conteo_1','conteo_2','conteo_final'][body.etapa-1]]=body.cantidad;row.version=String(+row.version+1);
 return r.fulfill({json:{...body,ok:true,version:row.version}});
}
const params=new URL(r.request().url()).searchParams;
if(params.get('lectura')==='AB123'&&params.has('posicion')===filtro)return r.fulfill({json:{datos:[{...row,serie:'S1'}],siguiente:id,acumulado:{...row,...(entrada==='500'?{}:{previas:'58',pendientes:66}),aviso:'Sin separar por atributos: lote',etapa:1,firmaGrupo:'a'.repeat(64)}}});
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
 await el('#ims-posiciones button').first().click();
 assert.equal(await el('#ims-ubicacion-nombre').innerText(),row.posicion);
 await el('[data-borrador]').first().waitFor({state:'attached'});

 if(!filtro)await el('#limpiar-lineas').evaluate(b=>b.click());
 const dialogos=[];
 p.on('dialog',async d=>{dialogos.push(d.message());await d.accept(d.type()==='prompt'?entrada:undefined);});
 const enviado=p.waitForRequest('**/api/conteos/grupo');
 await codigo.fill('AB123');await codigo.press('Enter');
 const body=(await enviado).postDataJSON();
 assert.equal(body.sinSeries,true);assert.equal(Number(body.cantidad),entrada==='500'?500:124);
 if(entrada!=='500'){assert.equal(body.entradaParcial,entrada);assert.match(dialogos[1],/58 previas .*66 adicionales = 124/);}
 assert.equal(body.serieEscaneada,undefined);assert.match(dialogos[1],entrada==='500'?/500 unidades/:/124 unidades/);assert.match(dialogos[1],/Sin separar por atributos: lote/);
 assert.deepEqual(errores,[]);
}finally{await b.close();}
});
