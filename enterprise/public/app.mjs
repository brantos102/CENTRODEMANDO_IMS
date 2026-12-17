import {reiniciarTabla} from './tablas.mjs';
import {PRESETS,columnasVisibles,columnasOpcionales,leerPreferencias,guardarPreferencias} from './columnas-conteo.mjs';
import './ingreso-google.mjs';
import {etiquetaEstado,estadoLinea,resumenConteo} from './presentacion-conteo.mjs';
import {abrirEvidencias,cerrarEvidencias} from './evidencias-ui.mjs';
import {guardarBorrador,leerBorradores,retirarBorrador,politicaLectura,crearColaLecturas} from './borradores-wms.mjs';
import {iniciarCamara} from './camara.mjs';
import {cantidadNormalizada,siguienteEtapa,acuseValido,validarPagina,validarResumen,mostrarEntero} from './modelo.mjs';
import {formatearCantidad as mostrarCantidad} from './cantidades.mjs';
import {listarPendientes,guardarPendiente,confirmarPendiente} from './pendientes.mjs';
import {pedirMotivoAnulacion,puedeAnularse} from './anular-conteo.mjs';
import {resumirCoincidencias,tituloCoincidencias,filtrarCoincidencias,ordenarCoincidencias} from './coincidencias-conteo.mjs';
const lecturas=crearColaLecturas();
const $=id=>document.getElementById(id);$('ims-filtros-avanzados').before($('limpiar-lineas'));
const state={usuario:null,csrf:null,sedes:[],epoch:0,inventarios:[],lineas:[],inv:null,pendientes:[],almacen:false,sync:false,formulario:false,scanOcupado:false,cargandoLineas:false,bloquearScope:false,scopeLineas:null,cursorInv:null,cursorLineas:null};
Object.defineProperty(state,'soloLectura',{get:()=>!!state.soloLecturaBase||state.modulosUI?.conteo===false||document.body.dataset.capturaPolitica==='false'});
document.addEventListener('ims:solicitar-contexto',()=>{if(state.inv)document.dispatchEvent(new CustomEvent('ims:inventario',{detail:{id:state.inv.id,inventario:{...state.inv},centro:state.centroDisponible,usuario:state.usuario,csrf:state.csrf}}));});
const borradorDesactualizado=(r,d)=>!!d&&(d.version!==r.version||d.firmaGrupo!==r.firmaGrupo);
let filtrosTabla={},metaTabla=null,ultimaCaptura=null;
let prefsColumnas=leerPreferencias();
let seqInv=0,seqLineas=0,seqPendientes=0;let borradores=new Map(),elegidas=new Set(),escriturasBorrador=new Map(),edicionesCantidad=new Map();
let seqResumen=0,seqWms=0,seqBusqueda=0,seqUbicaciones=0;
const sinFiltros=()=>({buscar:'',cliente:'',sede:''});
let verificandoSesion=true;
function el(tag,text,clase){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(clase)e.className=clase;return e;}
function aviso(text='',fallo=false){$('aviso').textContent=text;$('aviso').hidden=!text;$('aviso').classList.toggle('fallo',fallo);}
function contexto(){return {epoch:state.epoch,actorId:state.usuario?.actorId};}
function actual(c){return c.epoch===state.epoch&&c.actorId===state.usuario?.actorId;}
async function api(path,{method='GET',body,csrf=state.csrf}={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),/^\/api\/centro\/evidencias\/[a-f0-9-]+\/drive$/.test(path)?120000:12000);
  try{
    const response=await fetch(path,{method,credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
      headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(method==='POST'&&csrf?{'X-IMS-CSRF':csrf}:{})},
      body:body===undefined?undefined:JSON.stringify(body)});
    let data;try{data=await response.json();}catch{throw Error('No se recibió una respuesta válida. Reintenta.');}
    if(!response.ok)throw Object.assign(Error(data.mensaje||'No se pudo completar la solicitud.'),{status:response.status,codigo:data.error});
    return data;
  }catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('No se pudo confirmar la comunicación. Reintenta cuando tengas conexión.');throw e;}
  finally{clearTimeout(timer);}
}
function mostrarAcceso(message=''){
  state.cancelarEleccion?.();
  cerrarEvidencias();ultimaCaptura=null;metaTabla=null;filtrosTabla={};$('ims-resultado-captura').hidden=true;
  document.dispatchEvent(new Event('ims:sesion-cerrada'));
  borradores.clear();elegidas.clear();state.epoch++;state.usuario=null;state.csrf=null;state.inv=null;state.lineas=[];state.inventarios=[];state.pendientes=[];
  $('operacion').hidden=true;$('acceso').hidden=false;$('contrasena').value='';$('login-error').textContent=message;
  $('lista-inventarios').replaceChildren();$('lineas').replaceChildren();$('lista-pendientes').replaceChildren();
  $('modal-conteo').close();$('form-conteo').reset();aviso();
  limpiarResumen();
}
function errorActual(e,c){if(!actual(c))return;if(e.codigo==='CAMBIAR_CLAVE'){if(window.parent===window)location.assign('/centro#perfil');else window.parent.postMessage({tipo:'ims:ir-perfil'},location.origin);return;}if(e.status===401)mostrarAcceso('La sesión venció. Inicia sesión para continuar.');else aviso(e.message,true);}
async function entrar(sesion){
  state.epoch++;state.usuario=sesion.usuario;state.csrf=sesion.csrf;
  // Las sedes las publica el servidor con la sesion; ninguna pantalla las escribe.
  state.sedes=Array.isArray(sesion.sedes)?sesion.sedes:[];
  if(state.sedes.length)$('sede-inventarios').replaceChildren(new Option('Todas',''),...state.sedes.map(x=>new Option(x,x)));
  document.dispatchEvent(new Event('ims:sesion'));state.soloLecturaBase=sesion.soloLectura===true;state.operacionNativa=sesion.operacionNativa===true;state.centroDisponible=sesion.centroDisponible===true;
  $('modo-nativo').hidden=!sesion.operacionNativa;
  $('resumen-titulo').textContent=sesion.operacionNativa?'Tus inventarios autorizados':'Tu resumen de inventarios';
  $('tipo-resumen').textContent=sesion.operacionNativa?'INVENTARIOS AUTORIZADOS':'HISTÓRICO AUTORIZADO';
  $('descripcion-resumen').textContent=sesion.operacionNativa?'Incluye el histórico consultable y los inventarios habilitados para tu cuenta.':'Cifras de los inventarios trasladados a los que tienes acceso.';
$('modo-lectura').hidden=!state.soloLectura;
  $('acceso').hidden=true;$('operacion').hidden=false;$('detalle').hidden=true;$('seleccion-vacia').hidden=false;
  $('usuario').textContent=sesion.usuario.nombre+' · '+sesion.usuario.correo;
  state.inv=null;state.lineas=[];state.inventarios=[];state.cursorInv=null;$('resumen-desplegable').open=true;$('inventarios-desplegable').open=true;aviso();
  state.filtrosInv=sinFiltros();state.busquedaLineas='';state.cargandoInv=false;
  $('form-inventarios').reset();$('form-lineas').reset();limpiarResumen();
  await actualizarPendientes();if(!state.usuario)return;
  await Promise.all([cargarResumen(),cargarInventarios()]);
  const id=new URLSearchParams(window.location.search).get('inventario');
  if(location.pathname==='/ims'&&!id)abrirSelectorBase();
  if(sesion.centroDisponible&&/^[a-f0-9-]{36}$/.test(id||'')){const q=new URLSearchParams(location.search),r=await api('/api/centro/inventario?inventario='+id);await seleccionar(r.inventario);if(q.get('sku')||q.get('posicion'))document.dispatchEvent(new CustomEvent('ims:contar-posicion',{detail:{inventarioId:id,sku:q.get('sku')||'',posicion:q.get('posicion')||''}}));}
}
function limpiarResumen(){
  state.resumen=null;
  for(const k of ['conteos','lineas','clientes','sedes'])$('total-'+k).textContent='—';
  $('resumen-clientes').replaceChildren();$('cliente-inventarios').replaceChildren(new Option('Todos los autorizados',''));
  $('resumen-error').textContent='';$('hora-resumen').textContent='Resumen pendiente de consulta.';
  $('filtro-inventarios-aplicado').textContent='Mostrando tus inventarios autorizados.';
}
async function cargarResumen(){
  if(!state.usuario)return;const c=contexto(),seq=++seqResumen;$('actualizar-resumen').disabled=true;
  try{
    const data=await api('/api/resumen');
    if(!actual(c)||seq!==seqResumen)return;validarResumen(data);state.resumen=data;
    for(const k of ['conteos','lineas','clientes','sedes'])$('total-'+k).textContent=mostrarEntero(data.totales[k]);
    const seleccionado=$('cliente-inventarios').value;
    $('cliente-inventarios').replaceChildren(new Option('Todos los autorizados',''),...data.clientes.map(r=>new Option(r.nombre,r.id)));
    $('cliente-inventarios').value=seleccionado;
    $('resumen-clientes').replaceChildren(...data.clientes.map(r=>{
      const tr=el('tr'),accion=el('td'),b=el('button','Ver inventarios','texto-boton');b.type='button';b.setAttribute('aria-label','Ver inventarios de '+r.nombre);
      b.addEventListener('click',()=>{
        const f={...state.filtrosInv,cliente:r.id,buscar:''};$('cliente-inventarios').value=r.id;$('buscar-inventarios').value='';
        cargarInventarios(false,f);$('inventarios-titulo').scrollIntoView({block:'start',behavior:'smooth'});
      });accion.append(b);tr.append(el('td',r.nombre),el('td',mostrarEntero(r.conteos),'numero'),el('td',mostrarEntero(r.lineas),'numero'),accion);return tr;
    }));
    $('hora-resumen').textContent='Consulta realizada: '+new Date(data.consultado_en).toLocaleString('es-EC',{timeZone:'America/Guayaquil'});
    $('resumen-error').textContent='';
  }catch(e){
    if(!actual(c)||seq!==seqResumen)return;
    if(e.status===401)mostrarAcceso('La sesión venció. Inicia sesión para continuar.');
    else $('resumen-error').textContent=state.resumen?'No se pudo actualizar el resumen. Se conserva la consulta anterior.':'No se pudo consultar el resumen. Reintenta con Actualizar resumen.';
  }finally{if(seq===seqResumen)$('actualizar-resumen').disabled=false;}
}
async function actualizarPendientes(){
  if(!state.usuario)return;const c=contexto(),seq=++seqPendientes;
  try{const pendientes=await listarPendientes(c.actorId);if(!actual(c)||seq!==seqPendientes)return;state.pendientes=pendientes;state.almacen=true;}
  catch(e){if(!actual(c)||seq!==seqPendientes)return;state.almacen=false;aviso('No se pueden conservar capturas en este navegador. La consulta sigue disponible.',true);}
  if(actual(c)&&seq===seqPendientes){pintarPendientes();pintarLineas();}
}
function pintarPendientes(){
  $('pendientes-panel').hidden=!state.pendientes.length;
  $('pendientes-titulo').textContent=state.pendientes.length+' captura(s) por confirmar';
  $('lista-pendientes').replaceChildren(...state.pendientes.map(p=>el('li',p.codigo+' · '+p.sku+' · etapa '+p.solicitud.etapa+' · cantidad '+mostrarCantidad(p.solicitud.cantidad))));
  $('sincronizar').disabled=state.sync;
}
let secuenciaBase=0, opcionesBase=[], cursorBase=null;
function abrirSelectorBase(){
 const cliente=$('base-cliente');
 cliente.replaceChildren(new Option('Todos los clientes autorizados',''),...(state.resumen?.clientes||[]).map(c=>new Option(c.nombre,c.id)));
 $('selector-base').hidden=false;
 document.body.classList.add('seleccionando-base');
 $('base-volver').hidden=!state.inv;
 void cargarBases();cliente.focus();
}
function cerrarSelectorBase(){
 secuenciaBase++;
 $('selector-base').hidden=true;
 document.body.classList.remove('seleccionando-base','ims-cambiando');
}
async function cargarBases(mas=false){
 const secuencia=++secuenciaBase,actor=state.usuario?.actorId,sel=$('base-inventario');
 let fallo=false;
 const vigente=()=>secuencia===secuenciaBase&&state.usuario?.actorId===actor;
 if(!mas){opcionesBase=[];cursorBase=null;sel.replaceChildren(new Option('Selecciona un inventario base',''));}
 sel.disabled=true;$('base-mas').disabled=true;$('base-abrir').disabled=true;
 $('base-estado').textContent='Consultando inventarios…';
 try{
  const q=new URLSearchParams({limite:'50'});if($('base-cliente').value)q.set('cliente',$('base-cliente').value);
  if(mas&&cursorBase)q.set('cursor',cursorBase);
  const pagina=await api('/api/inventarios?'+q);if(!vigente())return;
  validarPagina(pagina,'inventarios');opcionesBase.push(...pagina.datos);cursorBase=pagina.siguiente;
  while(cursorBase){
   q.set('cursor',cursorBase);const siguiente=await api('/api/inventarios?'+q);if(!vigente())return;
   validarPagina(siguiente,'inventarios');opcionesBase.push(...siguiente.datos);cursorBase=siguiente.siguiente;
  }
  opcionesBase=opcionesBase.filter(i=>i.estado!=='CANCELADO');opcionesBase.sort((a,b)=>b.codigo_operativo.localeCompare(a.codigo_operativo,'es',{numeric:true}));sel.replaceChildren(new Option('Selecciona un inventario base',''),...opcionesBase.map(i=>new Option(i.codigo_operativo+' · '+i.sede+' · '+i.estado.replaceAll('_',' '),i.id)));
  $('base-estado').textContent=opcionesBase.length?'':'No hay inventarios autorizados para esta selección.';
 }catch(e){if(vigente()){fallo=true;$('base-estado').textContent=e.message;}}
 finally{if(vigente()){sel.disabled=!opcionesBase.length;$('base-mas').hidden=!cursorBase&&!fallo;$('base-mas').textContent=fallo?'Reintentar consulta':'Cargar más inventarios';$('base-mas').disabled=false;$('base-abrir').disabled=!sel.value;}}
}
$('base-cliente').onchange=()=>cargarBases();
$('base-inventario').onchange=()=>{$('base-abrir').disabled=!$('base-inventario').value;};
$('base-mas').onclick=()=>cargarBases(!!cursorBase);
$('base-volver').onclick=cerrarSelectorBase;
$('base-abrir').onclick=()=>{
 const inv=opcionesBase.find(i=>i.id===$('base-inventario').value);
 if(inv){cerrarSelectorBase();void seleccionar(inv);}
};
document.addEventListener('ims:elegir-base',abrirSelectorBase);
if(location.pathname==='/ims'&&window.parent!==window){
 document.addEventListener('click',event=>{
  const link=event.target.closest('a[href]');if(!link||link.target==='_blank')return;
  const url=new URL(link.href,location.href);
  if(url.origin===location.origin&&['/centro','/operacion','/crear','/catalogos','/erp','/inventarios'].includes(url.pathname))link.target='_top';
 });
}
document.addEventListener('ims:sesion-cerrada',cerrarSelectorBase);
document.addEventListener('ims:cerrar-ventana',e=>{
 if(state.formulario||state.guardandoMasivo||state.scanOcupado||edicionesCantidad.size||escriturasBorrador.size||document.querySelector('dialog[open]'))e.preventDefault();
});
function pintarInventarios(){
  const list=$('lista-inventarios');list.replaceChildren();
  if(!state.inventarios.length)list.append(el('p','No hay inventarios para esta consulta.','sin-datos'));
  for(const inv of state.inventarios){
    const b=el('button',undefined,'inventario'+(state.inv?.id===inv.id?' seleccionado':''));b.type='button';
    b.disabled=!!state.cargandoInv;
    b.append(el('strong',inv.codigo_operativo),el('span',inv.sede+' · '+inv.estado.replaceAll('_',' ')));
    b.addEventListener('click',()=>seleccionar(inv));list.append(b);
  }
  $('mas-inventarios').hidden=!state.cursorInv;
}
async function cargarInventarios(mas=false,filtros=state.filtrosInv||sinFiltros()){
  if(!state.usuario)return;const c=contexto(),seq=++seqInv;$('actualizar-inv').disabled=true;$('mas-inventarios').disabled=true;
  state.cargandoInv=true;$('filtros-inventarios').disabled=true;pintarInventarios();
  try{
    const q=new URLSearchParams({limite:'50'});for(const[k,v]of Object.entries(filtros))if(v)q.set(k,v);
    if(mas&&state.cursorInv)q.set('cursor',state.cursorInv);
    const data=await api('/api/inventarios?'+q);
    if(!actual(c)||seq!==seqInv)return;validarPagina(data,'inventarios');
    if(!mas&&JSON.stringify(filtros)!==JSON.stringify(state.filtrosInv)){
      state.epoch++;state.inv=null;state.lineas=[];state.cursorLineas=null;
      $('detalle').hidden=true;$('seleccion-vacia').hidden=false;$('lineas').replaceChildren();
    }
    state.filtrosInv={...filtros};
    state.inventarios=mas?[...state.inventarios,...data.datos]:data.datos;state.cursorInv=data.siguiente;pintarInventarios();
    const cliente=state.resumen?.clientes.find(r=>r.id===filtros.cliente)?.nombre;
    const etiquetas=[filtros.buscar&&'Búsqueda: '+filtros.buscar,cliente&&'Cliente: '+cliente,filtros.sede&&'Sede: '+filtros.sede].filter(Boolean);
    $('filtro-inventarios-aplicado').textContent=etiquetas.length?etiquetas.join(' · '):'Mostrando tus inventarios autorizados.';
  }catch(e){errorActual(e,c);}
  finally{if(seq===seqInv){state.cargandoInv=false;$('filtros-inventarios').disabled=false;$('actualizar-inv').disabled=false;$('mas-inventarios').disabled=false;pintarInventarios();}}
}
async function seleccionar(inv){
  state.cancelarEleccion?.();
  cerrarEvidencias();state.mostrarTeorico=false;filtrosTabla={};metaTabla=null;ultimaCaptura=null;$('ims-resultado-captura').hidden=true;
  $('resumen-desplegable').open=false;$('modo-nativo').hidden=true;if(matchMedia('(max-width:700px)').matches)$('inventarios-desplegable').open=false;
  state.epoch++;state.inv=inv;state.lineas=[];state.scopeLineas=null;state.bloquearScope=false;borradores=new Map();elegidas=new Set();edicionesCantidad.clear();state.cursorLineas=null;document.dispatchEvent(new CustomEvent('ims:inventario',{detail:{id:inv.id,inventario:{...inv},centro:state.centroDisponible,usuario:state.usuario,csrf:state.csrf}}));$('wms-avance').hidden=true;$('wms-acciones').hidden=true;$('wms-contexto').hidden=true;
  state.busquedaLineas='';state.posicionLineas='';$('ims-posicion-activa').hidden=true;$('form-lineas').reset();$('ean-coincidencias').replaceChildren();
  $('seleccion-vacia').hidden=true;$('detalle').hidden=false;
  $('codigo').textContent=inv.codigo_operativo;$('sede').textContent='SEDE '+inv.sede;
  $('estado-inventario').textContent=inv.estado.replaceAll('_',' ')+(inv.estado==='EN_PROCESO'?' · Captura por etapas':' · Consulta');
  const contextoB=contexto();try{const ds=state.almacen?await leerBorradores(state.usuario.actorId,inv.id):[];if(actual(contextoB))borradores=new Map(ds.map(d=>[d.lineaId,d]));}catch(e){if(actual(contextoB))aviso(e.message,true);}pintarInventarios();pintarLineas();await cargarLineas();
}
function pintarResumenTabla(){
 const ciego=!state.mostrarTeorico;$('ims-politica-conteo').textContent=ciego?'Conteo a ciegas · stock teórico y diferencias ocultos':'Cantidades habilitadas para tu perfil · resultados calculados con reglas IMS';$('ims-politica-conteo').classList.toggle('habilitado',!ciego);$('filtro-resultado-label').hidden=ciego;
 resumenConteo($('ims-resumen-conteo'),metaTabla?.totales,{ciego});resumenConteo($('ims-avance-ciego'),metaTabla?.totales,{ciego:true});if(metaTabla)document.dispatchEvent(new CustomEvent('ims:tabla-resumen',{detail:{inventarioId:state.inv?.id,ciego,totales:metaTabla.totales}}));
}
function pintarUltimaCaptura(){if(!ultimaCaptura)return;const box=$('ims-resultado-captura'),r=state.lineas.find(l=>l.id===ultimaCaptura.lineaId&&BigInt(l.version)>=BigInt(ultimaCaptura.version));box.hidden=false;box.className='resultado-captura resultado-confirmado';box.replaceChildren(el('strong','Captura confirmada · '+ultimaCaptura.sku),el('p','C'+ultimaCaptura.etapa+': '+mostrarCantidad(ultimaCaptura.cantidad)));if(r)box.append(etiquetaEstado(r));else box.append(el('small','Estado pendiente de actualizar en esta vista.'));}
document.addEventListener('ims:tabla-total',e=>{if(!state.inv||e.detail?.inventarioId!==state.inv.id)return;state.cancelarEleccion?.();state.posicionLineas='';filtrosTabla={};$('form-lineas').reset();$('ims-posicion-activa').hidden=true;void cargarLineas(false,'');});
/** Las celdas interactivas: las que no son un dato de la planilla sino un
 * control. Cada una recibe la fila y devuelve su <td> ya armado. */
