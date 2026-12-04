import {mismosClientes} from './clientes-identidad.mjs';
import {DESTINOS_REPORTES,destinoReporte} from './destinos-reportes.mjs';
import {interpretarReporteOriginal,combinarReporte,anioFila} from './combinar-reportes.mjs';
import {csv} from './reportes.mjs';
import {respuestaLecturaGoogle,ritmoCompartido} from './lectura-google.mjs';
import {createHash} from 'node:crypto';
import {MAESTRO_UIO} from './google-hojas.mjs';
import {exigir,normal,hash,diaEcuador} from './dominio.mjs';
import {errorRespuestaGoogle,errorRedGoogle} from './google-diagnostico.mjs';
import {obtenerConector} from './conectores.mjs';
import {datosReporteCliente} from './clientes-reportes.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
const TITULO='IMS_CONSOLIDADO',CLAVE='ITSANET_IMS_CLIENTE',ID=/^[A-Za-z0-9_-]{20,120}$/;
const sid=x=>parseInt(createHash('sha256').update(x).digest('hex').slice(0,7),16);
const texto=c=>String(c?.formattedValue??c?.effectiveValue?.stringValue??'').trim();
export function interpretarReportesGoogle(rows){const vistos=new Set();return rows.slice(1).filter(r=>texto(r[0])).map(r=>{const cliente=texto(r[0]),c=r[2],directos=[r[3],r[4]].map(texto).filter(x=>ID.test(x)),fuentes=[c?.hyperlink,c?.effectiveValue?.stringValue,c?.userEnteredValue?.formulaValue,...(c?.chipRuns||[]).map(x=>x.chip?.richLinkProperties?.uri)].filter(Boolean),ids=[...new Set([...directos,...fuentes.flatMap(s=>[...String(s).matchAll(/https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{20,120})/g)].map(m=>m[1]))])];exigir(ids.length===1&&ID.test(ids[0])&&ids[0]!==MAESTRO_UIO&&!vistos.has(normal(cliente)),'GOOGLE_REPORTE_NO_IDENTIFICADO','Un cliente del historial no tiene un enlace único y válido. Revisa HISTORIAL_REPORTES.');vistos.add(normal(cliente));return {cliente,archivo:ids[0]};});}
export async function clienteReportesGoogle(config,{fetchImpl=fetch,destinos=DESTINOS_REPORTES,soloLectura=false}={}){
 exigir(config.reportesSheets===true||(soloLectura&&config.hojasLectura===true),'NO_CONFIGURADO','Autoriza la actualización de reportes Sheets desde Conexiones.');async function json(url,opts={}){let r;try{if(opts.method==='GET'&&/^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\/[A-Za-z0-9_-]+\?/.test(url))r=await respuestaLecturaGoogle(url,opts,{fetchImpl,hasta:Date.now()+5*60*1000,...(fetchImpl!==fetch?{regular:async()=>{}}:{})});else {if(url.startsWith('https://sheets.googleapis.com/')&&fetchImpl===fetch)await ritmoCompartido();r=await fetchImpl(url,{...opts,redirect:'error',signal:AbortSignal.timeout(30000)});}}catch(e){throw errorRedGoogle(e,'SERVICIO');}let b;try{b=await r.json();}catch{exigir(false,'GOOGLE_REPORTE_NO_CONFIRMADO','Google no confirmó la respuesta del reporte.');}if(!r.ok)throw errorRespuestaGoogle(b,r.status,'SERVICIO');return b;}
 const t=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clienteId,client_secret:config.clienteSecreto,refresh_token:config.refreshToken})});exigir(typeof t.access_token==='string','GOOGLE_REPORTE_NO_CONFIRMADO','Google no confirmó la autorización del reporte.');const registros=new Map(destinos.map(r=>[r.archivo,r.cliente])),inicio=Date.now();
 async function api(id,path='',body,method='POST'){exigir(!body||(!soloLectura&&config.reportesSheets===true),'SIN_PERMISO','Esta conexión solo permite consultar reportes.');exigir((id===MAESTRO_UIO&&!body||registros.has(id))&&ID.test(id)&&Date.now()-inicio<20*60*1000,'SIN_PERMISO','Destino de reporte no autorizado.');return json('https://sheets.googleapis.com/v4/spreadsheets/'+id+path,{method:body?method:'GET',headers:{Authorization:'Bearer '+t.access_token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});}
 return {async historial(){
  const d=await api(MAESTRO_UIO,'?'+new URLSearchParams({ranges:"'HISTORIAL_REPORTES'!A1:E1001",includeGridData:'true',fields:'sheets(data(rowData(values)))'}));
  const rows=d.sheets?.[0]?.data?.[0]?.rowData?.map(r=>r.values||[]);exigir(Array.isArray(rows),'GOOGLE_REPORTE_NO_IDENTIFICADO','No se confirmó el historial de reportes.');
  const rs=[...destinos],incidencias=[];
  for(const row of rows.slice(1)){
   if(!texto(row[0])||destinos.some(r=>normal(r.cliente)===normal(texto(row[0]))))continue;
   try{const [r]=interpretarReportesGoogle([[],row]);exigir(!registros.has(r.archivo)&&!rs.some(x=>normal(x.cliente)===normal(r.cliente)),'GOOGLE_REPORTE_NO_IDENTIFICADO');registros.set(r.archivo,r.cliente);rs.push(r);}catch{incidencias.push({cliente:texto(row[0]),codigo:'GOOGLE_REPORTE_NO_IDENTIFICADO'});}
  }
  rs.incidencias=incidencias;return rs;
 },async original(registro){
  exigir(registros.get(registro.archivo)===registro.cliente,'SIN_PERMISO','Reporte no autorizado.');
  const meta=await api(registro.archivo,'?fields=sheets.properties'),hs=(meta.sheets||[]).filter(s=>normal(s.properties?.title)==='INVENTARIOS');
  exigir(hs.length===1,'GOOGLE_HOJA_NO_IDENTIFICADA','No se identificó la pestaña Inventarios del reporte original.');
  const h=hs[0].properties,fin=h.gridProperties?.rowCount;exigir(Number.isInteger(fin)&&fin>0&&fin<=200001,'GOOGLE_LIMITE_FILAS','El reporte original supera el límite de lectura.');
  const rows=[];
  for(let desde=1;desde<=fin;desde+=1000){
   const d=await api(registro.archivo,'?'+new URLSearchParams({ranges:"'"+h.title.replaceAll("'","''")+"'!A"+desde+':AD'+Math.min(fin,desde+999),includeGridData:'true',fields:'sheets(data(startRow,rowData(values(effectiveValue,formattedValue))))'}));
   const bloque=d.sheets?.[0]?.data?.[0];exigir(bloque&&(bloque.startRow||0)===desde-1,'GOOGLE_RESPUESTA_INCOMPLETA','No se confirmó un bloque del reporte original.');
   rows.push(...(bloque.rowData||[]).map(r=>r.values||[]));
  }
  return {filas:interpretarReporteOriginal(rows,registro.cliente),url:'https://docs.google.com/spreadsheets/d/'+registro.archivo+'/edit#gid='+h.sheetId,consultadoEn:new Date().toISOString()};
 },async publicar(registro,clienteId,tabla,trabajoId,{hoja=TITULO}={}){
  exigir([TITULO,'IMS_EN_PROCESO'].includes(hoja),'SOLICITUD_INVALIDA','Destino de consolidación no permitido.');const titulo=hoja;
  exigir(registros.get(registro.archivo)===registro.cliente&&tabla.length>=1&&tabla.length<=200001&&tabla.every(r=>r.length===30),'GOOGLE_REPORTE_NO_CONFIRMADO','El reporte no tiene filas completas de treinta columnas.');const id=registro.archivo,datos=tabla.map(r=>r.map(v=>String(v??''))),meta=await api(id,'?fields=sheets(properties,developerMetadata)'),sheets=meta.sheets||[],existentes=sheets.filter(s=>s.properties.title===titulo);exigir(existentes.length<=1,'GOOGLE_REPORTE_NO_CONFIRMADO','El archivo contiene destinos ambiguos.');const propia=(s,k)=>s?.developerMetadata?.some(m=>m.metadataKey===CLAVE&&m.metadataValue===k),target=existentes[0],targetId=target?.properties.sheetId??sid(clienteId+titulo),stageId=sid(clienteId+trabajoId+titulo),stageTitle='IMS_TMP_'+stageId,stage=sheets.find(s=>s.properties.sheetId===stageId);
  exigir((!target||propia(target,clienteId))&&(!stage||propia(stage,clienteId+':'+trabajoId))&&!sheets.some(s=>s.properties.sheetId===targetId&&s!==target)&&stageId!==targetId,'GOOGLE_REPORTE_NO_CONFIRMADO','El destino existente no está identificado como una hoja administrada por IMS. Se conserva sin cambios.');
  const total=sheets.reduce((n,s)=>n+(s.properties.gridProperties?.rowCount||0)*(s.properties.gridProperties?.columnCount||0),0),filaCount=datos.length;exigir(total+(!stage?filaCount*30:0)+(!target?filaCount*30:Math.max(0,filaCount-(target.properties.gridProperties?.rowCount||0))*30)<=10000000,'GOOGLE_REPORTE_NO_CONFIRMADO','El archivo supera el límite de celdas con la preparación del reporte. Conserva el reporte anterior y revisa el archivo con TI.');
  const creaciones=[];for(const [s,si,title,key]of [[target,targetId,titulo,clienteId],[stage,stageId,stageTitle,clienteId+':'+trabajoId]])if(!s)creaciones.push({addSheet:{properties:{sheetId:si,title,hidden:true,gridProperties:{rowCount:filaCount,columnCount:30}}}},{createDeveloperMetadata:{developerMetadata:{metadataKey:CLAVE,metadataValue:key,location:{sheetId:si},visibility:'DOCUMENT'}}});if(creaciones.length)await api(id,':batchUpdate',{requests:creaciones});
  let confirmado=false;try{
   for(let desde=0;desde<datos.length;desde+=500){const bloque=datos.slice(desde,desde+500),range="'"+stageTitle+"'!A"+(desde+1)+':AD'+(desde+bloque.length);await api(id,'/values/'+encodeURIComponent(range)+'?valueInputOption=RAW',{range,majorDimension:'ROWS',values:bloque},'PUT');const comprobacion=await api(id,'/values/'+encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE'),leidas=(comprobacion.values||[]).map(r=>Array.from({length:30},(_,i)=>String(r[i]??'')));exigir(hash(leidas)===hash(bloque),'GOOGLE_REPORTE_NO_CONFIRMADO','La verificación del reporte preparado no coincide. El consolidado anterior se conserva.');}
   await api(id,':batchUpdate',{requests:[{updateSheetProperties:{properties:{sheetId:targetId,gridProperties:{rowCount:Math.max(filaCount,target?.properties.gridProperties?.rowCount||0),columnCount:30}},fields:'gridProperties.rowCount,gridProperties.columnCount'}},{repeatCell:{range:{sheetId:targetId},cell:{},fields:'userEnteredValue'}},{copyPaste:{source:{sheetId:stageId,startRowIndex:0,endRowIndex:filaCount,startColumnIndex:0,endColumnIndex:30},destination:{sheetId:targetId,startRowIndex:0,endRowIndex:filaCount,startColumnIndex:0,endColumnIndex:30},pasteType:'PASTE_VALUES'}},{updateSheetProperties:{properties:{sheetId:targetId,hidden:false,gridProperties:{frozenRowCount:1}},fields:'hidden,gridProperties.frozenRowCount'}},{repeatCell:{range:{sheetId:targetId,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:0.1,green:0.22,blue:0.4},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:'userEnteredFormat'}},{setBasicFilter:{filter:{range:{sheetId:targetId,startRowIndex:0,endRowIndex:filaCount,startColumnIndex:0,endColumnIndex:30}}}},{deleteSheet:{sheetId:stageId}}]});confirmado=true;return {cliente:registro.cliente,hoja:titulo,filas:datos.length-1,url:'https://docs.google.com/spreadsheets/d/'+id+'/edit#gid='+targetId};
  }finally{if(!confirmado)try{await api(id,':batchUpdate',{requests:[{deleteSheet:{sheetId:stageId}}]});}catch{/* Solo la hoja temporal propia; un guardado remoto incierto se verifica en el siguiente intento. */}}
 }};
}
// Caché breve por conexión y archivo; nunca reutiliza permisos de otro solicitante.
const cacheOriginal=new Map();
async function originalConCache(config,registro,fetchImpl){
 const key=hash([config,registro]),prev=cacheOriginal.get(key);
 if(prev&&Date.now()-prev.tiempo<60000)return prev.valor;
 const api=await clienteReportesGoogle(config,{fetchImpl,soloLectura:true}),valor=await api.original(registro);
 if(valor.filas.length<=20000){while(cacheOriginal.size>=8||[...cacheOriginal.values()].reduce((n,x)=>n+x.valor.filas.length,0)+valor.filas.length>60000)cacheOriginal.delete(cacheOriginal.keys().next().value);cacheOriginal.set(key,{tiempo:Date.now(),valor});}
 return valor;
}
export async function consultarReporteCliente(pool,p,id,q,{clave,fetchImpl=fetch}={}){
 const local=await datosReporteCliente(pool,p,id,{...q,anio:'TODOS'}),registro=destinoReporte(local.cliente.nombre);
 // El reporte original pertenece a UIO. La autorización se comprueba antes de leer Google.
 const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));
 const permitido=pf.permisos.exportar&&pf.sedes.includes('UIO')&&(!q.sede||q.sede==='UIO');
 let original={filas:[]},aviso=null;
 if(registro&&permitido&&q.estado!=='EN_CURSO'){
  try{original=await originalConCache(await obtenerConector(pool,'GOOGLE_CALENDAR',clave),registro,fetchImpl);}
  catch(e){aviso='No se confirmó la lectura del reporte original. Se muestran únicamente los datos disponibles en IMS.';}
 }
 // No presentar enlaces compartidos a personas sin la sede autorizada.
 if(pf.rol!=='ADMIN'){const permitidos=new Set((local.estados||[]).map(i=>normal(i.codigo)));original={...original,filas:original.filas.filter(r=>permitidos.has(normal(r[2])))};}
 const fuente=registro&&permitido?{url:original.url||'https://docs.google.com/spreadsheets/d/'+registro.archivo+'/edit',consultadoEn:original.consultadoEn||null,confirmada:!!original.consultadoEn}:null;
 const anio=q.anio||diaEcuador().slice(0,4);
 exigir(anio==='TODOS'||/^20\d\d$/.test(String(anio)),'SOLICITUD_INVALIDA','Revisa el año.');
 const combinado=q.estado==='EN_CURSO'?{filas:local.filas.filter(r=>anio==='TODOS'||anioFila(r)===anio),aniosDisponibles:[...new Set(local.filas.map(anioFila))].sort().reverse()}:combinarReporte(original.filas,local.filas,local.estados||[],{anio});
 const codigos=[...new Set(combinado.filas.map(r=>r[2]))],inventarios=codigos.map(codigo=>local.inventarios.find(i=>i.codigo===codigo)||{codigo,estado:'ENTREGADO',origen:'GOOGLE',filas:combinado.filas.filter(r=>r[2]===codigo).length});
 const final=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(final.permisos.exportar&&pf.sedes.every(s=>final.sedes.includes(s)),'SIN_PERMISO','El acceso cambió durante la consulta.');
 const {estados,...visible}=local;return {...visible,...combinado,anio,inventarios,fuente,aviso,actualizadoEn:new Date().toISOString()};
}
export async function descargarReporteCliente(pool,p,id,q,opciones){const r=await consultarReporteCliente(pool,p,id,q,opciones);exigir(!r.aviso,'GOOGLE_REPORTE_NO_CONFIRMADO','No se confirmó el original Google. Reintenta la descarga cuando la fuente esté disponible.');return {nombre:'ITSANET_'+r.cliente.nombre.replace(/[^A-Za-z0-9_-]/g,'_')+'_'+r.anio+'_'+r.estado+'.csv',contenido:csv([r.cabecera,...r.filas])};}

