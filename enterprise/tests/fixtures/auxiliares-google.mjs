export const celdaAux=v=>({userEnteredValue:{stringValue:String(v??'')},effectiveValue:{stringValue:String(v??'')}});
export function googleAuxiliares(){
 const series={properties:{sheetId:2,title:'PLANILLA DE SERIES FISICAS',gridProperties:{rowCount:10,columnCount:6}},rows:[['NO.','SERIE FISICA','VALIDADOR','PRODUCTO','POSICIÓN DEPOT','USUARIO / PICK'].map(celdaAux),[{userEnteredValue:{formulaValue:'=ROW()-1'}},{},{userEnteredValue:{formulaValue:'=ARRAYFORMULA(IF(B2:B="","","VALIDADA"))'}}]]};
 const alterna={properties:{sheetId:3,title:'PLANILLA ALTERNA',gridProperties:{rowCount:10,columnCount:13}},rows:[['FECHA','ID','#','CÓDIGO DEL PRODUCTO','DESCRIPCIÓN DEL PRODUCTO','SERIE','LOTE','POSICION','CONTEO No. 1','CONTEO No. 2','CONTEO FINAL','OBSERVACION','JUSTIFICACIÓN'].map(celdaAux)]};
 const hojas=[series,alterna],marcas=[],lotes=[];let perder=false;
 const json=async(url,o={})=>{
  const u=new URL(url),body=o.body instanceof URLSearchParams?null:o.body?JSON.parse(o.body):null;
  if(u.hostname==='oauth2.googleapis.com')return {access_token:'sintetico'};
  if(u.pathname.endsWith('/developerMetadata:search'))return {matchedDeveloperMetadata:structuredClone(marcas).map(developerMetadata=>({developerMetadata}))};
  if(u.searchParams.has('ranges')){const titulo=/^'([^']+)'!/.exec(u.searchParams.get('ranges'))[1];const h=hojas.find(h=>h.properties.title===titulo);return {sheets:[{data:[{rowData:structuredClone(h.rows).map(values=>({values}))}]}]};}
  if(u.pathname.endsWith(':batchUpdate')){
   lotes.push(structuredClone(body.requests));
   for(const r of body.requests){
    if(r.updateTable){const t=hojas.flatMap(h=>h.tables||[]).find(t=>t.tableId===r.updateTable.table.tableId);t.range=structuredClone(r.updateTable.table.range);}
    else if(r.appendDimension){const q=r.appendDimension;hojas.find(h=>h.properties.sheetId===q.sheetId).properties.gridProperties.rowCount+=q.length;}
    else if(r.createDeveloperMetadata)marcas.push(structuredClone(r.createDeveloperMetadata.developerMetadata));
    else if(r.updateCells){const q=r.updateCells,range=q.range||{...q.start,startRowIndex:q.start.rowIndex,startColumnIndex:q.start.columnIndex},h=hojas.find(h=>h.properties.sheetId===range.sheetId);for(let i=0;i<q.rows.length;i++){const row=range.startRowIndex+i;h.rows[row]||=[];for(let j=0;j<q.rows[i].values.length;j++){const v=q.rows[i].values[j];h.rows[row][range.startColumnIndex+j]={...structuredClone(v),...(v.userEnteredValue&&!v.userEnteredValue.formulaValue?{effectiveValue:structuredClone(v.userEnteredValue)}:{})};}}}
    else throw Error('Petición no prevista '+Object.keys(r)[0]);
   }
   if(perder){perder=false;throw Error('respuesta perdida después de escribir');}return {};
  }
  return {sheets:hojas.map(h=>({properties:structuredClone(h.properties),tables:structuredClone(h.tables||[])}))};
 };
 return {series,alterna,hojas,marcas,lotes,json,perderRespuesta(){perder=true;},fetchImpl:async(url,o)=>Response.json(await json(url,o))};
}