function celdaProducto(row){
 const product=el('td');product.className='conteo-producto';
 product.append(el('strong',row.sku),el('small',row.descripcion||'Sin descripción registrada'),el('small',row.cliente));
 if(row.agrupada)product.append(el('small',row.filasOrigen+' filas equivalentes · captura total'));
 for(const [i,k] of ['conteo_1','conteo_2','conteo_final'].entries())if(row[k]===null&&row['capturadas_'+k]>0)product.append(el('small','C'+(i+1)+': '+mostrarCantidad(row['registrado_'+k])+' ya confirmadas · completa el total'));
 if(row.notasDistintas)product.append(el('small','Las filas de origen conservan notas diferentes. Consulta el Excel.'));
 product.dataset.orden=row.sku;return product;
}
function celdaPosicion(row){
 const location=el('td');location.className='conteo-posicion';
 location.append(el('strong',row.posicion||'Sin posición registrada'),el('small','Serie: '+(row.serie||'—'),'detalle-extra'),el('small','Lote: '+(row.lote||'—'),'detalle-extra'));
 for(const [k,label] of [['codigo_cliente_erp','Cliente ERP'],['estado_mercancia','Estado'],['categoria','Categoría'],['partida','Partida'],['despacho','Despacho'],['abc','ABC']])if(row[k])location.append(el('small',label+': '+row[k],'detalle-extra'));
 location.dataset.orden=row.posicion||'';return location;
}
function celdaEstado(row){
 const estado=el('td');estado.append(etiquetaEstado(row));
 if(borradores.has(row.id))estado.append(el('small','Borrador sin confirmar','borrador-etiqueta'));
 // Con los tres conteos completos la diferencia se arregla con un ajuste
 // auditado, no contando otra vez. Abre el formulario que ya existe, con sus
 // listas de motivo y justificacion.
 if(metaTabla?.puedeAjustar===true&&!row.agrupada&&['EN_PROCESO','EN_VALIDACION'].includes(state.inv?.estado||'')
    &&[row.conteo_1,row.conteo_2,row.conteo_final].every(v=>v!==null&&v!==undefined)){
  const a=el('button','Ajustar','texto-boton ajustar-conteo');a.type='button';
  a.title='Registrar el ajuste de esta linea con motivo y justificacion';
  a.disabled=state.bloquearScope||state.soloLectura;
  a.onclick=()=>document.dispatchEvent(new CustomEvent('ims:abrir-ajuste',{detail:{inventarioId:state.inv.id,linea:row}}));
  estado.append(a);
 }
 // Anular es cosa del lider de conteo: el servidor lo comprueba otra vez.
 if(puedeAnularse(row,{puedeReiniciar:metaTabla?.puedeReiniciar===true,estadoInventario:state.inv?.estado})){
  const b=el('button','Anular','texto-boton anular-conteo');b.type='button';
  b.title='Borrar C1, C2, C3 y el ajuste de esta linea, con motivo y justificacion';
  b.disabled=state.bloquearScope||state.soloLectura;
  b.onclick=()=>void anularConteo(row);
  estado.append(b);
 }
 return estado;
}
/** Borra los conteos de una linea y la deja por contar. Los conteos anteriores
 * quedan en la auditoria con quien los anulo. */
