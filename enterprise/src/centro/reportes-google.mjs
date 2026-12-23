import {candidatosCliente} from './clientes-identidad.mjs';
import {guardarCorteReporte,leerCorteReporte,marcarPublicacionReporte} from './reportes-almacen.mjs';
import {INV} from '../migracion/modelo.mjs';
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
 exigir(config.reportesSheets===true||(soloLectura&&config.hojasLectura===true),'NO_CONFIGURADO','Autoriza la actualización de reportes Sheets desde Conexiones.');async function json(url,opts={}){let r;try{if(opts.method==='GET'&&/^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\/[A-Za-z0-9_-]+(?:\?|\/values\/)/.test(url))r=await respuestaLecturaGoogle(url,opts,{fetchImpl,hasta:Date.now()+5*60*1000,...(fetchImpl!==fetch?{regular:async()=>{}}:{})});else {if(url.startsWith('https://sheets.googleapis.com/')&&fetchImpl===fetch)await ritmoCompartido();r=await fetchImpl(url,{...opts,redirect:'error',signal:AbortSignal.timeout(30000)});}}catch(e){if(e.codigo)throw e;throw errorRedGoogle(e,'SERVICIO');}let b;try{b=await r.json();}catch{exigir(false,'GOOGLE_REPORTE_NO_CONFIRMADO','Google no confirmó la respuesta del reporte.');}if(!r.ok){if(r.status===429||r.status>=500){const e=errorRespuestaGoogle(b,r.status,'SERVICIO');e.diagnosticoGoogle={codigo:r.status===429?'GOOGLE_CUOTA_TEMPORAL':'GOOGLE_SERVICIO_TEMPORAL',http:r.status,mensaje:r.status===429?'Google limitó temporalmente las solicitudes.':'Google no confirmó el servicio.',accion:'El corte permanece en IMS. Reintenta la publicación cuando el servicio esté disponible.'};throw e;}throw errorRespuestaGoogle(b,r.status,'SERVICIO');}return b;}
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
 },async publicar(registro,clienteId,tabla,trabajoId,{hoja=TITULO,consolidadoEn=null,fuenteConsultadaEn=null}={}){
  exigir([TITULO,'IMS_EN_PROCESO'].includes(hoja),'SOLICITUD_INVALIDA','Destino de consolidación no permitido.');const titulo=hoja;
  exigir(registros.get(registro.archivo)===registro.cliente&&tabla.length>=1&&tabla.length<=200001&&tabla.every(r=>r.length===30),'GOOGLE_REPORTE_NO_CONFIRMADO','El reporte no tiene filas completas de treinta columnas.');const id=registro.archivo,datos=tabla.map(r=>r.map(v=>String(v??''))),meta=await api(id,'?fields=sheets(properties,developerMetadata)'),sheets=meta.sheets||[],existentes=sheets.filter(s=>s.properties.title===titulo);exigir(existentes.length<=1,'GOOGLE_REPORTE_NO_CONFIRMADO','El archivo contiene destinos ambiguos.');const propia=(s,k)=>s?.developerMetadata?.some(m=>m.metadataKey===CLAVE&&m.metadataValue===k),target=existentes[0],targetId=target?.properties.sheetId??sid(clienteId+titulo),stageId=sid(clienteId+trabajoId+titulo),stageTitle='IMS_TMP_'+stageId,stage=sheets.find(s=>s.properties.sheetId===stageId);
  exigir((!target||propia(target,clienteId))&&(!stage||propia(stage,clienteId+':'+trabajoId))&&!sheets.some(s=>s.properties.sheetId===targetId&&s!==target)&&stageId!==targetId,'GOOGLE_REPORTE_NO_CONFIRMADO','El destino existente no está identificado como una hoja administrada por IMS. Se conserva sin cambios.');
  const total=sheets.reduce((n,s)=>n+(s.properties.gridProperties?.rowCount||0)*(s.properties.gridProperties?.columnCount||0),0),filaCount=datos.length;exigir(total+(!stage?filaCount*30:0)+(!target?filaCount*30:Math.max(0,filaCount-(target.properties.gridProperties?.rowCount||0))*30)<=10000000,'GOOGLE_REPORTE_NO_CONFIRMADO','El archivo supera el límite de celdas con la preparación del reporte. Conserva el reporte anterior y revisa el archivo con TI.');
  const creaciones=[];for(const [s,si,title,key]of [[target,targetId,titulo,clienteId],[stage,stageId,stageTitle,clienteId+':'+trabajoId]])if(!s)creaciones.push({addSheet:{properties:{sheetId:si,title,hidden:true,gridProperties:{rowCount:filaCount,columnCount:30}}}},{createDeveloperMetadata:{developerMetadata:{metadataKey:CLAVE,metadataValue:key,location:{sheetId:si},visibility:'DOCUMENT'}}});if(creaciones.length)await api(id,':batchUpdate',{requests:creaciones});
  let confirmado=false;try{
   for(let desde=0;desde<datos.length;desde+=500){const bloque=datos.slice(desde,desde+500),range="'"+stageTitle+"'!A"+(desde+1)+':AD'+(desde+bloque.length);await api(id,'/values/'+encodeURIComponent(range)+'?valueInputOption=RAW',{range,majorDimension:'ROWS',values:bloque},'PUT');const comprobacion=await api(id,'/values/'+encodeURIComponent(range)+'?valueRenderOption=UNFORMATTED_VALUE'),leidas=(comprobacion.values||[]).map(r=>Array.from({length:30},(_,i)=>String(r[i]??'')));exigir(hash(leidas)===hash(bloque),'GOOGLE_REPORTE_NO_CONFIRMADO','La verificación del reporte preparado no coincide. El consolidado anterior se conserva.');}
   await api(id,':batchUpdate',{requests:[{updateSheetProperties:{properties:{sheetId:targetId,gridProperties:{rowCount:Math.max(2,filaCount,target?.properties.gridProperties?.rowCount||0),columnCount:30}},fields:'gridProperties.rowCount,gridProperties.columnCount'}},{repeatCell:{range:{sheetId:targetId},cell:{},fields:'userEnteredValue'}},{copyPaste:{source:{sheetId:stageId,startRowIndex:0,endRowIndex:filaCount,startColumnIndex:0,endColumnIndex:30},destination:{sheetId:targetId,startRowIndex:0,endRowIndex:filaCount,startColumnIndex:0,endColumnIndex:30},pasteType:'PASTE_VALUES'}},{updateSheetProperties:{properties:{sheetId:targetId,hidden:false,gridProperties:{frozenRowCount:1}},fields:'hidden,gridProperties.frozenRowCount'}},{repeatCell:{range:{sheetId:targetId,startRowIndex:0,endRowIndex:1},cell:{userEnteredFormat:{backgroundColor:{red:28/255,green:88/255,blue:215/255},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}}}},fields:'userEnteredFormat'}},{updateCells:{range:{sheetId:targetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1},rows:[{values:[{note:'ITSANET IMS · Corte en base: '+(consolidadoEn||'no informado')+' · Fuente Google consultada: '+(fuenteConsultadaEn||'no informado')+' · Publicación: '+new Date().toISOString()+' · Horas ISO UTC (Ecuador UTC−05:00)'}]}],fields:'note'}},{setBasicFilter:{filter:{range:{sheetId:targetId,startRowIndex:0,endRowIndex:Math.max(2,filaCount),startColumnIndex:0,endColumnIndex:30}}}},{deleteSheet:{sheetId:stageId}}]});confirmado=true;return {cliente:registro.cliente,hoja:titulo,consolidadoEn,filas:datos.length-1,url:'https://docs.google.com/spreadsheets/d/'+id+'/edit#gid='+targetId};
  }finally{if(!confirmado)try{await api(id,':batchUpdate',{requests:[{deleteSheet:{sheetId:stageId}}]});}catch{/* Solo la hoja temporal propia; un guardado remoto incierto se verifica en el siguiente intento. */}}
 }};
}
// Las consultas interactivas leen IMS. Google se consulta en el trabajo de fondo.
export async function consultarReporteCliente(pool,p,id,q={}){
 const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));
 exigir(pf.permisos.exportar&&(!q.sede||pf.sedes.includes(q.sede)),'SIN_PERMISO');
 const estado=q.estado||'ENTREGADO';exigir(['ENTREGADO','EN_CURSO'].includes(estado),'SOLICITUD_INVALIDA');
 let corte=pf.sedes.includes('UIO')&&(!q.sede||q.sede==='UIO')?await leerCorteReporte(pool,p,id,estado):null;
 let local;
 if(corte){
  local=await transaccionOperativa(pool,p,async c=>{
   const [[cliente]]=await c.execute('SELECT id,nombre FROM ims_op_cliente WHERE id=?',[id]);exigir(cliente,'SIN_PERMISO');
   const [permisos]=await c.execute("SELECT DISTINCT i.codigo_operativo codigo,i.estado FROM ims_op_inventario i JOIN ims_op_permiso pe ON pe.inventario_id=i.id WHERE pe.actor_id=? AND pe.cliente_id=? AND i.sede='UIO'",[p.actorId,id]);
   const permitidos=new Set(permisos.map(i=>normal(i.codigo)));
   return {cliente,filas:pf.rol==='ADMIN'?corte.filas:corte.filas.filter(r=>permitidos.has(normal(r[2]))),cabecera:INV,inventarios:[],estado};
  });
 }else local=await datosReporteCliente(pool,p,id,{...q,estado,anio:'TODOS'});
 const registro=destinoReporte(local.cliente.nombre),anio=q.anio||diaEcuador().slice(0,4);
 exigir(anio==='TODOS'||/^20\d\d$/.test(String(anio)),'SOLICITUD_INVALIDA','Revisa el año.');
 const aniosDisponibles=[...new Set(local.filas.map(anioFila).filter(Boolean))].sort().reverse();
 let filas=local.filas.filter(r=>anio==='TODOS'||anioFila(r)===String(anio));
 const filtros={codigo:String(q.codigo||'').trim(),posicion:String(q.posicion||'').trim(),resultado:String(q.resultado||'').trim(),mercancia:String(q.mercancia||'').trim()};
 exigir(Object.values(filtros).every(x=>x.length<=120),'SOLICITUD_INVALIDA');
 const totalSinFiltros=filas.length;
 filas=filas.filter(r=>(!filtros.codigo||normal(r[2]+' '+r[6]).includes(normal(filtros.codigo)))&&(!filtros.posicion||normal(r[14]).includes(normal(filtros.posicion)))&&(!filtros.resultado||normal(r[19])===normal(filtros.resultado))&&(!filtros.mercancia||normal(r[13]).includes(normal(filtros.mercancia))));
 const inventarios=[...new Set(filas.map(r=>r[2]))].map(codigo=>({codigo}));
 const fuente=registro&&pf.sedes.includes('UIO')?{url:'https://docs.google.com/spreadsheets/d/'+registro.archivo+'/edit',consultadoEn:corte?.fuenteConsultadaEn||null,confirmada:!!corte?.fuenteConsultadaEn}:null;
 const final=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(final.permisos.exportar&&pf.sedes.every(s=>final.sedes.includes(s)),'SIN_PERMISO');
 const {estados,...visible}=local;
 return {...visible,filas,inventarios,anio,aniosDisponibles,filtros,totalSinFiltros,fuente,
  consolidadoEn:corte?.consolidadoEn||null,publicacion:corte?.publicacion||null,firma:corte?.firma||null,
  fechasInicioPendientes:filas.filter(r=>!r[0]).length,clientesVacios:filas.filter(r=>!r[4]).length,
  aviso:corte?'': 'Todavía no hay un corte consolidado de este cliente en IMS. Se muestran los inventarios locales autorizados; solicita la consolidación para incorporar el histórico Google.',
  actualizadoEn:new Date().toISOString()};
}
export async function descargarReporteCliente(pool,p,id,q,opciones){const r=await consultarReporteCliente(pool,p,id,q,opciones);return {nombre:'ITSANET_'+r.cliente.nombre.replace(/[^A-Za-z0-9_-]/g,'_')+'_'+r.anio+'_'+r.estado+'.csv',contenido:csv([r.cabecera,...r.filas])};}

