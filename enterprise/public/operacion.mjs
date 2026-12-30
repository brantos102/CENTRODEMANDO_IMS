import {memoriaVista,filtrosRuta} from './presentacion-conteo.mjs';
import {abrirTrazabilidad} from './tablas.mjs';
import {MOTIVOS,JUSTIFICACIONES,categoriaAjuste} from './catalogo-ajustes.mjs';
import {iniciarCamara} from './camara.mjs';
import {prepararCsv,sumaStock,cantidadCsv} from './stock-csv.mjs';
import {formatearCantidad} from './cantidades.mjs';
let revisionAmpliacion;
const $=id=>document.getElementById(id),state={sesion:null,contexto:null,inv:null,cursor:null,ocupado:false,epoch:0};
for(const [id,lista] of [['op-motivo',MOTIVOS],['op-justificacion',JUSTIFICACIONES]])$(id).replaceChildren(new Option('Selecciona una opción',''),...lista.map(x=>new Option(x,x)));
let consultaSerie=null,cursorHistorial=null,historialScope='';
function outbox(){return 'ims_operacion_pendiente_v1_'+state.sesion.usuario.actorId;}
function aviso(s,error=false){
 const modal=$('op-estado')?.closest('dialog[open]');
 if(modal){
  const m=modal.querySelector('[role=alert]')||document.createElement('p');
  m.setAttribute('role','alert');m.className=error?'error':'nota';m.textContent=s;
  $('op-estado').after(m);m.scrollIntoView({block:'nearest'});
 }
 $('op-aviso').textContent=s;$('op-aviso').className=error?'error':'nota';}
