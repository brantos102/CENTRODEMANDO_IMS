import {test} from 'node:test';
import assert from 'node:assert/strict';
import {formatearCantidad,formatearCompacto} from '../public/cantidades.mjs';
import {interpretarReportesGoogle,clienteReportesGoogle} from '../src/centro/reportes-google.mjs';
import {parametrosGoogle} from '../src/centro/google-oauth.mjs';
import {SCOPE_REPORTES} from '../src/centro/google-hojas.mjs';
test('K y M redondean solo indicadores; cantidades de captura y archivos mantienen nueve decimales',()=>{
 assert.equal(formatearCompacto('3790000.000000000'),'3,79 M');assert.equal(formatearCompacto(16123),'16,12 K');assert.equal(formatearCompacto('999999.999999999'),'1 M');assert.equal(formatearCompacto('0.000000001'),'0,000000001');assert.equal(formatearCompacto('-1250'),'-1,25 K');assert.equal(formatearCantidad('3790000.000000001'),'3.790.000,000000001');assert.throws(()=>formatearCompacto(1.5));
});
test('escritura Sheets se solicita solo al activar reportes; lectura de inventarios no la presupone',()=>{
 assert.ok(!parametrosGoogle({permitirHojas:true},'https://ims.invalid','estado','verificador').get('scope').split(' ').includes(SCOPE_REPORTES));assert.ok(parametrosGoogle({permitirHojas:true,reportesSheets:true},'https://ims.invalid','estado','verificador').get('scope').split(' ').includes(SCOPE_REPORTES));
});
const archivo='REPORTE_SINTETICO_1234567890123456';
function googleFake({incorrecto=false,colision=false}={}){const llamadas=[],sheets=[{properties:{sheetId:1,title:'Inventarios',gridProperties:{rowCount:100,columnCount:30}}}],valores=new Map();if(colision)sheets.push({properties:{sheetId:2,title:'IMS_CONSOLIDADO',gridProperties:{rowCount:100,columnCount:30}}});return {llamadas,sheets,fetchImpl:async(url,o={})=>{const u=new URL(url),body=o.body instanceof URLSearchParams?null:o.body?JSON.parse(o.body):null;llamadas.push({path:u.pathname,body,method:o.method});let d={};if(u.hostname==='oauth2.googleapis.com')d={access_token:'TOKEN_NO_MOSTRAR'};else if(u.searchParams.get('includeGridData'))d={sheets:[{data:[{rowData:[{values:[{formattedValue:'Cliente'}]},{values:[{formattedValue:'BELIA'},{},{hyperlink:'https://docs.google.com/spreadsheets/d/'+archivo+'/edit'}]}]}]}]};else if(body?.requests){for(const r of body.requests){if(r.addSheet)sheets.push({properties:r.addSheet.properties,developerMetadata:[]});if(r.createDeveloperMetadata){const m=r.createDeveloperMetadata.developerMetadata;sheets.find(s=>s.properties.sheetId===m.location.sheetId).developerMetadata.push(m);}}}else if(u.pathname.includes('/values/')){const range=decodeURIComponent(u.pathname.split('/values/')[1]);if(body)valores.set(range,body.values);else d={values:incorrecto?[['DATOS_DISTINTOS']]:valores.get(range)};}else d={sheets};return new Response(JSON.stringify(d));}};}
const config={reportesSheets:true,clienteId:'id',clienteSecreto:'SECRETO_NO_MOSTRAR',refreshToken:'REFRESH_NO_MOSTRAR'},tabla=[Array(30).fill('ENCABEZADO'),['000001','9007199254740993.000000001','=NO_EJECUTAR',...Array(27).fill('')]];
test('reportes conservan el archivo del cliente y publican solo en una hoja propia tras verificar datos RAW',async()=>{
 const f=googleFake(),c=await clienteReportesGoogle(config,{fetchImpl:f.fetchImpl,destinos:[]}),[r]=await c.historial(),out=await c.publicar(r,'cliente-sintetico',tabla,'trabajo-sintetico');assert.match(out.url,new RegExp('/'+archivo+'/edit#gid='));const guardado=f.llamadas.find(x=>x.body?.values);assert.deepEqual(guardado.body.values,tabla);const commit=f.llamadas.find(x=>x.body?.requests?.some(r=>r.copyPaste));assert.ok(commit);assert.ok(commit.body.requests.every(r=>r.repeatCell?.range.sheetId!==1&&r.deleteSheet?.sheetId!==1&&r.copyPaste?.destination.sheetId!==1));assert.ok(!f.llamadas.some(x=>x.body&&x.path.includes('/'+archivo)===false&&x.path.includes('/spreadsheets/')));
});
test('verificación fallida conserva el consolidado y solo retira la hoja temporal propia',async()=>{
 const f=googleFake({incorrecto:true}),c=await clienteReportesGoogle(config,{fetchImpl:f.fetchImpl,destinos:[]}),[r]=await c.historial();await assert.rejects(c.publicar(r,'cliente',tabla,'trabajo'),e=>e.codigo==='GOOGLE_REPORTE_NO_CONFIRMADO');assert.ok(!f.llamadas.some(x=>x.body?.requests?.some(r=>r.copyPaste||r.repeatCell)));assert.ok(f.llamadas.some(x=>x.body?.requests?.some(r=>r.deleteSheet)));
});
test('publicación diaria conserva dos pestañas distintas y vacía un reporte en proceso cuando ya no hay abiertos',async()=>{
 const f=googleFake(),c=await clienteReportesGoogle(config,{fetchImpl:f.fetchImpl,destinos:[]}),[r]=await c.historial();
 const entregado=await c.publicar(r,'cliente',tabla,'trabajo');
 const proceso=await c.publicar(r,'cliente',[tabla[0]],'trabajo',{hoja:'IMS_EN_PROCESO'});
 assert.notEqual(entregado.url,proceso.url);assert.equal(proceso.filas,0);
 assert.ok(f.sheets.some(s=>s.properties.title==='Inventarios'));
 assert.ok(f.sheets.some(s=>s.properties.title==='IMS_EN_PROCESO'));
 const lectora=await clienteReportesGoogle({...config,reportesSheets:false,hojasLectura:true},{fetchImpl:f.fetchImpl,soloLectura:true,destinos:[]});
 const [destino]=await lectora.historial();await assert.rejects(lectora.publicar(destino,'cliente',tabla,'otro'),e=>e.codigo==='SIN_PERMISO');
});
test('un destino manual con el nombre de la hoja IMS no se sobrescribe; tampoco se aceptan enlaces externos',async()=>{
 const f=googleFake({colision:true}),c=await clienteReportesGoogle(config,{fetchImpl:f.fetchImpl,destinos:[]}),[r]=await c.historial();await assert.rejects(c.publicar(r,'cliente',tabla,'trabajo'));assert.ok(!f.llamadas.some(x=>x.body?.requests));assert.throws(()=>interpretarReportesGoogle([[],[{formattedValue:'BELIA'},{},{hyperlink:'https://externo.invalid/robar'}]]));await assert.rejects(clienteReportesGoogle({reportesSheets:false}));
});
test('Calendar conserva fechas y recordatorios sin duplicar eventos ni enviar invitaciones de terceros',async()=>{
 const {sincronizarEventoGoogle}=await import('../src/centro/conectores.mjs'),llamadas=[],fetchImpl=async(url,o={})=>{llamadas.push({url,method:o.method,body:o.body instanceof URLSearchParams?null:o.body?JSON.parse(o.body):null});return new Response(JSON.stringify(url.includes('/token')?{access_token:'TOKEN_SINTETICO'}:o.method==='POST'?{id:'ims123'}:{}),{status:url.includes('/events/ims')&&!o.method?404:200});};await sincronizarEventoGoogle({clienteId:'id',clienteSecreto:'SECRETO_SINTETICO',refreshToken:'REFRESH_SINTETICO',calendario:'primary'},{id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',cliente:'BELIA',titulo:'Conteo',fecha_inicio:'2026-11-19',duracion:2,estado:'Pendiente',responsable_nombre:'Líder'},fetchImpl);const envio=llamadas.find(x=>x.url.includes('sendUpdates=none'));assert.equal(envio.body.start.date,'2026-11-19');assert.equal(envio.body.end.date,'2026-11-21');assert.equal(envio.body.reminders.overrides[0].minutes,1440);assert.equal(envio.body.attendees,undefined);assert.ok(!JSON.stringify(envio.body).includes('SECRETO_SINTETICO'));
});

test('hoja vacía publica cabecera con rango filtrable y nota de trazabilidad, conserva hoja original',async()=>{
 const f=googleFake(),c=await clienteReportesGoogle(config,{fetchImpl:f.fetchImpl,destinos:[]}),[r]=await c.historial();
 const corte='2026-12-04T10:00:00Z';await c.publicar(r,'cliente',[Array(30).fill('CABECERA')],'trabajo',{hoja:'IMS_EN_PROCESO',consolidadoEn:corte});
 const commit=f.llamadas.find(x=>x.body?.requests?.some(r=>r.copyPaste)).body.requests;
 assert.equal(commit.find(r=>r.setBasicFilter).setBasicFilter.filter.range.endRowIndex,2);
 assert.ok(commit.some(r=>r.updateCells?.rows[0].values[0].note.includes(corte)));
});