async function anularConteo(row){
 const c=contexto(),id=state.inv?.id;if(!id)return;
 const motivo=await pedirMotivoAnulacion(row,{formatear:mostrarCantidad});
 if(!motivo||!actual(c)||state.inv?.id!==id)return;
 state.formulario=true;
 try{
  // La tabla de conteo no trae la version del inventario, que el servidor
  // exige para no pisar un cambio de otro: se pide fresca antes de anular.
  const d=await api('/api/operacion/inventarios/'+id);
  if(!actual(c)||state.inv?.id!==id)return;
  const versionEsperada=d?.inventario?.version;
  if(!versionEsperada)throw Error('No se pudo leer la version del inventario. Actualiza la tabla y repite la anulacion.');
  await api('/api/operacion/reiniciar',{method:'POST',body:{operacionId:crypto.randomUUID(),
   inventarioId:id,versionEsperada,lineaId:row.id,versionLinea:row.version,motivo}});
  if(!actual(c)||state.inv?.id!==id)return;
  borradores.delete(row.id);elegidas.delete(row.id);edicionesCantidad.delete(row.id);
  ultimaCaptura=null;$('ims-resultado-captura').hidden=true;
  aviso('Conteo anulado: '+row.sku+' en '+(row.posicion||'sin posicion')+' vuelve a quedar por contar. '+motivo);
  await cargarLineas();
 }catch(e){errorActual(e,c);}
 finally{state.formulario=false;}
}
function celdaNota(row,k,titulo){
 const td=el('td',undefined,'conteo-notas'),campo=el('input'),d=borradores.get(row.id);
 campo.value=d?.[k]??(k==='nuevaPosicion'?row.nueva_posicion:row.observacion)??'';
 campo.placeholder=titulo;campo.maxLength=k==='observacion'?2000:255;campo.dataset.nota=k;
 campo.setAttribute('aria-label',titulo+' de '+row.sku+' en '+row.posicion);
 campo.disabled=state.soloLectura||!row.puede_contar||state.inv?.estado!=='EN_PROCESO'||state.bloquearScope||!siguienteEtapa(row);
 campo.oninput=()=>{const valor=campo.value;void encolarBorrador(row,borradores.get(row.id)?.cantidad??'',{[k]:valor,preservarCantidad:true}).catch(()=>{});};
 td.append(campo);return td;
}
function celdaAccion(row){
 const actionCell=el('td',undefined,'accion-conteo'),action=el('div',undefined,'captura-inline'),etapa=siguienteEtapa(row),pending=state.pendientes.some(p=>p.lineaId===row.id);
 if(pending)action.append(el('span','Por confirmar','pendiente-etiqueta'));
 else if(!state.soloLectura&&row.puede_contar&&state.inv?.estado==='EN_PROCESO'&&etapa&&state.almacen){
   const b=el('button','Contar · '+etapa,'primario');b.type='button';b.setAttribute('aria-label','Contar · '+etapa);b.title='Abrir detalle de captura: cantidad, observación y nueva posición';b.textContent='C'+etapa+' →';b.classList.add('conteo-detalle');b.disabled=state.bloquearScope;b.addEventListener('click',()=>{$('ims-scan-etapa').value=String(etapa);abrirConteo(row);});action.append(b);const elegir=el('input');elegir.type='checkbox';elegir.disabled=state.bloquearScope;elegir.checked=elegidas.has(row.id);elegir.dataset.elegir=row.id;elegir.setAttribute('aria-label','Seleccionar '+row.sku+' en '+row.posicion);elegir.onchange=()=>elegir.checked?elegidas.add(row.id):elegidas.delete(row.id);action.prepend(elegir);const draft=borradores.get(row.id),input=el('input');input.dataset.borrador=row.id;input.onfocus=()=>indicarLinea(row);input.onblur=()=>indicarLinea(null);input.inputMode='decimal';input.placeholder=(row.agrupada?'Total C':'C')+etapa;input.setAttribute('aria-label',(row.agrupada?'Cantidad total ':'Cantidad ')+row.sku+' en '+row.posicion);input.value=edicionesCantidad.get(row.id)?.valor??draft?.cantidad??'';input.disabled=state.bloquearScope||borradorDesactualizado(row,draft);input.oninput=()=>edicionesCantidad.set(row.id,{row,valor:input.value});input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void guardarCantidadFila(row,input.value);}};input.onchange=()=>{if(state.formulario||state.scanOcupado)return;const edicion=edicionesCantidad.get(row.id)||{row,valor:input.value};void encolarBorrador(row,edicion.valor).then(()=>{if(edicionesCantidad.get(row.id)===edicion)edicionesCantidad.delete(row.id);}).catch(()=>{});};action.append(input);if(borradorDesactualizado(row,draft)){action.append(el('small','La línea cambió. Borrador: '+draft.cantidad+'. Revisa sus capturas antes de continuar.','error'));const descartar=el('button','Descartar borrador');descartar.type='button';descartar.onclick=async()=>{const c=contexto(),id=state.inv.id;try{await retirarBorrador(c.actorId,id,row.id);if(actual(c)&&state.inv?.id===id){borradores.delete(row.id);elegidas.delete(row.id);edicionesCantidad.delete(row.id);pintarLineas();}}catch(e){errorActual(e,c);}};action.append(descartar);}
 }else action.append(el('small',state.soloLectura||!row.puede_contar?'Solo lectura':!state.almacen?'Captura no disponible':etapa?'Consulta':'Etapas completas o por revisar'));
 if(state.centroDisponible){const foto=el('button',undefined,'foto-linea');foto.append('📷',el('span',' Fotos','etiqueta-boton'));foto.type='button';foto.disabled=state.bloquearScope;foto.setAttribute('aria-label','Fotos de '+row.sku+' en '+row.posicion);foto.onclick=()=>{const c=contexto();void abrirEvidencias({linea:row,actorId:c.actorId,puedeGuardar:!state.soloLectura&&row.puede_contar&&state.inv?.estado==='EN_PROCESO',api,vigente:()=>actual(c)});};action.append(foto);}
 actionCell.append(action);return actionCell;
}
const CELDAS_INTERACTIVAS={producto_compuesto:celdaProducto,posicion_compuesta:celdaPosicion,estado:celdaEstado,
 accion:celdaAccion,observacion:r=>celdaNota(r,'observacion','Observación'),nueva_posicion:r=>celdaNota(r,'nuevaPosicion','Nueva posición')};
