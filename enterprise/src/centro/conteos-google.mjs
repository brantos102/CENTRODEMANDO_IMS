import {pareceCodigoEnCantidad} from '../../public/modelo.mjs';
import {publicarAuxiliaresGoogle} from './auxiliares-google.mjs';
import {respuestaLecturaGoogle,ritmoCompartido} from './lectura-google.mjs';
import {obtenerConector} from './conectores.mjs';
import {datosReporteAutorizado} from './reportes.mjs';
import {ejecutarOperacion,transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {guardarConteo} from '../mysql/conteos.mjs';
import {interpretarPlanillaGoogle} from './google-hojas.mjs';
import {compartirEquipoInventario} from './equipo-google.mjs';
import {perfilCentro} from './servicio.mjs';
import {nombreCliente} from './clientes-identidad.mjs';
import {exigir,hash,uuid} from './dominio.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
const campos=['conteo_1','conteo_2','conteo_final'];
const identidad=l=>JSON.stringify([nombreCliente(l.cliente),...['sku','posicion','serie','lote','unidad','depot','despacho','partida','categoria','estado_mercancia'].map(k=>String(l[k]??'').trim())]);
const secuencia=l=>!(l.conteo_1==null&&(l.conteo_2!=null||l.conteo_final!=null)||l.conteo_2==null&&l.conteo_final!=null);
// Emparejamiento unívoco por existencia completa. Nunca solo por SKU ni número de fila.
export function planConteosGoogle(locales,remotas,{reiniciadas=new Set()}={}){
 const lm=new Map(),gm=new Map(),incidencias=[],entradas=[],salidas=[];
 for(const [rs,m]of [[locales,lm],[remotas,gm]])for(const r of rs){const k=identidad(r);m.set(k,[...(m.get(k)||[]),r]);}
 for(const [k,ls]of lm){const gs=gm.get(k)||[];const l=ls[0],g=gs[0],dato={lineaId:l.id,sku:l.sku,posicion:l.posicion};let motivo;
  if(ls.length!==1||gs.length!==1)motivo='EXISTENCIA_NO_UNIVOCA';
  else if(campos.some(c=>pareceCodigoEnCantidad(l[c])||pareceCodigoEnCantidad(g[c])))motivo='POSIBLE_EAN_EN_CANTIDAD';
  else if(reiniciadas.has(l.id)&&(![1,2].includes(reiniciadas.get?.(l.id))||(reiniciadas.get(l.id)===2&&l.conteo_1!==g.conteo_1)||campos.some(c=>g[c]!=null&&g[c]!==l[c])))motivo='CONTEO_REINICIADO_EN_IMS';
  else if(campos.some((c,i)=>l[c]!==g[c]&&g.formulas?.includes(21+i)))motivo='FORMULA_EN_CAPTURA';
  else if(!secuencia(l)||!secuencia(g))motivo='SECUENCIA_REQUIERE_REVISION';
  else if(String(l.ajuste??'0.000000000')!==String(g.ajuste??'0.000000000')&&!(direccionAjuste(l,g)&&campos.some(k=>l[k]!==g[k])&&!reiniciadas.has(l.id)))motivo='AJUSTE_DISTINTO';
  else if(campos.some(c=>l[c]!=null&&g[c]!=null&&l[c]!==g[c]))motivo='CAPTURAS_DISTINTAS';
  if(motivo){incidencias.push({...dato,motivo,...(g?{mysql:Object.fromEntries(campos.map(c=>[c,l[c]])),google:Object.fromEntries(campos.map(c=>[c,g[c]]))}:{})});continue;}
  for(const [etapa,c]of campos.entries())if(l[c]==null&&g[c]!=null)entradas.push({...dato,etapa:etapa+1,cantidad:g[c]});else if(l[c]!=null&&g[c]==null)salidas.push({...dato,fila:g.fila,etapa:etapa+1,cantidad:l[c],version:String(l.version)});
 }
 for(const [k,gs]of gm)if(!lm.has(k))for(const g of gs)incidencias.push({sku:g.sku,posicion:g.posicion,motivo:'EXISTENCIA_SOLO_EN_GOOGLE'});
 return {entradas,salidas,incidencias};
}
// Una corrección solo puede retirar el valor exacto auditado. Nunca se borra
// una fila completa ni una fórmula, y cada evento confirmado deja de ejecutarse.
export function correccionesHoja(locales,remotas,eventos){
 const indice=filas=>{const m=new Map();for(const l of filas){const k=identidad(l);m.set(k,m.has(k)?null:l);}return m;};
 const lm=indice(locales),gm=indice(remotas),cambios=[],incidencias=[],confirmadas=[];
 for(const l of locales){
  const k=identidad(l),g=gm.get(k);
  for(const e of eventos.get(l.id)||[]){
   const dato={lineaId:l.id,sku:l.sku,posicion:l.posicion};
   if(!g||!lm.get(k)){incidencias.push({...dato,motivo:'EXISTENCIA_NO_UNIVOCA'});continue;}
   const lote=[];let conflicto=false;
   const agregar=(campo,columna,anterior,nuevo)=>{
    const valor=g[campo]??'';
    if(valor===nuevo)return;
    if(g.formulas?.includes(columna)||valor!==anterior){conflicto=true;return;}
    lote.push({fila:g.fila,columna,nuevo,evento:e.id});
   };
   if(e.tipo==='reiniciar'){
    // Si hubo un reconteo posterior, conservar sus valores en ambos lados.
    if(e.desde===2&&g.conteo_1!==l.conteo_1)conflicto=true;
    for(let i=e.desde-1;i<3;i++){
     const campo=campos[i];
     if(g[campo]!=null&&g[campo]!==l[campo])agregar(campo,21+i,e.antes[campo],'');
    }
    if(g.ajuste!=null&&Number(g.ajuste)!==0&&g.ajuste!==l.ajuste)agregar('ajuste',24,e.antes.ajuste,'');
    for(const [campo,col] of [['motivo',25],['justificacion',26]])if(g[campo]&&g[campo]!==l[campo])agregar(campo,col,e.antes[campo],'');
   }else{
    for(const [campo,col] of [['observacion',27],['nueva_posicion',28]]){
     if(e.campo!==campo)continue;
     const nuevo=l[campo]||'';
     if(e.despues[campo]!==nuevo||nuevo===(e.antes[campo]||''))continue;
     agregar(campo,col,g[campo]?e.antes[campo]||'':'',nuevo);
    }
   }
   if(conflicto)incidencias.push({...dato,motivo:'EDICION_DISTINTA_EN_SHEETS'});
   else if(lote.length)cambios.push(...lote);
   else confirmadas.push(e.id);
  }
 }
 return {cambios,incidencias,confirmadas};
}
async function eventosHoja(pool,inv){
 const [rs]=await pool.execute(`SELECT e.tipo,e.operacion_id,e.antes COLLATE utf8mb4_bin AS antes,e.resultado COLLATE utf8mb4_bin AS despues,e.creado_en FROM ims_nat_evento e
 WHERE e.inventario_id=? AND e.tipo IN ('reiniciar','nota')
 UNION ALL SELECT 'nota',o.operacion_id,a.antes COLLATE utf8mb4_bin,CAST(JSON_SET(a.despues,'$.lineaId',o.linea_id) AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_bin,o.creado_en
 FROM ims_op_operacion o JOIN ims_op_auditoria a ON a.actor_id=o.actor_id AND a.operacion_id=o.operacion_id
 WHERE o.inventario_id=? AND (NOT(JSON_EXTRACT(a.antes,'$.observacion') <=> JSON_EXTRACT(a.despues,'$.observacion'))
 OR NOT(JSON_EXTRACT(a.antes,'$.nueva_posicion') <=> JSON_EXTRACT(a.despues,'$.nueva_posicion'))) ORDER BY creado_en`,[inv.id,inv.id]);
 const reiniciadas=new Map(),pendientes=new Map();
 for(const r of rs){
  const despues=JSON.parse(r.despues),antes=JSON.parse(r.antes),id=despues.lineaId,desde=despues.desdeEtapa||1;
  if(r.tipo==='reiniciar')reiniciadas.set(id,desde);
  const clave=uuidEstable('correccion-hoja',[inv.id,inv.archivo,r.operacion_id]);
  if(r.tipo==='nota'){
   for(const campo of ['observacion','nueva_posicion']){
    if((antes[campo]||'')===(despues[campo]||''))continue;
    pendientes.set(id+':'+campo,{id:uuidEstable('nota-hoja',[clave,campo]),linea:id,tipo:r.tipo,antes,despues,campo});
   }
  }else pendientes.set(id+':'+r.tipo,{id:clave,linea:id,tipo:r.tipo,desde,antes,despues});
 }
 const eventos=new Map();
 if(pendientes.size){
  const [hechos]=await pool.execute("SELECT operacion_id FROM ims_cm_auditoria WHERE tipo='correccion-hoja' AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.inventarioId'))=?",[inv.id]);
  const fin=new Set(hechos.map(x=>x.operacion_id));
  for(const e of pendientes.values())if(!fin.has(e.id)){if(!eventos.has(e.linea))eventos.set(e.linea,[]);eventos.get(e.linea).push(e);}
 }
 return {reiniciadas,eventos};
}
export async function sincronizarConteosGoogle(pool,p,clave,{inventarioId=null,fetchImpl=fetch,guardar=guardarConteo,controlLectura={},onProgress=async()=>{}}={}){
 const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);exigir(cfg?.hojasLectura&&cfg?.reportesSheets&&cfg?.lecturaProgramada,'NO_CONFIGURADO','Se requiere lectura programada y escritura de Sheets autorizadas.');
 if(inventarioId)uuid(inventarioId);const perfil=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(perfil.rol==='ADMIN','SIN_PERMISO','La sincronización automática requiere administración.');
 async function json(url,o={}){if(url.endsWith('/developerMetadata:search'))await (controlLectura.regular??ritmoCompartido)();const opts={...o,method:o.method||'GET'},r=url.startsWith('https://sheets.googleapis.com/')&&opts.method==='GET'?await respuestaLecturaGoogle(url,opts,{fetchImpl,hasta:Date.now()+45000,...controlLectura}):await fetchImpl(url,{...opts,redirect:'error',signal:AbortSignal.timeout(30000)});exigir(r.ok,'GOOGLE_SINCRONIZACION_PENDIENTE','Google no confirmó la sincronización. Se conservan las capturas y se reintentará.');return r.json();}
 const t=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:cfg.clienteId,client_secret:cfg.clienteSecreto,refresh_token:cfg.refreshToken})});exigir(t.access_token,'NO_CONFIGURADO','Google no confirmó acceso.');const headers={Authorization:'Bearer '+t.access_token,'Content-Type':'application/json'};
 // Máximo tres documentos por ciclo, priorizando los que llevan más tiempo sin revisión.
 const [candidatos]=await pool.execute(`SELECT i.id,i.sede,o.archivo,EXISTS(SELECT 1 FROM ims_cm_presencia pr WHERE pr.inventario_id=i.id AND pr.actualizado_en>DATE_SUB(UTC_TIMESTAMP(6),INTERVAL 1 MINUTE)) activo FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id JOIN ims_cm_origen_google o ON o.inventario_id=i.id
 WHERE n.borrador=0 AND (i.estado='EN_PROCESO' OR (i.estado IN ('EN_VALIDACION','ENTREGADO')
 AND (EXISTS(SELECT 1 FROM ims_nat_serie s WHERE s.inventario_id=i.id) OR EXISTS(SELECT 1 FROM ims_nat_hallazgo h WHERE h.inventario_id=i.id))
 AND NOT EXISTS(SELECT 1 FROM ims_cm_auditoria a WHERE a.tipo='conteos-google' AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.inventarioId'))=i.id
 AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.archivo'))=o.archivo AND JSON_EXTRACT(a.resultado,'$.auxiliares.completo')=true
 AND JSON_EXTRACT(a.resultado,'$.auxiliares.seriesConfirmadas')=(SELECT COUNT(*) FROM ims_nat_serie s WHERE s.inventario_id=i.id)
 AND JSON_EXTRACT(a.resultado,'$.auxiliares.adicionalesConfirmados')=(SELECT COUNT(*) FROM ims_nat_hallazgo h WHERE h.inventario_id=i.id)))) ${inventarioId?'AND i.id=?':''} AND i.sede IN (${perfil.sedes.map(()=>'?').join(',')})
 ORDER BY COALESCE((SELECT MAX(a.creado_en) FROM ims_cm_auditoria a WHERE a.tipo='conteos-google' AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.inventarioId'))=i.id),'1970-01-01'),i.id LIMIT 200`,[...(inventarioId?[inventarioId]:[]),...perfil.sedes]);
 const activos=candidatos.filter(i=>i.activo).slice(0,2),invs=[...activos,...candidatos.filter(i=>!activos.some(a=>a.id===i.id)).slice(0,3-activos.length)];
 const resultado={inventarios:[],periodicidadObjetivoSegundos:15,estadosModificados:false};
 for(const inv of invs){const info={inventarioId:inv.id,archivo:inv.archivo,sede:inv.sede,importadas:0,publicadas:0,incidencias:[]};resultado.inventarios.push(info);
  try{
   exigir(/^[A-Za-z0-9_-]{20,120}$/.test(inv.archivo),'GOOGLE_REFERENCIA_INVALIDA','Archivo no válido.');
   const cargar=(auxiliar=false)=>transaccionOperativa(pool,p,async c=>{const d=await datosReporteAutorizado(c,p,inv.id);exigir(!d.ciego&&(auxiliar?['EN_PROCESO','EN_VALIDACION','ENTREGADO'].includes(d.inventario.estado):d.inventario.estado==='EN_PROCESO'),'SIN_PERMISO','El inventario no está disponible para sincronizar.');return d;});
   const [[ultimo]]=await pool.execute("SELECT operacion_id FROM ims_nat_evento WHERE inventario_id=? AND tipo IN ('nota','reiniciar') ORDER BY creado_en DESC,operacion_id DESC LIMIT 1",[inv.id]);
   info.ultimaCorreccion=ultimo?.operacion_id||null;
   let local=await cargar(true);const {reiniciadas,eventos}=await eventosHoja(pool,inv);
   const base='https://sheets.googleapis.com/v4/spreadsheets/'+inv.archivo;
   const meta=await json(base+'?fields=sheets.properties',{headers}),h=meta.sheets?.find(s=>s.properties.title==='PLANILLA DE CONTEO FISICO')?.properties;exigir(h&&h.gridProperties.rowCount<=10001,'GOOGLE_FORMATO_INVALIDO','Planilla no reconocida.');
   const leer=async()=>{const d=await json(base+'?'+new URLSearchParams({ranges:"'PLANILLA DE CONTEO FISICO'!A1:AD"+h.gridProperties.rowCount,includeGridData:'true',fields:'sheets(data(rowData(values(effectiveValue,formattedValue,userEnteredValue))))'}),{headers}),rows=d.sheets?.[0]?.data?.[0]?.rowData?.map(r=>r.values||[])||[];
    const gs=interpretarPlanillaGoogle(rows,{archivo:inv.archivo,nombre:local.inventario.codigo_operativo,sede:local.inventario.sede}).grupos;exigir(gs.length===1&&gs[0].codigo===local.inventario.codigo_operativo&&gs[0].fechaInicio===String(local.inventario.fecha_inicio).slice(0,10),'GOOGLE_REFERENCIA_DISCORDANTE','La planilla no corresponde a este inventario.');for(const l of gs[0].lineas)l.formulas=rows[l.fila-1].flatMap((v,i)=>v?.userEnteredValue?.formulaValue?[i]:[]);
    return gs[0].lineas;};
   let remotas=await leer();
   if(local.inventario.estado==='EN_PROCESO'){
   if(eventos.size){
    let lote=correccionesHoja(local.filas,remotas,eventos);
    if(lote.cambios.length){
     local=await cargar();remotas=await leer();
     lote=correccionesHoja(local.filas,remotas,eventos);
     const requests=lote.cambios.slice(0,500).map(x=>({updateCells:{start:{sheetId:h.sheetId,rowIndex:x.fila-1,columnIndex:x.columna},rows:[{values:[x.nuevo?{userEnteredValue:{stringValue:x.nuevo}}:{}]}],fields:'userEnteredValue'}}));
     if(requests.length){
      info.correccionesPendientes=requests.length;await onProgress(resultado);
      await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests})});
      remotas=await leer();lote=correccionesHoja(local.filas,remotas,eventos);
     }
    }
    info.correccionesPendientes=lote.cambios.length;info.incidencias.push(...lote.incidencias);
    if(lote.cambios.length)info.incidencias.push({motivo:'CORRECCIONES_PENDIENTES'});
    if(lote.confirmadas.length){
     const datos=JSON.stringify({inventarioId:inv.id});
     await pool.execute("INSERT IGNORE INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES "+lote.confirmadas.map(()=>"(?,?,'correccion-hoja',?,?,'null',?)").join(','),lote.confirmadas.flatMap(id=>[p.actorId,id,hash(id),datos,datos]));
    }
   }
   try{
    await incorporarManuales({pool,p,inv,info,local,remotas,reiniciadas,eventos,meta,base,json,headers});
   }catch(error){
    // Un error de la pestaña auxiliar no debe detener la planilla física.
    info.incidencias.push({motivo:error.codigo||'REVISION_MANUAL_PENDIENTE'});
    local=await cargar();remotas=await leer();
   }
   if(info.seriesImportadas||info.notasImportadas){local=await cargar();remotas=await leer();}
   if(planConteosGoogle(local.filas,remotas,{reiniciadas}).incidencias.some(x=>x.motivo==='AJUSTE_DISTINTO')){
    local=await cargar();remotas=await leer();
    await sincronizarAjustes({pool,p,inv,local,remotas,reiniciadas,info,h,json,base,headers,leer});
    local=await cargar();remotas=await leer();
   }
   let plan=planConteosGoogle(local.filas,remotas,{reiniciadas});info.incidencias.push(...plan.incidencias);info.pendientesEntrada=plan.entradas.length;info.pendientesSalida=plan.salidas.length;
   const porId=new Map(local.filas.map(l=>[l.id,l]));for(const e of plan.entradas.slice(0,200)){const l=porId.get(e.lineaId);if(l[campos[e.etapa-1]]!=null)continue;const guardado=await guardar({pool,principal:p,soloNativos:true,solicitud:{operacionId:uuidEstable('conteo-google',[inv.archivo,l.id,e.etapa,e.cantidad,String(l.version)]),inventarioId:inv.id,lineaId:l.id,versionEsperada:String(l.version),etapa:e.etapa,cantidad:e.cantidad,observacion:l.observacion||'',nuevaPosicion:l.nueva_posicion||''}});l.version=guardado.version;l[campos[e.etapa-1]]=e.cantidad;info.importadas++;info.pendientesEntrada--;}
   // Revalidar antes de publicar nuevas capturas.
   if(plan.salidas.length){local=await cargar();remotas=await leer();plan=planConteosGoogle(local.filas,remotas,{reiniciadas});info.incidencias.push(...plan.incidencias);info.pendientesSalida=plan.salidas.length;const salidas=plan.salidas.slice(0,200);if(salidas.length){
    info.publicacionPendiente=salidas;await onProgress(resultado); // conserva el intento incluso si se pierde la respuesta HTTP
    const requests=salidas.map(s=>({updateCells:{start:{sheetId:h.sheetId,rowIndex:s.fila-1,columnIndex:20+s.etapa},rows:[{values:[{userEnteredValue:{numberValue:Number(s.cantidad)}}]}],fields:'userEnteredValue'}}));
    exigir(salidas.every(s=>Number.isSafeInteger(Math.trunc(Number(s.cantidad)))&&String(Number(s.cantidad)).length<=15),'GOOGLE_PRECISION_INVALIDA','La cantidad supera la precisión de Sheets. Se conserva en IMS.');
    await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests})});const check=await leer();
    for(const s of salidas){const g=check.find(g=>g.fila===s.fila);if(g&&g[campos[s.etapa-1]]===s.cantidad){info.publicadas++;info.pendientesSalida--;}else info.incidencias.push({...s,motivo:'PUBLICACION_NO_CONFIRMADA'});}delete info.publicacionPendiente;
   }}
   } // En cerrados solo se publican auxiliares auditados, nunca se incorporan conteos.
   const [series]=await pool.execute('SELECT id,serie,cliente_id,posicion FROM ims_nat_serie WHERE inventario_id=? ORDER BY creado_en,id LIMIT 10001',[inv.id]);
   const [adicionales]=await pool.execute('SELECT id,creado_en,sku,descripcion,serie,lote,posicion,cantidad,observacion,justificacion FROM ims_nat_hallazgo WHERE inventario_id=? ORDER BY creado_en,id LIMIT 10001',[inv.id]);
   info.auxiliares=await publicarAuxiliaresGoogle({base,json,headers,inventario:local.inventario,series,adicionales,autorizar:()=>cargar(true),onProgress:async intento=>{info.auxiliaresPendientes=intento;await onProgress(resultado);}});
   info.incidencias.push(...info.auxiliares.incidencias);delete info.auxiliaresPendientes;
   if(cfg.plantillasInventario)try{info.equipo=await compartirEquipoInventario(pool,inv.id,inv.archivo,json,headers);}catch(e){info.equipo={pendiente:true,codigo:e.codigo||'GOOGLE_PERMISOS_PENDIENTES'};}
  }catch(e){info.error={codigo:e.codigo||'SINCRONIZACION_PENDIENTE',mensaje:e.message};}
  info.totalIncidencias=info.incidencias.length;info.incidencias=info.incidencias.slice(0,200);const op=uuidEstable('conteos-google-auditoria',[inv.id,new Date().toISOString(),hash(info)]);
  await pool.execute("INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,'conteos-google',?,?,'null',?)",[p.actorId,op,hash(info),JSON.stringify(info),JSON.stringify(info)]);await onProgress(resultado);
 }
 return resultado;
}
// Una entrada manual nunca sustituye una nota de IMS ni un reinicio.
export function entradasManuales(locales,remotas,reiniciadas=new Map(),bloqueadas=new Set()){
 const plan=planConteosGoogle(locales,remotas,{reiniciadas});
 const ignorar=new Set(plan.incidencias.map(i=>i.lineaId));
 const indice=new Map(remotas.map(g=>[identidad(g),g]));
 const notas=[],incidencias=[],series=new Map();
 for(const l of locales){
  const g=indice.get(identidad(l)),serie=String(l.serie||'').trim().toUpperCase();
  const valida=g&&!ignorar.has(l.id)&&!reiniciadas.has(l.id)&&!bloqueadas.has(l.id);
  if(serie)series.set(serie,series.has(serie)||!valida?null:{l,g});
  if(!valida)continue;
  const cambios={};
  for(const [k,i,max] of [['observacion',27,2000],['nueva_posicion',28,255]]){
   const valor=String(g[k]??'').trim();
   if(!valor||valor===String(l[k]??'').trim())continue;
   if(l[k]||valor.length>max||g.formulas?.includes(i)){
    incidencias.push({lineaId:l.id,campo:k,motivo:'NOTA_REQUIERE_REVISION'});continue;
   }
   cambios[k]=valor;
  }
  if(Object.keys(cambios).length)notas.push({l,cambios});
 }
 return {notas,series,incidencias};
}

