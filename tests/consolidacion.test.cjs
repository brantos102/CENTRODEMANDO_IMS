const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Sheet,book,context}=require('./helpers/gas.cjs');
const head=['FECHA INICIO','FECHA FINAL','ID','N de línea','CLIENTE','ABC','PRODUCTO','LOTE','POSICIÓN','CANTIDAD'];
function line(id,n,client='SG',pos='BM-G-14-1',qty=15){return ['27/2/2026','2/3/2026',id,n,client,'B','5539541827','2026-03',pos,qty]}
function businessRows(sheet){
 const col=sheet.rows[0]?.indexOf('ORIGEN_DRIVE')??-1;
 return sheet.rows.map(row=>col<0?row:row.filter((_,i)=>i!==col));
}
function append(sheet,rows){if(rows.length)sheet.getRange(sheet.getLastRow()+1,1,rows.length,rows[0].length).setValues(rows)}
function replay(c,s,rows){const plan=c._consolPrepararReemplazo(s,rows,head);c._consolPurgarFilasDelLote(s,plan);append(s,rows)}
test('repetir los cuatro inventarios de la captura conserva líneas y cantidades',()=>{
 const {c}=context();const rows=['260227_SG','260508_SG','260529_SG','260605_SG'].flatMap(id=>[line(id,6),line(id,7,'SG','BM-G-24-2',43)]);
 const s=new Sheet('INVENTARIOS',[head,...rows,...rows]);
 replay(c,s,rows);replay(c,s,rows);
 assert.deepEqual(s.rows,[head,...rows]);assert.equal(s.rows.slice(1).reduce((a,r)=>a+r[9],0),232);
});
test('SKU repetido en otra línea, ubicación, inventario o cliente se conserva',()=>{
 const {c}=context();const existing=[line('260227_SG',1,'OTRO'),line('260508_SG',1)];
 const rows=[line('260227_SG',6),line('260227_SG',7),line('260227_SG',8,'SG','OTRA')];
 const s=new Sheet('INVENTARIOS',[head,...existing]);replay(c,s,rows);
 assert.deepEqual(s.rows,[head,...existing,...rows]);
});
test('se preservan sedes distintas con el mismo código y cliente',()=>{
 const {c}=context();const headers=[...head,'BASE'];const old=[...line('260227_SG',6),'GYE'];const row=[...line('260227_SG',6),'UIO'];
 const s=new Sheet('INVENTARIOS',[headers,old,row]);c._consolPurgarFilasDelLote(s,c._consolPrepararReemplazo(s,[row],headers));append(s,[row]);assert.deepEqual(s.rows,[headers,old,row]);
});
test('filas REGISTRO sin ID: reintento exacto, multiplicidad y filas ajenas preservadas',()=>{
 const {c}=context();const row=line('',1);const other=line('',2);const s=new Sheet('REGISTRO',[head,row,row,other]);
 replay(c,s,[row,row]);replay(c,s,[row,row]);assert.deepEqual(s.rows,[head,other,row,row]);
});
test('ID Drive duplicado en el panel se procesa una vez',()=>{
 const {c}=context();const entries=[{id:'drive-A',cliente:'SG'},{id:' drive-A ',cliente:'SG'},{id:'drive-B',cliente:'OTRO'},{id:''}];
 assert.deepEqual(Array.from(c._consolEntradasUnicas(entries),e=>e.id),['drive-A','drive-B']);
});
test('cabecera ID ausente o desalineada bloquea antes de borrar',()=>{
 const {c}=context();const s=new Sheet('INVENTARIOS',[['PRODUCTO'],['5539541827']]);
 assert.throws(()=>c._consolPrepararReemplazo(s,[line('260227_SG',1)],head),/columna ID/);assert.equal(s.rows.length,2);
 const reordered=[...head];[reordered[2],reordered[3]]=[reordered[3],reordered[2]];
 assert.throws(()=>c._consolPrepararReemplazo(new Sheet('INVENTARIOS',[reordered]),[line('260227_SG',1)],head),/incompatibles/);
});
test('fallo de purga se propaga y no permite append silencioso',()=>{
 const {c}=context();const rows=[line('260227_SG',1)];const s=new Sheet('INVENTARIOS',[head,...rows]);s.failDelete=true;
 assert.throws(()=>replay(c,s,rows),/delete failure/);assert.deepEqual(s.rows,[head,...rows]);
});
function workflow(){
 const ctx=context();const {c}=ctx;
 const ids=['drive-file-A-long-identity','drive-file-B-long-identity'];
 const rows=[line('260227_SG',6),line('260508_SG',114)];
 const sheets={'PANEL DE CONTROL':new Sheet('PANEL DE CONTROL',[['CLIENTE','LINK','ID','INICIO','FIN','BASE','AVANCE'],...ids.map(id=>['SG','',id,'','','UIO','Entregado']),['SG','',ids[0],'','','UIO','Entregado']]),INVENTARIOS:new Sheet('INVENTARIOS',[head]),REGISTRO:new Sheet('REGISTRO',[head])};
 const master=book(sheets);const children={};
 ids.forEach((id,i)=>{const inv=new Sheet('PLANILLA DE CONTEO FISICO',[head,rows[i]]);const reg=new Sheet('REGISTRO',[head,rows[i]]);children[id]=book({'PLANILLA DE CONTEO FISICO':inv,REGISTRO:reg});if(i===0)inv.onRead=()=>ctx.setTime(302000)});
 c._getSS=()=>master;c.extractIdFromUrl=v=>v;c.safeOpenSpreadsheet=id=>({ss:children[id]});
 c._normalizarFechasMatriz=rows=>rows;c._stringificarFechasFinales=rows=>rows;
 c.invalidarCacheSeries=()=>{};c.generarLogConsolidacion=()=>{};c._equipoHashActivo=()=>'';
 return {...ctx,sheets,rows,ids};
}
test('consolidado general conserva cero de un entregado sin confundirlo con conteo ausente',()=>{
 const {c,setTime,sheets}=workflow(),abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{const result=abrir(id);result.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows[1][9]=0;return result};
 c._consolidarNucleo({contexto:'web'});setTime(303000);
 const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.filasIncluidas,2);assert.equal(result.sumaCantidad,0);
 assert.deepEqual(businessRows(sheets.INVENTARIOS).slice(1).map(r=>r[9]),[0,0]);
});
test('reporte por cliente conserva cero y vacío de entregados, excluye cantidad inválida y en proceso',()=>{
 const {c}=context(),panel=new Sheet('PANEL DE CONTROL',[
  ['CLIENTE','LINK','ID','INICIO','FIN','BASE','AVANCE'],
  ['SG','','entregado','','','UIO','Entregado'],['SG','','abierto','','','UIO','En Proceso']]);
 const range=panel.getRange.bind(panel);panel.getRange=(...args)=>typeof args[0]==='string'?range(2,1,2,7):range(...args);
 c._getSS=()=>book({'PANEL DE CONTROL':panel});c.extractIdFromUrl=v=>v;
 const source=new Sheet('PLANILLA DE CONTEO FISICO',[head,line('conteo',1,'SG','A',0),line('conteo',2,'SG','B',''),line('conteo',3,'SG','C','no-numérico')]);
 const opened=[];c.safeOpenSpreadsheet=id=>{opened.push(id);return {ss:book({'PLANILLA DE CONTEO FISICO':source})}};
 c._normalizarFechasMatriz=rows=>rows;c._stringificarFechasFinales=rows=>rows;
 const result=c.obtenerDatosConsolidadosCliente('SG');
 assert.deepEqual(opened,['entregado']);assert.deepEqual(Array.from(result.datos,r=>r[9]),[0,'']);
 assert.equal(result.incidencias.some(i=>i.motivo==='CANTIDAD_CERO'),false);
 assert.equal(result.incidencias.filter(i=>i.motivo==='CANTIDAD_INVALIDA').length,1);
});
test('núcleo real: corte en lotes, fallo entre INV/REG y reanudaciones sin duplicados ni totales inflados',()=>{
 const {c,props,setTime,sheets,rows}=workflow();
 let result=c._consolidarNucleo({contexto:'web'});assert.equal(result.enCurso,true);assert.equal(props.CONSOL_NEXT_IDX,'1');assert.equal(props.CONSOL_TOTAL,'2');
 assert.deepEqual(businessRows(sheets.INVENTARIOS),[head,rows[0]]);
 setTime(303000);sheets.REGISTRO.failWrite=true;
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/write failure/);
 assert.equal(props.CONSOL_NEXT_IDX,'1');assert.equal(JSON.parse(props.CONSOL_ACC).filas,1);
 assert.deepEqual(businessRows(sheets.INVENTARIOS),[head,...rows]);
 setTime(304000);result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.ok,true);assert.equal(result.filasIncluidas,2);assert.equal(result.sumaCantidad,30);
 assert.deepEqual(businessRows(sheets.INVENTARIOS),[head,...rows]);assert.deepEqual(businessRows(sheets.REGISTRO),[head,...rows]);
 assert.equal(c._consolidarNucleo({_continuacion:true}).noop,true);
});
test('núcleo real: purga fallida no avanza checkpoint ni vuelve a insertar',()=>{
 const {c,props,setTime,sheets,rows,ids}=workflow();c._consolidarNucleo({contexto:'web'});setTime(303000);
 append(sheets.INVENTARIOS,[[...rows[1],ids[1]]]);sheets.INVENTARIOS.failDelete=true;
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/delete failure/);assert.equal(props.CONSOL_NEXT_IDX,'1');assert.deepEqual(businessRows(sheets.INVENTARIOS),[head,...rows]);
});
test('núcleo real: prevalidación deja INVENTARIOS y REGISTRO intactos',()=>{
 const {c,setTime,sheets}=workflow();const before=structuredClone([sheets.INVENTARIOS.rows,sheets.REGISTRO.rows]);
 c._consolidarNucleo({modo:'reporte_solo',contexto:'web'});setTime(303000);const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.sinEscribir,true);assert.deepEqual([sheets.INVENTARIOS.rows,sheets.REGISTRO.rows],before);
});