async function api(url,body){
 const response=await fetch(url,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000),
  headers:body?{'Content-Type':'application/json','X-IMS-CSRF':state.sesion.csrf}:{},body:body?JSON.stringify(body):undefined});
 let data;try{data=await response.json();}catch{throw Error('Respuesta incompleta. Recupera la confirmación antes de repetir.');}
 if(!response.ok)throw Object.assign(Error(data.mensaje||'No se completó la solicitud.'),{status:response.status,codigo:data.error});return data;
}
function pendiente(){const text=sessionStorage.getItem(outbox());if(!text)return null;const p=JSON.parse(text);return p.actor===state.sesion.usuario.actorId?p:null;}
function controles(){if(!state.sesion)return;for(const id of ['op-inventario','op-series-cliente','op-historial-tipo','op-actualizar','op-camara-abrir'])$(id).disabled=state.ocupado;const existe=!!pendiente();$('op-pendiente').hidden=!existe;for(const b of document.querySelectorAll('form button, #op-depot-guardar'))b.disabled=state.ocupado||existe;}
async function ejecutar(p){
 const result=await api('/api/operacion/'+p.tipo,p.body);
 if(result.ok!==true||result.operacionId!==p.body.operacionId||(p.body.inventarioId&&result.inventarioId!==p.body.inventarioId))throw Error('La respuesta no confirma esta operación.');
 sessionStorage.removeItem(outbox());return result;
}
async function mutar(tipo,body){
 if(pendiente())throw Error('Recupera primero la operación por confirmar.');
 const p={actor:state.sesion.usuario.actorId,tipo,body:{operacionId:crypto.randomUUID(),...body}};
 if(new TextEncoder().encode(JSON.stringify(p.body)).length>15000)throw Error('La solicitud tiene demasiado texto. Reduce la descripción o justificación antes de enviarla.');
 // La contraseña de una cuenta nueva no se escribe en el almacenamiento del navegador.
 const resguardo=tipo==='usuario'?{...p,body:{...p.body,contrasena:undefined},requiereClave:true}:p;
 sessionStorage.setItem(outbox(),JSON.stringify(resguardo));
 try{return await ejecutar(p);}catch(e){if(e.status===400||e.status===409||tipo==='ampliar'&&e.status===403)sessionStorage.removeItem(outbox());throw e;}finally{controles();}
}
async function contexto(seleccion=$('op-inventario').value,vigente=()=>true){
 const data=await api('/api/operacion');if(!vigente())return;if(!Array.isArray(data.ambitos)||!Array.isArray(data.inventarios)||!Array.isArray(data.clientes))throw Error('Contexto incompleto.');
 state.contexto=data;state.inv=null;$('op-lineas').replaceChildren();
 $('op-erp').hidden=!state.sesion.erpDisponible||!data.ambitos.some(r=>['ADMIN','SUPERVISOR'].includes(r.rol));
 $('op-inventario').replaceChildren(new Option('Selecciona un inventario',''),...data.inventarios.map(i=>new Option(i.sede+' · '+i.codigo_operativo+' · '+(i.borrador?'BORRADOR':i.estado),i.id)));
 $('op-inventario').value=seleccion;
 $('op-creacion').hidden=state.sesion.centroDisponible||!data.ambitos.length;$('op-cuentas').hidden=state.sesion.centroDisponible||!data.ambitos.some(r=>r.rol==='ADMIN');
 $('op-sede').replaceChildren(...data.ambitos.map(r=>new Option(r.sede,r.sede)));
 $('op-sede-cuenta').replaceChildren(...data.ambitos.filter(r=>r.rol==='ADMIN').map(r=>new Option(r.sede,r.sede)));
 $('op-clientes').replaceChildren(...data.clientes.map(r=>new Option(r.nombre,r.id)));
 const pendientes=await api('/api/operacion/pendientes');if(!vigente())return;if(!Array.isArray(pendientes.datos))throw Error('Listado de pendientes incompleto.');
 $('op-legado-pendientes').hidden=!pendientes.datos.length;
 $('op-pendiente-origen').replaceChildren(...pendientes.datos.map(r=>new Option(r.sede+' · '+r.cliente+' · '+r.productos+' productos',r.pendienteId)));
 if(seleccion)await detalle(false);else{state.inv=null;$('op-supervision').hidden=true;$('op-series-panel').hidden=true;}
}
function celda(tr,text){const td=document.createElement('td');td.textContent=text;tr.append(td);}
const ajusteDialog=document.createElement('dialog');ajusteDialog.className='ajuste-dialog';ajusteDialog.setAttribute('aria-label','Ajustar línea de inventario');
const ajusteAncla=document.createComment('formulario de ajuste');$('op-ajustar').before(ajusteAncla);document.body.append(ajusteDialog);$('op-ajustar').hidden=true;const abrirAjuste=document.createElement('button');abrirAjuste.type='button';abrirAjuste.textContent='Seleccionar código para ajustar';abrirAjuste.onclick=()=>{if(state.inv)abrirSelectorAjustes(state.inv.id);};ajusteAncla.before(abrirAjuste);const ajusteError=document.createElement('p');ajusteError.setAttribute('role','alert');
const ajusteCerrar=document.createElement('button');ajusteCerrar.type='button';ajusteCerrar.textContent='Cerrar ajuste';ajusteCerrar.onclick=()=>ajusteDialog.close();
ajusteDialog.addEventListener('close',()=>{ajusteAncla.after($('op-ajustar'));$('op-ajustar').hidden=true;});
export function seleccionarAjuste(l){if(!state.inv?.puedeAjustar){aviso('Los tres conteos están completos. Solicita al líder un ajuste auditado con motivo y justificación.',true);return;}if(l.agrupada){abrirSelectorAjustes(state.inv.id,l.sku);return;}if(l.conteo_1==null)return;$('op-linea-ajuste').value=l.id;$('op-version-ajuste').value=l.version;$('op-ajuste-contexto').textContent=l.sku+' · '+(l.posicion||'Sin posición')+' · '+l.cliente;$('op-cantidad-ajuste').value=String(l.ajuste||'0').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');$('op-motivo').value=categoriaAjuste(l.motivo,MOTIVOS)||'';$('op-justificacion').value=categoriaAjuste(l.justificacion,JUSTIFICACIONES)||'';$('op-ajustar').hidden=false;ajusteError.textContent='';ajusteDialog.replaceChildren($('op-ajustar'),ajusteError,ajusteCerrar);if(!ajusteDialog.open)ajusteDialog.showModal();$('op-cantidad-ajuste').focus();}
async function detalle(mas=false,conservarAnalisis=false){if(ajusteDialog.open)ajusteDialog.close();
 const id=$('op-inventario').value;if(!id){state.inv=null;$('op-lineas').replaceChildren();$('op-supervision').hidden=true;$('op-series-panel').hidden=true;return;}const ep=++state.epoch;
 const r=await api('/api/operacion/inventarios/'+id+(mas&&state.cursor?'?cursor='+state.cursor:''));
 if(ep!==state.epoch||$('op-inventario').value!==id)return;
 if(!r.inventario||!Array.isArray(r.lineas))throw Error('Detalle incompleto.');
 const origen=state.sesion.erpCreacionDisponible&&r.lineas.length?await api('/api/erp/inventarios/'+id+'/origen?lineas='+r.lineas.map(l=>l.id).join(',')):{datos:[]};
 if(!Array.isArray(origen.datos)||ep!==state.epoch||$('op-inventario').value!==id)return;
 const procedencias=new Map(origen.datos.map(o=>[o.linea_id,o]));
 state.inv=r.inventario;state.cursor=r.siguiente;document.dispatchEvent(new CustomEvent('ims:inventario',{detail:{id}}));$('op-ir-conteo').href='/ims?inventario='+id;
 actualizarSeries();
 const n=state.inv,supervisor=n.perfiles.length&&n.perfiles.every(p=>p.rol==='SUPERVISOR');
 $('op-supervision').hidden=!supervisor;$('op-cargar').hidden=!n.borrador;$('op-activar').hidden=!n.borrador;
 $('op-modo-series').hidden=!n.puedeAutorizarSeries||n.estado!=='EN_PROCESO'||n.borrador;
 $('op-series-modo-guardar').textContent=n.acumulado?'Desactivar y volver a exigir series':'Habilitar conteo por cantidad';
 $('op-visibilidad').hidden=!n.puedeConfigurarCantidades;$('op-depot').checked=n.mostrarDepot;for(const e of [$('op-depot').closest('label'),$('op-depot-guardar')])e.hidden=!n.puedeConfigurarCantidades;ajusteAncla.parentElement.hidden=!n.puedeAjustar;$('op-retirar').closest('details').hidden=!n.puedeReiniciar;
 $('op-estado').hidden=n.estado==='CERRADO_SIN_CONSOLIDAR'&&!n.puedeCerrarSinConsolidar;for(const o of $('op-destino').options)o.hidden=o.value==='CERRADO_SIN_CONSOLIDAR'&&!n.puedeCerrarSinConsolidar;sincronizarCierre();
 $('op-detalle').textContent=n.codigo+' · '+n.estado+' · versión '+n.version+(n.borrador?' · Stock por activar':'');
 const clientes=n.perfiles.map(p=>{const c=state.contexto.clientes.find(c=>c.id===p.cliente_id);return new Option(c?.nombre||p.cliente_id,p.cliente_id);});
 configurarAmpliacion(n,clientes,mas);
 $('op-cliente-csv').replaceChildren(...clientes.map(o=>o.cloneNode(true)));$('op-cli-permiso').replaceChildren(...clientes);
 if(!mas){$('op-lineas').replaceChildren();if(!conservarAnalisis)$('op-kpis').replaceChildren();$('op-ajustar').reset();$('op-ajuste-contexto').textContent='Selecciona Revisar ajuste en la línea que deseas corregir.';}
 for(const l of r.lineas){const tr=document.createElement('tr');
  const erp=procedencias.get(l.id);
  const sku=document.createElement('a');sku.textContent=l.numero+' · '+l.sku;sku.href='/ims?'+new URLSearchParams({inventario:id,sku:l.sku,posicion:l.posicion||''});const tdSku=document.createElement('td');tdSku.append(sku);tr.append(tdSku);celda(tr,l.cliente+' · '+(l.posicion||'—')+(erp?'\nCuenta ERP: '+erp.etiqueta+' · '+erp.codigo_cliente_erp:''));
  celda(tr,[l.conteo_1,l.conteo_2,l.conteo_final].map(formatearCantidad).join(' / '));
  celda(tr,Object.hasOwn(l,'depot')?[l.depot,l.fisico,l.desfase].map(formatearCantidad).join(' / '):'Conteo ciego');tr.lastChild.append(document.createElement('br'),document.createTextNode(l.resultado||(l.conteo_1===null?'PENDIENTE':'CONTADO')));const accion=document.createElement('td'),version=document.createElement('small');version.textContent='Versión '+l.version;accion.append(version);if(n.puedeAjustar&&['EN_PROCESO','EN_VALIDACION'].includes(n.estado)){const b=document.createElement('button');b.type='button';b.textContent='Revisar ajuste';b.disabled=l.conteo_1==null;b.title=b.disabled?'Completa C1 para ajustar':'';b.onclick=()=>seleccionarAjuste(l);accion.append(b);}if(n.puedeReiniciar&&n.estado==='EN_PROCESO'&&[l.conteo_1,l.conteo_2,l.conteo_final].some(v=>v!==null)){
   const reiniciar=document.createElement('button');reiniciar.type='button';reiniciar.textContent='Anular y reiniciar conteos';
   reiniciar.onclick=()=>{const motivo=prompt('Se reiniciarán C1, C2, C3 y el ajuste de '+l.sku+' en '+l.posicion+'. Escribe el motivo. El historial conservará los valores anteriores.');if(!motivo)return;void anularLinea(l,motivo,1);};accion.append(reiniciar);
  }tr.append(accion);$('op-lineas').append(tr);
 }
 $('op-mas').hidden=!state.cursor;
}
async function anularLinea(f,motivo,desdeEtapa){
 if(state.ocupado){aviso('Hay una operación en curso. Espera su confirmación.',true);return;}
 const dlg=document.createElement('dialog'),t=document.createElement('h3'),msg=document.createElement('p'),cerrar=document.createElement('button');
 dlg.className='ajuste-dialog';dlg.setAttribute('aria-label','Estado de anulación');t.textContent='Anulando · '+f.sku+' · '+f.posicion;msg.setAttribute('role','status');msg.textContent='Esperando confirmación de IMS…';
 cerrar.type='button';cerrar.textContent='Cerrar';cerrar.onclick=()=>dlg.close();dlg.onclose=()=>dlg.remove();dlg.append(t,msg,cerrar);document.body.append(dlg);dlg.showModal();
 let confirmado=false;
 await tarea(async()=>{
  try{
   const r=await mutar('reiniciar',{...solicitud(),lineaId:f.id,versionLinea:f.version,motivo,desdeEtapa});
   confirmado=true;t.textContent='Anulación confirmada en IMS';
   msg.textContent=(desdeEtapa===2?'C1 conservado. C2 y C3 anulados.':'Conteos anulados.')+' Actualizando la tabla. Si hay planilla vinculada, verifica su sincronización en el estado de Sheets.';
   if(state.inv?.id!==r.inventarioId)return;
   state.inv.version=r.version;
   if(state.sesion.centroDisponible){
    const hoja=document.createElement('p');hoja.textContent='Consultando estado de Sheets…';dlg.insertBefore(hoja,cerrar);
    const actualizar=e=>{if(e.detail.id===r.inventarioId)hoja.textContent=e.detail.mensaje;};
    document.addEventListener('ims:estado-hoja',actualizar);
    dlg.addEventListener('close',()=>document.removeEventListener('ims:estado-hoja',actualizar),{once:true});
    if(!dlg.open)document.removeEventListener('ims:estado-hoja',actualizar);
   }
   document.dispatchEvent(new Event('ims:actualizar-capturas'));
   await Promise.all([detalle(false,true),refrescarAnalisis?.()]);
   msg.textContent=msg.textContent.replace('Actualizando la tabla. ','');
  }catch(e){t.textContent=confirmado?'Anulada en IMS · actualización pendiente':'Anulación sin confirmar';msg.textContent=e.message;throw e;}
 },{actualizar:false,mensaje:'Anulación confirmada en IMS. Revisa el estado de Sheets.'});
}
async function tarea(fn,{mensaje='Operación confirmada.',actualizar=true}={}){if(state.ocupado)return;state.ocupado=true;controles();try{await fn();aviso(mensaje);if(actualizar)document.dispatchEvent(new Event('ims:actualizar-capturas'));}catch(e){aviso(e.message,true);if(ajusteDialog.open)ajusteError.textContent=e.message;}finally{state.ocupado=false;controles();}}
function formulario(id,fn){$(id).addEventListener('submit',e=>{e.preventDefault();tarea(fn);});}
function solicitud(){if(!state.inv)throw Error('Selecciona un inventario.');return {inventarioId:state.inv.id,versionEsperada:state.inv.version};}
formulario('op-crear',async()=>{
 const r=await mutar('crear',{sede:$('op-sede').value,codigo:$('op-codigo').value,clientes:[...$('op-clientes').selectedOptions].map(o=>o.value),fechaInicio:$('op-fecha').value,
 fechaProgramada:$('op-programada').value,responsable:$('op-responsable').value});await contexto(r.inventarioId);
});
formulario('op-iniciar-pendiente',async()=>{
 const r=await mutar('iniciar-pendiente',{pendienteId:$('op-pendiente-origen').value,codigo:$('op-pendiente-codigo').value,fechaInicio:$('op-pendiente-fecha').value});await contexto(r.inventarioId);
});
formulario('op-cargar',async()=>{
 if(!state.inv?.borrador)throw Error('Selecciona un borrador.');const f=$('op-csv').files[0];if(!f||f.size>24*1024*1024)throw Error('Selecciona un CSV de hasta 24 MB.');
 const rows=prepararCsv(await f.text(),{clienteId:$('op-cliente-csv').value,formato:$('op-formato').value});
 // Comprobar todos los clientes y series antes del primer envío.
 for(const r of rows){if(!state.inv.perfiles.some(p=>p.cliente_id===r.clienteId)||!r.sku|| (r.serie&&!['0','N/A'].includes(r.serie.toUpperCase())&&r.depot!=='1.000000000'))throw Error('Cliente, producto o cantidad de serie inválidos.');}
 const lotes=[];let lote=[];
 for(const row of rows){
  const candidato=[...lote,row];
  const bytes=new TextEncoder().encode(JSON.stringify({...solicitud(),filas:candidato})).length;
  if(candidato.length>10||bytes>14500){if(!lote.length)throw Error('Una línea excede el tamaño permitido. Reduce su descripción.');lotes.push(lote);lote=[];}
  lote.push(row);
  if(new TextEncoder().encode(JSON.stringify({...solicitud(),filas:lote})).length>14500)throw Error('Una línea excede el tamaño permitido. Reduce su descripción.');
 }
 if(lote.length)lotes.push(lote);
 let confirmadas=0;
 for(const filas of lotes){
  const r=await mutar('lineas',{...solicitud(),filas});state.inv.version=r.version;confirmadas+=filas.length;aviso('Stock confirmado: '+confirmadas+' / '+rows.length+' filas.');
 }
 $('op-total-filas').value=rows.length;$('op-total-depot').value=sumaStock(rows);await detalle();
});
formulario('op-activar',async()=>{await mutar('activar',{...solicitud(),filasEsperadas:Number($('op-total-filas').value),depotEsperado:$('op-total-depot').value});await contexto();});
formulario('op-asignar',async()=>{await mutar('asignar',{...solicitud(),actorId:$('op-actor').value,clienteId:$('op-cli-permiso').value,rol:$('op-rol').value});await detalle();});
function sincronizarCierre(){const cerrado=['CERRADO_SIN_CONSOLIDAR','ENTREGADO'].includes(state.inv?.estado),cierre=cerrado||$('op-destino').value==='CERRADO_SIN_CONSOLIDAR';$('op-cierre-label').hidden=!cierre;$('op-cierre-nota').hidden=!cierre;$('op-cierre-motivo').required=cierre;if(cerrado)$('op-destino').value='EN_PROCESO';}
$('op-destino').onchange=sincronizarCierre;
formulario('op-estado',async()=>{const b={...solicitud(),estado:$('op-destino').value};if(b.estado==='CERRADO_SIN_CONSOLIDAR'||['CERRADO_SIN_CONSOLIDAR','ENTREGADO'].includes(state.inv.estado))b.motivo=$('op-cierre-motivo').value;if(b.estado==='ENTREGADO'){b.asuntoEntrega=$('op-entrega-asunto').value;b.justificacionEntrega=$('op-entrega-justificacion').value;b.fechaEntrega=$('op-entrega').value;b.confirmarIncompleto=$('op-incompleto').checked;}try{await mutar('estado',b);}catch(e){
 if(e.codigo==='PREENTREGA_REQUERIDA'){
  if(confirm(e.message))await mutar('estado',{...b,confirmarIncompleto:true,confirmarDiferencias:true});
  else if(state.inv.estado!=='EN_VALIDACION')await mutar('estado',{...solicitud(),estado:'EN_VALIDACION'});
  $('op-estado').closest('dialog')?.close();await contexto();return;
 }
 if(e.codigo==='CONFIRMACION_REQUERIDA'){
  $('op-incompleto').closest('label').hidden=false;
  $('op-incompleto').focus();
 }
 throw e;
}$('op-estado').closest('dialog')?.close();await contexto();});
formulario('op-retirar',async()=>{await mutar('retirar',{...solicitud(),codigo:$('op-retirar-codigo').value,motivo:$('op-retirar-motivo').value});await detalle();});
formulario('op-ajustar',async()=>{await mutar('ajustar',{...solicitud(),lineaId:$('op-linea-ajuste').value,versionLinea:$('op-version-ajuste').value,ajuste:$('op-cantidad-ajuste').value,motivo:$('op-motivo').value,justificacion:$('op-justificacion').value});await detalle();});
formulario('op-usuario-crear',async()=>{
 const body={sede:$('op-sede-cuenta').value,correo:$('op-correo-nuevo').value,nombre:$('op-nombre-nuevo').value,contrasena:$('op-clave-nueva').value};$('op-clave-nueva').value='';
 const r=await mutar('usuario',body);$('op-cuenta-resultado').textContent=r.correo+' · ID: '+r.actorId+' · Sin permisos hasta asignar.';
});
$('op-series-modo-guardar').onclick=()=>{
 const activo=!state.inv.acumulado;
 if(confirm(state.inv.codigo+' · '+(activo?'¿Permitir a los operarios contar por cantidad sin comprobar las series?':'¿Desactivar el conteo por cantidad para las siguientes capturas?')))void tarea(async()=>{
  await mutar('modo_series',{...solicitud(),activo});await detalle();
 });
};
$('op-depot-guardar').addEventListener('click',()=>tarea(async()=>{const visible=$('op-depot').checked;
 await mutar('depot',{...solicitud(),visible});await detalle();
 document.dispatchEvent(new CustomEvent('ims:modo-guardado',{detail:{id:state.inv.id,visible:state.inv.mostrarDepot}}));}));
let refrescarAnalisis=null,analisisOcupado=false;setInterval(async()=>{if(document.hidden||analisisOcupado||!$('op-kpis').getClientRects().length||!refrescarAnalisis)return;analisisOcupado=true;try{await refrescarAnalisis();}finally{analisisOcupado=false;}},10000);
$('op-analisis').addEventListener('click',()=>tarea(async()=>{const id=state.inv?.id;if(!id)throw Error('Selecciona un inventario.');const r=await api('/api/operacion/inventarios/'+id+'/analisis');
 if(state.inv?.id!==id)return;if(r.referencia!=='ITSANET_IMS_WMS_V124'||!r.kpis||!r.avance)throw Error('Análisis incompleto.');
 const contenedor=$('op-kpis'),crear=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=String(t);return e;},resumen=crear('p','Exactitud WMS · avance del conteo físico '+r.avance.contadas+'/'+r.avance.lineas+' líneas ('+r.avance.porcentaje+'%).');
 const acciones=crear('div');acciones.className='wms-tools';if(state.sesion.centroDisponible){const pdf=crear('a','EXPORTAR A PDF');pdf.href='/api/centro/inventarios/'+id+'/pdf';pdf.className='boton primario';acciones.append(pdf);const excel=crear('a','DESCARGAR XLSX');excel.href='/api/centro/inventarios/'+id+'/excel';excel.className='boton';acciones.append(excel);}
 const tarjetas=crear('div');tarjetas.className='wms-avance';for(const [titulo,valor]of [['Exactitud de unidades',String(r.kpis.efectividadUnidades).replace('.',',')+'%'],['Exactitud de referencias',String(r.kpis.efectividadRef).replace('.',',')+'%'],['Exactitud de posiciones',String(r.kpis.efectividadPos).replace('.',',')+'%'],['Unidades teóricas',formatearCantidad(r.kpis.uniTotal)],['Referencias validadas',r.kpis.refValidadas+' / '+r.kpis.refTotal],['Referencias con diferencia',r.referenciasConDiferencia??'—']]){const d=crear('div');d.append(crear('span',titulo),crear('strong',valor));tarjetas.append(d);}
 const efectividad=crear('div');efectividad.className='ims-efectividades';
 const pintarEfectividad=datos=>{efectividad.replaceChildren();for(const [key,titulo,kpi]of [['unidades','Unidades','efectividadUnidades'],['referencias','Referencias','efectividadRef'],['posiciones','Posiciones','efectividadPos']]){const box=crear('section'),pct=datos.kpis[kpi],barra=crear('meter');barra.min=0;barra.max=100;barra.value=Math.max(0,Math.min(100,Number(pct)));barra.setAttribute('aria-label','Efectividad '+titulo);box.append(crear('h3','Efectividad · '+titulo),crear('strong',String(pct).replace('.',',')+'%'),barra);const d=datos.detalleEfectividad?.[key];if(d){const dl=crear('dl');for(const [campo,etiqueta]of [['total','Totales a contar'],['validadas','Validadas'],['conDiferencia','Con diferencia'],['faltantes','Faltantes'],['sobrantes','Sobrantes']])dl.append(crear('dt',etiqueta),crear('dd',formatearCantidad(d[campo])));box.append(dl);}efectividad.append(box);}};pintarEfectividad(r);
 const graficas=crear('div');graficas.className='ims-graficas';function barra(t,v,max){const box=crear('div'),label=crear('p',t+' · '+formatearCantidad(v)),meter=crear('meter');meter.min=0;meter.max=Math.max(1,max);meter.value=Math.min(meter.max,Math.max(0,Number(v)));meter.setAttribute('aria-label',t);box.append(label,meter);return box;}
 const errores=crear('section');errores.append(crear('h3','Distribución de errores'),barra('Faltantes',r.faltantes??0,Math.max(r.faltantes??0,r.sobrantes??0)),barra('Sobrantes',r.sobrantes??0,Math.max(r.faltantes??0,r.sobrantes??0)));const criticos=crear('section');criticos.append(crear('h3','Top 5 SKU críticos · unidades de diferencia absoluta'));const top=r.topCriticos||[],max=Math.max(1,...top.map(x=>Number(x.unidades)));for(const x of top)criticos.append(barra(x.sku,x.unidades,max));if(!top.length)criticos.append(crear('p','Sin diferencias calculadas.'));graficas.append(errores,criticos);for(const [tipo,titulo]of [['motivos','Motivos de ajustes'],['justificaciones','Justificaciones']]){const box=crear('section');box.append(crear('h3',titulo));for(const item of r.categorias?.[tipo]||[])box.append(barra(item.nombre+' · '+item.porcentaje+'%',item.lineas,r.avance.lineas));if(!(r.categorias?.[tipo]||[]).length)box.append(crear('p','Sin categorías registradas.'));graficas.append(box);}
 const reporte=crear('section'),busqueda=crear('input'),filtro=crear('select'),posicion=crear('input'),tabla=crear('table'),head=crear('thead'),tr=crear('tr'),body=crear('tbody'),cuenta=crear('p'),mas=crear('button','Más resultados');
 reporte.className='ims-resultados';tabla.dataset.sinBusqueda='true';reporte.append(crear('h3','Resultados y acciones por línea'));busqueda.type='search';busqueda.maxLength=120;busqueda.placeholder='SKU, posición o descripción';busqueda.setAttribute('aria-label','Buscar discrepancias');filtro.setAttribute('aria-label','Filtrar resultado');filtro.append(...[['','Todos los resultados'],['NOVEDADES','Novedades · ocultar correctos'],['FALTANTE','Faltantes'],['SOBRANTE','Sobrantes'],['PENDIENTE','Pendientes de contar'],['CORRECTO','Correctos']].map(([v,t])=>new Option(t,v)));
 const campos=['Posición','SKU','Descripción','Resultado','Conteo 1 (C1)','Conteo 2 (C2)','Final (C3)','Stock teórico','Físico','Diferencia','Acciones'];
 for(const t of campos){const th=crear('th',t);th.scope='col';tr.append(th);}head.append(tr);tabla.append(head,body);
 let sec=0,timer,cursor='';const memoria=memoriaVista(state.sesion.usuario.actorId,id,'analisis');
 const guardado={q:'',resultado:'',...memoria.leer()};
 const ruta=filtrosRuta(guardado.ruta||{},()=>{filtro.value='';void cargar();});
 reporte.append(ruta.caja,crear('small','Los filtros se aplican al detalle. Los indicadores corresponden al inventario completo.'));busqueda.value=guardado.q;filtro.value=guardado.resultado;
 const pintar=(datos,ampliar=false)=>{
  if(!ampliar)body.replaceChildren();
  for(const f of datos.resultados||[]){const tr=crear('tr');tr.dataset.resultado=f.resultado;for(const [i,v]of [f.posicion,f.sku,f.descripcion,f.resultado,...[f.conteo_1,f.conteo_2,f.conteo_final,f.depot,f.fisico,f.desfase].map(formatearCantidad)].entries()){const td=crear('td');if(i===3){const badge=crear('span',v);badge.className='resultado-badge '+String(v).toLowerCase();td.append(badge);}else td.textContent=v??'—';td.dataset.rotulo=campos[i];tr.append(td);}const td=crear('td'),revisar=crear('a','Ir al conteo →');revisar.href='/ims?'+new URLSearchParams({inventario:id,sku:f.sku,posicion:f.posicion||''});if(location.pathname==='/ims')revisar.onclick=e=>{e.preventDefault();document.dispatchEvent(new CustomEvent('ims:contar-posicion',{detail:{inventarioId:id,posicion:f.posicion,sku:f.sku}}));};const detalle=crear('button','Ver detalle');detalle.type='button';detalle.onclick=()=>detalleLinea(f);const traza=crear('button','Revisar trazabilidad');traza.type='button';traza.onclick=()=>abrirTrazabilidad({inventario:id,api,buscarInicial:f.sku});td.append(detalle,revisar,traza);
   if(state.inv?.puedeAjustar&&['EN_PROCESO','EN_VALIDACION'].includes(state.inv.estado)){const ajustar=crear('button','Ajustar');ajustar.type='button';ajustar.disabled=f.conteo_1==null;ajustar.title=ajustar.disabled?'Registra C1 antes de ajustar':'Ajuste auditado con motivo y justificación';ajustar.onclick=()=>seleccionarAjuste(f);td.append(ajustar);}
   if(state.inv?.puedeReiniciar&&state.inv.estado==='EN_PROCESO'&&[f.conteo_1,f.conteo_2,f.conteo_final].some(v=>v!==null)){for(const desdeEtapa of (f.conteo_2!=null&&f.conteo_1!=null?[2,1]:[1])){
    const titulo=desdeEtapa===2?'Anular C2 y C3':'Anular todos los conteos';
    const reset=crear('button',titulo);reset.type='button';
    reset.onclick=()=>{const motivo=prompt(titulo+' · '+f.sku+' en '+f.posicion+' · C1: '+f.conteo_1+' / C2: '+(f.conteo_2??'—')+' / C3: '+(f.conteo_final??'—')+'\n'+(desdeEtapa===2?'Se conserva C1. ':'Se elimina también C1. ')+'Se retira el ajuste y se conserva la auditoría. Sheets se actualizará al sincronizar si los valores coinciden. Motivo (mínimo 10 caracteres):');
     if(!motivo)return;void anularLinea(f,motivo,desdeEtapa);};
    td.append(reset);
   }}tr.append(td);body.append(tr);
  }
  cursor=datos.siguienteResultados||'';mas.hidden=!cursor;cuenta.textContent=body.rows.length+' / '+(datos.coincidencias??datos.avance.lineas)+' coincidencias · '+datos.avance.lineas+' líneas en el inventario. C1, C2 y C3 muestran capturas registradas; — indica pendiente.';
 };
 const actualizarResumen=datos=>{
  pintarEfectividad(datos);
  resumen.textContent='Actualizado '+new Date().toLocaleTimeString('es')+' · Exactitud WMS · avance del conteo físico '+datos.avance.contadas+'/'+datos.avance.lineas+' líneas ('+datos.avance.porcentaje+'%).';
  const valores=[String(datos.kpis.efectividadUnidades).replace('.',',')+'%',String(datos.kpis.efectividadRef).replace('.',',')+'%',String(datos.kpis.efectividadPos).replace('.',',')+'%',formatearCantidad(datos.kpis.uniTotal),datos.kpis.refValidadas+' / '+datos.kpis.refTotal,datos.referenciasConDiferencia??'—'];
  tarjetas.querySelectorAll('strong').forEach((e,i)=>e.textContent=valores[i]);
  const botones=[...errores.querySelectorAll('button')];errores.replaceChildren(crear('h3','Distribución de errores'),barra('Faltantes',datos.faltantes??0,Math.max(datos.faltantes??0,datos.sobrantes??0)),barra('Sobrantes',datos.sobrantes??0,Math.max(datos.faltantes??0,datos.sobrantes??0)),...botones);
  const lista=datos.topCriticos||[],limite=Math.max(1,...lista.map(x=>Number(x.unidades)));criticos.replaceChildren(crear('h3','Top 5 SKU críticos · unidades de diferencia absoluta'));
  for(const x of lista){const b=crear('button','Revisar '+x.sku);b.type='button';b.onclick=()=>{busqueda.value=x.sku;filtro.value='';void cargar();reporte.scrollIntoView({block:'start'});};criticos.append(barra(x.sku,x.unidades,limite),b);}if(!lista.length)criticos.append(crear('p','Sin diferencias calculadas.'));
  for(const [i,tipo]of ['motivos','justificaciones'].entries()){const box=graficas.children[i+2],titulo=box.firstElementChild;box.replaceChildren(titulo);for(const item of datos.categorias?.[tipo]||[])box.append(barra(item.nombre+' · '+item.porcentaje+'%',item.lineas,datos.avance.lineas));if(!(datos.categorias?.[tipo]||[]).length)box.append(crear('p','Sin categorías registradas.'));}
 };
 const cargar=async(ampliar=false)=>{memoria.guardar({q:busqueda.value,resultado:filtro.value,ruta:ruta.leer()});const turno=++sec;try{const d=await api('/api/operacion/inventarios/'+id+'/analisis?'+new URLSearchParams({ruta:JSON.stringify(ruta.leer()),q:busqueda.value,resultado:filtro.value,cursor:ampliar?cursor:''}));if(turno!==sec||state.inv?.id!==id)return;actualizarResumen(d);pintar(d,ampliar);}catch(e){if(turno===sec)cuenta.textContent=e.message;}};
 busqueda.oninput=()=>{clearTimeout(timer);sec++;timer=setTimeout(()=>void cargar(),450);};filtro.onchange=()=>{ruta.desmarcar();void cargar();};mas.type='button';mas.onclick=()=>void cargar(true);
 for(const [i,v]of ['FALTANTE','SOBRANTE'].entries()){const b=crear('button','Ver '+v.toLowerCase()+'s');b.type='button';b.onclick=()=>{ruta.desmarcar();filtro.value=v;void cargar();reporte.scrollIntoView({block:'start'});};errores.append(b);}
 for(const x of top){const b=crear('button','Revisar '+x.sku);b.type='button';b.onclick=()=>{busqueda.value=x.sku;filtro.value='';void cargar();reporte.scrollIntoView({block:'start'});};criticos.append(b);}
 const scroll=crear('div');scroll.className='tabla-scroll';scroll.append(tabla);const filtros=crear('div');filtros.className='resultados-filtros';const elegir=crear('button','Buscar código para ajustar');elegir.type='button';elegir.hidden=!state.inv?.puedeAjustar;elegir.onclick=()=>abrirSelectorAjustes(id);filtros.append(busqueda,filtro,elegir);reporte.append(filtros,cuenta,scroll,mas);contenedor.replaceChildren(resumen,acciones,efectividad,tarjetas,graficas,reporte);refrescarAnalisis=async()=>{if(state.inv?.id!==id||!reporte.isConnected)return;const turno=++sec;try{const d=await api('/api/operacion/inventarios/'+id+'/analisis?'+new URLSearchParams({ruta:JSON.stringify(ruta.leer()),q:busqueda.value,resultado:filtro.value}));if(turno!==sec||state.inv?.id!==id||!reporte.isConnected)return;
 const objetivo=body.rows.length;while(d.siguienteResultados&&d.resultados.length<objetivo){const extra=await api('/api/operacion/inventarios/'+id+'/analisis?'+new URLSearchParams({ruta:JSON.stringify(ruta.leer()),q:busqueda.value,resultado:filtro.value,cursor:d.siguienteResultados}));if(turno!==sec||state.inv?.id!==id||!reporte.isConnected)return;d.resultados.push(...extra.resultados);d.siguienteResultados=extra.siguienteResultados;}
 actualizarResumen(d);pintar(d);}catch(e){if(turno===sec&&reporte.isConnected){resumen.textContent='Actualización pendiente: '+e.message;if(e.status===403||e.status===401){efectividad.replaceChildren();tarjetas.replaceChildren();graficas.replaceChildren();body.replaceChildren();refrescarAnalisis=null;}}}};pintar(r);if(busqueda.value||filtro.value||Object.keys(ruta.leer()).length)await cargar();
 if(state.sesion.centroDisponible){try{const d=await api('/api/centro/documentos-inventario?inventario='+id);if(state.inv?.id!==id)return;if(d.origenSheets){const link=crear('a','Abrir Google Sheets original ↗');link.href=d.origenSheets;link.target='_blank';link.rel='noopener';link.className='boton';acciones.append(link);}if(!d.conteoCiego&&['ADMIN','LIDER'].includes(document.body.dataset.rolInterfaz)){const b=crear('button',d.origenSheets?'Actualizar permisos del equipo en Google':'Crear planilla en Google Sheets');b.type='button';let trabajoPendiente=null;b.onclick=async()=>{b.disabled=true;try{const j=trabajoPendiente||await api('/api/centro/trabajos',{operacionId:crypto.randomUUID(),tipo:'PLANILLA_GOOGLE',inventarioId:id});trabajoPendiente=j;const inicio=Date.now();let job;for(let intento=0;intento<150;intento++){if(state.inv?.id!==id||!b.isConnected)return;job=await api('/api/centro/trabajos/'+j.trabajoId);b.textContent='Sheets · '+(job.estado==='PENDIENTE'?'En cola':job.estado==='EJECUTANDO'?'Procesando':job.estado)+' · '+Math.floor((Date.now()-inicio)/1000)+' s de consulta';if(['COMPLETO','ERROR','CANCELADO'].includes(job.estado))break;await new Promise(r=>setTimeout(r,intento<10?1500:4000));}if(['ERROR','CANCELADO'].includes(job.estado)){trabajoPendiente=null;throw Error((job.resultado?.mensaje||'No se confirmó la planilla.')+' · Trabajo '+j.trabajoId);}if(job.estado!=='COMPLETO'){aviso('Planilla sin confirmar. Estado: '+job.estado+' · Trabajo '+j.trabajoId+'. Consulta este mismo trabajo antes de solicitar otra copia.');b.textContent='Consultar creación pendiente';b.disabled=false;return;}trabajoPendiente=null;const a=crear('a','Abrir planilla Google Sheets ↗');a.href=job.resultado.url;a.target='_blank';a.rel='noopener';a.className='boton';b.replaceWith(a);const info=crear('p',job.resultado.equipoGoogle?.pendiente?job.resultado.equipoGoogle.mensaje:'Planilla disponible. '+(job.resultado.equipoGoogle?'Permisos de editor del equipo verificados.':''));info.setAttribute('role','status');acciones.append(info);if(job.resultado.nota)acciones.append(crear('p',job.resultado.nota));}catch(e){aviso(e.message,true);b.textContent=trabajoPendiente?'Consultar creación pendiente':'Reintentar planilla Google';b.disabled=false;}};acciones.append(b);}}catch(e){aviso(e.message,true);}}


},{mensaje:'Análisis actualizado.',actualizar:false}));
$('op-actualizar').addEventListener('click',()=>tarea(()=>contexto(),{mensaje:'Inventarios actualizados.',actualizar:false}));$('op-inventario').addEventListener('change',()=>tarea(async()=>{await detalle();setTimeout(()=>{if(state.inv&&!state.inv.conteoCiego)$('op-analisis').click();},0);},{mensaje:'Inventario consultado.',actualizar:false}));$('op-mas').addEventListener('click',()=>tarea(()=>detalle(true),{mensaje:'Líneas actualizadas.',actualizar:false}));
$('op-reintentar').addEventListener('click',()=>tarea(async()=>{const p=pendiente();if(!p)return;if(p.requiereClave){p.body.contrasena=$('op-clave-nueva').value;$('op-clave-nueva').value='';if(!p.body.contrasena)throw Error('Escribe otra vez la misma contraseña nueva para recuperar la cuenta.');}const r=await ejecutar(p);await contexto(r.inventarioId||$('op-inventario').value);}));
let cerrarCaptura=null,camaraEpoch=0;
function cerrarCamara(){camaraEpoch++;cerrarCaptura?.();cerrarCaptura=null;$('op-camara').hidden=true;}
$('op-camara-abrir').addEventListener('click',async()=>{
 if(state.ocupado)return;cerrarCamara();const ep=camaraEpoch;$('op-camara').hidden=false;
 try{
  const cerrar=await iniciarCamara($('op-camara-video'),{alLeer:valor=>{if(ep!==camaraEpoch)return;cerrarCamara();$('op-serie').value=valor;limpiarSerie();$('op-serie-consultar').requestSubmit();},alFallar:e=>{if(ep===camaraEpoch){cerrarCamara();aviso(e.message,true);}}});
  if(ep!==camaraEpoch)cerrar();else cerrarCaptura=cerrar;
 }catch(e){if(ep===camaraEpoch){cerrarCamara();aviso(e.message,true);}}
});
$('op-camara-cerrar').addEventListener('click',cerrarCamara);addEventListener('pagehide',cerrarCamara);document.addEventListener('visibilitychange',()=>{if(document.hidden)cerrarCamara();});
function informarPosicionSerie(){
 const informe=$('op-serie-informe'),actual=$('ims-series-dialog')?.dataset.posicion||'';
 const lineas=consultaSerie.coincidencias.filter(l=>!$('op-serie-linea').value||l.id===$('op-serie-linea').value);
 const posiciones=[...new Set(lineas.map(l=>l.posicion||'Sin posición'))];
 const distinta=!!actual&&posiciones.length>0&&!posiciones.some(p=>p.trim().toUpperCase()===actual.trim().toUpperCase());
 document.dispatchEvent(new CustomEvent('ims:sonido',{detail:distinta||consultaSerie.duplicada||consultaSerie.coincidenciasTruncadas||!lineas.length?'error':'lectura'}));
 informe.classList.toggle('serie-otra',distinta);
 $('op-serie-verificar').hidden=!distinta;
 $('op-serie-verificada').checked=false;
 if(distinta)$('op-serie-posicion').value='';
 informe.textContent=[distinta?'Atención, estás en '+actual+'. La serie corresponde a otra posición.':'',posiciones.length?'Ubicación en IMS · '+posiciones.join(' / '):'',consultaSerie.mensaje].filter(Boolean).join(' ');
 if(distinta)informe.scrollIntoView({block:'nearest'});
}
$('op-serie-linea').addEventListener('change',()=>{$('op-serie-posicion').value=consultaSerie?.coincidencias.find(l=>l.id===$('op-serie-linea').value)?.posicion||'';if(consultaSerie)informarPosicionSerie();});
function limpiarSerie(){consultaSerie=null;$('op-serie-informe').classList.remove('serie-otra');$('op-serie-guardar').hidden=true;$('op-serie-informe').textContent='';$('op-serie-similar').checked=false;}
function actualizarSeries(){
 const anterior=$('op-series-cliente').value;
 $('op-series-cliente').replaceChildren(...state.inv.perfiles.map(p=>new Option(state.contexto.clientes.find(c=>c.id===p.cliente_id)?.nombre||p.nombre||p.cliente_id,p.cliente_id)));
 if(state.inv.perfiles.some(p=>p.cliente_id===anterior))$('op-series-cliente').value=anterior;
 $('op-series-panel').hidden=false;limpiarSerie();actualizarClienteSerie();
}
function actualizarClienteSerie(){
 cerrarCamara();
 const perfil=state.inv?.perfiles.find(p=>p.cliente_id===$('op-series-cliente').value);
 $('op-capturas').hidden=!perfil||!['OPERADOR','SUPERVISOR'].includes(perfil.rol)||!Number(perfil.puede_contar)||state.inv.borrador||state.inv.estado!=='EN_PROCESO';
 cursorHistorial=null;historialScope='';$('op-historial-filas').replaceChildren();$('op-historial-mas').hidden=true;$('op-historial-estado').textContent='';limpiarSerie();
}
$('op-series-cliente').addEventListener('change',actualizarClienteSerie);$('op-serie').addEventListener('input',limpiarSerie);
formulario('op-serie-consultar',async()=>{
 limpiarSerie();const id=state.inv?.id,clienteId=$('op-series-cliente').value,serie=$('op-serie').value;
 const r=await api('/api/operacion/serie/consultar',{inventarioId:id,clienteId,serie});
 if(state.inv?.id!==id||$('op-series-cliente').value!==clienteId||$('op-serie').value!==serie)return;
 if(typeof r.duplicada!=='boolean'||!Array.isArray(r.coincidencias)||!Array.isArray(r.parecidas)||typeof r.serie!=='string')throw Error('Consulta de serie incompleta.');
 consultaSerie={...r,inventarioId:id,clienteId};
 consultaSerie.mensaje=r.duplicada?'La serie ya fue registrada.':r.coincidenciasTruncadas?'Hay demasiadas coincidencias; solicita revisar el stock.':(r.coincidencias.length?'Coincide con stock. Selecciona la línea y etapa correctas.':'Serie sin coincidencia: completa el hallazgo.')+(r.parecidas.length?' Series parecidas registradas: '+r.parecidas.join(', '):'');
 $('op-serie-guardar').hidden=r.duplicada||r.coincidenciasTruncadas;
 $('op-serie-posicion').value=r.coincidencias.length===1?(r.coincidencias[0]?.posicion||''):'';$('op-serie-nueva').value='';$('op-serie-nueva-panel').hidden=!r.coincidencias.length;
 $('op-serie-conocida').hidden=!r.coincidencias.length;$('op-serie-hallazgo').hidden=!!r.coincidencias.length;
 $('op-serie-similar-panel').hidden=!r.parecidas.length;
 $('op-serie-linea').replaceChildren(...(r.coincidencias.length>1?[new Option('Selecciona la línea y ubicación exactas','')]:[]),...r.coincidencias.map(l=>new Option(l.sku+' · '+(l.posicion||'Sin posición')+' · C1/C2/C3: '+[l.conteo_1,l.conteo_2,l.conteo_final].map(formatearCantidad).join(' / '),l.id)));
 informarPosicionSerie();
});
formulario('op-serie-guardar',async()=>{
 const q=consultaSerie;if(!q||q.inventarioId!==state.inv?.id||q.clienteId!==$('op-series-cliente').value||q.serie!==$('op-serie').value.trim().toUpperCase())throw Error('Vuelve a consultar la serie.');
 if(!$('op-serie-verificar').hidden&&(!$('op-serie-verificada').checked||!$('op-serie-posicion').value.trim()))throw Error('Confirma la diferencia e indica la posición física observada.');
 if(q.parecidas.length&&!$('op-serie-similar').checked)throw Error('Revisa las series parecidas y confirma antes de registrar.');
 const b={inventarioId:q.inventarioId,clienteId:q.clienteId,serie:q.serie,confirmarSimilar:$('op-serie-similar').checked,posicion:$('op-serie-posicion').value};
 if(q.coincidencias.length){
  const l=q.coincidencias.find(l=>l.id===$('op-serie-linea').value);if(!l)throw Error('Selecciona una línea.');
  Object.assign(b,{lineaId:l.id,versionLinea:l.version,etapa:Number($('op-serie-etapa').value)});
  if($('op-serie-nueva').value)b.nuevaPosicion=$('op-serie-nueva').value;
 }else b.hallazgo={sku:$('op-serie-sku').value,descripcion:$('op-serie-descripcion').value,posicion:$('op-serie-posicion').value,cantidad:'1',lote:$('op-serie-lote').value,observacion:$('op-serie-obs').value,justificacion:$('op-serie-justificacion').value};
 await mutar('serie',b);document.dispatchEvent(new CustomEvent('ims:sonido',{detail:'guardado'}));$('op-serie').value='';await detalle();await cargarHistorial(false);$('op-serie').focus();
});
formulario('op-hallazgo',async()=>{
 await mutar('hallazgo',{inventarioId:state.inv?.id,clienteId:$('op-series-cliente').value,datos:{sku:$('op-hallazgo-sku').value,cantidad:$('op-hallazgo-cantidad').value,
 descripcion:$('op-hallazgo-desc').value,posicion:$('op-hallazgo-pos').value,lote:$('op-hallazgo-lote').value,observacion:$('op-hallazgo-obs').value,justificacion:$('op-hallazgo-just').value}});
 $('op-historial-tipo').value='hallazgos';await cargarHistorial(false);
});
function fechaCaptura(value){
 if(typeof value!=='string')return 'Fecha no disponible';
 const iso=/^\d{4}-\d{2}-\d{2} /.test(value)?value.replace(' ','T')+'Z':value,d=new Date(iso);
 return Number.isFinite(d.getTime())?d.toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'Fecha no disponible';
}
async function cargarHistorial(mas=false){
 const id=state.inv?.id,clienteId=$('op-series-cliente').value,tipo=$('op-historial-tipo').value,scope=id+clienteId+tipo;
 if(!id||!clienteId)return;const params=new URLSearchParams({clienteId});if(mas&&scope===historialScope&&cursorHistorial)params.set('cursor',cursorHistorial);
 const r=await api('/api/operacion/inventarios/'+id+'/'+tipo+'?'+params);
 if(id!==state.inv?.id||clienteId!==$('op-series-cliente').value||tipo!==$('op-historial-tipo').value)return;
 if(!Array.isArray(r.datos)||!(r.siguiente===null||typeof r.siguiente==='string')||r.datos.some(f=>!f||typeof f.id!=='string'||f.inventario_id!==id||f.cliente_id!==clienteId||typeof f.creado_en!=='string'||typeof f.sku!=='string'))throw Error('Historial incompleto.');
 if(!mas||scope!==historialScope)$('op-historial-filas').replaceChildren();
 for(const f of r.datos){const tr=document.createElement('tr');celda(tr,fechaCaptura(f.creado_en));celda(tr,(f.serie||'Sin serie')+' · '+f.sku);celda(tr,(f.posicion||'—')+' · '+formatearCantidad(f.cantidad??'1'));celda(tr,(f.observacion||f.descripcion||'')+' · '+(f.usuario||f.actor_id));$('op-historial-filas').append(tr);}
 historialScope=scope;cursorHistorial=r.siguiente;$('op-historial-mas').hidden=!r.siguiente;$('op-historial-estado').textContent=$('op-historial-filas').rows.length+' captura(s) consultada(s).';
}
$('op-historial').addEventListener('click',()=>tarea(()=>cargarHistorial(false),{mensaje:'Historial actualizado.',actualizar:false}));$('op-historial-mas').addEventListener('click',()=>tarea(()=>cargarHistorial(true),{mensaje:'Historial actualizado.',actualizar:false}));$('op-historial-tipo').addEventListener('change',()=>{cursorHistorial=null;$('op-historial-filas').replaceChildren();$('op-historial-mas').hidden=true;});
try{
 state.sesion=await api('/api/sesion');$('op-usuario').textContent=state.sesion.usuario.nombre+' · '+state.sesion.usuario.correo;
 if(state.sesion.operacionNativa!==true)throw Error('La operación nativa aún no está habilitada. El piloto de consulta sigue disponible.');
 $('op-fecha').value=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const seleccionado=new URL(location.href).searchParams.get('inventario')||'';
 await contexto(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(seleccionado)?seleccionado:'');$('op-contenido').hidden=false;document.dispatchEvent(new Event('ims:sesion'));if(state.sesion.centroDisponible){const cm=await api('/api/centro/contexto');$('op-cuenta').replaceChildren(new Option('Selecciona una persona',''),...cm.personas.filter(u=>u.activo).map(u=>new Option(u.nombre+' · '+u.correo,u.actor_id)));$('op-cuenta').hidden=false;$('op-cuenta').required=true;$('op-actor').type='hidden';$('op-actor-etiqueta').hidden=true;}controles();aviso('Sesión verificada. Selecciona un inventario para continuar.');if(location.pathname==='/operacion'&&state.inv)$('op-analisis').click();if(location.hash==='#series'){$('op-series-panel').open=true;$('op-series-panel').scrollIntoView({block:'start'});}
}catch(e){aviso(e.status===401?'Inicia sesión desde Inventarios y capturas, luego vuelve a Operación.':e.message,true);}