/** Columnas activas: las de la vista elegida que este perfil puede ver. */
function columnasActivas(){
 return columnasVisibles(prefsColumnas.preset,{teorico:state.mostrarTeorico,ocultas:prefsColumnas.ocultas});
}
/** El encabezado se genera del mismo catálogo que las celdas, así que no se
 * pueden desalinear. Al cambiar, la tabla interactiva se vuelve a preparar. */
function pintarEncabezado(cols){
 const fila=$('lineas-encabezado'),firma=cols.map(c=>c.id).join('|');
 if(fila.dataset.firma===firma)return false;
 fila.dataset.firma=firma;
 // La hoja de estilos aprieta la tabla segun la vista: la planilla trae muchas
 // mas columnas y no cabe con el alto de fila de la vista compacta.
 fila.closest('table').dataset.vista=prefsColumnas.preset;
 fila.replaceChildren(...cols.map(c=>{
  const th=el('th',c.titulo,c.clase||undefined);
  th.dataset.col=c.id;th.dataset.titulo=c.titulo;
  if(c.ayuda)th.title=c.ayuda;
  if(c.numerica)th.dataset.numerica='';
  if(c.sinFiltro)th.dataset.sinFiltro='';
  // data-teorico lo siguen leyendo la hoja de estilos del terminal y las pruebas.
  if(c.teorico)th.dataset.teorico='';
  return th;}));
 reiniciarTabla(fila.closest('table'));
 return true;
}
/** El selector de columnas se arma con las columnas que la vista elegida
 * ofrece a este perfil. La de captura no aparece: sin ella no se cuenta. */