export function candidatasSerie(rows,marcadas,registradas,series){
 const repetidas=new Map(),entradas=[],incidencias=[];
 const valores=rows.map(r=>String(r?.values?.[0]?.userEnteredValue?.stringValue||'').trim().toUpperCase());
 for(const v of valores)if(v)repetidas.set(v,(repetidas.get(v)||0)+1);
 for(const [i,v] of valores.entries()){
  if(marcadas.has(i+1)||registradas.has(v))continue;
  const e=series.get(v);
  if(!v&&!rows[i]?.values?.[0]?.userEnteredValue)continue;
  if(!e||repetidas.get(v)!==1||e.l.conteo_1!=null||e.g.formulas?.includes(21)||
    (e.g.conteo_1!=null&&Number(e.g.conteo_1)!==1)){
   incidencias.push({fila:i+2,motivo:'SERIE_MANUAL_REQUIERE_REVISION'});continue;
  }
  entradas.push({serie:v,l:e.l,fila:i+2});
 }
 return {entradas,incidencias};
}

async function incorporarManuales({pool,p,inv,info,local,remotas,reiniciadas,eventos,meta,base,json,headers}){
 const {notas,series,incidencias}=entradasManuales(local.filas,remotas,reiniciadas,new Set(eventos.keys()));
 info.incidencias.push(...incidencias);
 info.notasImportadas=0;info.seriesImportadas=0;
 const registrar=(tipo,l,datos)=>ejecutarOperacion({pool,principal:p,tipo,legadoCentro:true,solicitud:{
  operacionId:uuidEstable('google-'+tipo,[inv.archivo,l.id,String(l.version),hash(datos)]),
  inventarioId:inv.id,lineaId:l.id,clienteId:l.cliente_id,versionLinea:String(l.version),...datos}});
 if(notas.length>100)info.incidencias.push({motivo:'NOTAS_PENDIENTES_SIGUIENTE_CICLO'});
 for(const {l,cambios} of notas.slice(0,100)){
  const datos={observacion:cambios.observacion??l.observacion??'',nuevaPosicion:cambios.nueva_posicion??l.nueva_posicion??''};
  if(datos.observacion.length>2000||datos.nuevaPosicion.length>255){
   info.incidencias.push({lineaId:l.id,motivo:'NOTA_REQUIERE_REVISION'});continue;
  }
  const r=await registrar('nota',l,datos);
  Object.assign(l,cambios,{version:r.versionLinea});info.notasImportadas++;
 }
 const hojas=meta.sheets.map(s=>s.properties).filter(s=>['PLANILLA DE SERIES FISICAS','PLANILLA SERIES'].includes(s.title));
 if(!hojas.length)return;
 if(hojas.length!==1||hojas[0].gridProperties.rowCount>100001){info.incidencias.push({motivo:'HOJA_SERIES_REQUIERE_REVISION'});return;}
 const h=hojas[0];
 const leer=async()=>{const data=await json(base+'?'+new URLSearchParams({ranges:"'"+h.title+"'!B1:B"+h.gridProperties.rowCount,includeGridData:'true',fields:'sheets(data(rowData(values(userEnteredValue,formattedValue))))'}),{headers});
  const filas=data.sheets?.[0]?.data?.[0]?.rowData||[];
  exigir(/^SERIE\s+F[IÍ]SICA$/i.test(filas[0]?.values?.[0]?.formattedValue?.trim()||''),'GOOGLE_CABECERA_DISTINTA','Verifica la columna de series.');
  return filas.slice(1);};
 const rows=await leer();
 if(!rows.length)return;
 const [previas]=await pool.execute('SELECT serie FROM ims_nat_serie WHERE inventario_id=?',[inv.id]);
 const registradas=new Set(previas.map(x=>x.serie.trim().toUpperCase()));
 const evaluar=(rs,marcas)=>candidatasSerie(rs,marcas,registradas,series);
 const inicial=evaluar(rows,new Set());
 info.incidencias.push(...inicial.incidencias);
 if(!inicial.entradas.length)return;
 const marcas=await json(base+'/developerMetadata:search',{method:'POST',headers,body:JSON.stringify({dataFilters:[{developerMetadataLookup:{metadataKey:'ims_aux_captura_v1'}}]})});
 const indices=new Set((marcas.matchedDeveloperMetadata||[]).map(m=>m.developerMetadata.location?.dimensionRange).filter(d=>d?.sheetId===h.sheetId).map(d=>d.startIndex));
 const verificadas=new Map(evaluar(await leer(),indices).entradas.map(x=>[x.fila,x.serie]));
 if(inicial.entradas.length>50)info.incidencias.push({motivo:'SERIES_PENDIENTES_SIGUIENTE_CICLO'});
 for(const {l,serie,fila} of inicial.entradas.slice(0,50)){
  if(verificadas.get(fila)!==serie){info.incidencias.push({fila,motivo:'SERIE_CAMBIADA_O_MARCADA'});continue;}
  try{
   await registrar('serie',l,{serie,etapa:1,confirmarSimilar:false});
   info.seriesImportadas++;
  }catch(e){
   if(!['SERIE_SIMILAR','SERIE_DUPLICADA','VERSION_DESACTUALIZADA'].includes(e.codigo))throw e;
   info.incidencias.push({fila,lineaId:l.id,motivo:e.codigo});
  }
 }
}