$('op-cuenta').onchange=()=>{$('op-actor').value=$('op-cuenta').value;};

/** Abre las mismas acciones autorizadas dentro de la terminal IMS. */
let secuenciaIMS=0;
export async function abrirPanelIMS(id,tipo,{posicion=''}={}){
 const seq=++secuenciaIMS;
 const vigente=await api('/api/sesion');if(seq!==secuenciaIMS)return;if(state.sesion?.usuario.actorId!==vigente.usuario.actorId){state.inv=null;state.contexto=null;}state.sesion=vigente;
 if(pendiente()&&state.inv?.id!==id)throw Error('Recupera primero la operación por confirmar en el inventario anterior.');
 await contexto(id,()=>seq===secuenciaIMS);if(seq!==secuenciaIMS)return;
 if(!state.inv)throw Error('Este inventario no tiene operación nativa habilitada. Su histórico permanece consultable.');
 $('ims-aux-error')?.remove();const panel=$('ims-panel-operacion');let cabecera=$('ims-operacion-contexto');if(!cabecera){cabecera=document.createElement('div');cabecera.id='ims-operacion-contexto';cabecera.className='ims-operacion-contexto';panel.prepend(cabecera);}cabecera.textContent=({series:'Series físicas',adicionales:'Planilla alterna',analisis:'Análisis del inventario',supervision:'Administración'})[tipo]+' · '+(posicion||'Todas las ubicaciones');for(const id of ['op-hallazgo-pos','op-serie-posicion'])if(!$(id).value)$(id).value=posicion;
 $('op-series-panel').open=['series','adicionales'].includes(tipo);
 if(tipo==='analisis')$('op-analisis').click();
 if(tipo==='adicionales'){$('op-historial-tipo').value='hallazgos';$('op-historial').click();$('op-hallazgo').closest('details').open=true;}
 if(tipo==='series'){$('op-historial-tipo').value='series';$('op-historial').click();}
}

