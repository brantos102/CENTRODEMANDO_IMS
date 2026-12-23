// Ejecutar exclusivamente desde el directorio enterprise de la versión activa.
// El operador confirma el plan exacto antes de iniciar una transacción nueva.
import {createHash,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const validar=(ok,m)=>{if(!ok)throw Object.assign(Error(m),{seguro:m});};
const columnas=['conteo_1','conteo_2','conteo_final'];
const clave=l=>JSON.stringify(['sku','posicion','serie','lote','unidad','depot','despacho','partida','categoria','estado_mercancia'].map(k=>String(l[k]??'').trim()));
export function comparar(local,hoja,codigo=''){
 validar(local.length===hoja.length,'Número de filas distinto');
 const indice=new Map(hoja.map(l=>[clave(l),l]));
 validar(indice.size===hoja.length,'Identidad repetida en Sheets');
 const cambios=[];
 for(const l of local){
  const g=indice.get(clave(l));
  validar(g&&['HYCITE','HYCITE2'].includes(l.cliente)&&g.cliente==='HYCITE','Revisar identidad de línea '+l.numero);
  indice.delete(clave(l));
  const entradas=[];
  // Únicamente el C1 discrepante del corte verificado. No descartar etapas ni series.
  const corregir=codigo==='261215_HYCITE'&&Number(l.numero)===95&&l.conteo_1!=null&&g.conteo_1!=null&&l.conteo_1!==g.conteo_1;
  if(corregir)validar(!l.serie&&!g.serie&&!Number(l.ajuste)&&!l.motivo&&!l.justificacion&&
   columnas.slice(1).every(k=>l[k]==null||l[k]===g[k])&&(g.conteo_final==null||g.conteo_2!=null),
   'Línea 95 con serie, ajuste o reconteo incompatible');
  for(const [j,k] of columnas.entries()){
   if(corregir){
    if(g[k]!=null)entradas.push({etapa:j+1,cantidad:g[k]});
    continue;
   }
   if(l[k]===g[k])continue;
   validar(l[k]==null&&g[k]!=null,'Captura distinta en línea '+l.numero+' C'+(j+1));
   entradas.push({etapa:j+1,cantidad:g[k]});
  }
  const ajuste=(l.ajuste??'0.000000000')!==(g.ajuste??'0.000000000');
  if(ajuste)validar((l.ajuste==null||l.ajuste==='0.000000000')&&!l.motivo&&!l.justificacion&&g.motivo==='UBICACION ERRONEA'&&g.justificacion==='RESUELTO GESTION INVENTARIOS','Ajuste distinto en línea '+l.numero);
  const notas={};
  for(const k of ['observacion','nueva_posicion']){
   const origen=String(g[k]??'').trim(),destino=String(l[k]??'').trim();
   if(!origen||destino===origen)continue;
   validar(!destino||(codigo==='261222_HYCITE'&&Number(l.numero)===162&&k==='observacion'),'Texto distinto en línea '+l.numero+' '+k);
   notas[k]=origen;
  }
  if(entradas.length||ajuste||Object.keys(notas).length)cambios.push({l,g,entradas,ajuste,notas,corregir});
 }
 return cambios;
}
export const cortes=[
 ['261215_HYCITE','2026-12-15',165,'a59e81a5ef50588e446eaff1f4010c0cdfc8ef8c4f052a48a8a7156cf12af08b'],
 ['261222_HYCITE','2026-12-23',162,'626f0b47368200485cd5e2089356610b7247a1934854cfbb16e1eeb85fc23623']
];
export function validarHoja(rows,[codigo,fecha,n,huella],archivo,interpretar,resultado){
 const valores=rows.map(r=>r.map(c=>c.effectiveValue?.numberValue??c.effectiveValue?.stringValue??''));
 const lineas=valores.slice(1).filter(x=>x[6]);
 validar(lineas.length===n&&lineas.every(x=>new Date((Math.floor(x[1])-25569)*86400000).toISOString().slice(0,10)===fecha)&&sha(lineas.map(x=>[2,4,6,14,16,17,19,21,22,23,24,25,26].map(k=>String(x[k]??'').trim())))===huella,'El corte de Sheets cambió: '+codigo);
 const {grupos}=interpretar(rows,{archivo,nombre:codigo,sede:'UIO'});
 const [g]=grupos;
 validar(grupos.length===1&&g.codigo===codigo&&g.lineas.length===n&&g.lineas.every(l=>resultado(l).resultado==='CORRECTO'&&![21,22,23,24,25,26,27,28].some(k=>rows[l.fila-1][k]?.userEnteredValue?.formulaValue)),'Revisar resultados o fórmulas: '+codigo);
 return g;
}
async function main(){
 const modulo=r=>import(pathToFileURL(process.cwd()+'/src/'+r+'.mjs'));
 const {crearPoolConteos,guardarConteo}=await modulo('mysql/conteos');
 const {transaccionOperativa,ejecutarOperacion,consultarOperacion}=await modulo('mysql/operacion-nativa');
 const {obtenerConector}=await modulo('centro/conectores');
 const {perfilCentro}=await modulo('centro/servicio');
 const {datosReporteAutorizado}=await modulo('centro/reportes');
 const {interpretarPlanillaGoogle}=await modulo('centro/google-hojas');
 const {resultadoWms,analisisWms}=await modulo('dominio/analisis-wms');
 const revision=process.env.IMS_REVISION_VERIFICADA;
 validar(/^[a-f0-9]{40}$/.test(revision),'Falta la revisión instalada');
 const ruta=process.env.HOME+'/bryan/centro_mando_ims_datos';
 const salud=await (await fetch('http://127.0.0.1:3003/salud')).json();
 validar(salud.revision===revision&&process.cwd()===ruta+'/releases/'+revision+'/enterprise','Comprueba la versión activa');
 const env={};
 for(const file of ['operacion/operacion.env','centro/'+revision+'.env']){
  for(const line of (await readFile(ruta+'/'+file,'utf8')).split('\n')){
   const k=line.indexOf('=');if(k>0)env[line.slice(0,k)]=line.slice(k+1);
  }
 }
 validar(env.MYSQL_DATABASE==='centromando_ims_ensayo'&&env.MYSQL_USER==='ims_cm_operacion','Entorno de operación inesperado');
 const pool=await crearPoolConteos(env),p={actorId:env.IMS_CENTRO_ADMIN_ID,centroHabilitado:true};
 try{
  const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',env.IMS_CENTRO_CLAVE);
  validar(cfg.hojasLectura&&cfg.lecturaProgramada,'Lectura de Sheets desactivada');
  async function json(url,opts){
   const r=await fetch(url,{...opts,redirect:'error',signal:AbortSignal.timeout(45000)});
   validar(r.ok,'Google HTTP '+r.status);return r.json();
  }
  const t=await json('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',client_id:cfg.clienteId,client_secret:cfg.clienteSecreto,refresh_token:cfg.refreshToken})});
  const fuentes=[];
  const corte=cortes.find(x=>x[0]===process.argv[2]);
  validar(corte,'Indica un solo corte autorizado');
  async function comprobar(id,final){
   const a=await consultarOperacion(pool,p,id,{analisis:true});
   const {efectividadUnidades,efectividadRef,efectividadPos}=a.kpis;
   console.log(final?'IMS DESPUÉS':'IMS ANTES',corte[0],a.estado,JSON.stringify({avance:a.avance,efectividadUnidades,efectividadRef,efectividadPos,unidades:a.detalleEfectividad.unidades}));
   if(final)validar(a.estado==='ENTREGADO'&&a.avance.contadas===corte[2]&&a.avance.lineas===corte[2]&&[efectividadUnidades,efectividadRef,efectividadPos].every(x=>Number(x)===100)&&Number(a.detalleEfectividad.unidades.conDiferencia)===0,'Revisar resultado confirmado en base antes de repetir');
  }
  {
   const [rs]=await pool.execute("SELECT i.id,o.archivo FROM ims_op_inventario i JOIN ims_cm_origen_google o ON o.inventario_id=i.id WHERE i.sede='UIO' AND i.codigo_operativo=?",[corte[0]]);
   validar(rs.length===1&&/^[a-zA-Z0-9_-]{20,120}$/.test(rs[0].archivo),'Verificar vínculo único de '+corte[0]);
   const {id,archivo}=rs[0];
   await comprobar(id,false);
   const d=await json('https://sheets.googleapis.com/v4/spreadsheets/'+archivo+'?'+new URLSearchParams({ranges:"'PLANILLA DE CONTEO FISICO'!A:AD",includeGridData:'true',fields:'sheets(data(rowData(values(effectiveValue,formattedValue,userEnteredValue))))'}),{headers:{Authorization:'Bearer '+t.access_token}});
   const rows=d.sheets[0].data[0].rowData.map(r=>r.values||[]);
   fuentes.push({id,archivo,corte,g:validarHoja(rows,corte,archivo,interpretarPlanillaGoogle,resultadoWms)});
  }
  const ejecutar=confirmacion=>transaccionOperativa(pool,p,async c=>{
   const pf=await perfilCentro(c,p,true);
   validar(pf.rol==='ADMIN'&&pf.sedes.includes('UIO')&&!pf.cambiar_clave,'Revisar permisos de administración');
   const planes=[];
   for(const f of fuentes){
    const {id,g,corte}=f;
    const [bloqueo]=await c.execute("SELECT i.id FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id JOIN ims_cm_origen_google o ON o.inventario_id=i.id WHERE i.id=? AND i.sede='UIO' AND i.codigo_operativo=? AND o.archivo=? AND n.borrador=0 AND i.estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO') FOR UPDATE OF i,n FOR SHARE OF o",[id,corte[0],f.archivo]);
    validar(bloqueo.length===1,'Inventario no disponible '+corte[0]);
    await c.execute('SELECT id FROM ims_op_linea WHERE inventario_id=? FOR UPDATE',[id]);
    const {inventario:n,filas,ciego}=await datosReporteAutorizado(c,p,id);
    validar(!ciego&&String(n.fecha_inicio).slice(0,10)===g.fechaInicio,'Revisar fechas o visibilidad '+corte[0]);
    const [permisos]=await c.execute("SELECT rol FROM ims_nat_perfil WHERE inventario_id=? AND actor_id=? FOR SHARE",[id,p.actorId]);
    validar(permisos.length===1&&permisos[0].rol==='SUPERVISOR','Requiere supervisor autorizado en '+corte[0]);
    const cambios=comparar(filas,g.lineas,corte[0]);
    for(const x of cambios.filter(x=>x.corregir)){
     const [series]=await c.execute('SELECT id FROM ims_nat_serie WHERE inventario_id=? AND linea_id=? LIMIT 1 FOR SHARE',[id,x.l.id]);
     validar(!series.length,'Hay una serie física en la línea 95');
    }
    const [resets]=await c.execute("SELECT resultado FROM ims_nat_evento WHERE inventario_id=? AND tipo='reiniciar'",[id]);
    validar(!resets.some(r=>cambios.some(x=>x.l.id===JSON.parse(r.resultado).lineaId)),'Hay reinicios manuales que requieren revisión');
    planes.push({...f,n,cambios});
   }
   const firma=sha(planes);
   if(!confirmacion){
    for(const {n,cambios} of planes)console.log(n.codigo_operativo,n.estado,'Fecha de entrega IMS conservada',n.fecha_entrega,JSON.stringify(cambios.map(({l,g,entradas,ajuste,notas})=>({linea:l.numero,filaSheets:g.fila,antes:[l.conteo_1,l.conteo_2,l.conteo_final],sheets:[g.conteo_1,g.conteo_2,g.conteo_final],
     textos:Object.keys(notas).map(campo=>({campo,ims:l[campo],sheets:notas[campo]})),sku:l.sku,posicion:l.posicion,entradas,ajuste:ajuste?g.ajuste:null}))));
    return firma;
   }
   validar(firma===confirmacion,'Datos modificados durante la revisión');
   for(const {id,corte,cambios,n,archivo,g} of planes){
    const estado=async estado=>{
     const [[v]]=await c.execute('SELECT version FROM ims_nat_inventario WHERE inventario_id=?',[id]);
     const solicitud={operacionId:randomUUID(),inventarioId:id,versionEsperada:String(v.version),estado,
      ...(estado==='ENTREGADO'?{fechaEntrega:n.fecha_entrega||corte[1],confirmarIncompleto:false,justificacionEntrega:'Conciliación con planilla física verificada '+corte[0]}:{motivo:'Conciliación auditada con Google Sheets '+corte[0]})};
     await ejecutarOperacion({pool,principal:p,conexion:c,tipo:'estado',solicitud,legadoCentro:true,claveCentro:env.IMS_CENTRO_CLAVE});
    };
    if(cambios.length&&n.estado!=='EN_PROCESO')await estado('EN_PROCESO');
    for(const {l,g:remota,entradas,ajuste,notas,corregir} of cambios){
     let version=String(l.version);
     if(corregir){
      const [[v]]=await c.execute('SELECT version FROM ims_nat_inventario WHERE inventario_id=?',[id]);
      const r=await ejecutarOperacion({pool,principal:p,conexion:c,tipo:'reiniciar',legadoCentro:true,solicitud:{
       operacionId:randomUUID(),inventarioId:id,versionEsperada:String(v.version),lineaId:l.id,versionLinea:version,
       desdeEtapa:1,motivo:'C1 conciliado con planilla verificada '+corte[0]+' fila '+remota.fila}});
      version=String(r.versionLinea);
     }
     for(const e of entradas){
      const r=await guardarConteo({pool,conexion:c,principal:p,soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:id,lineaId:l.id,versionEsperada:version,...e,observacion:l.observacion||'',nuevaPosicion:l.nueva_posicion||''}});
      version=String(r.version);
     }
     if(Object.keys(notas).length){
      const r=await ejecutarOperacion({pool,principal:p,conexion:c,tipo:'nota',legadoCentro:true,solicitud:{
       operacionId:randomUUID(),inventarioId:id,clienteId:l.cliente_id,lineaId:l.id,versionLinea:version,
       observacion:notas.observacion??l.observacion??'',nuevaPosicion:notas.nueva_posicion??l.nueva_posicion??''}});
      version=String(r.versionLinea);
     }
     if(ajuste){
      const [r]=await c.execute("UPDATE ims_nat_linea SET ajuste=?,motivo=?,justificacion=? WHERE inventario_id=? AND linea_id=? AND COALESCE(ajuste,0)=0 AND motivo='' AND justificacion=''",[remota.ajuste,remota.motivo,remota.justificacion,id,l.id]);
      validar(r.affectedRows===1,'Ajuste concurrente');
      const [v]=await c.execute('UPDATE ims_op_linea SET version=version+1 WHERE id=? AND version=?',[l.id,version]);
      validar(v.affectedRows===1,'Versión distinta');
      await c.execute('UPDATE ims_nat_inventario SET version=version+1 WHERE inventario_id=?',[id]);
     }
     const despues={lineaId:l.id,archivo,fila:remota.fila,huella:corte[3],notas,corregir,ajuste:remota.ajuste,entradas,motivo:remota.motivo,justificacion:remota.justificacion};
     await c.execute("INSERT INTO ims_nat_evento(actor_id,operacion_id,tipo,inventario_id,payload_sha256,resultado,antes,despues) VALUES (?,?,'conciliacion_sheets',?,?,?,?,?)",[p.actorId,randomUUID(),id,sha(despues),JSON.stringify(despues),JSON.stringify(l),JSON.stringify(despues)]);
    }
    const {filas}=await datosReporteAutorizado(c,p,id);
    validar(!comparar(filas,g.lineas).length&&filas.every(l=>resultadoWms(l).resultado==='CORRECTO'),'Resultado inconsistente');
    const a=analisisWms(filas);
    validar(a.avance.contadas===corte[2]&&['efectividadUnidades','efectividadRef','efectividadPos'].every(k=>Number(a.kpis[k])===100),'Efectividad incompleta');
    if(cambios.length||n.estado!=='ENTREGADO')await estado('ENTREGADO');
   }
   return true;
  });
  const firma=await ejecutar(null);
  if(!process.argv[3]){console.log('Solo revisión. Firma del plan:',firma);return;}
  validar(process.argv[3]===firma,'El plan cambió. Sin aplicar.');
  await ejecutar(firma);
  console.log('Transacción confirmada. Verificando Análisis en otra transacción.');
  await comprobar(fuentes[0].id,true);
  console.log(corte[0],'ENTREGADO al 100 % verificado');
 }finally{await pool.end();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error('Detenido:',e.cause?.seguro||e.seguro||e.cause?.code||e.cause?.name||e.codigo||e.code||'Comprobación pendiente');process.exitCode=1;});