function pintarSelectorColumnas(){
 const caja=$('columnas-conteo-lista');if(!caja)return;
 const opcionales=columnasOpcionales(prefsColumnas.preset,{teorico:state.mostrarTeorico});
 const firma=prefsColumnas.preset+'|'+opcionales.map(c=>c.id).join('|')+'|'+prefsColumnas.ocultas.join(',');
 if(caja.dataset.firma===firma)return;
 caja.dataset.firma=firma;
 const vista=PRESETS[prefsColumnas.preset];
 $('columnas-conteo-ayuda').textContent=vista.descripcion+' Lo que apagues aquí se recuerda en este navegador.';
 caja.replaceChildren(...opcionales.map(c=>{
  const l=el('label',undefined,'columna-opcion'),casilla=el('input');
  casilla.type='checkbox';casilla.checked=!prefsColumnas.ocultas.includes(c.id);
  casilla.onchange=()=>{
   const ocultas=new Set(prefsColumnas.ocultas);
   casilla.checked?ocultas.delete(c.id):ocultas.add(c.id);
   prefsColumnas={...prefsColumnas,ocultas:[...ocultas]};
   guardarPreferencias(prefsColumnas);pintarLineas();
  };
  l.append(casilla,document.createTextNode(c.titulo));return l;}));
 $('columnas-conteo-todas').disabled=!prefsColumnas.ocultas.length;
}
function montarVistaColumnas(){
 const sel=$('vista-columnas');if(!sel)return;
 sel.replaceChildren(...Object.entries(PRESETS).map(([id,v])=>new Option(v.titulo,id)));
 sel.value=prefsColumnas.preset;
 sel.onchange=()=>{prefsColumnas={...prefsColumnas,preset:sel.value};guardarPreferencias(prefsColumnas);pintarLineas();};
 $('columnas-conteo-todas').onclick=()=>{prefsColumnas={...prefsColumnas,ocultas:[]};guardarPreferencias(prefsColumnas);pintarLineas();};
}
function pintarLineas(){
  const tbody=$('lineas'),cols=columnasActivas();
  pintarEncabezado(cols);
  tbody.replaceChildren();
  if(!state.lineas.length){const tr=el('tr'),td=el('td','No hay líneas cargadas en esta vista.','sin-datos');td.colSpan=cols.length;tr.append(td);tbody.append(tr);}
  const ordenadas=$('orden-lineas')?.value==='posicion'?[...state.lineas].sort((a,b)=>String(a.posicion||'').localeCompare(String(b.posicion||''),'es')||a.sku.localeCompare(b.sku,'es')):state.lineas;
  for(const row of ordenadas){
    const tr=el('tr');tr.dataset.linea=row.id;
    for(const c of cols){
     const interactiva=CELDAS_INTERACTIVAS[c.id];
     if(interactiva){tr.append(interactiva(row));continue;}
     const valor=c.lee?c.lee(row):null;
     const texto=valor===null||valor===undefined||valor===''?'—':String(valor);
     const td=el('td',texto,c.clase||undefined);
     td.dataset.etiqueta=c.titulo;td.dataset.col=c.id;
     if(texto!=='—')td.title=c.titulo+': '+texto;
     tr.append(td);
    }
    tbody.append(tr);
  }
  $('ims-borradores-estado').textContent=borradores.size+' borradores resguardados para este inventario.';$('ims-borradores-estado').hidden=borradores.size===0;
  pintarSelectorColumnas();
  pintarRevisionBorradores();pintarResumenTabla();pintarUltimaCaptura();$('resumen-lineas').textContent=state.lineas.length+' de '+(metaTabla?.filtradas??state.lineas.length)+' líneas filtradas · '+(metaTabla?.totales?.lineas??state.lineas.length)+' líneas del inventario.'+(metaTabla?.agrupacion?' '+metaTabla.totales.filasOrigen+' filas originales conservadas.':'')+(state.busquedaLineas?' Búsqueda: '+state.busquedaLineas+'.':'')+(state.cursorLineas?' Hay más líneas disponibles.':'');
  $('mas-lineas').hidden=!state.cursorLineas;
}
async function cargarLineas(mas=false,buscar=state.busquedaLineas||''){
  if(!state.inv||!state.usuario)return;const c=contexto(),id=state.inv.id,seq=++seqLineas,scope=JSON.stringify([state.posicionLineas||'',buscar,filtrosTabla]);
  $('actualizar-lineas').disabled=true;$('mas-lineas').disabled=true;
  $('filtros-lineas').disabled=true;state.cargandoLineas=true;state.bloquearScope=state.scopeLineas!==scope;$('lineas').setAttribute('aria-busy','true');if(state.bloquearScope)for(const e of document.querySelectorAll('#lineas button,#lineas input,#ims-scan-form button,#ims-guardar-masivo'))e.disabled=true;
  try{
    const q=new URLSearchParams({limite:'50'});if(location.pathname==='/ims')q.set('agrupar','1');if(buscar)q.set('buscar',buscar);if(state.posicionLineas)q.set('posicion',state.posicionLineas);for(const[k,v]of Object.entries(filtrosTabla))if(v&&k!=='posicion')q.set(k,v);if(!state.posicionLineas&&filtrosTabla.posicion)q.set('posicion',filtrosTabla.posicion);if(mas&&state.cursorLineas)q.set('cursor',state.cursorLineas);
    const data=await api('/api/inventarios/'+id+'/lineas?'+q);
    if(!actual(c)||state.inv?.id!==id||seq!==seqLineas)return;validarPagina(data,'lineas');
    metaTabla=data;state.mostrarTeorico=data.puedeVerTeorico===true;const clienteActual=$('filtro-linea-cliente').value;$('filtro-linea-cliente').replaceChildren(new Option('Todos los autorizados',''),...(data.clientes||[]).map(c=>new Option(c.nombre,c.id)));$('filtro-linea-cliente').value=clienteActual;state.scopeLineas=scope;state.busquedaLineas=buscar;state.lineas=mas?[...state.lineas,...data.datos]:data.datos;state.cursorLineas=data.siguiente;if(!state.mostrarTeorico)for(const l of state.lineas)for(const k of ['depot','fisico','desfase','ajuste','resultado'])delete l[k];pintarLineas();void actualizarWms();
  }catch(e){if(actual(c)&&seq===seqLineas&&e.status===403){state.mostrarTeorico=false;state.lineas=[];metaTabla=null;state.cursorLineas=null;ultimaCaptura=null;$('ims-resultado-captura').hidden=true;filtrosTabla.resultado='';$('filtro-linea-resultado').value='';}errorActual(e,c);}
  finally{if(seq===seqLineas){state.cargandoLineas=false;state.bloquearScope=state.scopeLineas!==scope;$('lineas').setAttribute('aria-busy','false');for(const e of document.querySelectorAll('#ims-scan-form button,#ims-guardar-masivo'))e.disabled=state.bloquearScope;pintarLineas();$('filtros-lineas').disabled=false;$('actualizar-lineas').disabled=false;$('mas-lineas').disabled=false;}}
}
let seleccion;
function indicarLinea(row){
 document.dispatchEvent(new CustomEvent('ims:linea-activa',{detail:{inventarioId:state.inv?.id,lineaId:row?.id,posicion:row?.posicion}}));
}
$('modal-conteo').addEventListener('close',()=>indicarLinea(null));
function abrirConteo(row){
  const etapa=siguienteEtapa(row);if(!etapa||!state.usuario||state.formulario||state.bloquearScope)return;
  indicarLinea(row);
  seleccion={row:{...row},inv:{...state.inv},contexto:contexto(),etapa};
  $('form-conteo').reset();$('conteo-error').textContent='';$('conteo-titulo').textContent=etapa===3?'Registrar conteo final':'Registrar conteo '+etapa;
  $('producto-conteo').textContent=row.sku+' · '+(row.posicion||'Sin posición')+' · '+row.cliente+(row.agrupada?' · '+row.filasOrigen+' filas equivalentes':'');document.querySelector('label[for=cantidad]').textContent=(row.agrupada?'Cantidad total de C':'Cantidad de C')+etapa+(row.agrupada?' · incluye lo ya confirmado':'');
  $('observacion').value=row.observacion||'';$('nueva-posicion').value=row.nueva_posicion||'';
  $('modal-conteo').showModal();$('cantidad').focus();
}
async function enviar(record,c){
  if(state.usuario?.actorId!==record.actorId)throw Error('Inicia sesión con la cuenta que capturó este envío.');
  const data=await api(record.solicitud.firmaGrupo?'/api/conteos/grupo':'/api/conteos',{method:'POST',body:record.solicitud,csrf:state.csrf});
  if(!acuseValido(data,record.solicitud))throw Error('La respuesta no confirma esta captura. Conservamos el envío para revisión.');
  await confirmarPendiente(record.actorId,record.operacionId);try{await retirarBorrador(record.actorId,record.solicitud.inventarioId,record.lineaId);}catch{if(actual(c))aviso('Captura confirmada. El borrador local requiere revisión al actualizar.');}if(actual(c)){borradores.delete(record.lineaId);elegidas.delete(record.lineaId);}document.dispatchEvent(new CustomEvent('ims:captura-confirmada',{detail:{id:record.solicitud.inventarioId}}));
  if(actual(c)){ultimaCaptura={lineaId:record.lineaId,sku:record.sku,etapa:record.solicitud.etapa,cantidad:record.solicitud.cantidad,version:data.version};pintarUltimaCaptura();}
  if(actual(c))aviso(data.repetida?'La operación ya estaba guardada. Confirmación recuperada.':'Conteo guardado y confirmado.');
}
$('form-login').addEventListener('submit',async e=>{
  e.preventDefault();if(verificandoSesion)return;$('entrar').disabled=true;$('login-error').textContent='';
  const body={correo:$('correo').value,contrasena:$('contrasena').value};$('contrasena').value='';
  try{await entrar(await api('/api/sesion',{method:'POST',body,csrf:null}));}
  catch(e){$('login-error').textContent=e.message;}finally{$('entrar').disabled=false;}
});
$('form-conteo').addEventListener('submit',async e=>{
  e.preventDefault();if(state.formulario||!seleccion||!actual(seleccion.contexto))return;
  const s=seleccion,c=s.contexto;state.formulario=true;$('guardar-conteo').disabled=true;$('cerrar-conteo').disabled=true;$('conteo-error').textContent='';
  let creado=false;
  try{
    const solicitud={operacionId:crypto.randomUUID(),inventarioId:s.inv.id,lineaId:s.row.id,etapa:s.etapa,versionEsperada:s.row.version,cantidad:cantidadNormalizada($('cantidad').value)};
    if(s.row.firmaGrupo)solicitud.firmaGrupo=s.row.firmaGrupo;
    if($('observacion').value!==(s.row.observacion||''))solicitud.observacion=$('observacion').value;
    if($('nueva-posicion').value!==(s.row.nueva_posicion||''))solicitud.nuevaPosicion=$('nueva-posicion').value;
    const r=await guardarPendiente({operacionId:solicitud.operacionId,actorId:c.actorId,lineaId:s.row.id,solicitud,codigo:s.inv.codigo_operativo,sku:s.row.sku,creado:new Date().toISOString()});
    creado=true;$('modal-conteo').close();
    if(!r.nuevo){aviso('Esta línea tiene un envío pendiente. Reinténtalo desde Capturas pendientes.',true);return;}
    if(actual(c))aviso('Enviando captura. Espera la confirmación.');
    await enviar(r.registro,c);
    if(actual(c))await cargarLineas();
  }catch(e){
    if(creado)errorActual(e,c);else $('conteo-error').textContent=e.message;
  }finally{
    state.formulario=false;$('guardar-conteo').disabled=false;$('cerrar-conteo').disabled=false;
    if(actual(c))await actualizarPendientes();
  }
});
$('sincronizar').addEventListener('click',async()=>{
  if(state.sync||!state.usuario)return;state.sync=true;const c=contexto();pintarPendientes();
  try{
    const records=await listarPendientes(c.actorId);
    for(const r of records){if(!actual(c))break;await enviar(r,c);}
    if(actual(c)&&state.inv)await cargarLineas();
  }catch(e){errorActual(e,c);}finally{state.sync=false;if(actual(c))await actualizarPendientes();}
});
$('salir').addEventListener('click',async()=>{
  const c=contexto();$('salir').disabled=true;
  try{await api('/api/sesion/cerrar',{method:'POST'});if(actual(c)){mostrarAcceso();if(window.parent!==window)window.parent.postMessage({tipo:'ims:salida'},location.origin);}}
  catch(e){if(e.status===401)mostrarAcceso();else if(actual(c))aviso('No se pudo cerrar sesión. La sesión sigue activa; reintenta el cierre.',true);}
  finally{$('salir').disabled=false;}
});
$('cerrar-conteo').addEventListener('click',()=>{if(!state.formulario)$('modal-conteo').close();});
$('modal-conteo').addEventListener('cancel',e=>{if(state.formulario)e.preventDefault();});
$('actualizar-inv').addEventListener('click',()=>cargarInventarios());
$('mas-inventarios').addEventListener('click',()=>cargarInventarios(true));
$('actualizar-lineas').addEventListener('click',()=>cargarLineas());
$('mas-lineas').addEventListener('click',()=>cargarLineas(true));
$('actualizar-resumen').addEventListener('click',()=>cargarResumen());
$('form-inventarios').addEventListener('submit',e=>{
  e.preventDefault();cargarInventarios(false,{buscar:$('buscar-inventarios').value.trim(),cliente:$('cliente-inventarios').value,sede:$('sede-inventarios').value});
});
$('limpiar-inventarios').addEventListener('click',()=>{$('form-inventarios').reset();cargarInventarios(false,sinFiltros());});
$('form-lineas').addEventListener('submit',e=>{e.preventDefault();filtrosTabla={cliente:$('filtro-linea-cliente').value,sku:$('filtro-linea-sku').value.trim(),posicion:$('filtro-linea-posicion').value.trim(),captura:$('filtro-linea-captura').value,resultado:state.mostrarTeorico?$('filtro-linea-resultado').value:''};if(filtrosTabla.posicion){state.posicionLineas='';$('ims-posicion-activa').hidden=true;}void buscarCodigo();});
$('ims-aplicar-filtros').onclick=()=>$('form-lineas').requestSubmit();
$('limpiar-lineas').addEventListener('click',()=>{state.cancelarEleccion?.();$('form-lineas').reset();filtrosTabla={};state.posicionLineas='';$('ims-posicion-activa').hidden=true;$('buscar-lineas').value='';cargarLineas(false,'');});
function red(){ $('red').textContent=navigator.onLine?'Red disponible':'Sin red'; }
window.addEventListener('online',red);window.addEventListener('offline',red);red();
$('entrar').disabled=true;
// Registrar antes de cargar la sesión para aceptar enlaces directos a SKU y posición.
document.addEventListener('ims:contar-posicion',e=>{if(!state.inv||e.detail?.inventarioId!==state.inv.id)return;state.cancelarEleccion?.();state.posicionLineas=String(e.detail.posicion||'');filtrosTabla={sku:String(e.detail.sku||'')};$('form-lineas').reset();$('filtro-linea-sku').value=filtrosTabla.sku;$('ims-scan-coincidencias').replaceChildren();$('buscar-lineas').value='';$('ims-posicion-activa').textContent='Ubicación: '+state.posicionLineas+' · Selecciona la línea que vas a contar. Usa Limpiar para volver a todas.';$('ims-posicion-activa').hidden=!state.posicionLineas;void cargarLineas(false,'');});
try{await entrar(await api('/api/sesion'));}catch(e){mostrarAcceso(e.status===401?'':e.message);}
finally{verificandoSesion=false;$('entrar').disabled=false;}