export async function publicarReportesClientes(pool,p,clave,trabajoId,{fetchImpl=fetch}={}){
 const datos=await transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.permisos.exportar&&pf.sedes.includes('UIO'),'SIN_PERMISO','Los reportes pertenecen a UIO.');const [clientes]=await c.execute('SELECT id,nombre FROM ims_op_cliente');return clientes;});
 const config=await obtenerConector(pool,'GOOGLE_CALENDAR',clave),cliente=await clienteReportesGoogle(config,{fetchImpl}),rs=await cliente.historial(),salida=[],incidencias=[...rs.incidencias];
 for(const r of rs){try{
  const candidatos=datos.filter(c=>mismosClientes(c.nombre,r.cliente)).sort((a,b)=>Number(normal(b.nombre)===normal(r.cliente))-Number(normal(a.nombre)===normal(r.cliente))).slice(0,1);exigir(candidatos.length===1,'GOOGLE_REPORTE_NO_IDENTIFICADO','El cliente no tiene una correspondencia única en IMS.');
  const c=candidatos[0],original=await cliente.original(r),entregados=await datosReporteCliente(pool,p,c.id,{sede:'UIO',anio:'TODOS'}),proceso=await datosReporteCliente(pool,p,c.id,{sede:'UIO',anio:'TODOS',estado:'EN_CURSO'});
  const filas=combinarReporte(original.filas,entregados.filas,entregados.estados||[]).filas;
  const actual=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);exigir(hash(actual)===hash(config),'VERSION_DESACTUALIZADA','La conexión cambió; vuelve a solicitar la publicación.');
  // Una segunda lectura detecta cambios del consolidado de producción antes de publicar.
  exigir(hash(original.filas)===hash((await cliente.original(r)).filas),'GOOGLE_FUENTE_CAMBIO','El reporte original cambió durante la preparación. Se conserva el consolidado anterior.');
  salida.push({...await cliente.publicar(r,c.id,[entregados.cabecera,...filas],trabajoId),inventarios:entregados.inventarios});
  salida.push({...await cliente.publicar(r,c.id,[proceso.cabecera,...proceso.filas],trabajoId,{hoja:'IMS_EN_PROCESO'}),inventarios:proceso.inventarios});
 }catch(e){incidencias.push({cliente:r.cliente,codigo:typeof e.codigo==='string'&&/^[A-Z_]{1,60}$/.test(e.codigo)?e.codigo:'GOOGLE_REPORTE_NO_CONFIRMADO'});}}
 cacheOriginal.clear();
 return {reportes:salida,incidencias,hoja:'IMS_CONSOLIDADO',hojaEnProceso:'IMS_EN_PROCESO',programacion:'18:00 America/Guayaquil',hojasOriginalesConservadas:true};
}