export function cerrarSesionIMS(){borrarRevision();$('amp-form').reset();$('ampliacion').hidden=true;delete $('amp-form').dataset.inv;for(const d of document.querySelectorAll('.ajuste-dialog[open]'))d.close();$('op-ajustar')?.reset();secuenciaIMS++;cerrarCamara();state.epoch++;state.inv=null;state.contexto=null;state.sesion=null;for(const id of ['op-lineas','op-kpis','op-historial-filas','op-inventario','op-serie-linea','op-cuenta','legado-filas','legado-hoja'])$(id)?.replaceChildren();for(const el of document.querySelectorAll('#ims-panel-operacion input,#ims-panel-operacion textarea'))if(el.type!=='checkbox'&&el.type!=='button')el.value='';}

function abrirSelectorAjustes(id,buscar=''){const crear=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=String(t);return e;};const dlg=crear('dialog'),q=crear('input'),lista=crear('div'),cerrar=crear('button','Cerrar');dlg.className='ajuste-dialog';dlg.setAttribute('aria-label','Seleccionar código para ajuste');q.type='search';q.value=buscar;q.placeholder='SKU, posición o descripción';q.setAttribute('aria-label','Buscar código para ajuste');lista.className='ajuste-selector';cerrar.type='button';cerrar.onclick=()=>dlg.close();let secuencia=0,timer,cursor='',consulta='';const mas=crear('button','Cargar más coincidencias');mas.type='button';mas.hidden=true;const pintar=async(ampliar=false)=>{const seq=++secuencia;consulta=q.value.trim();if(!ampliar){cursor='';lista.replaceChildren(crear('p','Buscando…'));}try{const datos=await api('/api/operacion/inventarios/'+id+'?'+new URLSearchParams({q:consulta,cursor}));if(seq!==secuencia||!dlg.open)return;if(!ampliar)lista.replaceChildren();cursor=datos.siguiente||'';mas.hidden=!cursor;for(const f of datos.lineas){const n=[f.conteo_1,f.conteo_2,f.conteo_final].filter(v=>v!=null).length,b=crear('button',f.sku+' · '+f.posicion+' · '+f.resultado+' · '+n+'/3 conteos');b.type='button';b.disabled=f.conteo_1==null;b.onclick=()=>{dlg.close();if(location.pathname==='/ims')document.dispatchEvent(new CustomEvent('ims:abrir-ajuste',{detail:{inventarioId:id,linea:f}}));else seleccionarAjuste(f);};lista.append(b);}if(!lista.children.length)lista.append(crear('p','No hay coincidencias.'));}catch(e){if(seq===secuencia)lista.replaceChildren(crear('p',e.message));}};q.maxLength=120;q.oninput=()=>{clearTimeout(timer);secuencia++;timer=setTimeout(()=>void pintar(),250);};mas.onclick=()=>void pintar(true);dlg.append(crear('h2','Seleccionar línea'),q,lista,mas,crear('p','Busca en todo el inventario autorizado. Solo las líneas con C1 permiten ajustes.'),cerrar);document.body.append(dlg);dlg.onclose=()=>{secuencia++;clearTimeout(timer);dlg.remove();};dlg.showModal();void pintar();q.focus();}

