import test from 'node:test';
import assert from 'node:assert/strict';
import {INV} from '../src/migracion/modelo.mjs';
import {copiarPlantillaOperativa,PLANTILLA_UIO} from '../src/centro/plantilla-operativa.mjs';
import {nombreCliente,mismosClientes,candidatosCliente} from '../src/centro/clientes-identidad.mjs';
test('la equivalencia HYCITE prefiere el catálogo canónico sin ocultar identidades ambiguas',()=>{
 const clientes=[{id:'1',nombre:'HYCITE2'},{id:'2',nombre:'HYCITE'},{id:'3',nombre:'SG'},{id:'4',nombre:'SG'}];
 assert.deepEqual(candidatosCliente(clientes,'HYCITE2').map(c=>c.id),['2']);
 assert.equal(candidatosCliente(clientes,'SG').length,2);
 assert.equal(candidatosCliente([...clientes,{id:'5',nombre:'HYCITE'}],'HYCITE').length,2);
});
test('HYCITE2 es alias comercial explícito; otros clientes no se fusionan',()=>{assert.equal(nombreCliente('hycite2'),'HYCITE');assert.ok(mismosClientes('HYCITE','HYCITE2'));assert.ok(!mismosClientes('HYCITEMKT','HYCITE'));});
for(const sede of ['UIO','GYE'])test(sede+' copia archivo completo una sola vez, conserva R:U y registra el panel sin duplicarlo',async()=>{
 let reserva=null,panel=false;const panelProps={sheetId:9,title:'PANEL DE CONTROL',gridProperties:{rowCount:100}},table={tableId:'demo',name:'INVENTARIOS',range:{sheetId:9,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:16}};const calls=[],file='archivo_copia_operativa_sintetica_12345';
 const pool={async execute(sql,p){if(sql.includes('ims_auth_usuario')||sql.includes('ims_cm_politica_ui'))return [[]];if(sql.startsWith('SELECT'))return [[...(reserva?[reserva]:[])]];if(sql.startsWith('INSERT INTO ims_cm_drive_objeto'))reserva={drive_id:p[2],estado:'PENDIENTE'};if(sql.startsWith('UPDATE ims_cm_drive_objeto SET drive_id'))reserva.drive_id=p[0];if(sql.includes("estado='SUBIDO'"))reserva.estado='SUBIDO';return [{affectedRows:1}];}};
 const json=async(url,o)=>{const body=o.body?JSON.parse(o.body):null;calls.push({url,body});if(url.includes('/copy?')){assert.ok(url.includes(PLANTILLA_UIO));assert.deepEqual(body.parents,[sede==='GYE'?'1vClQh7AOD1oeVaThMH-4H6eTROVv3HJr':'12QkkKJ61AisU7vsNDqSuw03LGd4MSZFY']);assert.ok(url.includes('supportsAllDrives=true'));return {id:file};}if(url.includes('/permissions?'))return {permissions:[]};if(url.includes('drive/v3/files/'))return {ownedByMe:true,writersCanShare:false,appProperties:{imsInventario:'demo'}};if(url.includes('ranges=')&&url.includes('PLANILLA')){const c=INV.map(formattedValue=>({formattedValue})),f=Array.from({length:30},()=>({}));for(const [i,n]of [[2,'ID'],[4,'CLIENTE'],[6,'PRODUCTO'],[14,'POSICION'],[16,'DEPOT']])c[i]={formattedValue:n};for(const i of [17,18,19])f[i]={userEnteredValue:{formulaValue:'=1'}};return {sheets:[{data:[{rowData:[{values:c},{values:f}]}]}]};}if(url.endsWith('?fields=sheets(properties,tables)'))return {sheets:[{properties:panelProps,tables:[table]}]};if(url.includes('ranges='))return {sheets:[{properties:panelProps,tables:[table],data:[{rowData:[{values:[{formattedValue:'CLIENTE'}]},...(panel?[{values:[{},{},{formattedValue:file}]}]:[])]}]}]};if(url.includes(':batchUpdate')){for(const r of body.requests){if(r.updateTable)table.range=r.updateTable.table.range;if(r.updateCells?.start?.sheetId===9)panel=true;}return {};}return {sheets:[{properties:{sheetId:1,title:'PLANILLA DE CONTEO FISICO',gridProperties:{rowCount:20}}}]};};
 const row=Array(30).fill('');row[4]='HYCITE2';row[6]='000123';row[16]={numero:'165'};
 const args=[pool,{cuenta:'test@example.invalid',plantillasInventario:true,reportesSheets:true},'demo',{sede,codigo_operativo:'261204_HYCITE',estado:'EN_PROCESO'},[{}, {filas:[Array(30).fill('cab'),row,row]}],json,'token-sintetico'];
 const a=await copiarPlantillaOperativa(...args),b=await copiarPlantillaOperativa(...args);assert.ok(a.registradoEnPanel);
 const alta=calls.flatMap(c=>c.body?.requests||[]).find(r=>r.updateCells?.start?.sheetId===9);
 assert.equal(alta.updateCells.rows[0].values[5].userEnteredValue.stringValue,sede);assert.equal(a.url,b.url);assert.equal(calls.filter(c=>c.url.includes('/copy?')).length,1);assert.equal(calls.flatMap(c=>c.body?.requests||[]).filter(r=>r.updateCells?.start?.sheetId===9).length,1);
 for(const req of calls.flatMap(c=>c.body?.requests||[]).filter(r=>r.updateCells?.range)){assert.ok(req.updateCells.range.endColumnIndex<=17||req.updateCells.range.startColumnIndex>=21);}
});

