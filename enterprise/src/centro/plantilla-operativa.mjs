import {proteccionesConteo,limitarCopia} from './proteccion-conteo.mjs';
import {editoresInventario} from './equipo-google.mjs';
import {comprobarCarpetaDrive} from './drive-carpetas.mjs';
import {CARPETAS_INVENTARIOS} from './origen-drive.mjs';
import {decimal,textoDecimal} from '../dominio/analisis-wms.mjs';
import {normalizar} from '../migracion/modelo.mjs';
import {randomUUID} from 'node:crypto';
import {exigir} from './dominio.mjs';
import {MAESTRO_UIO} from './google-hojas.mjs';
import {nombreCliente} from './clientes-identidad.mjs';
export const PLANTILLA_UIO='1Y2VZpr-fy6iuZyfX-96N1r9l3WdZOBfFnEV6Y2BHWog';
export const SCOPE_PLANTILLAS='https://www.googleapis.com/auth/drive';
const ID=/^[A-Za-z0-9_-]{20,120}$/;
const valor=v=>v&&typeof v==='object'&&v.numero!==undefined?{numberValue:Number(v.numero)}:{stringValue:String(v??'')};
// Solo destinos nuevos identificados por inventario. No reemplaza la plantilla ni sus scripts.
export async function copiarPlantillaOperativa(pool,config,id,n,hojas,json,token){
 exigir(config.plantillasInventario&&config.reportesSheets,'NO_CONFIGURADO','Autoriza Copiar plantilla operativa y escritura Sheets en Conexiones.');exigir(['UIO','GYE'].includes(n.sede),'NO_CONFIGURADO','Revisa la sede de la plantilla.');
 const clave='operativa:'+id,url=id=>'https://docs.google.com/spreadsheets/d/'+id+'/edit',headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const [[registro]]=await pool.execute("SELECT JSON_EXTRACT(resultado,'$.destinoDrive') destino FROM ims_cm_auditoria WHERE tipo='crear-inventario' AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.inventarioId'))=? LIMIT 1",[id]);
 const destino=typeof registro?.destino==='string'?JSON.parse(registro.destino):registro?.destino;
 let carpeta=CARPETAS_INVENTARIOS[n.sede];
 if(destino){exigir(destino.sede===n.sede&&destino.cuenta===config.cuenta,'GOOGLE_CARPETA_NO_AUTORIZADA','La sede o la cuenta del destino cambiaron. Revisa la conexión antes de copiar.');const verificada=await comprobarCarpetaDrive({carpeta:fid=>json('https://www.googleapis.com/drive/v3/files/'+fid+'?fields=id,name,mimeType,parents,trashed,capabilities(canAddChildren)&supportsAllDrives=true',{method:'GET',headers})},n.sede,destino.id);exigir(verificada.puedeCrear,'GOOGLE_CARPETA_NO_AUTORIZADA','La cuenta ya no puede crear archivos en la carpeta elegida.');carpeta=destino.id;}
 let [[reserva]]=await pool.execute('SELECT drive_id,estado FROM ims_cm_drive_objeto WHERE cuenta=? AND clave=?',[config.cuenta,clave]);
 if(!reserva){const marker='pendiente:'+randomUUID();await pool.execute('INSERT INTO ims_cm_drive_objeto(cuenta,clave,drive_id) VALUES (?,?,?)',[config.cuenta,clave,marker]);const copia=await json('https://www.googleapis.com/drive/v3/files/'+PLANTILLA_UIO+'/copy?fields=id&supportsAllDrives=true',{method:'POST',headers,body:JSON.stringify({name:n.codigo_operativo,parents:[carpeta],appProperties:{imsInventario:id,imsOrigen:'PLANTILLA_UIO'}})});exigir(ID.test(copia.id||''),'GOOGLE_CREACION_PENDIENTE','Google no confirmó la copia. Revisa Drive antes de volver a crear.');await pool.execute('UPDATE ims_cm_drive_objeto SET drive_id=? WHERE cuenta=? AND clave=? AND drive_id=?',[copia.id,config.cuenta,clave,marker]);reserva={drive_id:copia.id,estado:'PENDIENTE'};}
 exigir(ID.test(reserva.drive_id),'GOOGLE_CREACION_PENDIENTE','Hay una copia sin confirmación. Revisa Drive; no se crea otra para evitar duplicados.');
 const archivo=reserva.drive_id;
 const propia=await json('https://www.googleapis.com/drive/v3/files/'+archivo+'?fields=id,appProperties,ownedByMe,driveId,writersCanShare',{method:'GET',headers});exigir(propia.appProperties?.imsInventario===id,'SIN_PERMISO','La copia no está identificada como este inventario.');
 if(reserva.estado!=='SUBIDO'){
  await limitarCopia(json,headers,archivo,propia);
  const meta=await json('https://sheets.googleapis.com/v4/spreadsheets/'+archivo+'?fields=sheets(properties,protectedRanges)',{method:'GET',headers});const hs=meta.sheets?.filter(s=>s.properties.title==='PLANILLA DE CONTEO FISICO');exigir(hs?.length===1,'GOOGLE_FORMATO_INVALIDO','La plantilla no tiene una planilla de conteo única.');const h=hs[0].properties,filas=hojas[1].filas,len=filas.length;exigir(len>1&&len<=10001,'SOLICITUD_INVALIDA','La plantilla requiere stock activo, hasta 10.000 líneas.');
  const cabecera=await json('https://sheets.googleapis.com/v4/spreadsheets/'+archivo+'?'+new URLSearchParams({ranges:"'PLANILLA DE CONTEO FISICO'!A1:AD2",includeGridData:'true',fields:'sheets(data(rowData(values)))'}),{method:'GET',headers});const rs=cabecera.sheets?.[0]?.data?.[0]?.rowData||[];
  for(const [col,nombre]of [[2,'ID'],[4,'CLIENTE'],[6,'PRODUCTO'],[14,'POSICION'],[16,'DEPOT']])exigir(normalizar(rs[0]?.values?.[col]?.formattedValue||'')===nombre,'GOOGLE_CABECERA_DISTINTA','La plantilla cambió sus columnas. Se conserva la copia sin rellenar; revisa con el equipo.');
  exigir([17,18,19].every(col=>rs[1]?.values?.[col]?.userEnteredValue?.formulaValue),'GOOGLE_FORMULAS_PENDIENTES','La plantilla no tiene fórmulas base R/S/T en la fila 2. Revisa la plantilla antes de rellenar la copia.');
  const requests=[];if(h.gridProperties.rowCount<len)requests.push({appendDimension:{sheetId:h.sheetId,dimension:'ROWS',length:len-h.gridProperties.rowCount}});
  if(len>2)requests.push({copyPaste:{source:{sheetId:h.sheetId,startRowIndex:1,endRowIndex:2,startColumnIndex:0,endColumnIndex:30},destination:{sheetId:h.sheetId,startRowIndex:2,endRowIndex:len,startColumnIndex:0,endColumnIndex:30},pasteType:'PASTE_NORMAL'}});
  // R:U permanecen como fórmulas de la plantilla. Se escriben únicamente datos de entrada.
  for(let start=1;start<len;start+=250)for(const [a,b]of [[0,17],[21,30]])requests.push({updateCells:{range:{sheetId:h.sheetId,startRowIndex:start,endRowIndex:Math.min(len,start+250),startColumnIndex:a,endColumnIndex:b},rows:filas.slice(start,start+250).map(r=>({values:r.slice(a,b).map(v=>({userEnteredValue:valor(v)}))})),fields:'userEnteredValue'}});
  if(h.gridProperties.rowCount>len)requests.push({repeatCell:{range:{sheetId:h.sheetId,startRowIndex:len,endRowIndex:h.gridProperties.rowCount,startColumnIndex:0,endColumnIndex:30},cell:{},fields:'userEnteredValue'}});
  const cab=rs[0].values.map(v=>v.formattedValue);
  const equipo=await editoresInventario(pool,id);
  requests.push(...proteccionesConteo(h.sheetId,len,cab,equipo,hs[0].protectedRanges));
  await json('https://sheets.googleapis.com/v4/spreadsheets/'+archivo+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests})});
  await pool.execute("UPDATE ims_cm_drive_objeto SET estado='SUBIDO' WHERE cuenta=? AND clave=? AND drive_id=?",[config.cuenta,clave,archivo]);
 }
 const panel=await registrarPanelOperativo(json,headers,{id,archivo,n,hojas});
 await pool.execute('INSERT INTO ims_cm_origen_google(inventario_id,archivo,estado,fecha_fin,asunto,conflictos) VALUES (?,?,?,?,?,0) ON DUPLICATE KEY UPDATE archivo=VALUES(archivo)',[id,archivo,n.estado==='ENTREGADO'?'Entregado':'En Proceso',n.fecha_entrega||null,'']);
 return {inventarioId:id,url:url(archivo),plantilla:PLANTILLA_UIO,carpeta,registradoEnPanel:true,panel,scriptVinculado:'COPIA_DEL_ARCHIVO_COMPLETO',nota:'Los activadores instalables y autorizaciones individuales de Apps Script requieren revisión en la copia; Google no los activa al copiar.'};
}
// Escribe un chip nativo: no depende del separador de fórmulas de cada locale.
export function celdaEnlaceInventario(archivo){return {userEnteredValue:{stringValue:'@'},chipRuns:[{startIndex:0,chip:{richLinkProperties:{uri:'https://docs.google.com/spreadsheets/d/'+archivo+'/edit'}}}]};}
export function fechaPanel(v){
 if(!v)return {};const raw=v instanceof Date?v.toISOString():String(v),solo=/^\d{4}-\d{2}-\d{2}$/.test(raw);let local=raw;
 if(!solo){const d=new Date(raw);exigir(Number.isFinite(d.getTime()),'GOOGLE_FECHA_INVALIDA','Fecha de inventario inválida.');const partes=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));local=partes.year+'-'+partes.month+'-'+partes.day+'T'+partes.hour+':'+partes.minute+':'+partes.second;}
 exigir(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/.test(local),'GOOGLE_FECHA_INVALIDA','Fecha de inventario inválida.');return {userEnteredValue:{numberValue:Date.parse(local+(solo?'T00:00:00Z':'Z'))/86400000+25569},userEnteredFormat:{numberFormat:{type:solo?'DATE':'DATE_TIME',pattern:solo?'d/M/yyyy':'d/M/yyyy H:mm:ss'}}};
}
export async function metadatosPanel(pool,id,n){
 const [[r]]=await pool.execute(`SELECT UNIX_TIMESTAMP(n.creado_en)*1000 creadoMs,o.asunto,
 (SELECT UNIX_TIMESTAMP(e.creado_en)*1000 FROM ims_nat_evento e WHERE e.inventario_id=n.inventario_id AND e.tipo='estado' AND JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.estado'))='ENTREGADO' ORDER BY e.creado_en DESC LIMIT 1) entregaMs
 FROM ims_nat_inventario n LEFT JOIN ims_cm_orden o ON o.inventario_id=n.inventario_id WHERE n.inventario_id=? AND EXISTS(SELECT 1 FROM ims_cm_auditoria a WHERE a.tipo='crear-inventario' AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.inventarioId'))=n.inventario_id)`,[id]);
 if(!r?.creadoMs)return n;
 const inicio=new Date(Number(r.creadoMs)).toISOString(),fin=r.entregaMs?new Date(Number(r.entregaMs)).toISOString():null;
 const fechaEntrega=n.fecha_entrega instanceof Date?n.fecha_entrega.toISOString().slice(0,10):String(n.fecha_entrega||'').slice(0,10);
 const dia=fin?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(fin)):null;
 return {...n,panelPropio:true,inicioPanel:inicio,finPanel:n.estado==='ENTREGADO'?(dia===fechaEntrega?fin:fechaEntrega):null,asuntoPanel:r.asunto||''};
}
export async function registrarPanelOperativo(json,headers,{archivo,n,hojas}){
 const base='https://sheets.googleapis.com/v4/spreadsheets/'+MAESTRO_UIO;
 // Lee hasta el tamaño actual del panel, sin solicitar filas inexistentes.
 const meta=await json(base+'?fields=sheets(properties,tables)',{method:'GET',headers});
 const prop=meta.sheets?.find(h=>h.properties.title==='PANEL DE CONTROL');
 exigir(prop,'GOOGLE_PANEL_INVALIDO','No se reconoce el panel operativo.');
 const read=(rango)=>json(base+'?'+new URLSearchParams({ranges:rango||"'PANEL DE CONTROL'!A1:P"+Math.min(prop.properties.gridProperties?.rowCount||10000,10000),includeGridData:'true',fields:'sheets(properties,tables,data(startRow,rowData(values)))'}),{method:'GET',headers});
 const d=await read(),sheet=d.sheets?.[0],rows=sheet?.data?.[0]?.rowData||[],text=c=>String(c?.formattedValue??c?.userEnteredValue?.stringValue??'');
 exigir(sheet?.properties?.title==='PANEL DE CONTROL'&&text(rows[0]?.values?.[0]).toUpperCase()==='CLIENTE','GOOGLE_PANEL_INVALIDO','No se reconoce el panel operativo. La copia se conserva y el registro queda pendiente.');
 if(n.panelPropio)for(const [col,patron]of [[2,/^ID$/],[3,/FECHA.*INICIO/],[4,/FECHA.*FIN/],[6,/AVANCE|ESTADO/],[7,/ORDEN|ASUNTO/]])exigir(patron.test(normalizar(text(rows[0]?.values?.[col]))),'GOOGLE_CABECERA_DISTINTA','Cambió el orden de las columnas del panel; no se modificaron fechas ni asunto.');
 const matches=rows.map((r,i)=>({r,i})).filter(({r,i})=>i&&(r.values||[]).some(c=>text(c)===archivo||String(c.hyperlink||c.userEnteredValue?.formulaValue||'').includes('/d/'+archivo+'/')||(c.chipRuns||[]).some(x=>x.chip?.richLinkProperties?.uri?.includes('/d/'+archivo+'/'))));
 exigir(matches.length<=1,'GOOGLE_REFERENCIA_DISCORDANTE','El archivo aparece repetido en el panel.');
 const table=(sheet.tables||prop.tables||[]).find(t=>t.name==='INVENTARIOS');
 exigir(table&&table.range?.startRowIndex===0&&table.range?.startColumnIndex===0&&table.range?.endColumnIndex>=12,'GOOGLE_PANEL_INVALIDO','No se reconoce la tabla INVENTARIOS del panel. No se agregaron filas fuera de la tabla.');
 if(!matches.length)exigir(!rows.slice(1).some(r=>text(r.values?.[1])===n.codigo_operativo),'CODIGO_EXISTENTE','El código ya figura en el panel; revisa su vínculo.');
 const ri=matches[0]?.i??(rows.reduce((last,r,i)=>r.values?.some(c=>c.userEnteredValue||c.formattedValue)?i:last,0)+1),sid=sheet.properties.sheetId;
 exigir(ri<10000,'GOOGLE_PANEL_LLENO','El panel supera el rango operativo admitido.');
 if(n.estado==='CANCELADO'){
  exigir(matches.length===1&&ri<table.range.endRowIndex&&normalizar(text(rows[0]?.values?.[2]))==='ID'&&normalizar(text(rows[0]?.values?.[5]))==='SEDE'&&normalizar(text(rows[0]?.values?.[6]))==='AVANCE','GOOGLE_PANEL_INVALIDO','Revisa la fila y los encabezados antes de cancelar.');
  const validar=row=>{
   const v=row?.values;
   exigir(text(v?.[2])===archivo&&text(v?.[5]).trim()===n.sede&&!v?.[6]?.userEnteredValue?.formulaValue,'GOOGLE_REFERENCIA_DISCORDANTE','Revisa el archivo, la sede y el avance.');
   return text(v[6]).trim();
  };
  const rango="'PANEL DE CONTROL'!A"+(ri+1)+':P'+(ri+1);
  const leer=async()=>{const h=(await read(rango)).sheets?.[0],g=h?.data?.[0];
   exigir(h?.properties?.sheetId===sid&&g?.startRow===ri,'GOOGLE_PANEL_SIN_CONFIRMAR','La fila del panel cambió.');
   return validar(g.rowData?.[0]);
  };
  validar(matches[0].r);
  if(await leer()!=='Cancelado'){
   const updateCells={start:{sheetId:sid,rowIndex:ri,columnIndex:6},rows:[{values:[{userEnteredValue:{stringValue:'Cancelado'}}]}],fields:'userEnteredValue'};
   await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests:[{updateCells}]})});
   exigir(await leer()==='Cancelado','GOOGLE_PANEL_SIN_CONFIRMAR','No se confirmó Cancelado en Avance.');
  }
  return {fila:ri+1,estado:'Cancelado'};
 }
 // Primero amplía la tabla nativa: copiar formatos de filas con banding provoca un conflicto de Google.
 const preparar=[];if(ri>=(prop.properties.gridProperties?.rowCount??10000))preparar.push({appendDimension:{sheetId:sid,dimension:'ROWS',length:ri+1-prop.properties.gridProperties.rowCount}});
 if(table.range.endRowIndex<ri+1)preparar.push({updateTable:{table:{tableId:table.tableId,range:{...table.range,endRowIndex:ri+1}},fields:'range'}});
 if(preparar.length)await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests:preparar})});
 const requests=[];
 if(matches.length){const b=matches[0].r.values?.[1];if(b?.effectiveValue?.errorValue||b?.userEnteredValue?.formulaValue)requests.push({updateCells:{start:{sheetId:sid,rowIndex:ri,columnIndex:1},rows:[{values:[celdaEnlaceInventario(archivo)]}],fields:'userEnteredValue,chipRuns'}});}
 else {
  const fs=hojas[1].filas.slice(1),clientes=[...new Set(fs.map(r=>nombreCliente(r[4])))].join(' · '),estado=n.estado==='ENTREGADO'?'Entregado':n.borrador?'Recibido':'En Proceso',total=textoDecimal(fs.reduce((sum,r)=>sum+(decimal(r[16]?.numero??r[16])??0n),0n));
  const responsable=n.responsable||'',col=table.columnProperties?.find(c=>c.columnIndex===8),allowed=col?.dataValidationRule?.condition?.values?.map(v=>v.userEnteredValue)||[];
  const nombre=allowed.find(v=>normalizar(v)===normalizar(responsable))||allowed.find(v=>String(v).trim().toUpperCase().split(/\s+/).sort().join(' ' )===responsable.trim().toUpperCase().split(/\s+/).sort().join(' '))||responsable;
  const values=[clientes,'',archivo,'','',n.sede,estado,n.asuntoPanel||'',nombre].map(v=>({userEnteredValue:{stringValue:String(v)}}));
  values[1]=celdaEnlaceInventario(archivo);values[3]=fechaPanel(n.inicioPanel||n.fecha_inicio);values[4]=fechaPanel(n.finPanel||n.fecha_entrega);
  values.push(...[Number(total),new Set(fs.map(r=>r[6])).size,new Set(fs.map(r=>r[14])).size].map(v=>({userEnteredValue:{numberValue:v}})));
  requests.push({updateCells:{start:{sheetId:sid,rowIndex:ri,columnIndex:0},rows:[{values}],fields:'userEnteredValue,chipRuns,userEnteredFormat.numberFormat'}});
 }
 const incidencias=[];
 if(matches.length&&n.panelPropio){const vs=matches[0].r.values||[];for(const [col,v] of [[3,n.inicioPanel],[4,n.finPanel],[7,n.asuntoPanel]]){if(!v)continue;const actual=vs[col],vac = !actual?.userEnteredValue&&!text(actual);let reemplazar=vac;
  if(col!==7&&actual?.userEnteredValue?.numberValue!==undefined){const old=actual.userEnteredValue.numberValue,nuevo=fechaPanel(v).userEnteredValue.numberValue;reemplazar=Number.isInteger(old)&&Math.floor(old)===Math.floor(nuevo)&&nuevo!==old;}
  if(reemplazar)requests.push({updateCells:{start:{sheetId:sid,rowIndex:ri,columnIndex:col},rows:[{values:[col===7?{userEnteredValue:{stringValue:v}}:fechaPanel(v)]}],fields:'userEnteredValue,userEnteredFormat.numberFormat'}});
  else if(col!==7&&actual?.userEnteredValue?.stringValue&&!/^\d{1,4}[/-]\d{1,2}[/-]\d{1,4}/.test(actual.userEnteredValue.stringValue))incidencias.push({fila:ri+1,columna:col===3?'INICIO':'FIN',motivo:'FECHA_NO_RECONOCIDA_CONSERVADA'});
 }}
 if(matches.length&&n.panelPropio&&n.estado==='ENTREGADO'&&n.finPanel){const previo=text(matches[0].r.values?.[6]);if(['En Proceso','En proceso','En curso','Recibido','En Validación','En validación'].includes(previo))requests.push({updateCells:{start:{sheetId:sid,rowIndex:ri,columnIndex:6},rows:[{values:[{userEnteredValue:{stringValue:'Entregado'}}]}],fields:'userEnteredValue'}});}
 if(requests.length)await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests})});
 const check=await read("'PANEL DE CONTROL'!A"+(ri+1)+':P'+(ri+1)),verified=check.sheets?.[0],grid=verified?.data?.[0],row=grid?.rowData?.[grid.startRow===ri?0:ri];
 exigir(text(row?.values?.[2])===archivo&&!row?.values?.[1]?.effectiveValue?.errorValue,'GOOGLE_PANEL_SIN_CONFIRMAR','No se confirmó el vínculo en el panel; revisa antes de repetir.');return {fila:ri+1,incidencias};
}