export function abrirEstadoIMS(destino='ENTREGADO'){
 if(!state.inv)return;const form=$('op-estado'),ancla=document.createComment('estado del inventario'),d=document.createElement('dialog'),h=document.createElement('h2'),cerrar=document.createElement('button');h.textContent='Estado operativo · '+state.inv.codigo;cerrar.type='button';cerrar.textContent='Cerrar';d.className='ajuste-dialog';d.setAttribute('aria-label','Cambiar estado operativo');form.before(ancla);form.hidden=false;d.append(h,form,cerrar);document.body.append(d);cerrar.onclick=()=>d.close();const directo=destino==='ENTREGADO'&&!['ENTREGADO','CERRADO_SIN_CONSOLIDAR'].includes(state.inv.estado);
 const campos=[form.querySelector('label[for="op-destino"]'),$('op-destino')],guardar=form.querySelector('button.primario');
 if(directo){
  h.textContent='Entregar · '+state.inv.codigo;
  campos.forEach(x=>x.hidden=true);guardar.textContent='Entregar inventario';
  $('op-entrega').value=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil'}).format(new Date());
  $('op-incompleto').checked=false;$('op-incompleto').closest('label').hidden=true;
  $('op-entrega-asunto').value=$('op-entrega-justificacion').value='';
 }
 d.onclose=()=>{$('op-incompleto').checked=false;$('op-incompleto').closest('label').hidden=false;campos.forEach(x=>x.hidden=false);guardar.textContent='Guardar estado';ancla.replaceWith(form);d.remove();};$('op-destino').value=destino;sincronizarCierre();d.showModal();
}
export function abrirVisibilidadIMS(){const panel=$('op-visibilidad');panel.open=true;panel.scrollIntoView({block:'center'});$('op-depot').focus();}

