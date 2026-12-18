import {MAESTRO_UIO} from './google-hojas.mjs';
import {exigir,normal} from './dominio.mjs';
export const CLAVE_EVENTO_GOOGLE='ims_evento_agenda_v1';
const valor=c=>c?.effectiveValue?.stringValue??c?.effectiveValue?.numberValue??c?.formattedValue??'';
const dia=v=>v instanceof Date?v.toISOString().slice(0,10):String(v||'').slice(0,10);
function fecha(c){const v=valor(c);if(typeof v==='number')return new Date(Date.UTC(1899,11,30)+Math.floor(v)*86400000).toISOString().slice(0,10);const m=String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:dia(v);}
const texto=v=>({userEnteredValue:{stringValue:String(v??'')}}),numero=v=>({userEnteredValue:{numberValue:Number(v)}}),fechaCelda=v=>v?{userEnteredValue:{numberValue:(Date.parse(dia(v)+'T00:00Z')-Date.UTC(1899,11,30))/86400000},userEnteredFormat:{numberFormat:{type:'DATE',pattern:'dd/mm/yyyy'}}}:{};
/** Solo usa metadatos o una identidad única cliente/título/fecha. Nunca la fila guardada por sí sola. */
export function prepararCronogramaGoogle(e,hoja,metadatos=[]){
 const sheetId=hoja.properties.sheetId,rows=[...(hoja.data?.[0]?.rowData||[])],cab=rows[7]?.values||[];
 exigir(/CLIENTE/.test(normal(valor(cab[4])))&&/FECHA|INICIO/.test(normal(valor(cab[11])))&&/ESTADO/.test(normal(valor(cab[12]))),'GOOGLE_CABECERA_DISTINTA','El cronograma cambió de estructura; no se escribió.');
 const matches=metadatos.filter(m=>m.metadataKey===CLAVE_EVENTO_GOOGLE&&m.metadataValue===e.id+'|'+e.sede),marcas=matches.filter(m=>m.location?.dimensionRange?.sheetId===sheetId);
 exigir(matches.length===marcas.length&&marcas.length<=1,'GOOGLE_EVENTO_AMBIGUO','La referencia del evento en Sheets requiere revisión.');
 let fila=marcas[0]?.location.dimensionRange.startIndex,nueva=false;
 if(fila===undefined){const ids=e.origen==='NATIVO'?[]:rows.flatMap((r,i)=>i>=8&&normal(valor(r.values?.[4]))===normal(e.cliente)&&normal(valor(r.values?.[3])||valor(r.values?.[4]))===normal(e.titulo)&&fecha(r.values?.[11])===dia(e.fecha_inicio)?[i]:[]);
  exigir(ids.length<=1,'GOOGLE_EVENTO_AMBIGUO','Hay varias filas para el evento; no se escribió.');fila=ids[0];
  if(fila===undefined){exigir(e.origen==='NATIVO','GOOGLE_EVENTO_NO_ENCONTRADO','No se encontró la fila original del evento en el cronograma.');while(rows.length>8&&!(rows.at(-1)?.values||[]).some(c=>Object.keys(c.effectiveValue||{}).length))rows.pop();fila=Math.max(8,rows.length);nueva=true;}
 }
 exigir(Number.isInteger(fila)&&fila>=8&&fila<10000,'GOOGLE_EVENTO_AMBIGUO','La fila del evento no es válida.');
 if(e.eliminado)return {requests:[],omitido:true,motivo:'EVENTO_ELIMINADO_CONSERVADO_EN_SHEETS'};
 exigir(!metadatos.some(m=>m.metadataKey===CLAVE_EVENTO_GOOGLE&&m.location?.dimensionRange?.sheetId===sheetId&&m.location.dimensionRange.startIndex===fila&&m.metadataValue!==e.id+'|'+e.sede),'GOOGLE_EVENTO_AMBIGUO','Esta fila pertenece a otro evento.');
 const requests=[],cantidad=hoja.properties.gridProperties.rowCount;
 if(fila>=cantidad)requests.push({appendDimension:{sheetId,dimension:'ROWS',length:fila-cantidad+1}});
 const tablas=(hoja.tables||[]).filter(t=>(t.range.startRowIndex??0)===7&&(t.range.startColumnIndex??0)<=3&&t.range.endColumnIndex>=16);exigir(tablas.length<=1,'GOOGLE_EVENTO_AMBIGUO','Hay varias tablas de cronograma.');if(nueva&&tablas[0]&&fila>=tablas[0].range.endRowIndex)requests.push({updateTable:{table:{tableId:tablas[0].tableId,range:{...tablas[0].range,endRowIndex:fila+1}},fields:'range'}});
 const poner=(col,values,fields='userEnteredValue')=>{exigir(!values.some((_,i)=>rows[fila]?.values?.[col+i]?.userEnteredValue?.formulaValue),'CRONOGRAMA_FORMULA_PROTEGIDA','La celda del cronograma contiene una fórmula; no se reemplazó.');requests.push({updateCells:{start:{sheetId,rowIndex:fila,columnIndex:col},rows:[{values}],fields}});};
 // Los eventos importados conservan descripción, fórmulas y programación de la fuente.
 if(nueva||e.origen==='NATIVO'){
  poner(3,[texto(e.titulo),texto(e.cliente),texto(e.categoria),texto(new Intl.DateTimeFormat('es',{month:'long',timeZone:'UTC'}).format(new Date(dia(e.fecha_inicio)+'T12:00Z')).toUpperCase()),texto(e.frecuencia),texto(e.responsable_nombre),texto(e.prioridad),texto(e.sede==='GYE'?'Sede: GYE · '+(e.observacion||''):e.observacion)]);
  poner(11,[fechaCelda(e.fecha_inicio)],'userEnteredValue,userEnteredFormat.numberFormat');poner(14,[numero(e.duracion)]);
 }
 poner(12,[texto(e.estado==='En curso'?'En Proceso':e.estado)]);poner(13,[fechaCelda(e.fecha_fin)],'userEnteredValue,userEnteredFormat.numberFormat');if(!rows[fila]?.values?.[15]?.userEnteredValue?.formulaValue)poner(15,[numero(Number(e.avance||0)/100)],'userEnteredValue');
 if(!marcas.length)requests.push({createDeveloperMetadata:{developerMetadata:{metadataKey:CLAVE_EVENTO_GOOGLE,metadataValue:e.id+'|'+e.sede,visibility:'DOCUMENT',location:{dimensionRange:{sheetId,dimension:'ROWS',startIndex:fila,endIndex:fila+1}}}}});
 return {requests,fila:fila+1,nueva};
}
export async function sincronizarCronogramaGoogle(config,e,{fetchImpl=fetch}={}){
 if(!config.hojasLectura||!config.reportesSheets)return {omitido:true,motivo:'ESCRITURA_SHEETS_NO_AUTORIZADA'};
 const anio=dia(e.fecha_inicio).slice(0,4);exigir(/^20\d\d$/.test(anio),'SOLICITUD_INVALIDA','Fecha de evento inválida.');
 async function json(url,options={}){const r=await fetchImpl(url,{...options,signal:AbortSignal.timeout(20000),redirect:'error'});exigir(r.ok,'CRONOGRAMA_GOOGLE_PENDIENTE','No se confirmó el cronograma en Google. Revisa el trabajo antes de reintentar.');return r.json();}
 const t=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clienteId,client_secret:config.clienteSecreto,refresh_token:config.refreshToken})});exigir(t.access_token,'NO_CONFIGURADO','Acceso a Google sin confirmar.');const headers={Authorization:'Bearer '+t.access_token,'Content-Type':'application/json'},base='https://sheets.googleapis.com/v4/spreadsheets/'+MAESTRO_UIO,titulo='CRONOGRAMA - '+anio;
 const cargar=async()=>{const d=await json(base+'?'+new URLSearchParams({ranges:"'"+titulo+"'!A1:T10001",includeGridData:'true',fields:'sheets(properties,tables(tableId,range),data(rowData(values(effectiveValue,formattedValue,userEnteredValue))))'}),{headers});const m=await json(base+'/developerMetadata:search',{method:'POST',headers,body:JSON.stringify({dataFilters:[{developerMetadataLookup:{metadataKey:CLAVE_EVENTO_GOOGLE}}]})});return {...d,developerMetadata:(m.matchedDeveloperMetadata||[]).map(x=>x.developerMetadata)};};
 const antes=await cargar(),hs=antes.sheets?.filter(s=>s.properties.title===titulo);exigir(hs?.length===1,'GOOGLE_HOJA_NO_IDENTIFICADA','No se encontró el cronograma del año.');
 const plan=prepararCronogramaGoogle(e,hs[0],antes.developerMetadata||[]);if(!plan.requests.length)return plan;
 const actual=await cargar();exigir(JSON.stringify(actual)===JSON.stringify(antes),'GOOGLE_FUENTE_CAMBIO','El cronograma cambió durante la preparación; se conserva para revisión.');
 await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests:plan.requests})});
 const verificado=await cargar(),h=verificado.sheets?.find(s=>s.properties.title===titulo),r=h?.data?.[0]?.rowData?.[plan.fila-1]?.values;
 exigir(normal(valor(r?.[12]))===normal(e.estado==='En curso'?'En Proceso':e.estado)&&fecha(r?.[13])===dia(e.fecha_fin),'CRONOGRAMA_GOOGLE_PENDIENTE','Google no confirmó el estado y la fecha publicados.');
 return {sincronizado:true,hoja:titulo,fila:plan.fila,nueva:plan.nueva};
}