import {categoriaAjuste,MOTIVOS,JUSTIFICACIONES} from '../../public/catalogo-ajustes.mjs';

// Solo completar un lado vacío con respaldo de un ajuste documentado.
export function direccionAjuste(l,g){
 const vacio=x=>Number(x.ajuste??0)===0&&!x.motivo&&!x.justificacion;
 if(vacio(l)===vacio(g)||[24,25,26].some(i=>g.formulas?.includes(i)))return null;
 const origen=vacio(l)?g:l;
 if(!Number(origen.ajuste)||!categoriaAjuste(origen.motivo,MOTIVOS)||!categoriaAjuste(origen.justificacion,JUSTIFICACIONES))return null;
 if(origen.conteo_1==null||campos.some(k=>l[k]!=null&&g[k]!=null&&l[k]!==g[k]))return null;
 return origen===g?'entrada':'salida';
}

async function sincronizarAjustes({pool,p,inv,local,remotas,reiniciadas,info,h,json,base,headers,leer}){
 const plan=planConteosGoogle(local.filas,remotas,{reiniciadas});
 const ajustes=plan.incidencias.filter(x=>x.motivo==='AJUSTE_DISTINTO');
 const porId=new Map(local.filas.map(l=>[l.id,l])),porClave=new Map(remotas.map(g=>[identidad(g),g]));
 let version=String(local.inventario.version);
 for(const x of ajustes.slice(0,30)){
  const l=porId.get(x.lineaId),g=porClave.get(identidad(l));
  if(!g||reiniciadas.has(l.id)||campos.some(k=>l[k]!==g[k]))continue;
  const sentido=direccionAjuste(l,g);
  if(!sentido)continue;
  const datos={ajuste:g.ajuste,motivo:g.motivo,justificacion:g.justificacion};
  if(sentido==='entrada'){
   const r=await ejecutarOperacion({pool,principal:p,tipo:'ajustar',legadoCentro:true,solicitud:{
    operacionId:uuidEstable('ajuste-google',[inv.archivo,l.id,String(l.version),hash(datos)]),
    inventarioId:inv.id,versionEsperada:version,lineaId:l.id,versionLinea:String(l.version),...datos}});
   version=String(r.version);info.ajustesImportados=(info.ajustesImportados||0)+1;
  }else{
   const numero=Number(l.ajuste);
   if(!Number.isFinite(numero)||String(l.ajuste).replace(/\.?0+$/,'')!==String(numero)&&numero.toFixed(9)!==String(l.ajuste))continue;
   const values=[{userEnteredValue:{numberValue:numero}},{userEnteredValue:{stringValue:l.motivo}},{userEnteredValue:{stringValue:l.justificacion}}];
   await json(base+':batchUpdate',{method:'POST',headers,body:JSON.stringify({requests:[{updateCells:{start:{sheetId:h.sheetId,rowIndex:g.fila-1,columnIndex:24},rows:[{values}],fields:'userEnteredValue'}}]})});
   const verificada=(await leer()).find(r=>r.fila===g.fila);
   exigir(verificada&&identidad(verificada)===identidad(l)&&['ajuste','motivo','justificacion'].every(k=>verificada[k]===l[k]),'GOOGLE_REPORTE_NO_CONFIRMADO');
   info.ajustesPublicados=(info.ajustesPublicados||0)+1;
   break; // recalcular direcciones tras cada escritura remota
  }
 }
}