async function actualizarWms(){
 if(!state.operacionNativa||!state.inv)return;const id=state.inv.id,c=contexto(),seq=++seqWms;
 try{const r=await api('/api/operacion/inventarios/'+id+'/avance');if(!actual(c)||state.inv?.id!==id||seq!==seqWms)return;if(r.conteoCiego&&state.mostrarTeorico){state.mostrarTeorico=false;for(const l of state.lineas)for(const k of ['depot','fisico','desfase','ajuste','resultado'])delete l[k];if(metaTabla){metaTabla.puedeVerTeorico=false;metaTabla.conteoCiego=true;for(const k of ['correctas','diferencias'])delete metaTabla.totales?.[k];}}document.dispatchEvent(new CustomEvent('ims:avance',{detail:r}));const a=r.totales;$('wms-avance').replaceChildren(...[['Líneas autorizadas',a.lineas],['Conteo 1',a.c1],['Conteo 2',a.c2],['Conteo final',a.c3]].map(([t,v])=>{const d=el('div');d.append(el('span',t),el('strong',mostrarEntero(v)));return d;}));$('wms-avance').hidden=false;$('wms-contexto').hidden=false;$('wms-contexto').textContent=r.borrador?'Stock pendiente de activar.':r.conteoCiego?'Conteo ciego: el stock teórico permanece oculto.':'Captura autorizada. Cada producto y ubicación conserva sus conteos independientes.';state.inv.estado=r.estado;for(const [k,h]of [['wms-series','#series'],['wms-analisis','#analisis'],['wms-supervision','']])$(k).href='/operacion?inventario='+id+h;$('wms-analisis').hidden=r.conteoCiego;$('wms-acciones').hidden=false;pintarLineas();}
 catch(e){if(!actual(c)||state.inv?.id!==id)return;if(e.status===403){$('wms-contexto').hidden=false;$('wms-contexto').textContent='Histórico consultable. Las capturas originales permanecen protegidas.';}else if(e.status===401)errorActual(e,c);}
}
let cerrarProducto;
$('producto-escanear').onclick=async()=>{try{$('producto-camara').hidden=false;cerrarProducto=await iniciarCamara($('producto-video'),{alLeer:v=>{$('producto-camara').hidden=true;$('buscar-lineas').value=v;void buscarCodigo();},alFallar:e=>{$('producto-camara').hidden=true;aviso(e.message,true);}});}catch(e){$('producto-camara').hidden=true;aviso(e.message,true);}};
$('producto-cerrar').onclick=()=>{cerrarProducto?.();$('producto-camara').hidden=true;};window.addEventListener('pagehide',()=>cerrarProducto?.());$('orden-lineas').onchange=pintarLineas;montarVistaColumnas();
let filtroRapidoTimer;$('ims-filtro-rapido').oninput=()=>{clearTimeout(filtroRapidoTimer);filtroRapidoTimer=setTimeout(()=>{$('buscar-lineas').value=$('ims-filtro-rapido').value;void buscarCodigo();},350);};$('ims-camara-rapida').onclick=()=>$('producto-escanear').click();

async function buscarCodigo(){
 const valor=$('buscar-lineas').value.trim(),c=contexto(),id=state.inv?.id,seq=++seqBusqueda;$('ean-coincidencias').replaceChildren();
 if(!id)return;
 void localizarProducto(valor);
 try{if(state.centroDisponible&&valor){const r=await api('/api/centro/ean?'+new URLSearchParams({inventario:id,codigo:valor}));if(!actual(c)||seq!==seqBusqueda||$('buscar-lineas').value.trim()!==valor)return;
  if(r.ambigua){aviso('Este EAN corresponde a varios productos autorizados. Selecciona el producto antes de contar.');for(const f of r.coincidencias){const b=el('button',f.cliente+' · '+f.sku,'secundario');b.type='button';b.onclick=()=>{$('buscar-lineas').value=f.sku;$('ean-coincidencias').replaceChildren();void cargarLineas(false,f.sku);};$('ean-coincidencias').append(b);}return;}
  if(r.coincidencias.length){const sku=r.coincidencias[0].sku;$('buscar-lineas').value=sku;const presentaciones=[...new Set(r.coincidencias.filter(f=>f.tipoCodigo).map(f=>f.tipoCodigo+' · '+(f.cantidadPresentacion===''?'cantidad no informada':f.cantidadPresentacion)))];aviso('EAN '+valor+' → producto '+sku+'. Selecciona su ubicación.'+(presentaciones.length?' Valor CANTIDAD del catálogo: '+presentaciones.join('; ')+'. La cantidad se introduce manualmente.':''));await cargarLineas(false,sku);return;}
 }if(actual(c)&&seq===seqBusqueda)await cargarLineas(false,valor);
 }catch(e){errorActual(e,c);}
}

matchMedia('(max-width:700px)').addEventListener('change',e=>{if(e.matches&&state.inv)$('inventarios-desplegable').open=false;});

async function localizarProducto(codigo){
 const c=contexto(),id=state.inv?.id,seq=++seqUbicaciones,valor=String(codigo||'').trim();if(!id)return;
 const emitir=d=>{if(actual(c)&&state.inv?.id===id&&seq===seqUbicaciones)document.dispatchEvent(new CustomEvent('ims:ubicaciones-producto',{detail:{inventarioId:id,codigo:valor,...d}}));};
 emitir({cargando:true,filas:[]});if(!valor){emitir({filas:[]});return;}
 try{let sku=valor;if(state.centroDisponible){const ean=await api('/api/centro/ean?'+new URLSearchParams({inventario:id,codigo:valor}));if(ean.ambigua){emitir({filas:[],error:'EAN asociado a varios productos. Busca el SKU exacto para elegir su ubicación.'});return;}if(ean.coincidencias.length)sku=ean.coincidencias[0].sku;}
 const filas=[];let cursor=null;do{const q=new URLSearchParams({buscar:sku,limite:'100',agrupar:'1'});if(cursor)q.set('cursor',cursor);const r=await api('/api/inventarios/'+id+'/lineas?'+q);if(!actual(c)||seq!==seqUbicaciones)return;validarPagina(r,'lineas');for(const l of r.datos)filas.push(Object.fromEntries(['id','sku','descripcion','posicion','serie','cliente','puede_contar'].map(k=>[k,l[k]])));cursor=r.siguiente;}while(cursor&&filas.length<2000);
 emitir({filas,parcial:!!cursor});
 }catch(e){emitir({filas:[],error:e.message});}
}
document.addEventListener('ims:localizar-producto',e=>{if(e.detail?.inventarioId===state.inv?.id)void localizarProducto(e.detail.codigo);});