// Actualiza solo indicadores del panel, sin sustituir estados, fórmulas ni notas de producción.
export async function actualizarMetricasPanel(pool,config,{fetchImpl=fetch}={}){
 exigir(config?.reportesSheets,'NO_CONFIGURADO','Autoriza escritura de Sheets para actualizar indicadores del panel.');
 async function json(url,o){const r=await fetchImpl(url,{...o,redirect:'error',signal:AbortSignal.timeout(45000)});exigir(r.ok,'GOOGLE_PANEL_SIN_CONFIRMAR','Google no confirmó la actualización del panel. Revisa permisos y vuelve a intentarlo.');return r.json();}
 const t=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clienteId,client_secret:config.clienteSecreto,refresh_token:config.refreshToken})});
 exigir(typeof t.access_token==='string','GOOGLE_PANEL_SIN_CONFIRMAR','Google no confirmó el acceso.');const base='https://sheets.googleapis.com/v4/spreadsheets/'+MAESTRO_UIO,headers={Authorization:'Bearer '+t.access_token,'Content-Type':'application/json'},q=new URLSearchParams({ranges:"'PANEL DE CONTROL'!A1:P10001",includeGridData:'true',fields:'sheets(properties,data(rowData(values)))'}),d=await json(base+'?'+q,{method:'GET',headers}),h=d.sheets?.[0],rows=h?.data?.[0]?.rowData||[];
 exigir(h?.properties?.title==='PANEL DE CONTROL','GOOGLE_PANEL_INVALIDO','No se identifica el panel madre.');
 const [invs]=await pool.execute("SELECT o.archivo,k.resultado FROM ims_cm_publicacion k JOIN ims_op_inventario i ON i.id=k.inventario_id JOIN ims_cm_origen_google o ON o.inventario_id=i.id WHERE i.sede IN ('UIO','GYE') AND i.estado='ENTREGADO'");
 const publicados=new Map();for(const i of invs){if(publicados.has(i.archivo))publicados.set(i.archivo,null);else publicados.set(i.archivo,typeof i.resultado==='string'?JSON.parse(i.resultado):i.resultado);}
 const requests=[];let conservadas=0;for(const [ri,row]of rows.entries()){if(!ri)continue;const vs=row.values||[],raw=String(vs[2]?.formattedValue??vs[2]?.userEnteredValue?.stringValue??''),link=String(vs[1]?.hyperlink??vs[1]?.userEnteredValue?.formulaValue??''),archivo=ID.test(raw)?raw:/\/d\/([A-Za-z0-9_-]{20,120})/.exec(link)?.[1],pub=publicados.get(archivo);if(!pub?.kpis)continue;
 for(const [offset,key]of ['efectividadUnidades','efectividadRef','efectividadPos'].entries()){const col=12+offset,v=pub.kpis[key];if(v==null||vs[col]?.userEnteredValue?.formulaValue){conservadas++;continue;}const value=Number(v)/100;if(!Number.isFinite(value))continue;requests.push({updateCells:{range:{sheetId:h.properties.sheetId,startRowIndex:ri,endRowIndex:ri+1,startColumnIndex:col,endColumnIndex:col+1},rows:[{values:[{userEnteredValue:{numberValue:value},userEnteredFormat:{numberFormat:{type:'PERCENT',pattern:'0.##%'}}}]}],fields:'userEnteredValue,userEnteredFormat.numberFormat'}});}}
 for(let start=0;start<requests.length;start+=200)await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests:requests.slice(start,start+200)})});
 return {celdasConfirmadas:requests.length,formulasConservadas:conservadas,estadosModificados:false,observacionesOriginalesConservadas:true};
}
