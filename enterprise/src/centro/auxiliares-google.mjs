import {exigir} from './dominio.mjs';
import {ZONA,LOCALE} from '../dominio/zona.mjs';
const KEY='ims_aux_captura_v1';
const normal=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const texto=c=>String(c?.effectiveValue?.stringValue??c?.effectiveValue?.numberValue??c?.formattedValue??'');
const tiene=c=>!!c?.userEnteredValue||texto(c)!=='';
const serie=v=>String(v??'').trim().toUpperCase();
const celda=v=>({userEnteredValue:{stringValue:String(v??'')}});
const marca=(inv,t,id)=>inv+':'+t+':'+id;
const rango=(h,col,fila)=>({sheetId:h.sheetId,startRowIndex:fila,endRowIndex:fila+1,startColumnIndex:col,endColumnIndex:col+1});
const fecha=v=>{const d=v instanceof Date?v:new Date(String(v).replace(' ','T')+'Z');exigir(Number.isFinite(+d),'GOOGLE_FECHA_INVALIDA','La captura no tiene una fecha válida.');return new Intl.DateTimeFormat(LOCALE,{timeZone:ZONA,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);};
const claveAlterna=(row)=>JSON.stringify([1,3,4,5,6,7,11,12].map(i=>texto(row[i])).concat(Number(texto(row[8]))));
const filaAlterna=(h,codigo)=>{const r=[];for(const [i,v]of [[1,codigo],[3,h.sku],[4,h.descripcion],[5,h.serie],[6,h.lote],[7,h.posicion],[8,h.cantidad],[11,h.observacion],[12,h.justificacion]])r[i]={effectiveValue:{stringValue:String(v??'')}};return r;};
const cantidadSegura=v=>Number.isFinite(Number(v))&&Math.abs(Number(v))<=Number.MAX_SAFE_INTEGER&&String(v).replace('.','').replace(/^0+/,'').replace(/0+$/,'').length<=15;
// Publicación de capturas auditadas. No incorpora datos manuales como nuevas capturas IMS.
// La marca de fila y su contenido se escriben en el mismo batch atómico de Sheets.
export async function publicarAuxiliaresGoogle({base,json,headers,inventario,series,adicionales,autorizar=async()=>{},onProgress=async()=>{}}){
 const resultado={seriesConfirmadas:0,adicionalesConfirmados:0,pendientes:series.length+adicionales.length,incidencias:[]};
 if(!resultado.pendientes)return {...resultado,completo:true};
 exigir(series.length<=10000&&adicionales.length<=10000,'GOOGLE_LIMITE_AUXILIARES','Los auxiliares superan 10.000 capturas; requieren revisión.');
 const meta=await json(base+'?fields=sheets(properties,tables)',{headers});
 const leer=async(h,conMarcas=true)=>{
  exigir(h.gridProperties.rowCount<=100001,'GOOGLE_LIMITE_AUXILIARES','La hoja auxiliar supera 100.000 filas.');
  const d=await json(base+'?'+new URLSearchParams({ranges:"'"+h.title+"'!A1:"+(h.title==='PLANILLA ALTERNA'?'M':'F')+h.gridProperties.rowCount,includeGridData:'true',fields:'sheets(data(rowData(values(userEnteredValue,effectiveValue,formattedValue))))'}),{headers});
  const m=conMarcas?await json(base+'/developerMetadata:search',{method:'POST',headers,body:JSON.stringify({dataFilters:[{developerMetadataLookup:{metadataKey:KEY}}]})}):{};
  return {rows:(d.sheets?.[0]?.data?.[0]?.rowData||[]).map(r=>r.values||[]),marcas:(m.matchedDeveloperMetadata||[]).map(x=>x.developerMetadata).filter(x=>x.location?.dimensionRange?.sheetId===h.sheetId)};
 };
 for(const [tipo,items,nombres,contador]of [['serie',series,['PLANILLA DE SERIES FISICAS','PLANILLA SERIES'],'seriesConfirmadas'],['adicional',adicionales,['PLANILLA ALTERNA'],'adicionalesConfirmados']]){
  if(!items.length)continue;
  try{
   const hs=meta.sheets?.filter(s=>nombres.includes(s.properties.title))||[];
   exigir(hs.length===1,'GOOGLE_HOJA_AUXILIAR_AUSENTE','No se encontró una hoja auxiliar única: '+nombres[0]+'.');
   const h=hs[0].properties,tablas=hs[0].tables||[];let {rows,marcas}=await leer(h,false);
   const cab=rows[0]||[];
   exigir(tipo==='serie'?normal(texto(cab[1]))==='SERIEFISICA':[[0,'FECHA'],[1,'ID'],[3,'CODIGODELPRODUCTO'],[5,'SERIE'],[7,'POSICION'],[8,'CONTEONO1'],[12,'JUSTIFICACION']].every(([i,v])=>normal(texto(cab[i]))===v),'GOOGLE_CABECERA_DISTINTA','Las columnas de '+h.title+' no corresponden a la plantilla operativa.');
   // Segunda lectura antes de asignar filas libres, conservando entradas manuales.
   ({rows,marcas}=await leer(h));
   const requests=[],verificar=[],usadas=new Set(),repetidas=new Map(),porMarca=new Map(),porFila=new Set(),porContenido=new Map();let siguiente=1;
   const contenido=r=>tipo==='serie'?serie(texto(r?.[1])):claveAlterna(r||[]);
   for(const m of marcas){porMarca.set(m.metadataValue,[...(porMarca.get(m.metadataValue)||[]),m]);porFila.add(m.location.dimensionRange.startIndex);}
   for(let i=1;i<rows.length;i++){const k=contenido(rows[i]);porContenido.set(k,[...(porContenido.get(k)||[]),i]);}
   for(let i=1;i<rows.length;i++)if(tipo==='serie'?tiene(rows[i]?.[1]):rows[i]?.some(tiene))siguiente=i+1;
   if(tipo==='serie')for(const s of items)repetidas.set(serie(s.serie),(repetidas.get(serie(s.serie))||0)+1);
   for(const item of items){
    const key=marca(inventario.id,tipo,item.id),existentes=porMarca.get(key)||[],inc=motivo=>resultado.incidencias.push({hoja:h.title,capturaId:item.id,serie:item.serie||'',sku:item.sku||'',posicion:item.posicion||'',motivo});
    if(tipo==='serie'&&repetidas.get(serie(item.serie))!==1){inc('SERIE_AMBIGUA_ENTRE_CLIENTES');continue;}
    if(existentes.length>1){inc('MARCA_AUXILIAR_DUPLICADA');continue;}
    let fila=existentes[0]?.location.dimensionRange.startIndex;
    const esperado=tipo==='serie'?serie(item.serie):claveAlterna(filaAlterna(item,inventario.codigo_operativo)),coincide=r=>contenido(r)===esperado;
    if(fila!==undefined){
     if(fila<1||!coincide(rows[fila])){inc('CAPTURA_AUXILIAR_MODIFICADA_EN_GOOGLE');continue;}
     usadas.add(fila);resultado[contador]++;resultado.pendientes--;continue;
    }
    if(verificar.length>=200)continue;
    if(tipo==='adicional'&&!cantidadSegura(item.cantidad)){inc('GOOGLE_PRECISION_INVALIDA');continue;}
    const candidatas=porContenido.get(esperado)||[];
    if(tipo==='serie'&&candidatas.some(i=>porFila.has(i))){inc('SERIE_MARCADA_PARA_OTRA_CAPTURA');continue;}
    const iguales=candidatas.filter(i=>!usadas.has(i)&&!porFila.has(i));
    if(iguales.length>1){inc('CAPTURA_MANUAL_NO_UNIVOCA');continue;}
    fila=iguales[0];const nueva=fila===undefined;
    if(nueva){if(verificar.length>=200)continue;fila=siguiente++;}
    usadas.add(fila);
    if(nueva){
     const data=tipo==='serie'?[[1,celda(item.serie)]]:[[0,celda(fecha(item.creado_en))],[1,celda(inventario.codigo_operativo)],[2,{userEnteredValue:{numberValue:fila}}],[3,celda(item.sku)],[4,celda(item.descripcion)],[5,celda(item.serie)],[6,celda(item.lote)],[7,celda(item.posicion)],[8,{userEnteredValue:{numberValue:Number(item.cantidad)}}],[11,celda(item.observacion)],[12,celda(item.justificacion)]];
     for(const [col,value]of data)requests.push({updateCells:{range:rango(h,col,fila),rows:[{values:[value]}],fields:'userEnteredValue'}});
     // A y C:F pueden contener fórmulas matriciales: no se escriben ni se rellenan.
     // J/K de ALTERNA se conservan para los reconteos manuales y fórmulas existentes.
    }
    requests.push({createDeveloperMetadata:{developerMetadata:{metadataKey:KEY,metadataValue:key,visibility:'DOCUMENT',location:{dimensionRange:{sheetId:h.sheetId,dimension:'ROWS',startIndex:fila,endIndex:fila+1}}}}});
    verificar.push({item,fila,key,coincide});
   }
   const tablasAux=tablas.filter(t=>(t.range.startRowIndex||0)===0&&(t.range.startColumnIndex||0)===0&&t.range.endColumnIndex===(tipo==='serie'?6:13));
   exigir(!tablas.length||tablasAux.length===1,'GOOGLE_TABLA_AUXILIAR_DISTINTA','Revisa el rango de la tabla auxiliar antes de ampliarlo.');
   if(tablasAux.length&&usadas.size){const tabla=tablasAux[0],fin=Math.max(...usadas)+1;if(tabla.range.endRowIndex<fin)requests.unshift({updateTable:{table:{tableId:tabla.tableId,range:{...tabla.range,endRowIndex:fin}},fields:'range'}});}
   if(requests.length){
    if(siguiente>h.gridProperties.rowCount)requests.unshift({appendDimension:{sheetId:h.sheetId,dimension:'ROWS',length:siguiente-h.gridProperties.rowCount}});
    await autorizar();await onProgress({hoja:h.title,capturas:verificar.map(x=>x.item.id)});
    await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests})});
    h.gridProperties.rowCount=Math.max(h.gridProperties.rowCount,siguiente);
    const check=await leer(h);
    for(const v of verificar){const ms=check.marcas.filter(m=>m.metadataValue===v.key);if(ms.length===1&&v.coincide(check.rows[ms[0].location.dimensionRange.startIndex])){resultado[contador]++;resultado.pendientes--;}else resultado.incidencias.push({hoja:h.title,capturaId:v.item.id,motivo:'PUBLICACION_AUXILIAR_NO_CONFIRMADA'});}
   }
  }catch(e){resultado.incidencias.push({hoja:nombres[0],motivo:e.codigo||'GOOGLE_AUXILIAR_PENDIENTE'});}
 }
 resultado.completo=resultado.pendientes===0&&resultado.incidencias.length===0;
 resultado.totalIncidencias=resultado.incidencias.length;resultado.incidencias=resultado.incidencias.slice(0,200);
 return resultado;
}