export function incidenciaReporte(e,cliente,etapa,hoja){
 const d=e.diagnosticoGoogle;
 return {cliente,etapa,hoja,codigo:d?.codigo||(/^[A-Z_]{1,60}$/.test(e.codigo||'')?e.codigo:'GOOGLE_REPORTE_NO_CONFIRMADO'),
  ...(d?.http?{http:d.http}:{}),...(Number.isInteger(e.filaReporte)?{fila:e.filaReporte}:{}),mensaje:d?.mensaje||({GOOGLE_CLIENTE_DISTINTO:'La fila contiene un cliente distinto; falta confirmar la equivalencia.',GOOGLE_FILA_INCOMPLETA:'La fila no tiene código de inventario o producto.',GOOGLE_FECHA_INVALIDA:'La fecha no tiene un año verificable.'}[e.codigo]||'No se confirmó esta etapa del reporte.'),accion:d?.accion||'Revisar la fuente y repetir la consolidación. El último corte confirmado se conserva.'};
}
export async function directorioReportes(pool,p){return transaccionOperativa(pool,p,async c=>{
 const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.sedes.includes('UIO'),'SIN_PERMISO');
 const [rs]=await c.execute('SELECT cl.id,cl.nombre,r.estado,r.firma,r.metadatos FROM ims_op_cliente cl LEFT JOIN ims_cm_reporte_cliente r ON r.cliente_id=cl.id');
 const [[j]]=await c.execute("SELECT resultado,actualizado_en FROM ims_cm_trabajo WHERE tipo='REPORTES_CLIENTES' AND estado='COMPLETO' ORDER BY actualizado_en DESC LIMIT 1");
 const parse=v=>typeof v==='string'?JSON.parse(v):v,incidencias=j?(parse(j.resultado).incidencias||[]):[];
 return {clientes:DESTINOS_REPORTES.map(d=>{const rows=rs.filter(r=>normal(r.nombre)===normal(d.cliente));return {...d,id:rows[0]?.id||null,url:'https://docs.google.com/spreadsheets/d/'+d.archivo+'/edit',cortes:rows.filter(r=>r.estado).map(r=>({estado:r.estado,firma:r.firma,...parse(r.metadatos)})),incidencias:incidencias.filter(i=>normal(i.cliente)===normal(d.cliente))};}),programacion:'18:00 America/Guayaquil'};
});}
export async function publicarReportesClientes(pool,p,clave,trabajoId,{fetchImpl=fetch,clientesSeleccionados}={}){
 const datos=await transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);exigir(pf.rol==='ADMIN'&&pf.permisos.exportar&&pf.sedes.includes('UIO'),'SIN_PERMISO');const [clientes]=await c.execute('SELECT id,nombre FROM ims_op_cliente');return clientes;});
 const config=await obtenerConector(pool,'GOOGLE_CALENDAR',clave),lector=await clienteReportesGoogle(config,{fetchImpl,soloLectura:!config.reportesSheets});
 const rs=await lector.historial(),salida=[],incidencias=[...rs.incidencias],consolidados=[];
 let destinos=rs;
 if(clientesSeleccionados!==undefined){
  exigir(Array.isArray(clientesSeleccionados)&&clientesSeleccionados.length>0&&clientesSeleccionados.length<=100,'SOLICITUD_INVALIDA');
  const elegidos=new Set(clientesSeleccionados);
  destinos=rs.filter(r=>{
   const encontrados=candidatosCliente(datos,r.cliente);
   return encontrados.length===1&&elegidos.has(encontrados[0].id);
  });
  exigir(destinos.length===elegidos.size&&new Set(destinos.map(r=>candidatosCliente(datos,r.cliente)[0].id)).size===elegidos.size,'GOOGLE_REPORTE_NO_IDENTIFICADO','Revisa los clientes elegidos y sus vínculos antes de publicar.');
 }
 for(const r of destinos){let c,etapa='LECTURA';try{
  const candidatos=candidatosCliente(datos,r.cliente);exigir(candidatos.length===1,'GOOGLE_REPORTE_NO_IDENTIFICADO');c=candidatos[0];
  // Renovar autorización por cliente evita que un lote largo agote la sesión del primero.
  const cliente=await clienteReportesGoogle(config,{fetchImpl,destinos:rs,soloLectura:!config.reportesSheets});
  const original=await cliente.original(r),entregados=await datosReporteCliente(pool,p,c.id,{sede:'UIO',anio:'TODOS'}),proceso=await datosReporteCliente(pool,p,c.id,{sede:'UIO',anio:'TODOS',estado:'EN_CURSO'});
  exigir(hash(original.filas)===hash((await cliente.original(r)).filas),'GOOGLE_FUENTE_CAMBIO');
  const filas=combinarReporte(original.filas,entregados.filas,entregados.estados||[]).filas;
  // Primero guardar AMBOS estados en IMS; las incidencias remotas no deshacen esos cortes.
  const preparados=[];etapa='BASE_DATOS';
  for(const [estado,hoja,tabla]of [['ENTREGADO',TITULO,[entregados.cabecera,...filas]],['EN_CURSO','IMS_EN_PROCESO',[proceso.cabecera,...proceso.filas]]]){
   const corte=await guardarCorteReporte(pool,p,c.id,estado,tabla.slice(1),{fuenteConsultadaEn:original.consultadoEn,archivo:r.archivo,trabajoId,fechasInicioPendientes:tabla.slice(1).filter(r=>!r[0]).length,clientesVacios:tabla.slice(1).filter(r=>!r[4]).length});
   preparados.push({estado,hoja,tabla,corte});consolidados.push({cliente:r.cliente,estado,filas:tabla.length-1,consolidadoEn:corte.consolidadoEn});
  }
  for(const {estado,hoja,tabla,corte}of preparados){try{
   exigir(config.reportesSheets===true,'ESCRITURA_NO_AUTORIZADA','La copia IMS está disponible. Autoriza Sheets para publicarla.');
   exigir(hash(await obtenerConector(pool,'GOOGLE_CALENDAR',clave))===hash(config),'VERSION_DESACTUALIZADA');
   const resultado=await cliente.publicar(r,c.id,tabla,trabajoId,{hoja,consolidadoEn:corte.consolidadoEn,fuenteConsultadaEn:original.consultadoEn});
   const m=await marcarPublicacionReporte(pool,p,c.id,estado,corte.firma,resultado);salida.push({...resultado,inventarios:estado==='ENTREGADO'?entregados.inventarios:proceso.inventarios,consolidadoEn:corte.consolidadoEn,confirmadoEn:m.publicacion.confirmadoEn});
  }catch(e){const i=incidenciaReporte(e,r.cliente,'PUBLICACION',hoja);incidencias.push(i);await marcarPublicacionReporte(pool,p,c.id,estado,corte.firma,i);}}
 }catch(e){incidencias.push(incidenciaReporte(e,r.cliente,etapa));}}
 return {reportes:salida,consolidados,incidencias,hoja:TITULO,hojaEnProceso:'IMS_EN_PROCESO',programacion:'18:00 America/Guayaquil',hojasOriginalesConservadas:true};
}