document.addEventListener('ims:buscar-producto',e=>{if(!state.inv||e.detail?.inventarioId!==state.inv.id)return;state.posicionLineas='';$('ims-posicion-activa').hidden=true;$('buscar-lineas').value=String(e.detail.codigo||'');void buscarCodigo();});
document.addEventListener('ims:actualizar-capturas',()=>{if(state.inv)void cargarLineas();});

function encolarBorrador(row,valor,extras={}){const c=contexto(),id=state.inv?.id; elegidas.delete(row.id);const p=(escriturasBorrador.get(row.id)||Promise.resolve()).catch(()=>{}).then(()=>actual(c)&&state.inv?.id===id?cambiarBorrador(row,valor,{propagar:true,extras}):undefined);escriturasBorrador.set(row.id,p);void p.finally(()=>{if(escriturasBorrador.get(row.id)===p)escriturasBorrador.delete(row.id);}).catch(()=>{});return p;}
async function cambiarBorrador(row,valor,{propagar=false,extras={}}={}){if(!state.inv||!state.usuario)return;const c=contexto(),id=state.inv.id;try{if(borradorDesactualizado(row,borradores.get(row.id)))throw Error('La línea o su agrupación cambió. Revisa y descarta el borrador anterior antes de volver a capturar.');const cantidadValor=extras.preservarCantidad?(borradores.get(row.id)?.cantidad??valor):valor;const d={actorId:c.actorId,inventarioId:id,lineaId:row.id,sku:row.sku,fila:Object.fromEntries(['id','sku','version','firmaGrupo','conteo_1','conteo_2','conteo_final'].filter(k=>row[k]!==undefined).map(k=>[k,row[k]])),version:row.version,...(row.firmaGrupo?{firmaGrupo:row.firmaGrupo}:{}),etapa:siguienteEtapa(row),cantidad:cantidadValor.trim()===''?'':cantidadNormalizada(cantidadValor),observacion:extras.observacion??borradores.get(row.id)?.observacion??row.observacion??'',nuevaPosicion:extras.nuevaPosicion??borradores.get(row.id)?.nuevaPosicion??row.nueva_posicion??''};await guardarBorrador(d);if(!actual(c)||state.inv?.id!==id)return;borradores.set(row.id,d);if(d.cantidad)elegidas.add(row.id);else elegidas.delete(row.id);if(!document.activeElement?.closest('#lineas'))pintarLineas();else{const check=document.querySelector('[data-elegir="'+row.id+'"]');if(check)check.checked=elegidas.has(row.id);$('ims-borradores-estado').hidden=false;$('ims-borradores-estado').textContent=borradores.size+' borradores resguardados para este inventario.';}}catch(e){errorActual(e,c);if(propagar)throw e;}}
async function enviarBorrador(row,d,c){if(!d.cantidad)throw Error('Indica la cantidad física antes de guardar; vacío sigue pendiente y cero confirma ausencia.');if(borradorDesactualizado(row,d)||d.etapa!==siguienteEtapa(row))throw Error('La línea cambió. Revisa la etapa y el borrador antes de guardar.');const solicitud={operacionId:crypto.randomUUID(),inventarioId:state.inv.id,lineaId:row.id,versionEsperada:row.version,etapa:d.etapa,cantidad:d.cantidad,observacion:d.observacion,nuevaPosicion:d.nuevaPosicion,...(d.firmaGrupo?{firmaGrupo:d.firmaGrupo}:{})};const r=await guardarPendiente({operacionId:solicitud.operacionId,actorId:c.actorId,lineaId:row.id,solicitud,codigo:state.inv.codigo_operativo,sku:row.sku,creado:new Date().toISOString()});if(!r.nuevo)throw Error('La línea tiene un envío pendiente. Usa Reintentar envíos.');await enviar(r.registro,c);}
async function guardarCantidadFila(row,valor){
 if(state.formulario||state.guardandoMasivo||state.scanOcupado||state.bloquearScope)return;
 const c=contexto();state.formulario=true;try{await encolarBorrador(row,valor);edicionesCantidad.delete(row.id);await enviarBorrador(row,borradores.get(row.id),c);await cargarLineas();$('ims-scan-codigo').focus();}catch(e){errorActual(e,c);}finally{state.formulario=false;await actualizarPendientes();}
}
$('ims-guardar-masivo').onclick=async()=>{if(state.formulario||state.guardandoMasivo||state.bloquearScope||state.soloLectura||!state.almacen||!state.inv)return;const c=contexto();state.guardandoMasivo=true;state.formulario=true;let confirmadas=0;try{await lecturas.terminar();await Promise.all([...escriturasBorrador.values()]);for(const [id,edicion]of [...edicionesCantidad]){if(!actual(c))break;await encolarBorrador(edicion.row,edicion.valor);if(edicionesCantidad.get(id)===edicion)edicionesCantidad.delete(id);}await Promise.all([...escriturasBorrador.values()]);for(const id of [...elegidas]){if(!actual(c))break;const d=borradores.get(id),row=state.lineas.find(r=>r.id===id)||d?.fila;if(!d||!row)continue;await enviarBorrador(row,d,c);confirmadas++;}if(actual(c)){aviso(confirmadas+' capturas confirmadas. Las demás conservan su borrador.');await cargarLineas();}}catch(e){errorActual(e,c);}finally{state.guardandoMasivo=false;state.formulario=false;if(actual(c))await actualizarPendientes();}};
$('ims-todas-filas').onchange=()=>{for(const e of document.querySelectorAll('[data-elegir]')){if(e.disabled||!e.getClientRects().length)continue;e.checked=$('ims-todas-filas').checked;e.checked?elegidas.add(e.dataset.elegir):elegidas.delete(e.dataset.elegir);}};
$('ims-info-extra').onchange=()=>{document.body.classList.toggle('ims-info-extra',$('ims-info-extra').checked);$('ims-ojo-info').setAttribute('aria-pressed',String($('ims-info-extra').checked));};$('ims-ojo-info').onclick=()=>{$('ims-info-extra').checked=!$('ims-info-extra').checked;$('ims-info-extra').onchange();};
/** El codigo no esta en la posicion que se esta contando. En vez de un error
 * sin salida, se busca en el resto del inventario y se dice donde esta y en que
 * estado, con un boton para ir a contar alli. No se registra nada: contar aqui
 * lo que fisicamente esta en otra posicion falsearia las dos. */