function detalleLinea(f){
 const d=document.createElement('dialog');d.className='ajuste-dialog';d.setAttribute('aria-label','Detalle de la línea');
 const h=document.createElement('h2');h.textContent=f.sku+' · '+(f.posicion||'Sin ubicación');d.append(h);
 const dl=document.createElement('dl');for(const [k,v]of Object.entries({Cliente:f.cliente,Descripción:f.descripcion,Resultado:f.resultado,'Conteo 1':formatearCantidad(f.conteo_1),'Conteo 2':formatearCantidad(f.conteo_2),'Conteo 3':formatearCantidad(f.conteo_final),'Stock teórico':formatearCantidad(f.depot),'Físico actual':formatearCantidad(f.fisico),Diferencia:formatearCantidad(f.desfase),Ajuste:formatearCantidad(f.ajuste),Motivo:f.motivo,Justificación:f.justificacion,Observación:f.observacion,'Nueva posición':f.nueva_posicion,Versión:f.version})){const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v||'—';dl.append(dt,dd);}d.append(dl);const b=document.createElement('button');b.textContent='Cerrar';b.onclick=()=>d.close();d.append(b);d.onclose=()=>d.remove();document.body.append(d);d.showModal();
}

const trazabilidadBoton=document.createElement('button');trazabilidadBoton.type='button';trazabilidadBoton.textContent='Revisar trazabilidad';trazabilidadBoton.onclick=()=>{if(state.inv)abrirTrazabilidad({inventario:state.inv.id,api});else aviso('Selecciona un inventario.');};$('op-actualizar').after(trazabilidadBoton);