test('núcleo real: duplicado intraarchivo no infla Suma Cantidad',()=>{
 const {c,setTime,rows}=workflow();
 const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{
  const result=abrir(id);
  const sh=result.ss.getSheetByName('PLANILLA DE CONTEO FISICO');
  if(sh.rows.length===2)sh.rows.push([...sh.rows[1]]);
  return result;
 };
 c._consolidarNucleo({contexto:'web'});setTime(303000);
 const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.filasIncluidas,2);assert.equal(result.duplicados,2);
 assert.equal(result.sumaCantidad,rows.reduce((sum,row)=>sum+row[9],0));
});
test('snapshot anterior con referencias repetidas mantiene índices y no repite archivos',()=>{
 const {c,setTime,sheets,props,ids,rows}=workflow();c._consolidarNucleo({contexto:'web'});
 sheets.__CACHE_CONSOLIDACION.rows.push([2,'SG',ids[0],'PENDIENTE','']);props.CONSOL_TOTAL='3';
 setTime(303000);const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.ok,true);assert.equal(props.CONSOL_NEXT_IDX,'3');
 assert.deepEqual(businessRows(sheets.INVENTARIOS),[head,...rows]);
});
test('HYCITE: dos IDs Drive con 174 filas idénticas en lotes distintos producen 174 filas',()=>{
 const w=workflow();const {c,setTime,sheets,props,ids}=w;
 const rows=Array.from({length:174},(_,i)=>line('250814_HYCITE',i+1,'HYCITE','POS-'+i,1));
 const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{
  const r=abrir(id);r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows=[head,...structuredClone(rows)];
  r.ss.getSheetByName('REGISTRO').rows=[head,...structuredClone(rows)];return r;
 };
 c._consolidarNucleo({contexto:'web'});setTime(303000);
 const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.filasIncluidas,174);assert.equal(result.registroIncluidas,174);assert.equal(result.sumaCantidad,174);
 assert.equal(result.duplicados,174);assert.deepEqual(businessRows(sheets.INVENTARIOS),[head,...rows]);
 assert.equal(props.CONSOL_KPI_RUN,props.CONSOL_RUN_TOKEN);
 const audit=sheets.AUDITORIA_CONSOLIDACION.rows;
 assert.equal(audit.filter(r=>r[2]===ids[1]).length,1);
 assert.equal(audit.find(r=>r[2]===ids[1])[6],'COPIA_IDENTICA_ENTRE_ARCHIVOS');
});
test('copias físicas en un mismo lote tampoco duplican inventario',()=>{
 const {c,sheets}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{
  const r=abrir(id);const inv=r.ss.getSheetByName('PLANILLA DE CONTEO FISICO');inv.onRead=null;
  inv.rows=[head,line('250814_HYCITE',1,'HYCITE')];r.ss.getSheetByName('REGISTRO').rows=[head];return r;
 };
 const r=c._consolidarNucleo({contexto:'web',incluir:'INV'});assert.equal(r.filasIncluidas,1);assert.equal(sheets.INVENTARIOS.rows.length,2);
});
test('mismo código con cantidades distintas bloquea KPI, no elige una fuente silenciosamente',()=>{
 const {c,props,setTime,sheets}=workflow();const abrir=c.safeOpenSpreadsheet;
 let n=0;c.safeOpenSpreadsheet=id=>{const r=abrir(id);r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows=[head,line('250814_HYCITE',1,'HYCITE','P',++n)];return r};
 c._consolidarNucleo({contexto:'web'});setTime(303000);
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/contradictorio/);
 assert.equal(props.CONSOL_STATUS,'ERROR');assert.equal(props.CONSOL_KPI_RUN,'');assert.equal(sheets.INVENTARIOS.rows.length,2);
});
test('la auditoría se reemplaza al reintentar un lote fallido',()=>{
 const {c,setTime,sheets,ids}=workflow();c._consolidarNucleo({contexto:'web'});setTime(303000);sheets.REGISTRO.failWrite=true;
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/write failure/);
 setTime(304000);c._consolidarNucleo({_continuacion:true});
 assert.equal(sheets.AUDITORIA_REGISTRO.rows.filter(r=>r[2]===ids[1]).length,1);
 assert.equal(sheets.AUDITORIA_CONSOLIDACION.rows.filter(r=>r[0]==='TOTAL').length,1);
});
test('corrida anterior al parche no puede continuar con las hojas duplicadas',()=>{
 const {c,props}=workflow();props.CONSOL_STATUS='EN_CURSO';props.CONSOL_VERSION='';
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/código anterior/);assert.equal(props.CONSOL_STATUS,'ERROR');
});
test('cierre con filas ajenas añadidas al consolidado bloquea KPI',()=>{
 const {c,setTime,sheets,props}=workflow();c._consolidarNucleo({contexto:'web'});
 append(sheets.INVENTARIOS,[line('AJENO',1)]);setTime(303000);
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/KPI no validado/);assert.equal(props.CONSOL_KPI_RUN,'');
});
test('archivo inaccesible no termina con KPI validado',()=>{
 const {c,setTime,props,ids}=workflow();const abrir=c.safeOpenSpreadsheet;c.safeOpenSpreadsheet=id=>id===ids[1]?{ss:null,error:'sin acceso'}:abrir(id);
 c._consolidarNucleo({contexto:'web'});setTime(303000);
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/sin procesar/);assert.equal(props.CONSOL_KPI_RUN,'');
});
test('IBM autorizado: mismo código con dos contenidos conserva dos orígenes y sus reintentos',()=>{
 const {c,setTime,sheets,ids}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{
  const r=abrir(id);const row=line('250724_IBM',1,'IBM','P',id===ids[0]?1:2);
  r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows=[head,row];r.ss.getSheetByName('REGISTRO').rows=[head,row];return r;
 };
 c._consolidarNucleo({contexto:'web'});setTime(303000);sheets.REGISTRO.failWrite=true;
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/write failure/);setTime(304000);
 const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.filasIncluidas,2);assert.equal(result.sumaCantidad,3);
 assert.equal(sheets.INVENTARIOS.rows[0].at(-1),'ORIGEN_DRIVE');
 assert.deepEqual(sheets.INVENTARIOS.rows.slice(1).map(r=>r.at(-1)),ids);
});
test('VENTURA habilitado conserva 53 y 64 filas de dos orígenes aun tras una interrupción',()=>{
 const {c,props,setTime,sheets,ids}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{
  const r=abrir(id);const n=id===ids[0]?53:64;
  const rows=Array.from({length:n},(_,i)=>line('260907_VENTURA',i+1,'VENTURA',id+'-POS-'+i,1));
  r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows=[head,...rows];
  r.ss.getSheetByName('REGISTRO').rows=[head,...rows];return r;
 };
 c._consolidarNucleo({contexto:'web'});setTime(303000);sheets.REGISTRO.failWrite=true;
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/write failure/);setTime(304000);
 const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.ok,true);assert.equal(result.filasIncluidas,117);assert.equal(result.registroIncluidas,117);
 assert.equal(sheets.INVENTARIOS.rows.length,118);
 assert.equal(sheets.INVENTARIOS.rows.filter(r=>r.at(-1)===ids[0]).length,53);
 assert.equal(sheets.INVENTARIOS.rows.filter(r=>r.at(-1)===ids[1]).length,64);
 assert.equal(props.CONSOL_STATUS,'COMPLETADO');assert.equal(props.CONSOL_KPI_RUN,props.CONSOL_RUN_TOKEN);
});
test('REGISTRO BELIA en archivo IBM: conserva eventos distintos y excluye solo copias completas entre lotes',()=>{
 const {c,props,setTime,sheets,ids}=workflow();const abrir=c.safeOpenSpreadsheet;
 const comun=line('240219_BEL',1,'BELIA','POS-A',1);
 const eventoB=line('240219_BEL',2,'BELIA','POS-B',2);
 const eventoC=line('240219_BEL',3,'BELIA','POS-C',3);
 c.safeOpenSpreadsheet=id=>{
  const r=abrir(id);r.ss.getSheetByName('REGISTRO').rows=[head,comun,id===ids[0]?eventoB:eventoC];return r;
 };
 c._consolidarNucleo({contexto:'web'});setTime(303000);sheets.REGISTRO.failWrite=true;
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/write failure/);setTime(304000);
 const result=c._consolidarNucleo({_continuacion:true});
 assert.equal(result.ok,true);assert.equal(result.registroIncluidas,3);assert.equal(result.registroDuplicados,1);
 assert.deepEqual(businessRows(sheets.REGISTRO),[head,comun,eventoB,eventoC]);
 assert.equal(props.CONSOL_KPI_RUN,props.CONSOL_RUN_TOKEN);
});
test('REGISTRO: fecha, cantidad, usuario o posición diferentes son eventos distintos',()=>{
 const {c}=context();const registro={mapa:Object.create(null),pendientes:[],run:'eventos'};
 const original=line('240219_BEL',1,'BELIA','A',1);
 const variantes=[original.slice(),original.slice(),original.slice()];variantes[0][0]='28/2/2026';variantes[1][9]=2;variantes[2][8]='B';
 c._consolFiltrarFuentes([original],head,'REG','fuente-A',registro);
 const r=c._consolFiltrarFuentes(variantes,head,'REG','fuente-B',registro);
 assert.equal(r.filas.length,3);assert.equal(r.omitidas,0);
});
test('REGISTRO sin ID no fusiona eventos de fuentes distintas',()=>{
 const {c}=context();const registro={mapa:Object.create(null),pendientes:[],run:'eventos'};const row=line('',1,'BELIA');
 c._consolFiltrarFuentes([row],head,'REG','fuente-A',registro);
 assert.equal(c._consolFiltrarFuentes([row],head,'REG','fuente-B',registro).filas.length,1);
});
test('corrida de la versión 2 se rechaza tras cambiar la identidad de REGISTRO',()=>{
 const {c,props}=workflow();props.CONSOL_STATUS='EN_CURSO';props.CONSOL_VERSION='2';
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/código anterior/);
 assert.equal(props.CONSOL_STATUS,'ERROR');
});
test('FLUKE con columnas adicionales y orden distinto en un lote posterior conserva campos y ORIGEN_DRIVE',()=>{
 const {c,setTime,sheets,ids,rows}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{
  const r=abrir(id);
  if(id===ids[1]){
   const h=[...head,'CAMPO ADICIONAL'];const row=[...rows[1],'dato-FLUKE'];
   [h[2],h[6]]=[h[6],h[2]];[row[2],row[6]]=[row[6],row[2]];
   r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows=[h,row];
  }
  return r;
 };
 c._consolidarNucleo({contexto:'web'});setTime(303000);
 const result=c._consolidarNucleo({_continuacion:true});assert.equal(result.ok,true);
 const data=sheets.INVENTARIOS.rows;
 assert.deepEqual(data[0],[...head,'CAMPO ADICIONAL','ORIGEN_DRIVE']);
 assert.deepEqual(data[1],[...rows[0],'',ids[0]]);assert.deepEqual(data[2],[...rows[1],'dato-FLUKE',ids[1]]);
});
test('columna sobrante totalmente vacía no cambia esquema ni impide consolidar',()=>{
 const {c,setTime,sheets,ids}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{const r=abrir(id);if(id===ids[1]){
  const sh=r.ss.getSheetByName('PLANILLA DE CONTEO FISICO');sh.rows[0].push('','');sh.rows[1].push('','');
 }return r};
 c._consolidarNucleo({contexto:'web'});setTime(303000);assert.equal(c._consolidarNucleo({_continuacion:true}).ok,true);
 assert.deepEqual(sheets.INVENTARIOS.rows[0],[...head,'ORIGEN_DRIVE']);
});
test('columna con datos y cabecera vacía se conserva con nombre explícito',()=>{
 const {c,setTime,sheets,ids}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{const r=abrir(id);if(id===ids[1]){
  const sh=r.ss.getSheetByName('PLANILLA DE CONTEO FISICO');sh.rows[0].push('');sh.rows[1].push(false);
 }return r};
 c._consolidarNucleo({contexto:'web'});setTime(303000);assert.equal(c._consolidarNucleo({_continuacion:true}).ok,true);
 assert.equal(sheets.INVENTARIOS.rows[0][10],'SIN_ENCABEZADO_11');assert.equal(sheets.INVENTARIOS.rows[2][10],false);
 assert.equal(sheets.INVENTARIOS.rows[2][11],ids[1]);
});
test('REGISTRO alinea y preserva columnas nuevas sin desplazar valores anteriores',()=>{
 const {c,setTime,sheets,ids,rows}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{const r=abrir(id);if(id===ids[1])r.ss.getSheetByName('REGISTRO').rows=[[...head,'DETALLE EXTRA'],[...rows[1],'nota']];return r};
 c._consolidarNucleo({contexto:'web'});setTime(303000);assert.equal(c._consolidarNucleo({_continuacion:true}).ok,true);
 assert.deepEqual(sheets.REGISTRO.rows[1],[...rows[0],'',ids[0]]);
 assert.deepEqual(sheets.REGISTRO.rows[2],[...rows[1],'nota',ids[1]]);
});
test('cabecera ausente en una columna conocida conserva su posición histórica',()=>{
 const {c}=context();const esquema=[...head],fuente=[...head];fuente[3]='';
 const r=c._consolAlinearColumnas([line('260311_FLUKE',1,'FLUKE')],fuente,esquema,[],'archivo-FLUKE');
 assert.equal(r[0][3],1);assert.equal(esquema[3],'N de línea');
});
test('columnas añadidas dentro del mismo lote amplían filas anteriores sin mezclar su procedencia',()=>{
 const {c,sheets,ids,rows}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{const r=abrir(id);const sh=r.ss.getSheetByName('PLANILLA DE CONTEO FISICO');sh.onRead=null;
  if(id===ids[1])sh.rows=[[...head,'NUEVO'],[...rows[1],'nuevo']];return r};
 assert.equal(c._consolidarNucleo({contexto:'web'}).ok,true);
 assert.deepEqual(sheets.INVENTARIOS.rows[1],[...rows[0],'',ids[0]]);
 assert.deepEqual(sheets.INVENTARIOS.rows[2],[...rows[1],'nuevo',ids[1]]);
});
test('cabecera repetida se reporta como ambigua y no sobrescribe dos campos en uno',()=>{
 const {c}=context();assert.throws(()=>c._consolAlinearColumnas([['A','B']],['ID','ID'],[],[],'archivo'),/ambiguo/);
});
test('interrupción al actualizar cabecera después de insertar columnas permite recuperación sin perder procedencia',()=>{
 const {c,setTime,sheets,ids,rows}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{const r=abrir(id);if(id===ids[1])r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows=[[...head,'EXTRA'],[...rows[1],'valor']];return r};
 c._consolidarNucleo({contexto:'web'});setTime(303000);sheets.INVENTARIOS.failWrite=true;
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/write failure/);setTime(304000);
 assert.equal(c._consolidarNucleo({_continuacion:true}).ok,true);
 assert.deepEqual(sheets.INVENTARIOS.rows[1],[...rows[0],'',ids[0]]);
 assert.deepEqual(sheets.INVENTARIOS.rows[2],[...rows[1],'valor',ids[1]]);
});
test('columna vacía no interfiere cuando un encabezado nuevo se sitúa antes de las columnas históricas',()=>{
 const {c}=context();const esquema=[...head];
 const fuente=['EXTRA',...head,''];const row=['dato',...line('260311_FLUKE',1,'FLUKE'),''];
 const r=c._consolAlinearColumnas([row],fuente,esquema,[],'FLUKE');
 assert.equal(r[0][2],'260311_FLUKE');assert.equal(r[0][10],'dato');assert.equal(esquema.length,11);
});
test('guardado parcial de propiedades después de escribir datos no vuelve a sumar el lote',()=>{
 const {c,props,setTime,sheets}=workflow();c._consolidarNucleo({contexto:'web'});setTime(303000);
 const p=c.PropertiesService.getScriptProperties(),guardar=p.setProperties;let fallo=true;
 p.setProperties=o=>{if(fallo&&o.CONSOL_ACC&&o.CONSOL_NEXT_IDX==='2'){
  fallo=false;props.CONSOL_ACC=o.CONSOL_ACC;throw Error('checkpoint parcial');
 }return guardar(o)};
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/checkpoint parcial/);assert.equal(props.CONSOL_NEXT_IDX,'1');
 setTime(304000);const r=c._consolidarNucleo({_continuacion:true});
 assert.equal(r.filasIncluidas,2);assert.equal(r.registroIncluidas,2);assert.equal(r.sumaCantidad,30);
 assert.equal(sheets.INVENTARIOS.rows.length,3);
});
test('repetición de un intervalo solapado reemplaza aportes por archivo en lugar de acumularlos',()=>{
 const {c,props,setTime}=workflow();c._consolidarNucleo({contexto:'web'});
 props.CONSOL_NEXT_IDX='0';props.CONSOL_PROCESADOS='0';setTime(303000);
 const r=c._consolidarNucleo({_continuacion:true});
 assert.equal(r.filasIncluidas,2);assert.equal(r.registroIncluidas,2);assert.equal(r.sumaCantidad,30);
});
test('cache de contadores inflada se reconstruye desde los aportes confirmados',()=>{
 const {c,props,setTime}=workflow();c._consolidarNucleo({contexto:'web'});
 props.CONSOL_ACC=JSON.stringify({filas:999999,regIncl:888888,criticos:2118});setTime(303000);
 const r=c._consolidarNucleo({_continuacion:true});assert.equal(r.filasIncluidas,2);assert.equal(r.criticos,0);
});
test('purga sin filas del origen solo lee una columna y evita recorrer el consolidado completo',()=>{
 const {c}=context();const h=[...head,...Array.from({length:20},(_,i)=>'EXTRA'+i),'ORIGEN_DRIVE'];
 const viejo=[...line('A',1),...Array(20).fill('dato'),'origen-viejo'];
 const nuevo=[...line('B',1),...Array(20).fill('otro'),'origen-nuevo'];
 const sh=new Sheet('INVENTARIOS',[h,viejo]);const plan=c._consolPrepararReemplazo(sh,[nuevo],h);
 const get=sh.getRange.bind(sh),lecturas=[];sh.getRange=(r,col,n,m)=>{
  const rango=get(r,col,n,m),leer=rango.getValues;rango.getValues=()=>{lecturas.push({col,n,m});return leer.call(rango)};return rango;
 };
 assert.equal(c._consolPurgarFilasDelLote(sh,plan),0);assert.equal(lecturas.length,1);assert.equal(lecturas[0].m,1);
});
test('eventos sin ID se reemplazan por origen conservando los eventos de otros archivos',()=>{
 const {c}=context();const h=[...head,'ORIGEN_DRIVE'],a=[...line('',1),'A'],b=[...line('',1),'B'];
 const sh=new Sheet('REGISTRO',[h,a,b]);const plan=c._consolPrepararReemplazo(sh,[a],h);
 assert.equal(c._consolPurgarFilasDelLote(sh,plan),1);assert.deepEqual(sh.rows,[h,b]);
});
test('diagnóstico cuenta críticos únicos y no altera datos, propiedades ni su validación',()=>{
 const {c,sheets,props}=workflow();c._consolidarNucleo({contexto:'web'});
 const error=['SG','archivo','','12','G','','SKU_VACIO','EXCLUIDA','CRÍTICA'];
 sheets.ERRORES_VALIDACION_DETALLE.rows.push(error,error.slice());
 const before=JSON.stringify({sheets,props});const r=c.diagnosticarConsolidacionActual();
 assert.equal(r.criticosFilasDetalle,2);assert.equal(r.criticosUnicos,1);assert.equal(r.criticosPorMotivo.SKU_VACIO,1);
 assert.equal(JSON.stringify({sheets,props}),before);
});
test('los errores de validación reales siguen bloqueando la marca KPI',()=>{
 const {c,props,setTime}=workflow();const abrir=c.safeOpenSpreadsheet;
 c.safeOpenSpreadsheet=id=>{const r=abrir(id);r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows.push(line('MALO',1));r.ss.getSheetByName('PLANILLA DE CONTEO FISICO').rows.at(-1)[6]='';return r};
 c._consolidarNucleo({contexto:'web'});setTime(303000);
 assert.throws(()=>c._consolidarNucleo({_continuacion:true}),/errores críticos/);assert.equal(props.CONSOL_KPI_RUN,'');
});
test('continuación con error se reporta como fallo en lugar de completada silenciosamente',()=>{
 const {c,props}=workflow();props.CONSOL_STATUS='EN_CURSO';
 c._consolidarNucleo=()=>{props.CONSOL_STATUS='ERROR';throw Error('KPI no validado')};
 assert.throws(()=>c._continuarConsolidacion(),/KPI no validado/);
});
test('continuación ocupada no incrementa el contador de estancamiento',()=>{
 const {c,props}=workflow();props.CONSOL_STATUS='EN_CURSO';props.CONSOL_STALLS='0';
 c.LockService={getScriptLock:()=>({tryLock:()=>false})};c._continuarConsolidacion();assert.equal(props.CONSOL_STALLS,'0');
});

for (const estadoPendiente of ['En Proceso','En validación','No entregado','Entregado pendiente de validación']) {
 test('núcleo real: '+estadoPendiente+' no se consolida y conserva los datos de su archivo',()=>{
  const {c,sheets,rows,ids}=workflow();
  sheets['PANEL DE CONTROL'].rows=[sheets['PANEL DE CONTROL'].rows[0],['SG','',ids[0],'','','UIO','Entregado'],['SG','',ids[1],'','','UIO',estadoPendiente]];
  const open=c.safeOpenSpreadsheet,pending=open(ids[1]).ss.getSheetByName('PLANILLA DE CONTEO FISICO');const before=structuredClone(pending.rows),opened=[];
  c.safeOpenSpreadsheet=id=>{opened.push(id);const res=open(id);res.ss.getSheetByName('PLANILLA DE CONTEO FISICO').onRead=null;return res;};
  const result=c._consolidarNucleo({contexto:'web'});
  assert.equal(result.ok,true);assert.equal(result.archivosProcesados,1);assert.deepEqual(businessRows(sheets.INVENTARIOS),[head,rows[0]]);assert.deepEqual(pending.rows,before);assert.equal(opened.includes(ids[1]),false);
 });
}
