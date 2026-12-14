import {pareceCodigoEnCantidad} from '../../public/modelo.mjs';
import {publicarAuxiliaresGoogle} from './auxiliares-google.mjs';
import {respuestaLecturaGoogle,ritmoCompartido} from './lectura-google.mjs';
import {obtenerConector} from './conectores.mjs';
import {datosReporteAutorizado} from './reportes.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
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
  else if(!secuencia(l)||!secuencia(g))motivo='SECUENCIA_REQUIERE_REVISION';
  else if(String(l.ajuste??'0.000000000')!==String(g.ajuste??'0.000000000'))motivo='AJUSTE_DISTINTO';
  else if(campos.some(c=>l[c]!=null&&g[c]!=null&&l[c]!==g[c]))motivo='CAPTURAS_DISTINTAS';
  if(motivo){incidencias.push({...dato,motivo,...(g?{mysql:Object.fromEntries(campos.map(c=>[c,l[c]])),google:Object.fromEntries(campos.map(c=>[c,g[c]]))}:{})});continue;}
  for(const [etapa,c]of campos.entries())if(l[c]==null&&g[c]!=null)entradas.push({...dato,etapa:etapa+1,cantidad:g[c]});else if(l[c]!=null&&g[c]==null)salidas.push({...dato,fila:g.fila,etapa:etapa+1,cantidad:l[c],version:String(l.version)});
 }
 for(const [k,gs]of gm)if(!lm.has(k))for(const g of gs)incidencias.push({sku:g.sku,posicion:g.posicion,motivo:'EXISTENCIA_SOLO_EN_GOOGLE'});
 return {entradas,salidas,incidencias};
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
   let local=await cargar(true);const [reset]=await pool.execute("SELECT resultado FROM ims_nat_evento WHERE inventario_id=? AND tipo='reiniciar' ORDER BY creado_en",[inv.id]),reiniciadas=new Map(reset.map(r=>{const x=JSON.parse(r.resultado);return [x.lineaId,x.desdeEtapa||1];}));
   const base='https://sheets.googleapis.com/v4/spreadsheets/'+inv.archivo;
   const meta=await json(base+'?fields=sheets.properties',{headers}),h=meta.sheets?.find(s=>s.properties.title==='PLANILLA DE CONTEO FISICO')?.properties;exigir(h&&h.gridProperties.rowCount<=10001,'GOOGLE_FORMATO_INVALIDO','Planilla no reconocida.');
   const leer=async()=>{const d=await json(base+'?'+new URLSearchParams({ranges:"'PLANILLA DE CONTEO FISICO'!A1:AD"+h.gridProperties.rowCount,includeGridData:'true',fields:'sheets(data(rowData(values(effectiveValue,formattedValue))))'}),{headers}),rows=d.sheets?.[0]?.data?.[0]?.rowData?.map(r=>r.values||[])||[];
    const gs=interpretarPlanillaGoogle(rows,{archivo:inv.archivo,nombre:local.inventario.codigo_operativo,sede:local.inventario.sede}).grupos;exigir(gs.length===1&&gs[0].codigo===local.inventario.codigo_operativo&&gs[0].fechaInicio===String(local.inventario.fecha_inicio).slice(0,10),'GOOGLE_REFERENCIA_DISCORDANTE','La planilla no corresponde a este inventario.');return gs[0].lineas;};
   let remotas=await leer();
   if(local.inventario.estado==='EN_PROCESO'){let plan=planConteosGoogle(local.filas,remotas,{reiniciadas});info.incidencias=plan.incidencias;info.pendientesEntrada=plan.entradas.length;info.pendientesSalida=plan.salidas.length;
   const porId=new Map(local.filas.map(l=>[l.id,l]));for(const e of plan.entradas.slice(0,200)){const l=porId.get(e.lineaId);if(l[campos[e.etapa-1]]!=null)continue;const guardado=await guardar({pool,principal:p,soloNativos:true,solicitud:{operacionId:uuidEstable('conteo-google',[inv.archivo,l.id,e.etapa,e.cantidad,String(l.version)]),inventarioId:inv.id,lineaId:l.id,versionEsperada:String(l.version),etapa:e.etapa,cantidad:e.cantidad,observacion:l.observacion||'',nuevaPosicion:l.nueva_posicion||''}});l.version=guardado.version;l[campos[e.etapa-1]]=e.cantidad;info.importadas++;info.pendientesEntrada--;}
   // Segunda lectura inmediatamente antes de publicar. No se reemplazan celdas ya capturadas.
   if(plan.salidas.length){remotas=await leer();local=await cargar();plan=planConteosGoogle(local.filas,remotas,{reiniciadas});info.incidencias=plan.incidencias;info.pendientesSalida=plan.salidas.length;const salidas=plan.salidas.slice(0,200);if(salidas.length){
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