function borrarRevision(){
 revisionAmpliacion=null;
 $('amp-filas').replaceChildren();$('amp-info').textContent='';$('amp-confirmar').hidden=true;
}
function configurarAmpliacion(n,clientes,mas){
 $('ampliacion').hidden=n.borrador||!n.puedeAjustar||n.estado==='CANCELADO';
 $('amp-cerrado').hidden=n.estado==='EN_PROCESO';$('amp-form').hidden=n.estado!=='EN_PROCESO';
 if(mas)return;
 if($('amp-form').dataset.inv!==n.id){
  $('amp-form').reset();$('amp-form').dataset.inv=n.id;
  $('amp-manual').hidden=true;$('ampliacion').open=false;
 }
 const anterior=$('amp-cliente').value;
 $('amp-cliente').replaceChildren(...clientes.map(o=>o.cloneNode(true)));
 if(clientes.some(o=>o.value===anterior))$('amp-cliente').value=anterior;
 borrarRevision();
}
$('amp-form').oninput=e=>{
 if(e.target.id==='amp-motivo'||$('amp-filas').contains(e.target))return;
 $('amp-manual').hidden=$('amp-origen').value!=='manual';borrarRevision();
};
function seleccionAmpliacion(){
 const indices=[...$('amp-filas').querySelectorAll('input:checked')].map(b=>Number(b.value));
 const unidades=sumaStock(indices.map(i=>revisionAmpliacion.filas[i]));
 $('amp-info').textContent=indices.length+' líneas seleccionadas · '+unidades.replace(/\.?0+$/,'')+' unidades teóricas';
 $('amp-confirmar').hidden=!indices.length;
 return {indices,unidades};
}
$('amp-leer').onclick=()=>tarea(async()=>{
 borrarRevision();
 const n=state.inv,base=solicitud(),clienteId=$('amp-cliente').value;
 const skus=$('amp-sku').value.trim().split(/[\s,;]+/).filter(Boolean);
 if(!skus.length)throw Error('Escribe al menos un SKU.');
 let consultaId,filas=[];
 if($('amp-origen').value==='manual'){
  if(skus.length!==1)throw Error('Ingresa un solo SKU por línea manual.');
  filas=[{clienteId,sku:skus[0],depot:cantidadCsv($('amp-cantidad').value.replace(',','.'),'punto_decimal'),...Object.fromEntries(['posicion','lote','serie','descripcion'].map(k=>[k,$('amp-'+k).value.trim()]))}];
 }else{
  consultaId=crypto.randomUUID();
  const {conexiones}=await api('/api/erp/conexiones');
  const nombre=$('amp-cliente').selectedOptions[0].text.trim().toUpperCase();
  const referencias=conexiones.filter(c=>c.sede===n.sede&&(c.clienteId?c.clienteId===clienteId:c.clienteNombre.trim().toUpperCase()===nombre)).map(c=>c.referencia);
  if(!referencias.length)throw Error('Falta una conexión ERP para este cliente y sede.');
  await api('/api/erp/consultas',{consultaId,sede:n.sede,referencias,modo:'SKU',alcance:'CUENTAS',skus,posiciones:[],incluirVariantes:false});
  const inicio=Date.now();let desde=0;
  do{
   if(Date.now()-inicio>300000)throw Error('Consulta sin confirmar. No se incorporaron líneas.');
   $('amp-info').textContent='Consultando stock de '+n.sede+' · '+Math.floor((Date.now()-inicio)/1000)+' s';
   const r=await api('/api/erp/consultas/'+consultaId+'?desde='+desde);
   if(r.estado==='CONSULTANDO'){await new Promise(ok=>setTimeout(ok,1500));continue;}
   if(r.estado!=='LISTA'||r.consultaId!==consultaId)throw Error(r.error?.mensaje||'Extracción incompleta.');
   if(r.totales.lineas>500)throw Error('Consulta menos códigos. Máximo 500 líneas por ampliación.');
   filas.push(...r.filas);desde=r.siguiente;
  }while(desde!=null);
 }
 if(!filas.length)throw Error('No se encontró stock para los códigos indicados.');
 if(n!==state.inv)throw Error('El inventario cambió. Repite la revisión.');
 revisionAmpliacion={base,filas,consultaId};
 filas.forEach((f,i)=>{
  const label=document.createElement('label'),b=document.createElement('input');
  b.type='checkbox';b.value=i;b.checked=true;b.onchange=seleccionAmpliacion;
  label.append(b,[f.sku,f.descripcion,f.posicion,f.lote,f.serie,f.partida,f.despacho,f.categoria,f.estadoMercancia,String(f.depot).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')+' unidades'].filter(Boolean).join(' · '));$('amp-filas').append(label);
 });
 seleccionAmpliacion();
},{mensaje:'Revisa las líneas antes de incorporarlas.',actualizar:false});
$('amp-leer').addEventListener('click',()=>{
 const campos=[...$('amp-form').querySelectorAll('input,textarea,select')];
 campos.forEach(x=>x.disabled=true);
 const esperar=()=>{if(state.ocupado)setTimeout(esperar,200);else campos.forEach(x=>x.disabled=false);};esperar();
});
formulario('amp-form',async()=>{
 const rev=revisionAmpliacion;
 if(!rev||rev.base.inventarioId!==state.inv.id)throw Error('Consulta primero el stock.');
 const {indices,unidades}=seleccionAmpliacion();
 if(!indices.length||!confirm('¿Agregar '+indices.length+' líneas a '+state.inv.codigo+' en IMS? Las capturas existentes se conservan.'))throw Error('No se agregaron líneas.');
 await mutar('ampliar',{...rev.base,motivo:$('amp-motivo').value,unidades,...(rev.consultaId?{consultaId:rev.consultaId,indices}:{filas:rev.filas})});
 borrarRevision();$('amp-form').reset();$('amp-manual').hidden=true;await detalle();
});