test('indicadores del panel conservan fórmulas y no escriben estados ni cantidades',async()=>{
 const {actualizarMetricasPanel}=await import('../src/centro/plantilla-operativa.mjs'),calls=[],archivo='archivo_origen_sintetico_metricas_123456';
 const pool={async execute(){return [[{archivo,resultado:{kpis:{efectividadUnidades:'99.5',efectividadRef:'90',efectividadPos:'100'}}}]];}};
 const values=Array.from({length:16},()=>({}));values[2]={formattedValue:archivo};values[13]={userEnteredValue:{formulaValue:'=SUM(1,2)'}};
 const fetchImpl=async(url,o)=>{if(url.includes('oauth2'))return {ok:true,json:async()=>({access_token:'test'})};if(o.method==='GET')return {ok:true,json:async()=>({sheets:[{properties:{title:'PANEL DE CONTROL',sheetId:7},data:[{rowData:[{values:[]},{values}]}]}]})};calls.push(JSON.parse(o.body));return {ok:true,json:async()=>({})};};
 const r=await actualizarMetricasPanel(pool,{reportesSheets:true},{fetchImpl});assert.equal(r.celdasConfirmadas,2);assert.equal(r.formulasConservadas,1);assert.deepEqual(calls[0].requests.map(r=>r.updateCells.range.startColumnIndex),[12,14]);
});

test('la copia respeta el destino Drive auditado y lo vuelve a comprobar antes de escribir',async()=>{
 const id='demo',folder='carpeta_cliente_sintetica_12345',root='12QkkKJ61AisU7vsNDqSuw03LGd4MSZFY',destino={id:folder,sede:'UIO',cuenta:'test@example.invalid'},cfg={cuenta:destino.cuenta,plantillasInventario:true,reportesSheets:true},n={sede:'UIO',codigo_operativo:'DEMO'},calls=[];
 const pool={async execute(sql){return sql.includes('JSON_EXTRACT')?[[{destino}]]:[[]];}};
 const json=async(url,o)=>{calls.push({url,o});if(url.includes('/copy?')){assert.deepEqual(JSON.parse(o.body).parents,[folder]);throw Error('copia verificada');}const fid=url.split('/').at(-1).split('?')[0];return {id:fid,name:fid===folder?'SG':'UIO',mimeType:'application/vnd.google-apps.folder',parents:fid===folder?[root]:[],capabilities:{canAddChildren:true}};};
 await assert.rejects(copiarPlantillaOperativa(pool,cfg,id,n,[],json,'sintetico'),/copia verificada/);assert.equal(calls.filter(c=>c.url.includes('/copy?')).length,1);
 calls.length=0;await assert.rejects(copiarPlantillaOperativa(pool,{...cfg,cuenta:'otra@example.invalid'},id,n,[],json,'sintetico'),e=>e.codigo==='GOOGLE_CARPETA_NO_AUTORIZADA');assert.equal(calls.length,0);
});