async function avisarDondeEsta({c,id,sku,valor,posicionIntento}){
 const box=$('ims-scan-coincidencias');box.replaceChildren();
 const coincide=l=>l.sku.toUpperCase()===sku.toUpperCase()||l.serie?.toUpperCase()===valor.toUpperCase();
 let otras=[];
 try{
  const q=new URLSearchParams({buscar:sku,limite:'100'});if(location.pathname==='/ims')q.set('agrupar','1');
  const r=await api('/api/inventarios/'+id+'/lineas?'+q);
  if(!actual(c)||state.inv?.id!==id)return;
  validarPagina(r,'lineas');
  otras=r.datos.filter(l=>coincide(l)&&String(l.posicion??'').trim()!==String(posicionIntento??'').trim());
 }catch(e){
  if(actual(c))aviso('No se encontro el codigo en esta ubicacion y la consulta del resto fallo: '+e.message,true);
  return;
 }
 if(!posicionIntento){
  aviso('El codigo '+valor+' no tiene una linea autorizada para contar en este inventario.',true);
  return;
 }
 if(!otras.length){
  aviso('El codigo '+valor+' no tiene una linea autorizada en '+posicionIntento+' ni en ninguna otra ubicacion de este inventario.',true);
  return;
 }
 // Aviso, no error: el operario no hizo nada mal, el articulo esta en otro sitio.
 aviso('El codigo '+valor+' no esta en '+posicionIntento+'. Esta en '+otras.map(l=>l.posicion||'sin posicion').join(', ')+'.');
 box.append(el('strong','El codigo '+valor+' no pertenece a '+posicionIntento+'. No se registro ninguna captura.'));
 for(const l of otras){
  const detalle=[l.sku,l.posicion||'sin posicion',estadoLinea(l).texto];
  if(state.mostrarTeorico&&l.depot!==undefined&&l.depot!==null)detalle.push('teorico '+mostrarCantidad(l.depot));
  for(const [k,t] of [['serie','Serie'],['lote','Lote'],['cliente','Cliente']])if(l[k])detalle.push(t+': '+l[k]);
  const fila=el('div',undefined,'wms-tools');
  fila.append(el('span',detalle.join(' · ')));
  if(l.posicion){
   const ir=el('button','Contar en '+l.posicion,'secundario');ir.type='button';
   ir.onclick=()=>{box.replaceChildren();document.dispatchEvent(new CustomEvent('ims:contar-posicion',{detail:{inventarioId:id,posicion:l.posicion}}));};
   fila.append(ir);
  }
  box.append(fila);
 }
 const cerrar=el('button','Entendido','texto-boton');cerrar.type='button';
 cerrar.onclick=()=>box.replaceChildren();box.append(cerrar);
}
async function procesarLectura({c,id,valor,etapa,cantidadEntrada,posicionIntento,clienteIntento}){
 if(!actual(c)||state.inv?.id!==id)throw Error('La lectura pertenece a otro inventario.');
 if(state.posicionLineas!==posicionIntento)throw Error('La ubicación cambió. Repite la lectura en la ubicación elegida.');
 state.scanOcupado=true;
 try{
  let sku=valor;if(state.centroDisponible){const r=await api('/api/centro/ean?'+new URLSearchParams({inventario:id,codigo:valor}));if(!actual(c))return;if(r.ambigua)throw Error('EAN con varios productos: elige el producto en la búsqueda antes de contar.');if(r.coincidencias.length)sku=r.coincidencias[0].sku;}
  const q=new URLSearchParams({buscar:sku,limite:'100'});if(location.pathname==='/ims')q.set('agrupar','1');if(posicionIntento)q.set('posicion',posicionIntento);if(clienteIntento)q.set('cliente',clienteIntento);
  const r=await api('/api/inventarios/'+id+'/lineas?'+q);if(!actual(c))return;validarPagina(r,'lineas');
  const rs=r.datos.filter(l=>(l.sku.toUpperCase()===sku.toUpperCase()||l.serie?.toUpperCase()===valor.toUpperCase())&&l.puede_contar);
  if(r.siguiente)throw Error('Hay más coincidencias. Selecciona primero una ubicación exacta.');
  if(!rs.length){await avisarDondeEsta({c,id,sku,valor,posicionIntento});return;}
  let row=rs[0];if(rs.length>1){
   row=await new Promise((resolve,reject)=>{
    state.cancelarEleccion=()=>{state.cancelarEleccion=null;$('ims-scan-coincidencias').replaceChildren();reject(Error('La selección cambió. Repite la lectura.'));};
    const box=$('ims-scan-coincidencias');box.replaceChildren();
    const {comunes,opciones}=resumirCoincidencias(rs),{cuantas,comun}=tituloCoincidencias(rs);
    const porId=new Map(rs.map(l=>[l.id,l]));
    box.append(el('strong','Elige la ubicación que estás contando · '+cuantas+' existencias. Las demás se conservan.'));
    if(comun)box.append(el('small','Todas comparten: '+comun,'nota'));
    const lista=el('div',undefined,'coincidencias-lista');
    const buscar=el('input');buscar.type='search';buscar.className='coincidencias-buscar';
    buscar.placeholder='Filtrar por ubicación…';buscar.setAttribute('aria-label','Filtrar las ubicaciones del código leído');
    const pintar=()=>{
     const vistas=ordenarCoincidencias(filtrarCoincidencias(opciones,buscar.value));
     lista.replaceChildren(...(vistas.length?vistas.map(o=>{
      const l=porId.get(o.id),b=el('button',undefined,'coincidencia');b.type='button';
      b.append(el('strong',o.posicion));
      b.append(el('small',estadoLinea(l).texto));
      if(state.mostrarTeorico&&l.depot!==undefined&&l.depot!==null)b.append(el('small','Teórico '+mostrarCantidad(l.depot)));
      for(const d of o.distintivos)b.append(el('small',d));
      b.setAttribute('aria-label','Contar en '+o.posicion+(o.distintivos.length?' · '+o.distintivos.join(' · '):''));
      b.onclick=()=>{state.cancelarEleccion=null;box.replaceChildren();resolve(l);};
      return b;}):[el('small','Ninguna ubicación coincide con «'+buscar.value+'».','nota')]));
    };
    buscar.oninput=pintar;
    // El buscador solo estorba con pocas opciones.
    if(opciones.length>6)box.append(buscar);
    box.append(lista);pintar();
    const cancelar=el('button','Cancelar esta lectura','texto-boton');cancelar.type='button';
    cancelar.onclick=()=>{state.cancelarEleccion=null;box.replaceChildren();reject(Error('Lectura cancelada sin modificar capturas.'));};
    box.append(cancelar);
   });
  }
  if(!actual(c)||state.inv?.id!==id||state.posicionLineas!==posicionIntento)throw Error('El inventario o la ubicación cambió. Repite la lectura.');
  const pendiente=siguienteEtapa(row);
  if(!pendiente){
   if([row.conteo_1,row.conteo_2,row.conteo_final].every(v=>v!==null)){document.dispatchEvent(new CustomEvent('ims:abrir-ajuste',{detail:{inventarioId:id,linea:row}}));aviso('C1, C2 y C3 completos. Revisa el ajuste e indica motivo y justificación; no se registró otra captura.');return;}
   throw Error('La secuencia heredada requiere revisión. Se conservan los conteos confirmados.');
  }
  etapa=pendiente;$('ims-scan-etapa').value=String(etapa);


  const anterior=borradores.get(row.id);if(borradorDesactualizado(row,anterior))throw Error('La línea cambió. Revisa el borrador antes de seguir sumando.');
  state.lineas=state.lineas.some(l=>l.id===row.id)?state.lineas.map(l=>l.id===row.id?row:l):[row,...state.lineas];
  indicarLinea(row);
  const politica=politicaLectura({serie:row.serie,cantidadEntrada,anterior:anterior?.cantidad??row['registrado_'+['conteo_1','conteo_2','conteo_final'][etapa-1]]??'0'}),cantidad=politica.cantidad;
  await encolarBorrador(row,cantidad);ultimaCaptura=null;
  const box=$('ims-resultado-captura');box.hidden=false;box.className='resultado-captura resultado-borrador';box.replaceChildren(el('strong','Lectura preparada · '+row.sku),el('p','C'+etapa+': '+mostrarCantidad(cantidad)+' · '+row.posicion),el('p',politica.serie?'Serie identificada: se registra exactamente 1 unidad.':politica.guardar?'Registrando la cantidad total digitada…':'Acumulado por unidades sin confirmar. Guardar masivo confirma las capturas seleccionadas.'));
  if(politica.guardar){state.formulario=true;try{await enviarBorrador(row,borradores.get(row.id),c);await cargarLineas();}finally{state.formulario=false;await actualizarPendientes();}}
 }finally{state.scanOcupado=false;}
}
$('ims-localizar-codigo').onclick=()=>{const codigo=$('ims-scan-codigo').value.trim()||$('ims-filtro-rapido').value.trim()||$('buscar-lineas').value.trim();if(!codigo){aviso('Escribe un SKU, EAN o serie para localizar sus ubicaciones.');return;}state.cancelarEleccion?.();document.dispatchEvent(new CustomEvent('ims:ver-localizacion',{detail:{inventarioId:state.inv?.id,codigo}}));};
$('ims-scan-form').onsubmit=e=>{
 e.preventDefault();if((state.formulario&&!state.scanOcupado)||state.guardandoMasivo||state.bloquearScope||!state.almacen||!state.inv||state.soloLectura){aviso('Espera a que termine el guardado antes de registrar otra lectura.',true);return;}
 const valor=$('ims-scan-codigo').value.trim();if(!valor)return;
 const lectura={c:contexto(),id:state.inv.id,valor,etapa:Number($('ims-scan-etapa').value),cantidadEntrada:$('ims-scan-cantidad').value,posicionIntento:state.posicionLineas,clienteIntento:filtrosTabla.cliente};
 $('ims-scan-codigo').value='';$('ims-scan-codigo').focus();void lecturas.agregar(()=>procesarLectura(lectura)).catch(e=>errorActual(e,lectura.c));
};

function pintarRevisionBorradores(){let d=$('ims-revision-borradores');if(!d){d=el('details',undefined,'ims-herramientas');d.id='ims-revision-borradores';$('ims-borradores-estado').after(d);}d.hidden=!borradores.size;const abierto=d.open;d.replaceChildren(el('summary','Revisar borradores guardados · '+borradores.size),el('p','Estas cantidades siguen sin confirmarse. Si cambió la agrupación, revisa el borrador antes de descartarlo y registrar el total de la fila actual.'));
 for(const [id,b]of borradores){const p=el('p'),quitar=el('button','Descartar este borrador');quitar.type='button';p.append(el('strong',b.sku+' · C'+b.etapa+': '+mostrarCantidad(b.cantidad||null)),el('small',b.observacion||''));quitar.onclick=async()=>{if(!confirm('Descartar el borrador sin confirmar de '+b.sku+' · '+mostrarCantidad(b.cantidad||null)+' unidades. Las capturas confirmadas se conservan.'))return;const c=contexto(),invId=state.inv.id;try{await retirarBorrador(c.actorId,invId,id);if(actual(c)&&state.inv?.id===invId){borradores.delete(id);elegidas.delete(id);edicionesCantidad.delete(id);pintarLineas();}}catch(e){errorActual(e,c);}};p.append(quitar);d.append(p);}d.open=abierto;
}

// Refresco de lectura: nunca interrumpe capturas ni invalida borradores locales.
setInterval(()=>{if(document.hidden||!state.inv||!state.usuario||state.formulario||state.scanOcupado||state.cargandoLineas||state.guardandoMasivo||borradores.size||edicionesCantidad.size||state.pendientes.length||document.querySelector('dialog[open]')||document.activeElement?.closest('input,textarea,select'))return;document.dispatchEvent(new Event('ims:actualizar-capturas'));},10000);

document.addEventListener('ims:politica-ui',e=>{const anterior=state.modulosUI?.conteo??true;state.modulosUI=e.detail?.modulos||{};if(state.inv&&anterior!==(state.modulosUI.conteo??true))pintarLineas();});