test('repara el vínculo con chip y amplía la tabla existente sin reemplazar estado, responsable o cantidades',async()=>{
 const {registrarPanelOperativo}=await import('../src/centro/plantilla-operativa.mjs'),archivo='archivo_sintetico_reparacion_123456';const values=Array.from({length:16},()=>({}));values[0]={formattedValue:'HYCITE'};values[1]={userEnteredValue:{formulaValue:'=HYPERLINK("url","nombre")'},effectiveValue:{errorValue:{type:'ERROR'}}};values[2]={formattedValue:archivo};values[6]={formattedValue:'En Proceso'};values[8]={formattedValue:'Responsable existente'};const tabla={tableId:'t',name:'INVENTARIOS',range:{sheetId:0,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:16}},sheet={properties:{sheetId:0,title:'PANEL DE CONTROL',gridProperties:{rowCount:20}},tables:[tabla],data:[{rowData:[{values:[{formattedValue:'CLIENTE'}]},{values}]}]},requests=[];
 const json=async(url,o)=>{if(o.method==='GET')return {sheets:[sheet]};for(const r of JSON.parse(o.body).requests){requests.push(r);if(r.updateTable)tabla.range=r.updateTable.table.range;if(r.updateCells){assert.deepEqual(r.updateCells.start,{sheetId:0,rowIndex:1,columnIndex:1});values[1]=r.updateCells.rows[0].values[0];}}return {};};
 await registrarPanelOperativo(json,{}, {archivo,n:{codigo_operativo:'261208_HYCITE'},hojas:[]});assert.equal(tabla.range.endRowIndex,2);assert.equal(values[1].chipRuns[0].chip.richLinkProperties.uri,'https://docs.google.com/spreadsheets/d/'+archivo+'/edit');assert.equal(values[6].formattedValue,'En Proceso');assert.equal(values[8].formattedValue,'Responsable existente');await registrarPanelOperativo(json,{}, {archivo,n:{codigo_operativo:'261208_HYCITE'},hojas:[]});assert.equal(requests.length,2);
});

test('fecha del panel conserva hora Ecuador y distingue fecha sin hora conocida',async()=>{
 const {fechaPanel}=await import('../src/centro/plantilla-operativa.mjs');const r=fechaPanel('2026-12-11T02:30:20Z');assert.equal(r.userEnteredValue.numberValue,Date.parse('2026-12-10T21:30:20Z')/86400000+25569);assert.equal(r.userEnteredFormat.numberFormat.type,'DATE_TIME');assert.equal(fechaPanel('2026-12-10').userEnteredFormat.numberFormat.type,'DATE');assert.throws(()=>fechaPanel('ACTUADOR'));
});

test('panel propio completa hora y orden, registra entrega y conserva notas manuales',async()=>{
 const {registrarPanelOperativo,fechaPanel}=await import('../src/centro/plantilla-operativa.mjs'),archivo='archivo_prueba_horas_asunto_123456';const values=Array.from({length:16},()=>({}));values[2]={formattedValue:archivo};values[3]=fechaPanel('2026-12-10');values[6]={formattedValue:'En Proceso'};
 const table={tableId:'t',name:'INVENTARIOS',range:{sheetId:9,startRowIndex:0,endRowIndex:2,startColumnIndex:0,endColumnIndex:16}},sheet={properties:{sheetId:9,title:'PANEL DE CONTROL',gridProperties:{rowCount:100}},tables:[table],data:[{rowData:[{values:['CLIENTE','LINK','ID','FECHA / HORA INICIO','FECHA / HORA FIN','SEDE','AVANCE','ORDEN (E-MAIL)'].map(formattedValue=>({formattedValue}))},{values}]}]},calls=[];
 const json=async(url,o)=>{calls.push(url);if(o.method==='POST'){for(const r of JSON.parse(o.body).requests){const v=r.updateCells;if(v)for(const [i,x]of v.rows[0].values.entries())values[v.start.columnIndex+i]=x;}return {};}return {sheets:[sheet]};};
 const n={panelPropio:true,estado:'ENTREGADO',inicioPanel:'2026-12-10T15:12:00Z',finPanel:'2026-12-10T22:15:00Z',asuntoPanel:'Orden original cliente'};await registrarPanelOperativo(json,{}, {archivo,n,hojas:[]});assert.equal(values[3].userEnteredValue.numberValue,fechaPanel(n.inicioPanel).userEnteredValue.numberValue);assert.equal(values[4].userEnteredValue.numberValue,fechaPanel(n.finPanel).userEnteredValue.numberValue);assert.equal(values[7].userEnteredValue.stringValue,'Orden original cliente');assert.equal(values[6].userEnteredValue.stringValue,'Entregado');assert.ok(decodeURIComponent(calls.at(-1)).includes('A2:P2'));
 values[4]={userEnteredValue:{stringValue:'ACTUADOR'}};values[7]={userEnteredValue:{stringValue:'Asunto manual'}};const r=await registrarPanelOperativo(json,{}, {archivo,n,hojas:[]});assert.equal(values[4].userEnteredValue.stringValue,'ACTUADOR');assert.equal(values[7].userEnteredValue.stringValue,'Asunto manual');assert.equal(r.incidencias[0].motivo,'FECHA_NO_RECONOCIDA_CONSERVADA');
});
