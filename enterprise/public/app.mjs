import {abrirTrazabilidad} from './tablas.mjs';
import './ingreso-google.mjs';
import {coincideRuta,memoriaVista,filtrosRuta,etiquetaEstado,resumenConteo,crucesSku} from './presentacion-conteo.mjs';
import {abrirEvidencias,cerrarEvidencias} from './evidencias-ui.mjs';
import {guardarBorrador,leerBorradores,retirarBorrador,politicaLectura,crearColaLecturas} from './borradores-wms.mjs';
import {iniciarCamara} from './camara.mjs';
import {cantidadCaptura,siguienteEtapa,acuseValido,validarPagina,validarResumen,mostrarEntero} from './modelo.mjs';
import {formatearCantidad as mostrarCantidad} from './cantidades.mjs';
import {listarPendientes,guardarPendiente,confirmarPendiente} from './pendientes.mjs';
const lecturas=crearColaLecturas();
const $=id=>document.getElementById(id);$('ims-filtros-avanzados').before($('limpiar-lineas'));
const state={usuario:null,csrf:null,epoch:0,inventarios:[],lineas:[],inv:null,pendientes:[],almacen:false,sync:false,formulario:false,scanOcupado:false,cargandoLineas:false,bloquearScope:false,scopeLineas:null,cursorInv:null,cursorLineas:null};
Object.defineProperty(state,'soloLectura',{get:()=>!!state.soloLecturaBase||state.modulosUI?.conteo===false||document.body.dataset.capturaPolitica==='false'});
document.addEventListener('ims:solicitar-contexto',()=>{if(state.inv)document.dispatchEvent(new CustomEvent('ims:inventario',{detail:{id:state.inv.id,inventario:{...state.inv},centro:state.centroDisponible,usuario:state.usuario,csrf:state.csrf}}));});
const borradorDesactualizado=(r,d)=>!!d&&(d.version!==r.version||d.firmaGrupo!==r.firmaGrupo);
let filtrosTabla={},metaTabla=null,ultimaCaptura=null,vistaPlanilla=false,temporizadorTabla;
const columnasPlanilla=[['numero','#'],['codigo_operativo','Inventario'],['fecha_inicio','Fecha inicio'],['fecha_entrega','Fecha entrega'],['cliente','Cliente'],['abc','ABC'],['sku','Producto'],['descripcion','Descripción del producto'],['serie','Serie'],['lote','Lote'],['despacho','N° despacho'],['partida','N° partida'],['pallet','Pallet'],['categoria','Categoría lógica'],['estado_mercancia','Estado mercancía'],['posicion','Posición'],['unidad','Unidad'],['depot','Stock teórico'],['fisico','Conteo calculado'],['desfase','Desfase'],['resultado','Resultado unidades'],['conteo_1','Conteo No. 1'],['conteo_2','Conteo No. 2'],['conteo_final','Conteo final'],['ajuste','Ajuste'],['motivo','Motivo'],['justificacion','Justificación'],['observacion','Observación'],['nueva_posicion','Nueva posición'],['usuarios','Usuarios de capturas en IMS']];
let filaElegida;
let retomarFila,memoria, ruta, fijos=[], versionCampos, restaurando=false;
const panelCampos=el('details'),opcionesCampos=el('div'),guardarCampos=el('button','Guardar para el equipo');
panelCampos.className='ims-campos-fila';panelCampos.hidden=true;
panelCampos.append(el('summary','Detalles visibles en cada fila'),opcionesCampos);
$('ims-scan-form').before(panelCampos);
for(const nombre of ['Serie','Lote','Partida']){
 const l=el('label'),c=el('input');c.type='checkbox';c.value=nombre.toLowerCase();l.append(c,nombre);opcionesCampos.append(l);
}
guardarCampos.type='button';opcionesCampos.append(guardarCampos);
guardarCampos.onclick=async()=>{
 const id=state.inv.id,campos=[...opcionesCampos.querySelectorAll('input:checked')].map(c=>c.value);
 guardarCampos.disabled=true;
 try{
  const res=await api('/api/operacion/campos_fila',{method:'POST',body:{inventarioId:id,operacionId:crypto.randomUUID(),versionEsperada:versionCampos,campos}});
  if(state.inv?.id===id){versionCampos=res.version;fijos=campos;panelCampos.open=false;pintarLineas();aviso('Detalles guardados para el inventario.');}
 }catch(e){aviso(e.message,true);void actualizarWms();}finally{guardarCampos.disabled=false;}
};
document.addEventListener('ims:avance',({detail:r})=>{
 if(!state.inv||r.inventarioId!==state.inv.id||!Array.isArray(r.camposFila))return;
 panelCampos.hidden=!r.puedeConfigurarCantidades||r.estado!=='EN_PROCESO';
 versionCampos=r.versionCampos;
 if(!panelCampos.open)for(const c of opcionesCampos.querySelectorAll('input'))c.checked=r.camposFila.includes(c.value);
 if(fijos.join()!==r.camposFila.join()){fijos=r.camposFila;if(!$('lineas').contains(document.activeElement))pintarLineas();}
});
function guardarPausa(){
 if(!state.inv||!state.usuario||restaurando||location.pathname!=='/ims')return;
 recordar();
 memoriaVista(state.usuario.actorId,'terminal','pausa').guardar({id:state.inv.id,hora:Date.now(),y:window.scrollY});
}
window.addEventListener('pagehide',guardarPausa);
document.addEventListener('visibilitychange',()=>{if(document.hidden)guardarPausa();});
function recordar(){
 if(!memoria||restaurando||!state.inv)return;
 memoria.guardar({posicion:state.posicionLineas,buscar:state.busquedaLineas,filtros:filtrosTabla,orden:$('orden-lineas').value,
  correctos:$('ims-ver-correctos').checked,ruta:ruta.leer(),fila:filaElegida});
}
function restaurar(inv){
 memoria=memoriaVista(state.usuario.actorId,inv.id,'lineas');
 const m=memoria.leer();
 panelCampos.hidden=true;panelCampos.open=false;fijos=[];retomarFila=filaElegida=m.fila;
 vistaPlanilla=document.body.dataset.imsVista==='tabla';
 $('orden-lineas').value=m.orden==='posicion'?'posicion':'producto';
 $('ims-ver-correctos').checked=!!m.correctos;
 state.busquedaLineas=$('buscar-lineas').value=m.buscar||'';
 state.posicionLineas=vistaPlanilla?'':m.posicion||'';
 if(state.posicionLineas){$('ims-posicion-activa').textContent='Ubicación: '+state.posicionLineas;$('ims-posicion-activa').hidden=false;}
 for(const k of ['sku','cliente','posicion','captura']){
  const v=m.filtros?.[k];if(typeof v==='string'&&v)filtrosTabla[k]=v;
  $('filtro-linea-'+k).value=filtrosTabla[k]||'';
 }
 ruta?.caja.remove();
 const anterior=m.ruta||{};
 if(m.filtros?.resultado)anterior.estados=m.filtros.resultado==='NOVEDADES'?['PENDIENTE','SOBRANTE','FALTANTE']:[m.filtros.resultado];
 ruta=filtrosRuta(anterior,f=>{
  if(f.estados){$('filtro-linea-resultado').value='';if(filtrosTabla.resultado){filtrosTabla.resultado='';void cargarLineas();return;}}
  pintarLineas();
 });
 ruta.visible(false);$('ims-scan-form').before(ruta.caja);
 restaurando=false;
}
function visibles(){
 const f=ruta?.leer()||{};
 return state.lineas.filter(r=>coincideRuta(r.posicion,f)&&(!state.mostrarTeorico||!f.estados||f.estados.includes(r.resultado)))
 .sort((a,b)=>($('orden-lineas').value==='producto'?ordenNatural.compare(a.sku,b.sku):0)||ordenarFilas(a,b));
}
function detalleFila(location,row){
 location.append(el('strong',row.posicion||'Sin posición registrada'));
 const d=el('details');d.append(el('summary','Detalles'));
 for(const [k,label] of [['cliente','Cliente'],['serie','Serie'],['lote','Lote'],['partida','Partida'],['codigo_cliente_erp','Cliente ERP'],['estado_mercancia','Estado'],['categoria','Categoría'],['pallet','Pallet'],['despacho','Despacho'],['abc','ABC']]){
  const destino=fijos.includes(k)?location:d;
  destino.append(el('small',label+': '+(k==='abc'?abcTabla(row[k]):row[k]||'—')));
 }
 location.append(d);
}

function prepararFila(tr,row){
 const clave=JSON.stringify([state.inv?.id,row.id]);
 tr.dataset.linea=row.id;
 tr.classList.toggle('ims-fila-elegida',filaElegida===clave);
 const marcar=()=>{
  filaElegida=clave;recordar();
  tr.parentElement?.querySelector('.ims-fila-elegida')?.classList.remove('ims-fila-elegida');
  tr.classList.add('ims-fila-elegida');
 };
 tr.addEventListener('click',marcar);
 tr.addEventListener('focusin',marcar);
}
function abcTabla(valor){
 const abc=String(valor??'').trim().toUpperCase();
 return ['A','B','C'].includes(abc)?abc:'C';
}
async function contarDesdeTabla(origen,boton,info,campo){
 if(state.soloLectura||state.formulario||state.scanOcupado||state.guardandoMasivo||state.bloquearScope||!state.almacen)return;
 if(!campo.value.trim()){info.textContent='Ingresa la cantidad en la columna de conteo.';campo.focus();return;}
 const c=contexto(),id=state.inv.id;
 boton.disabled=true;info.textContent='Verificando línea…';
 try{
  const q=new URLSearchParams({agrupar:'1',lineaConteo:origen.id,limite:'1'});
  const respuesta=await api('/api/inventarios/'+id+'/lineas?'+q);
  if(!actual(c)||id!==state.inv?.id||!vistaPlanilla||!boton.isConnected)return;
  validarPagina(respuesta,'lineas');
  const [row]=respuesta.datos;
  if(!row||row.inventario_id!==id||row.versionOrigen!==origen.version||!row.puede_contar||row.sku!==origen.sku||row.cliente_id!==origen.cliente_id||row.posicion!==origen.posicion)throw Error('La línea cambió o no está disponible. Actualiza la tabla.');
  if(state.soloLectura||state.inv.estado!=='EN_PROCESO'||state.formulario||state.scanOcupado||state.bloquearScope)throw Error('Captura no disponible en este momento.');
  if(siguienteEtapa(row)!==siguienteEtapa(origen))throw Error('La etapa cambió. Actualiza la tabla antes de contar.');
  const tr=campo.closest('tr');
  if([...document.querySelectorAll('#planilla-vista [data-editada]')].some(x=>!tr.contains(x)))throw Error('Guarda primero las notas de las otras filas.');
  if(state.pendientes.some(p=>p.lineaId===row.id))throw Error('Hay un envío pendiente. Revisa las capturas.');
  if(borradorDesactualizado(row,borradores.get(row.id)))throw Error('El borrador cambió. Revísalo antes de registrar.');
  const valor=campo.value.trim();
  if(valor) cantidadCaptura(valor);
  if(valor&&(row.agrupada||borradores.has(row.id)||edicionesCantidad.has(row.id)))throw Error('Abre Ir a contar para revisar el total del grupo o el borrador.');
  const notas=[...tr.querySelectorAll('[data-nota][data-editada]')];
  if(!valor){
   if(notas.length)throw Error('Escribe la cantidad o pulsa Guardar notas.');
   info.textContent='Indica la cantidad.';campo.focus();return;
  }
  if(state.guardandoMasivo||state.cargandoLineas||state.scanOcupado||!state.almacen)throw Error('Espera a que se actualice la tabla y vuelve a pulsar Enter.');
  const solicitud={operacionId:crypto.randomUUID(),inventarioId:id,lineaId:row.id,versionEsperada:row.version,
   etapa:siguienteEtapa(row),cantidad:cantidadCaptura(valor),...Object.fromEntries(notas.map(x=>[x.dataset.nota,x.value]))};
  if(row.firmaGrupo)solicitud.firmaGrupo=row.firmaGrupo;
  state.formulario=true;
  const controles=[...tr.querySelectorAll('input:not(:disabled)')];
  controles.forEach(x=>x.disabled=true);
  try{
   const pendiente=await guardarPendiente({operacionId:solicitud.operacionId,actorId:c.actorId,lineaId:row.id,solicitud,codigo:state.inv.codigo_operativo,sku:row.sku,creado:new Date().toISOString()});
   if(!pendiente.nuevo)throw Error('Captura pendiente. Usa Reintentar envíos.');
   info.textContent='Registrando…';
   await enviar(pendiente.registro,c);
   if(actual(c)&&state.inv?.id===id){campo.value='';notas.forEach(x=>delete x.dataset.editada);await cargarLineas();}
  }finally{
   state.formulario=false;controles.forEach(x=>x.disabled=false);await actualizarPendientes();
  }
 }catch(error){if(actual(c)){info.textContent=error.message;aviso(error.message,true);}}
 finally{boton.disabled=false;}
}
function pintarPlanilla(){
 const box=$('planilla-vista');box.hidden=!vistaPlanilla;$('captura-tabla').hidden=vistaPlanilla;if(!vistaPlanilla)return;
 const cols=columnasPlanilla.filter(([k])=>state.mostrarTeorico||!['depot','fisico','desfase','resultado','ajuste'].includes(k)),firma=cols.map(c=>c[0]).join('|');let t=box.querySelector('table');
 if(!t||t.dataset.columnas!==firma){t=el('table');t.id='tabla-planilla';t.dataset.busquedaRemota='true';t.dataset.columnas=firma;const h=el('thead'),tr=el('tr');for(const[k,titulo]of cols){const th=el('th',titulo);if(!['numero','codigo_operativo','fecha_inicio','fecha_entrega','pallet'].includes(k))th.dataset.campo=k;tr.append(th);}h.append(tr);tr.append(el('th','Acción'));t.append(h,el('tbody'));const alternar=el('button','Ver columnas y filtros','ims-alternar-tabla secundario');
 alternar.type='button';alternar.setAttribute('aria-pressed',String(box.classList.contains('columnas')));
 const rotulo=()=>{const completa=box.classList.contains('columnas');alternar.textContent=completa?'Ver tarjetas':'Ver columnas y filtros';alternar.setAttribute('aria-pressed',String(completa));};
 alternar.onclick=()=>{box.classList.toggle('columnas');box.scrollLeft=0;rotulo();};
 rotulo();box.replaceChildren(alternar,t);}
 t.tBodies[0].replaceChildren();for(const r of visibles()){const tr=el('tr');prepararFila(tr,r);for(const[k]of cols){const numerico=['conteo_1','conteo_2','conteo_final','depot','fisico','desfase','ajuste'].includes(k);tr.append(el('td',k==='abc'?abcTabla(r[k]):numerico?mostrarCantidad(r[k]):k.startsWith('fecha_')?(r[k]?.slice(0,10)||'—'):r[k]||'—'));}cols.forEach(([k,titulo],i)=>{tr.cells[i].dataset.campo=k;
 if(k==='abc'||k==='resultado'){
  const celda=tr.cells[i],v=celda.textContent;
  if(['A','B','C','PENDIENTE','CORRECTO','FALTANTE','SOBRANTE'].includes(v)){
   const marca=el('span',v,'ims-marca');marca.dataset.valor=v;celda.replaceChildren(marca);
  }
 }tr.cells[i].dataset.etiqueta=titulo;if(!r[k]&&['serie','lote','partida','despacho','pallet','estado_mercancia'].includes(k))tr.cells[i].classList.add('sin-atributo');});
 const td=el('td'),b=el('button','Ir a contar');td.dataset.campo='accion';b.type='button';b.className='ir-ubicacion';b.title='Abrir el conteo por ubicación';b.onclick=()=>document.dispatchEvent(new CustomEvent('ims:contar-posicion',{detail:{inventarioId:state.inv.id,posicion:r.posicion||'',sku:r.sku}}));td.append(b);if(r.puede_contar&&!state.soloLectura&&state.inv?.estado==='EN_PROCESO'){
 if(state.centroDisponible){
  const foto=el('button','Fotos','foto-linea');foto.type='button';
  foto.setAttribute('aria-label','Fotos de '+r.sku+' en '+r.posicion);
  foto.onclick=()=>{const c=contexto();void abrirEvidencias({linea:r,actorId:c.actorId,puedeGuardar:!state.soloLectura&&r.puede_contar&&state.inv?.estado==='EN_PROCESO',api,vigente:()=>actual(c)});};
  td.append(foto);
 }
 if(state.almacen&&siguienteEtapa(r)){
  const etapa=siguienteEtapa(r);
  tr.querySelector('[data-campo="'+['conteo_1','conteo_2','conteo_final'][etapa-1]+'"]').classList.add('etapa-activa');
  const capturar=el('button','Contar aquí','primario'),info=el('small');capturar.type='button';info.setAttribute('role','status');
  capturar.dataset.etapa='C'+etapa;capturar.disabled=state.bloquearScope;const campo=el('input');campo.inputMode='decimal';campo.enterKeyHint='done';campo.className='cantidad-tabla';
  campo.placeholder='C'+etapa;campo.setAttribute('aria-label','Cantidad C'+etapa+' de '+r.sku);
  campo.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!e.repeat&&!e.isComposing&&campo.value.trim())capturar.click();}};
  capturar.onclick=()=>contarDesdeTabla(r,capturar,info,campo);tr.querySelector('.etapa-activa').replaceChildren(campo);td.prepend(capturar,info);
 }
 for(const [k,n] of [['observacion','observacion'],['nueva_posicion','nuevaPosicion']]){
  const cell=tr.cells[cols.findIndex(([campo])=>campo===k)];if(!cell)continue;
  const input=el('input');input.dataset.nota=n;
  input.onkeydown=e=>{
   if(e.key!=='Enter'||e.isComposing||e.repeat)return;
   const campo=tr.querySelector('.cantidad-tabla');
   if(campo?.value.trim()){e.preventDefault();tr.querySelector('button[data-etapa]')?.click();}
  };
  input.oninput=()=>input.dataset.editada='1';input.value=r[k]||'';input.maxLength=n==='observacion'?2000:255;input.setAttribute('aria-label',k+' '+r.sku);cell.replaceChildren(input);
 }botonNota(td,tr,r);
 const notas=el('button','Notas y ubicación','ims-ver-notas secundario');notas.type='button';
 notas.setAttribute('aria-expanded','false');
 notas.onclick=()=>{const ver=tr.classList.toggle('ver-notas');notas.setAttribute('aria-expanded',String(ver));notas.textContent=ver?'Ocultar notas':'Notas y ubicación';};
 td.append(notas);
 }tr.append(td);t.tBodies[0].append(tr);}
}
document.addEventListener('ims:vista-operativa',e=>{if(e.detail?.inventarioId===state.inv?.id&&e.detail.vista==='conteo'&&vistaPlanilla){vistaPlanilla=false;filtrosTabla.columnas='';void cargarLineas();}});
document.addEventListener('ims:buscar-tabla',e=>{if(!e.target.closest('#captura-tabla,#planilla-vista'))return;clearTimeout(temporizadorTabla);const id=state.inv?.id;temporizadorTabla=setTimeout(()=>{if(id!==state.inv?.id)return;filtrosTabla.columnas=JSON.stringify(e.detail.columnas);$('buscar-lineas').value=e.detail.q;void cargarLineas(false,e.detail.q);},400);});
let seqInv=0,seqLineas=0,seqPendientes=0;let borradores=new Map(),elegidas=new Set(),escriturasBorrador=new Map(),edicionesCantidad=new Map();
// Audio local tras una interacción. Las restricciones del navegador no interrumpen el conteo.
let audioLector;
function activarAudio(){
 try{
  if(!audioLector&&window.AudioContext)audioLector=new AudioContext();
  if(audioLector?.state==='suspended')void audioLector.resume().catch(()=>{});
 }catch{}
}
function tono(tipo){
 if(audioLector?.state!=='running')return;
 try{
  const a=audioLector,frecuencias={error:[330,180],lectura:[740],guardado:[740,1100]}[tipo];
  frecuencias.forEach((hz,i)=>{
   const o=a.createOscillator(),g=a.createGain(),t=a.currentTime+i*.13;
   o.frequency.value=hz;o.type=tipo==='error'?'triangle':'sine';
   g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.18,t+.01);g.gain.exponentialRampToValueAtTime(.001,t+.12);
   o.connect(g).connect(a.destination);o.start(t);o.stop(t+.13);
  });
 }catch{}
}
for(const evento of ['pointerdown','keydown'])document.addEventListener(evento,activarAudio,{capture:true,passive:true});
document.addEventListener('ims:sonido',e=>tono(e.detail));
const lectorCodigo=$('ims-scan-codigo'),listaSku=el('datalist'),estadoSku=el('small');
listaSku.id='ims-sugerencias';lectorCodigo.setAttribute('list',listaSku.id);
estadoSku.setAttribute('role','status');estadoSku.id='ims-estado-sku';lectorCodigo.after(listaSku,estadoSku);
let turnoSku=0,esperaSku;
function limpiarSugerencias(){
 turnoSku++;clearTimeout(esperaSku);listaSku.replaceChildren();estadoSku.textContent='';
}
lectorCodigo.addEventListener('input',()=>{
 limpiarSugerencias();
 const valor=lectorCodigo.value.trim().toUpperCase(),id=state.inv?.id,t=turnoSku,c=contexto();
 if(!valor||!id||state.soloLectura)return;
 esperaSku=setTimeout(async()=>{
  const vigente=()=>t===turnoSku&&actual(c)&&state.inv?.id===id&&lectorCodigo.value.trim().toUpperCase()===valor;
  try{
   const q=new URLSearchParams({sugerir:valor,cliente:filtrosTabla.cliente||''});
   const r=await api('/api/inventarios/'+id+'/lineas?'+q);
   if(!vigente())return;
   const codigos=new Set();
   for(const l of r.sugerencias||[])for(const v of [l.sku,l.serie]){
    if(!v||v===l.serie&&['0','N/A'].includes(v)||!v.toUpperCase().startsWith(valor)||codigos.has(v))continue;
    codigos.add(v);listaSku.append(new Option([l.sku,l.posicion].filter(Boolean).join(' · '),v));
   }
   estadoSku.textContent=codigos.size?'Elige un código o completa la lectura.':'Sin coincidencia de SKU o serie. También puedes leer un EAN.';
  }catch{if(vigente())estadoSku.textContent='Sugerencias no disponibles. Puedes escanear.';}
 },180);
});
document.addEventListener('ims:sesion-cerrada',limpiarSugerencias);
document.addEventListener('ims:inventario',limpiarSugerencias);

let seqResumen=0,seqWms=0,seqBusqueda=0,seqUbicaciones=0;
const sinFiltros=()=>({buscar:'',cliente:'',sede:''});
let verificandoSesion=true;
function el(tag,text,clase){const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(clase)e.className=clase;return e;}
function aviso(text='',fallo=false){$('aviso').textContent=text;$('aviso').hidden=!text;$('aviso').classList.toggle('fallo',fallo);}
function contexto(){return {epoch:state.epoch,actorId:state.usuario?.actorId};}
function actual(c){return c.epoch===state.epoch&&c.actorId===state.usuario?.actorId;}
async function api(path,{method='GET',body,csrf=state.csrf}={}){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),/^\/api\/centro\/evidencias\/[a-f0-9-]+\/drive$/.test(path)||body?.sinSeries?120000:12000);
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
  guardarPausa();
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
  state.epoch++;state.usuario=sesion.usuario;state.erpDisponible=!!sesion.erpDisponible;state.csrf=sesion.csrf;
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
  const pausa=memoriaVista(state.usuario.actorId,'terminal','pausa').leer();
  const id=new URLSearchParams(window.location.search).get('inventario');
  if(location.pathname==='/ims'&&sesion.centroDisponible&&!id&&Date.now()-pausa.hora<12*3600000&&/^[a-f0-9-]{36}$/.test(pausa.id)){
   const c=contexto();
   try{
    const r=await api('/api/centro/inventario?inventario='+pausa.id);
    if(!actual(c))return;
    if(r.inventario?.estado==='EN_PROCESO'){
     await seleccionar(r.inventario);
     return;
    }
   }catch(e){if(!actual(c))return;if(e.status===401)throw e;}
  }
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
async function todasLasPaginas(ruta,q,tipo,vigente){
 const vistos=new Set(),datos=[];
 let primera;
 do{
  const pagina=await api(ruta+'?'+q);
  if(!vigente())return;
  if(!Array.isArray(pagina?.datos)||pagina.datos.length>3000)throw Error('Página de inventario inválida.');
  for(let n=0;n<Math.max(1,pagina.datos.length);n+=100)validarPagina({...pagina,datos:pagina.datos.slice(n,n+100)},tipo);
  primera??=pagina;
  if(primera.puedeVerTeorico!==pagina.puedeVerTeorico||vistos.has(pagina.siguiente))throw Error('La consulta cambió. Actualiza la vista.');
  datos.push(...pagina.datos);
  if(!pagina.siguiente)return {...primera,datos,siguiente:null};
  vistos.add(pagina.siguiente);q.set('cursor',pagina.siguiente);
 }while(vigente());
}
const ordenNatural=new Intl.Collator('es',{numeric:true,sensitivity:'base'});
function ordenarFilas(a,b){
 for(const k of ['posicion','sku','cliente','lote','partida','pallet','serie','id']){
  const r=ordenNatural.compare(a[k]??'',b[k]??'');if(r)return r;
 }
 return 0;
}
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
    const data=await todasLasPaginas('/api/inventarios',q,'inventarios',()=>actual(c)&&seq===seqInv);
    if(!actual(c)||seq!==seqInv)return;data.datos.sort((a,b)=>ordenNatural.compare(b.codigo_operativo,a.codigo_operativo));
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
 document.querySelectorAll('#captura-tabla table,#planilla-vista table').forEach(t=>t.dispatchEvent(new Event('ims:limpiar-tabla')));
  state.cancelarEleccion?.();
  cerrarEvidencias();state.mostrarTeorico=false;filtrosTabla={};metaTabla=null;ultimaCaptura=null;vistaPlanilla=false;clearTimeout(temporizadorTabla);$('ims-resultado-captura').hidden=true;
  $('resumen-desplegable').open=false;$('modo-nativo').hidden=true;if(matchMedia('(max-width:700px)').matches)$('inventarios-desplegable').open=false;
  restaurando=true;state.epoch++;state.inv=inv;$('ims-ver-correctos').checked=false;state.lineas=[];state.scopeLineas=null;state.bloquearScope=false;borradores=new Map();elegidas=new Set();edicionesCantidad.clear();state.cursorLineas=null;document.dispatchEvent(new CustomEvent('ims:inventario',{detail:{id:inv.id,inventario:{...inv},centro:state.centroDisponible,usuario:state.usuario,csrf:state.csrf}}));$('wms-avance').hidden=true;$('wms-acciones').hidden=true;$('wms-contexto').hidden=true;
  state.busquedaLineas='';state.posicionLineas='';$('ims-posicion-activa').hidden=true;$('form-lineas').reset();$('ean-coincidencias').replaceChildren();
  restaurar(inv);$('seleccion-vacia').hidden=true;$('detalle').hidden=false;
  $('codigo').textContent=inv.codigo_operativo;$('sede').textContent='SEDE '+inv.sede;
  $('estado-inventario').textContent=inv.estado.replaceAll('_',' ')+(inv.estado==='EN_PROCESO'?' · Captura por etapas':' · Consulta');
  const contextoB=contexto();try{const ds=state.almacen?await leerBorradores(state.usuario.actorId,inv.id):[];if(actual(contextoB))borradores=new Map(ds.map(d=>[d.lineaId,d]));}catch(e){if(actual(contextoB))aviso(e.message,true);}pintarInventarios();pintarLineas();await cargarLineas();
  if(actual(contextoB)){
   const pausa=memoriaVista(state.usuario.actorId,'terminal','pausa').leer();
   if(pausa.id===inv.id&&Date.now()-pausa.hora<43200000&&Number.isFinite(pausa.y))window.scrollTo(0,pausa.y);
  }
}
function tablaStock(titulo,columnas,filas,totales=[]){
 const tabla=el('table',undefined,'ims-stock-detalle');
 tabla.dataset.tablaInteractiva='omitida';
 tabla.append(el('caption',titulo));
 const fila=(grupo,valores,tag='td')=>{
  const tr=el('tr');
  for(const v of valores){const celda=el(tag,v);if(tag==='th')celda.scope='col';tr.append(celda);}
  grupo.append(tr);
 };
 fila(tabla.createTHead(),columnas,'th');
 const cuerpo=tabla.createTBody();
 for(const valores of filas)fila(cuerpo,valores);
 if(totales.length){const pie=tabla.createTFoot();for(const valores of totales)fila(pie,valores);}
 return tabla;
}
function revisarStock(){
 if(!state.inv||!state.mostrarTeorico||state.modulosUI?.stock===false)return;
 const {id,sede,codigo_operativo}=state.inv,c=contexto();
 const d=el('dialog',undefined,'ims-revision-stock'),cliente=el('select'),entrada=el('textarea'),estado=el('p'),lista=el('div');
 const boton=(texto,fn)=>{const b=el('button',texto,'secundario');b.type='button';b.onclick=fn;return b;};
 const cerrar=boton('Cerrar',()=>d.close());
 let turno=0,filas=[];
 const vigente=t=>d.open&&t===turno&&actual(c)&&state.inv?.id===id&&state.mostrarTeorico&&state.modulosUI?.stock!==false;
 const modo=el('select');modo.setAttribute('aria-label','Consultar por');
 modo.add(new Option('Por código comercial','SKU'));modo.add(new Option('Por posición','POSICIONES'));
 modo.onchange=()=>{entrada.value='';entrada.placeholder=modo.value==='SKU'?'Uno o varios SKU':'Una o varias posiciones separadas por coma';lista.replaceChildren();estado.textContent='';};
 cliente.add(new Option('Selecciona el cliente',''));
 for(const x of metaTabla?.clientes||[])cliente.add(new Option(x.nombre,x.id));
 cliente.setAttribute('aria-label','Cliente de la consulta');
 entrada.placeholder='Uno o varios SKU, separados por coma o salto de línea';entrada.setAttribute('aria-label','Códigos para consultar');
 estado.setAttribute('role','status');
 const mensaje='Solicita al administrador configurar o verificar las credenciales ERP de este cliente en '+sede+'.';
 const consultar=boton('Consultar stock actual',async()=>{
  const codigos=[...new Set(entrada.value.toUpperCase().split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean))];
  if(!cliente.value||!codigos.length||codigos.length>50){estado.textContent='Selecciona un cliente e indica de 1 a 50 códigos o posiciones.';return;}
  const t=++turno,nombre=cliente.selectedOptions[0].textContent;
  consultar.disabled=modo.disabled=entrada.disabled=cliente.disabled=diferencias.disabled=true;
  estado.textContent='Consultando el ERP…';lista.replaceChildren();
  try{
   if(!state.erpDisponible)throw Error(mensaje);
   const cuentas=await api('/api/erp/conexiones');
   if(!vigente(t))return;
   const refs=cuentas.conexiones.filter(a=>a.sede===sede&&(a.clienteId?a.clienteId===cliente.value:a.clienteNombre.trim().toUpperCase()===nombre.trim().toUpperCase()));
   if(!refs.length)throw Error(mensaje);
   const consultaId=crypto.randomUUID();
   await api('/api/erp/consultas',{method:'POST',body:{consultaId,sede,modo:modo.value,alcance:'CUENTAS',referencias:refs.map(a=>a.referencia),skus:modo.value==='SKU'?codigos:[],posiciones:modo.value==='POSICIONES'?codigos:[],incluirVariantes:false}});
   let r;
   while(vigente(t)){
    r=await api('/api/erp/consultas/'+consultaId+'?saldos=1');
    if(!vigente(t))return;
    if(r.consultaId!==consultaId||r.sede!==sede)throw Error('Respuesta de otra consulta.');
    if(r.estado!=='CONSULTANDO')break;
    estado.textContent='Consultando cuentas ERP · '+r.progreso.completadas+' de '+r.progreso.total;
    await new Promise(resolve=>setTimeout(resolve,1500));
   }
   if(!vigente(t))return;
   if(r.estado!=='LISTA'||!Array.isArray(r.saldos))throw Error((r.error?.mensaje||'Sin respuesta ERP.')+' '+mensaje);
   const hora=new Date().toLocaleString('es-EC',{timeZone:'America/Guayaquil'});
   estado.textContent='Consulta recibida el '+hora+' EC · '+nombre+' · '+refs.length+' cuenta(s).'+(!r.saldos.length?' Sin filas para esta selección. Verifica los códigos. '+mensaje:'');
   for(const sku of modo.value==='SKU'?codigos:[...new Set(r.saldos.map(x=>x.sku))]){
    const x=filas.find(f=>f.sku===sku),saldos=r.saldos.filter(f=>f.sku===sku);
    const card=el('article');
    card.append(el('strong','SKU · '+sku));
    const ubicaciones=(r.ubicaciones||[]).filter(f=>f.sku===sku).sort(ordenarFilas);
    if(saldos.length)card.append(tablaStock('Stock actual del ERP',['Posición','Cantidad','Unidad'],
     ubicaciones.map(u=>[u.posicion||'Sin posición',mostrarCantidad(u.total),u.unidad||'—']),
     saldos.map(s=>[modo.value==='POSICIONES'?'Total consultado':'Total ERP',mostrarCantidad(s.total),s.unidad||'—'])));
    else card.append(el('p','Sin existencias informadas por el ERP.'));
    if(modo.value==='POSICIONES'){lista.append(card);continue;}
    if(x)detalle(card,x);else card.append(el('p','Fuera del corte del inventario.'));
    lista.append(card);
   }
  }catch(e){if(vigente(t))estado.textContent=e.message;}
  finally{if(vigente(t))consultar.disabled=modo.disabled=entrada.disabled=cliente.disabled=diferencias.disabled=false;}
 });
 consultar.className='primario';
 function detalle(card,x){
  if(x.mixto){card.append(el('p','Varias unidades de medida. Revisa las líneas por separado.'));return;}
  card.append(tablaStock('Comparación del inventario',['Corte','Físico','Diferencia','Unidad'],
   [[mostrarCantidad(x.corte),x.fisico===null?'Pendiente':mostrarCantidad(x.fisico),mostrarCantidad(x.diferencia),x.unidad||'—']]));
  if(Number(x.diferencia)){
   const ver=boton('Buscar posibles cruces',()=>{
    const pares=crucesSku(x,filas);
    ver.replaceWith(el('p',pares.length?'Revisar sin ajustar automáticamente':'Sin diferencia opuesta en códigos similares.'));
    for(const y of pares)card.append(el('p',y.sku+' · diferencia '+mostrarCantidad(y.diferencia)+' · '+y.cambios+' cambio(s)'+(y.compensa?' · coincide la cantidad':'')));
   });
   card.append(ver);
  }
 }
 const diferencias=boton('Ver diferencias',()=>{
  const ds=filas.filter(x=>Number(x.diferencia));lista.replaceChildren();
  estado.textContent=ds.length+' códigos con diferencia en el corte consultado. Se excluyen conteos pendientes.';
  const agregar=boton('Usar estos códigos',()=>{entrada.value=ds.slice(0,50).map(x=>x.sku).join('\n');});
  if(ds.length){if(ds.length>50)agregar.textContent='Usar los primeros 50 códigos';lista.append(agregar);}
  let desde=0;
  const mas=boton('Ver más',pintar);
  function pintar(){
   for(const x of ds.slice(desde,desde+50)){
    const card=el('article');card.append(el('strong',x.sku),boton('Añadir a consulta',()=>{entrada.value+=(entrada.value?'\n':'')+x.sku;}));detalle(card,x);lista.append(card);
   }
   desde+=50;if(desde<ds.length)lista.append(mas);else mas.remove();
  }
  pintar();
 });
 cliente.onchange=async()=>{
  const t=++turno;filas=[];entrada.value='';lista.replaceChildren();estado.textContent='';
  consultar.disabled=diferencias.disabled=true;
  if(!cliente.value)return;
  estado.textContent='Revisando el corte…';
  try{
   const r=await api('/api/inventarios/'+id+'/lineas?revisionSku=1&cliente='+cliente.value);
   if(!vigente(t))return;
   filas=r.codigos;consultar.disabled=diferencias.disabled=false;estado.textContent=filas.length+' códigos del inventario. Puedes consultar también otros SKU del cliente.';
  }catch(e){if(vigente(t))estado.textContent=e.message;}
 };
 consultar.disabled=diferencias.disabled=true;
 d.setAttribute('aria-label','Stock actual y cruces');
 d.append(cerrar,el('h2','Stock actual y cruces'),el('strong',codigo_operativo+' · '+sede),el('p','El ERP incluye todas las posiciones, lotes y estados de las cuentas vinculadas. El corte puede tener filtros. Una diferencia por sí sola no demuestra un egreso.'),cliente,modo,entrada,consultar,diferencias,estado,lista);
 document.body.append(d);d.onclose=()=>d.remove();d.showModal();
}
function ocultarRevision(){document.querySelector('dialog.ims-revision-stock')?.close();}
document.addEventListener('ims:sesion-cerrada',ocultarRevision);
document.addEventListener('ims:inventario',ocultarRevision);
const herramientas=el('button','Lector y filtros','secundario');
herramientas.id='ims-ver-lector';herramientas.type='button';
function desplegarLector(abierto){
 $('ims-panel-conteo').classList.toggle('lector-visible',abierto);
 herramientas.textContent=abierto?'Ocultar lector y filtros':'Lector y filtros';
 herramientas.setAttribute('aria-expanded',String(abierto));
}
herramientas.onclick=()=>desplegarLector(!$('ims-panel-conteo').classList.contains('lector-visible'));
$('ims-scan-form').before(herramientas);
document.addEventListener('ims:vista-operativa',()=>desplegarLector(false));
const abrirStock=el('button','Stock actual y cruces','secundario');
abrirStock.id='ims-stock-vivo';abrirStock.type='button';abrirStock.hidden=true;abrirStock.onclick=revisarStock;
$('form-lineas').before(abrirStock);
function pintarResumenTabla(){
 abrirStock.hidden=document.body.dataset.operario==='true'||!state.mostrarTeorico||state.modulosUI?.stock===false||!metaTabla?.clientes?.length;
 if(abrirStock.hidden)ocultarRevision();
 const ciego=!state.mostrarTeorico;$('ims-politica-conteo').textContent=ciego?'Conteo a ciegas · stock teórico y diferencias ocultos':'Cantidades habilitadas para tu perfil · resultados calculados con reglas IMS';$('ims-politica-conteo').classList.toggle('habilitado',!ciego);$('filtro-resultado-label').hidden=ciego;for(const h of document.querySelectorAll('th[data-teorico]'))h.hidden=ciego;
 resumenConteo($('ims-resumen-conteo'),metaTabla?.totales,{ciego});if(document.body.dataset.imsVista!=='analisis')resumenConteo($('ims-avance-ciego'),metaTabla?.totales,{ciego:true});if(metaTabla)document.dispatchEvent(new CustomEvent('ims:tabla-resumen',{detail:{inventarioId:state.inv?.id,ciego,totales:metaTabla.totales}}));
}
function pintarUltimaCaptura(){if(!ultimaCaptura)return;const box=$('ims-resultado-captura'),r=state.lineas.find(l=>l.id===ultimaCaptura.lineaId&&BigInt(l.version)>=BigInt(ultimaCaptura.version));box.hidden=false;box.className='resultado-captura resultado-confirmado';box.replaceChildren(el('strong','Captura confirmada · '+ultimaCaptura.sku+(r?.posicion?' · '+r.posicion:'')),el('p','C'+ultimaCaptura.etapa+': '+mostrarCantidad(ultimaCaptura.cantidad)));if(r)box.append(etiquetaEstado(r));else box.append(el('small','Estado pendiente de actualizar en esta vista.'));}
document.addEventListener('ims:tabla-total',e=>{if(!state.inv||e.detail?.inventarioId!==state.inv.id)return;state.cancelarEleccion?.();vistaPlanilla=true;state.posicionLineas='';filtrosTabla={};$('form-lineas').reset();document.querySelectorAll('#captura-tabla table,#planilla-vista table').forEach(t=>t.dispatchEvent(new Event('ims:limpiar-tabla')));$('ims-posicion-activa').hidden=true;void cargarLineas(false,'');});
$('ims-ver-correctos').onchange=()=>pintarLineas();
function pintarLineas(){
 if(ruta)ruta.visible(state.mostrarTeorico);if(metaTabla)recordar();
 pintarPlanilla();
  const tbody=$('lineas');tbody.replaceChildren();
  if(!state.lineas.length){const tr=el('tr'),td=el('td','No hay líneas cargadas en esta vista.','sin-datos');td.colSpan=state.mostrarTeorico?12:9;tr.append(td);tbody.append(tr);}

  const ordenadas=vistaPlanilla?[]:visibles();
  if(ruta)ruta.caja.querySelector('summary').dataset.total=String(vistaPlanilla?$('planilla-vista').querySelectorAll('tbody tr').length:ordenadas.length);
  const opcional=!vistaPlanilla&&state.posicionLineas&&state.mostrarTeorico&&!filtrosTabla.resultado&&!state.soloLectura;
  $('ims-opcion-correctos').hidden=!opcional;
  const ocultar=opcional&&!ruta?.leer().estados&&!$('ims-ver-correctos').checked;
  for(const row of vistaPlanilla?[]:ordenadas){
    if(ocultar&&row.resultado==='CORRECTO'&&!borradores.has(row.id)&&!state.pendientes.some(p=>p.lineaId===row.id))continue;
    const tr=el('tr');prepararFila(tr,row);
    const product=el('td');product.className='conteo-producto';product.append(el('strong',row.sku),el('small',row.descripcion||'Sin descripción registrada'));
    const location=el('td');location.className='conteo-posicion';detalleFila(location,row);if(row.agrupada)product.append(el('small',row.filasOrigen+' filas equivalentes · captura total'));for(const [i,k] of ['conteo_1','conteo_2','conteo_final'].entries())if(row[k]===null&&row['capturadas_'+k]>0)product.append(el('small','C'+(i+1)+': '+mostrarCantidad(row['registrado_'+k])+' ya confirmadas · completa el total'));if(row.notasDistintas)product.append(el('small','Las filas de origen conservan notas diferentes. Consulta el Excel.'));
    tr.append(product,location,...['conteo_1','conteo_2','conteo_final'].map(k=>el('td',mostrarCantidad(row[k]),'numero')));
    const actionCell=el('td',undefined,'accion-conteo'),action=el('div',undefined,'captura-inline'),etapa=siguienteEtapa(row),pending=state.pendientes.some(p=>p.lineaId===row.id);
    if(pending)action.append(el('span','Por confirmar','pendiente-etiqueta'));
    else if(!state.soloLectura&&row.puede_contar&&state.inv?.estado==='EN_PROCESO'&&etapa&&state.almacen){
      const b=el('button','Contar · '+etapa,'primario');b.type='button';b.setAttribute('aria-label','Contar · '+etapa);const directo=window.location.pathname==='/ims';
      b.title=directo?'Guardar cantidad y notas de esta fila':'Abrir detalle de captura';
      b.textContent=directo?'Guardar C'+etapa:'C'+etapa+' →';
      b.classList.add('conteo-detalle');b.disabled=state.bloquearScope;
      b.onclick=()=>{
       $('ims-scan-etapa').value=String(etapa);
       if(!directo){abrirConteo(row);return;}
       guardarEnLinea();
      };
      action.append(b);const elegir=el('input');elegir.type='checkbox';elegir.disabled=state.bloquearScope;elegir.checked=elegidas.has(row.id);elegir.dataset.elegir=row.id;elegir.setAttribute('aria-label','Seleccionar '+row.sku+' en '+row.posicion);elegir.onchange=()=>elegir.checked?elegidas.add(row.id):elegidas.delete(row.id);action.prepend(elegir);const draft=borradores.get(row.id),input=el('input');input.dataset.borrador=row.id;input.onfocus=()=>indicarLinea(row);input.onblur=()=>indicarLinea(null);input.inputMode='decimal';input.placeholder=(row.agrupada?'Total C':'C')+etapa;input.setAttribute('aria-label',(row.agrupada?'Cantidad total ':'Cantidad ')+row.sku+' en '+row.posicion);input.value=edicionesCantidad.get(row.id)?.valor??draft?.cantidad??'';input.disabled=state.bloquearScope||borradorDesactualizado(row,draft);input.oninput=()=>{input.setCustomValidity('');edicionesCantidad.set(row.id,{row,valor:input.value});};input.enterKeyHint='done';
      function guardarEnLinea(){
       if(input.disabled||!input.isConnected||state.cargandoLineas||state.soloLectura)return;
       if(!input.value.trim()){input.focus();aviso('Escribe la cantidad de C'+etapa+'. Para confirmar ausencia escribe 0.');return;}
       try{cantidadCaptura(input.value);}catch(err){input.setCustomValidity(err.message);input.reportValidity();input.select();return;}
       void guardarCantidadFila(row,input.value);
      }
      input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(!e.repeat&&!e.isComposing)guardarEnLinea();}};
      input.onchange=()=>{if(state.formulario||state.scanOcupado)return;const edicion=edicionesCantidad.get(row.id)||{row,valor:input.value};void encolarBorrador(row,edicion.valor).then(()=>{if(edicionesCantidad.get(row.id)===edicion)edicionesCantidad.delete(row.id);}).catch(()=>{});};tr.cells[1+etapa].replaceChildren(input);if(borradorDesactualizado(row,draft)){action.append(el('small','La línea cambió. Borrador: '+draft.cantidad+'. Revisa sus capturas antes de continuar.','error'));const descartar=el('button','Descartar borrador');descartar.type='button';descartar.onclick=async()=>{const c=contexto(),id=state.inv.id;try{await retirarBorrador(c.actorId,id,row.id);if(actual(c)&&state.inv?.id===id){borradores.delete(row.id);elegidas.delete(row.id);edicionesCantidad.delete(row.id);pintarLineas();}}catch(e){errorActual(e,c);}};action.append(descartar);}
    }else action.append(el('small',state.soloLectura||!row.puede_contar?'Solo lectura':!state.almacen?'Captura no disponible':etapa?'Consulta':'Etapas completas o por revisar'));
    if(state.centroDisponible){const foto=el('button','📷 Fotos','foto-linea');foto.type='button';foto.disabled=state.bloquearScope;foto.setAttribute('aria-label','Fotos de '+row.sku+' en '+row.posicion);foto.onclick=()=>{const c=contexto();void abrirEvidencias({linea:row,actorId:c.actorId,puedeGuardar:!state.soloLectura&&row.puede_contar&&state.inv?.estado==='EN_PROCESO',api,vigente:()=>actual(c)});};action.append(foto);}
    const estado=el('td');estado.append(etiquetaEstado(row));if(borradores.has(row.id))estado.append(el('small','Borrador sin confirmar','borrador-etiqueta'));tr.append(estado);if(state.mostrarTeorico)for(const [k,label]of [['depot','Stock teórico'],['fisico','Físico'],['desfase','Diferencia']]){const td=el('td',mostrarCantidad(row[k]),'numero cantidad-comparativa');td.dataset.etiqueta=label;tr.append(td);}actionCell.append(action);tr.append(actionCell);for(const [k,titulo]of [['observacion','Observación'],['nuevaPosicion','Nueva posición']]){const td=el('td',undefined,'conteo-notas'),campo=el('input'),d=borradores.get(row.id);campo.value=d?.[k]??(k==='nuevaPosicion'?row.nueva_posicion:row.observacion)??'';campo.placeholder=titulo;campo.maxLength=k==='observacion'?2000:255;campo.dataset.nota=k;campo.setAttribute('aria-label',titulo+' de '+row.sku+' en '+row.posicion);campo.disabled=state.soloLectura||!row.puede_contar||state.inv?.estado!=='EN_PROCESO'||state.bloquearScope;campo.oninput=()=>{campo.dataset.editada='1';if(!siguienteEtapa(row))return;const valor=campo.value;void encolarBorrador(row,borradores.get(row.id)?.cantidad??'',{[k]:valor,preservarCantidad:true}).catch(()=>{});};td.append(campo);if(k==='nuevaPosicion'&&!campo.disabled)botonNota(td,tr,row);tr.append(td);}tbody.append(tr);
  }
  if(metaTabla&&retomarFila){
   retomarFila=null;
   requestAnimationFrame(()=>document.querySelector('#ims-panel-conteo:not([hidden]) .ims-fila-elegida')?.scrollIntoView({block:'nearest'}));
  }
  if(!vistaPlanilla&&ordenadas.length&&ocultar&&!tbody.children.length){
   const tr=el('tr'),td=el('td','Todos los códigos visibles coinciden. Activa «Mostrar correctos» para revisarlos.');td.colSpan=12;tr.append(td);tbody.append(tr);
  }
  $('ims-borradores-estado').textContent=borradores.size+' borradores resguardados para este inventario.';$('ims-borradores-estado').hidden=borradores.size===0;
  pintarRevisionBorradores();pintarResumenTabla();pintarUltimaCaptura();$('resumen-lineas').textContent=state.lineas.length+' de '+(metaTabla?.filtradas??state.lineas.length)+' líneas filtradas · '+(metaTabla?.totales?.lineas??state.lineas.length)+' líneas del inventario.'+(metaTabla?.agrupacion?' '+metaTabla.totales.filasOrigen+' filas originales conservadas.':'')+(state.busquedaLineas?' Búsqueda: '+state.busquedaLineas+'.':'')+(state.cursorLineas?' Hay más líneas disponibles.':'');
  $('mas-lineas').hidden=!state.cursorLineas;
}
async function cargarLineas(mas=false,buscar=state.busquedaLineas||''){
 if(state.cancelarEleccion&&document.querySelector('.ims-filas-lectura'))state.cancelarEleccion();
  if(!state.inv||!state.usuario)return;const c=contexto(),id=state.inv.id,seq=++seqLineas,scope=JSON.stringify([state.posicionLineas||'',buscar,filtrosTabla]);
  $('actualizar-lineas').disabled=true;$('mas-lineas').disabled=true;
  $('filtros-lineas').disabled=true;state.cargandoLineas=true;state.bloquearScope=state.scopeLineas!==scope;$('lineas').setAttribute('aria-busy','true');if(state.bloquearScope)for(const e of document.querySelectorAll('#lineas button,#lineas input,#ims-scan-form button,#ims-guardar-masivo'))e.disabled=true;
  try{
    const q=new URLSearchParams({limite:'50'});if(location.pathname==='/ims')q.set('agrupar','1');if(vistaPlanilla)q.set('planilla','1');if(buscar)q.set('buscar',buscar);if(state.posicionLineas)q.set('posicion',state.posicionLineas);for(const[k,v]of Object.entries(filtrosTabla))if(v&&k!=='posicion')q.set(k,v);if(!state.posicionLineas&&filtrosTabla.posicion)q.set('posicion',filtrosTabla.posicion);if(mas&&state.cursorLineas)q.set('cursor',state.cursorLineas);
    if(location.pathname==='/ims')q.set('completa','1');
    const data=await todasLasPaginas('/api/inventarios/'+id+'/lineas',q,'lineas',()=>actual(c)&&state.inv?.id===id&&seq===seqLineas);
    if(!actual(c)||state.inv?.id!==id||seq!==seqLineas)return;
    data.datos.sort(ordenarFilas);
    const posicion=state.posicionLineas;
    const recorrido=posicion&&!vistaPlanilla&&!buscar&&!Object.values(filtrosTabla).some(Boolean)&&!state.soloLectura&&data.puedeVerTeorico&&state.inv.estado==='EN_PROCESO';
    const completada=recorrido&&state.scopeLineas===scope&&state.lineas.some(l=>l.resultado!=='CORRECTO')&&data.datos.length&&data.datos.every(l=>l.resultado==='CORRECTO');
    metaTabla=data;state.mostrarTeorico=data.puedeVerTeorico===true;const clienteActual=filtrosTabla.cliente||$('filtro-linea-cliente').value;$('filtro-linea-cliente').replaceChildren(new Option('Todos los autorizados',''),...(data.clientes||[]).map(c=>new Option(c.nombre,c.id)));$('filtro-linea-cliente').value=clienteActual;state.scopeLineas=scope;state.busquedaLineas=buscar;state.lineas=mas?[...state.lineas,...data.datos]:data.datos;state.cursorLineas=data.siguiente;if(!state.mostrarTeorico)for(const l of state.lineas)for(const k of ['depot','fisico','desfase','ajuste','resultado'])delete l[k];pintarLineas();void actualizarWms();
    if(completada&&!state.pendientes.length&&!borradores.size)document.dispatchEvent(new CustomEvent('ims:ubicacion-completa',{detail:{id,posicion}}));
  }catch(e){if(actual(c)&&seq===seqLineas&&e.status===403){state.mostrarTeorico=false;state.lineas=[];metaTabla=null;state.cursorLineas=null;ultimaCaptura=null;$('ims-resultado-captura').hidden=true;filtrosTabla.resultado='';$('filtro-linea-resultado').value='';}errorActual(e,c);}
  finally{if(seq===seqLineas){state.cargandoLineas=false;state.bloquearScope=state.scopeLineas!==scope;$('lineas').setAttribute('aria-busy','false');for(const e of document.querySelectorAll('#ims-scan-form button,#ims-guardar-masivo'))e.disabled=state.bloquearScope;pintarLineas();$('filtros-lineas').disabled=false;$('actualizar-lineas').disabled=false;$('mas-lineas').disabled=false;}}
}
let seleccion;
function indicarLinea(row){
 document.dispatchEvent(new CustomEvent('ims:linea-activa',{detail:{inventarioId:state.inv?.id,lineaId:row?.id,posicion:row?.posicion}}));
}
$('modal-conteo').addEventListener('close',()=>indicarLinea(null));
function abrirConteo(row){
  const etapa=siguienteEtapa(row),d=borradores.get(row.id);
  if(!etapa||!state.usuario||state.soloLectura||state.formulario||state.bloquearScope||state.scanOcupado)return;
  if(borradorDesactualizado(row,d)){aviso('El borrador cambió. Revísalo antes de registrar.',true);return;}
  indicarLinea(row);
  seleccion={row:{...row},inv:{...state.inv},contexto:contexto(),etapa};
  $('form-conteo').reset();$('conteo-error').textContent='';$('conteo-titulo').textContent=etapa===3?'Registrar conteo final':'Registrar conteo '+etapa;
  $('producto-conteo').textContent=row.sku+' · '+(row.posicion||'Sin posición')+' · '+row.cliente+(row.agrupada?' · '+row.filasOrigen+' filas equivalentes':'');document.querySelector('label[for=cantidad]').textContent=(row.agrupada?'Cantidad total de C':'Cantidad de C')+etapa+(row.agrupada?' · incluye lo ya confirmado':'');
  $('producto-conteo').textContent+=[row.serie&&'Serie '+row.serie,row.lote&&'Lote '+row.lote,row.agrupada&&'Indica el total del grupo, incluidas las unidades confirmadas'].filter(Boolean).map(v=>' · '+v).join('');
  $('cantidad').value=edicionesCantidad.get(row.id)?.valor??d?.cantidad??'';
  $('observacion').value=d?.observacion??row.observacion??'';$('nueva-posicion').value=d?.nuevaPosicion??row.nueva_posicion??'';
  $('modal-conteo').showModal();$('cantidad').focus();
}
async function enviar(record,c){
  if(state.usuario?.actorId!==record.actorId)throw Error('Inicia sesión con la cuenta que capturó este envío.');
  let data;
  try{data=await api(record.solicitud.firmaGrupo?'/api/conteos/grupo':'/api/conteos',{method:'POST',body:record.solicitud,csrf:state.csrf});
  }catch(e){
    if(e.status!==409||e.codigo!=='VERSION_DESACTUALIZADA')throw e;
    // Rechazo definitivo de esta operación. Nunca repetir automáticamente en otra etapa.
    await confirmarPendiente(record.actorId,record.operacionId);
    if(actual(c)&&state.inv?.id===record.solicitud.inventarioId){await actualizarPendientes();await cargarLineas();}
    throw Error('IMS rechazó C'+record.solicitud.etapa+' de '+record.sku+' ('+mostrarCantidad(record.solicitud.cantidad)+'). La línea cambió. Revisa los conteos actuales antes de volver a registrar.');
  }
  if(!acuseValido(data,record.solicitud))throw Error('La respuesta no confirma esta captura. Conservamos el envío para revisión.');
  await confirmarPendiente(record.actorId,record.operacionId);try{await retirarBorrador(record.actorId,record.solicitud.inventarioId,record.lineaId);}catch{if(actual(c))aviso('Captura confirmada. El borrador local requiere revisión al actualizar.');}if(actual(c)){borradores.delete(record.lineaId);elegidas.delete(record.lineaId);edicionesCantidad.delete(record.lineaId);}document.dispatchEvent(new CustomEvent('ims:captura-confirmada',{detail:{id:record.solicitud.inventarioId}}));
  if(actual(c)){tono('guardado');ultimaCaptura={lineaId:record.lineaId,sku:record.sku,etapa:record.solicitud.etapa,cantidad:record.solicitud.cantidad,version:data.version};pintarUltimaCaptura();}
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
    const solicitud={operacionId:crypto.randomUUID(),inventarioId:s.inv.id,lineaId:s.row.id,etapa:s.etapa,versionEsperada:s.row.version,cantidad:cantidadCaptura($('cantidad').value)};
    if(state.soloLectura||state.inv?.id!==s.inv.id||state.inv.estado!=='EN_PROCESO')throw Error('El inventario ya no está disponible para captura.');
    if(s.row.firmaGrupo)solicitud.firmaGrupo=s.row.firmaGrupo;
    const serie=borradores.get(s.row.id)?.serieEscaneada;
    if(serie)solicitud.serieEscaneada=serie;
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
  try{await api('/api/sesion/cerrar',{method:'POST'});if(actual(c)){const usuario=state.usuario.actorId;mostrarAcceso();memoriaVista(usuario,'terminal','pausa').guardar({});if(window.parent!==window)window.parent.postMessage({tipo:'ims:salida'},location.origin);}}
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
$('form-lineas').addEventListener('submit',e=>{e.preventDefault();if($('filtro-linea-resultado').value)ruta?.desmarcar();filtrosTabla={cliente:$('filtro-linea-cliente').value,sku:$('filtro-linea-sku').value.trim(),posicion:$('filtro-linea-posicion').value.trim(),captura:$('filtro-linea-captura').value,resultado:state.mostrarTeorico?$('filtro-linea-resultado').value:''};if(filtrosTabla.posicion){state.posicionLineas='';$('ims-posicion-activa').hidden=true;}void buscarCodigo();});
$('ims-aplicar-filtros').onclick=()=>$('form-lineas').requestSubmit();
$('limpiar-lineas').addEventListener('click',()=>{ruta?.limpiar.click();state.cancelarEleccion?.();$('form-lineas').reset();filtrosTabla={};state.posicionLineas='';$('ims-posicion-activa').hidden=true;$('buscar-lineas').value='';document.querySelectorAll('#captura-tabla table,#planilla-vista table').forEach(t=>t.dispatchEvent(new Event('ims:limpiar-tabla')));cargarLineas(false,'');});
function red(){ $('red').textContent=navigator.onLine?'Red disponible':'Sin red'; }
window.addEventListener('online',red);window.addEventListener('offline',red);red();
$('entrar').disabled=true;
// Registrar antes de cargar la sesión para aceptar enlaces directos a SKU y posición.
document.addEventListener('ims:contar-posicion',e=>{if(!state.inv||e.detail?.inventarioId!==state.inv.id)return;state.cancelarEleccion?.();vistaPlanilla=false;state.posicionLineas=String(e.detail.posicion||'');filtrosTabla={sku:String(e.detail.sku||'')};$('form-lineas').reset();$('filtro-linea-sku').value=filtrosTabla.sku;$('ims-scan-coincidencias').replaceChildren();$('buscar-lineas').value='';$('ims-posicion-activa').textContent='Ubicación: '+state.posicionLineas+' · Selecciona la línea que vas a contar. Usa Limpiar para volver a todas.';$('ims-posicion-activa').hidden=!state.posicionLineas;void cargarLineas(false,'');});
try{await entrar(await api('/api/sesion'));}catch(e){mostrarAcceso(e.status===401?'':e.message);}
finally{verificandoSesion=false;$('entrar').disabled=false;}

async function actualizarWms(){
 if(!state.operacionNativa||!state.inv)return;const id=state.inv.id,c=contexto(),seq=++seqWms;
 try{const r=await api('/api/operacion/inventarios/'+id+'/avance');if(!actual(c)||state.inv?.id!==id||seq!==seqWms)return;if(r.conteoCiego&&state.mostrarTeorico){state.mostrarTeorico=false;for(const l of state.lineas)for(const k of ['depot','fisico','desfase','ajuste','resultado'])delete l[k];if(metaTabla){metaTabla.puedeVerTeorico=false;metaTabla.conteoCiego=true;for(const k of ['correctas','diferencias'])delete metaTabla.totales?.[k];}}document.dispatchEvent(new CustomEvent('ims:avance',{detail:r}));const a=r.totales;$('wms-avance').replaceChildren(...[['Líneas autorizadas',a.lineas],['Conteo 1',a.c1],['Conteo 2',a.c2],['Conteo final',a.c3]].map(([t,v])=>{const d=el('div');d.append(el('span',t),el('strong',mostrarEntero(v)));return d;}));$('wms-avance').hidden=false;$('wms-contexto').hidden=false;$('wms-contexto').textContent=r.borrador?'Stock pendiente de activar.':r.conteoCiego?'Conteo ciego: el stock teórico permanece oculto.':'Captura autorizada. Cada producto y ubicación conserva sus conteos independientes.';state.inv.estado=r.estado;for(const [k,h]of [['wms-series','#series'],['wms-analisis','#analisis'],['wms-supervision','']])$(k).href='/operacion?inventario='+id+h;$('wms-analisis').hidden=r.conteoCiego;$('wms-acciones').hidden=false;pintarLineas();}
 catch(e){if(!actual(c)||state.inv?.id!==id)return;if(e.status===403){$('wms-contexto').hidden=false;$('wms-contexto').textContent='Histórico consultable. Las capturas originales permanecen protegidas.';}else if(e.status===401)errorActual(e,c);}
}
let cerrarProducto,turnoCamara=0,desdeCamara=false;
function detenerProducto(){
 turnoCamara++;cerrarProducto?.();cerrarProducto=null;$('producto-camara').hidden=true;
}
async function camaraProducto(contar){
 detenerProducto();
 const turno=turnoCamara,c=contexto(),id=state.inv?.id,posicion=posicionCaptura();
 const fallo=e=>{if(turno===turnoCamara){detenerProducto();aviso(e.message,true);}};
 try{
  $('producto-camara').hidden=false;$('producto-camara').scrollIntoView({block:'nearest'});
  const cerrar=await iniciarCamara($('producto-video'),{alLeer:v=>{
   if(turno!==turnoCamara)return;
   detenerProducto();
   if(!actual(c)||state.inv?.id!==id||posicion!==posicionCaptura()){aviso('La ubicación cambió. Repite el escaneo.',true);return;}
   if(contar&&!state.soloLectura&&state.inv?.estado==='EN_PROCESO'){
    $('ims-scan-codigo').value=v;desdeCamara=true;try{$('ims-scan-form').requestSubmit();}finally{desdeCamara=false;}
   }else{$('buscar-lineas').value=v;void buscarCodigo();}
  },alFallar:fallo});
  if(turno===turnoCamara)cerrarProducto=cerrar;else cerrar();
 }catch(e){fallo(e);}
}
$('producto-escanear').onclick=()=>camaraProducto(false);
$('producto-cerrar').onclick=detenerProducto;
window.addEventListener('pagehide',detenerProducto);
document.addEventListener('ims:sesion-cerrada',detenerProducto);
$('orden-lineas').onchange=pintarLineas;
let filtroRapidoTimer;$('ims-filtro-rapido').oninput=()=>{clearTimeout(filtroRapidoTimer);filtroRapidoTimer=setTimeout(()=>{$('buscar-lineas').value=$('ims-filtro-rapido').value;void buscarCodigo();},350);};$('ims-camara-rapida').onclick=()=>camaraProducto(pantallaLector.matches);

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

function botonNota(td,tr,row){
 const b=el('button','Guardar notas','guardar-notas'),info=el('small');b.type='button';info.setAttribute('role','status');td.append(b,info);
 b.onclick=async()=>{
  if(state.formulario||state.guardandoMasivo||state.scanOcupado)return;
  const c=contexto(),id=state.inv.id;
  const campos=[...tr.querySelectorAll('[data-nota]')];
  b.disabled=true;state.formulario=true;info.textContent='Guardando en IMS…';
  try{
   await escriturasBorrador.get(row.id);
   if(borradores.get(row.id)?.cantidad||edicionesCantidad.has(row.id))throw Error('Confirma primero la cantidad pendiente con Enter. Se incluirán las notas.');
   if(row.agrupada)throw Error('Usa Tabla de inventario para editar la fila individual.');
   const solicitud={inventarioId:id,clienteId:row.cliente_id,lineaId:row.id,versionLinea:String(row.version),operacionId:crypto.randomUUID(),...Object.fromEntries(campos.map(x=>[x.dataset.nota,x.value]))};
   campos.forEach(x=>x.disabled=true);
   const r=await api('/api/operacion/nota',{method:'POST',body:solicitud});
   if(!r.ok||r.lineaId!==row.id)throw Error('No se confirmó el guardado.');
   if(!actual(c)||state.inv?.id!==id)return;
   if(borradores.has(row.id)){await retirarBorrador(c.actorId,id,row.id);borradores.delete(row.id);}
   document.dispatchEvent(new Event('ims:nota-guardada'));await cargarLineas();aviso('Notas guardadas en IMS. Sheets pendiente de verificación si está vinculado.');
  }catch(e){info.textContent=e.message;aviso(e.message,true);}
  finally{state.formulario=false;b.disabled=false;campos.forEach(x=>x.disabled=false);}
 };
}
function encolarBorrador(row,valor,extras={}){const c=contexto(),id=state.inv?.id; elegidas.delete(row.id);const p=(escriturasBorrador.get(row.id)||Promise.resolve()).catch(()=>{}).then(()=>actual(c)&&state.inv?.id===id?cambiarBorrador(row,valor,{propagar:true,extras}):undefined);escriturasBorrador.set(row.id,p);void p.finally(()=>{if(escriturasBorrador.get(row.id)===p)escriturasBorrador.delete(row.id);}).catch(()=>{});return p;}
async function cambiarBorrador(row,valor,{propagar=false,extras={}}={}){if(!state.inv||!state.usuario)return;const c=contexto(),id=state.inv.id;try{if(borradorDesactualizado(row,borradores.get(row.id)))throw Error('La línea o su agrupación cambió. Revisa y descarta el borrador anterior antes de volver a capturar.');const cantidadValor=extras.preservarCantidad?(borradores.get(row.id)?.cantidad??valor):valor;const d={actorId:c.actorId,inventarioId:id,lineaId:row.id,sku:row.sku,fila:Object.fromEntries(['id','sku','version','firmaGrupo','conteo_1','conteo_2','conteo_final'].filter(k=>row[k]!==undefined).map(k=>[k,row[k]])),version:row.version,...(row.firmaGrupo?{firmaGrupo:row.firmaGrupo}:{}),etapa:siguienteEtapa(row),cantidad:cantidadValor.trim()===''?'':cantidadCaptura(cantidadValor),...((extras.serieEscaneada??borradores.get(row.id)?.serieEscaneada)?{serieEscaneada:extras.serieEscaneada??borradores.get(row.id)?.serieEscaneada}:{}),observacion:extras.observacion??borradores.get(row.id)?.observacion??row.observacion??'',nuevaPosicion:extras.nuevaPosicion??borradores.get(row.id)?.nuevaPosicion??row.nueva_posicion??''};await guardarBorrador(d);if(!actual(c)||state.inv?.id!==id)return;borradores.set(row.id,d);if(d.cantidad)elegidas.add(row.id);else elegidas.delete(row.id);if(!document.activeElement?.closest('#lineas'))pintarLineas();else{const check=document.querySelector('[data-elegir="'+row.id+'"]');if(check)check.checked=elegidas.has(row.id);$('ims-borradores-estado').hidden=false;$('ims-borradores-estado').textContent=borradores.size+' borradores resguardados para este inventario.';}}catch(e){errorActual(e,c);if(propagar)throw e;}}
async function enviarBorrador(row,d,c){if(!d.cantidad)throw Error('Indica la cantidad física antes de guardar; vacío sigue pendiente y cero confirma ausencia.');if(borradorDesactualizado(row,d)||d.etapa!==siguienteEtapa(row))throw Error('La línea cambió. Revisa la etapa y el borrador antes de guardar.');const solicitud={operacionId:crypto.randomUUID(),inventarioId:state.inv.id,lineaId:row.id,versionEsperada:row.version,etapa:d.etapa,cantidad:cantidadCaptura(d.cantidad),observacion:d.observacion,nuevaPosicion:d.nuevaPosicion,...(d.serieEscaneada?{serieEscaneada:d.serieEscaneada}:{}),...(d.firmaGrupo?{firmaGrupo:d.firmaGrupo}:{})};const r=await guardarPendiente({operacionId:solicitud.operacionId,actorId:c.actorId,lineaId:row.id,solicitud,codigo:state.inv.codigo_operativo,sku:row.sku,creado:new Date().toISOString()});if(!r.nuevo)throw Error('La línea tiene un envío pendiente. Usa Reintentar envíos.');await enviar(r.registro,c);}
async function guardarCantidadFila(row,valor){
 if(state.formulario||state.guardandoMasivo||state.scanOcupado||state.bloquearScope)return;
 const c=contexto();state.formulario=true;try{await encolarBorrador(row,valor);edicionesCantidad.delete(row.id);await enviarBorrador(row,borradores.get(row.id),c);await cargarLineas();$('ims-scan-codigo').focus();}catch(e){errorActual(e,c);}finally{state.formulario=false;await actualizarPendientes();}
}
$('ims-guardar-masivo').onclick=async()=>{if(state.cancelarEleccion||state.scanOcupado){aviso('Termina la lectura antes de guardar.',true);return;}if(state.formulario||state.guardandoMasivo||state.bloquearScope||state.soloLectura||!state.almacen||!state.inv)return;const c=contexto();state.guardandoMasivo=true;state.formulario=true;let confirmadas=0;try{await lecturas.terminar();await Promise.all([...escriturasBorrador.values()]);for(const [id,edicion]of [...edicionesCantidad]){if(!actual(c))break;await encolarBorrador(edicion.row,edicion.valor);if(edicionesCantidad.get(id)===edicion)edicionesCantidad.delete(id);}await Promise.all([...escriturasBorrador.values()]);for(const id of [...elegidas]){if(!actual(c))break;const d=borradores.get(id),row=(!vistaPlanilla&&state.lineas.find(r=>r.id===id))||d?.fila;if(!d||!row)continue;await enviarBorrador(row,d,c);confirmadas++;}if(actual(c)){aviso(confirmadas+' capturas confirmadas. Las demás conservan su borrador.');await cargarLineas();}}catch(e){errorActual(e,c);}finally{state.guardandoMasivo=false;state.formulario=false;if(actual(c))await actualizarPendientes();}};
$('ims-todas-filas').onchange=()=>{for(const e of document.querySelectorAll('[data-elegir]')){if(e.disabled||!e.getClientRects().length)continue;e.checked=$('ims-todas-filas').checked;e.checked?elegidas.add(e.dataset.elegir):elegidas.delete(e.dataset.elegir);}};
function posicionCaptura(){return state.posicionLineas||filtrosTabla.posicion||'';}
const pantallaLector=matchMedia('(max-width:700px),(pointer:coarse)');
const normalLectura=v=>String(v??'').trim().toUpperCase();
function revisarLectura({row,etapa,politica,base,valor,posicion,otras}){
 const d=el('dialog',undefined,'ims-confirmar-lectura'),conflicto=!!otras;
 d.id='ims-revisar-lectura';d.setAttribute('aria-labelledby','ims-revisar-titulo');
 const titulo=el('h2',conflicto?'Serie en otra posición':politica.serie?'Confirmar serie':'Confirmar conteo C'+etapa);
 titulo.id='ims-revisar-titulo';titulo.tabIndex=-1;titulo.autofocus=true;
 d.append(titulo);
 if(conflicto){
  d.append(el('p','Serie '+valor),el('strong','Estás en '+posicion),el('p','Posición registrada en IMS','ims-dato-lector'),el('strong',otras.join(' · '),'ims-total-lector'),el('p','Verifica la ubicación física antes de continuar. No se registró ninguna unidad.'));
 }else{
  d.append(el('strong',row.sku+' · '+(row.posicion||'Sin posición')),el('p',[row.cliente,row.descripcion,row.lote&&'Lote '+row.lote].filter(Boolean).join(' · ')));
  if(politica.serie)d.append(el('p','Serie '+row.serie+' · C'+etapa));
  if(row.agrupada)d.append(el('p','Total para '+row.filasOrigen+' filas equivalentes, incluidas las unidades ya confirmadas.'));
  const calculo=politica.serie?'1 unidad':politica.guardar?mostrarCantidad(politica.cantidad):mostrarCantidad(base)+' + 1 = '+mostrarCantidad(politica.cantidad);
  d.append(el('p',politica.serie?'Cantidad fija':politica.guardar?'Nuevo total digitado · sustituye el borrador':'Acumulado con esta lectura','ims-dato-lector'),el('strong',calculo,'ims-total-lector'));
  if(politica.guardar&&!politica.serie)d.append(el('p','Total anterior · '+mostrarCantidad(base)));
  if(!politica.serie)d.append(el('small','Para seguir sumando en C'+etapa+', conserva el borrador. Registrar confirma esta etapa.'));
 }
 return new Promise(resolve=>{
  const accion=(texto,valor,clase)=>{const b=el('button',texto,clase);b.type='button';b.onclick=()=>d.close(valor);d.append(b);};
  if(!conflicto){
   accion('Registrar '+mostrarCantidad(politica.cantidad)+' en C'+etapa,'registrar','primario');
   if(!politica.serie)accion('Conservar borrador y seguir','borrador','secundario');
  }
  accion(conflicto?'Volver al lector':'Cancelar','cancelar','secundario');
  // El Enter final del lector nunca debe confirmar otra lectura.
  d.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  const cancelar=()=>d.close('cancelar');
  state.cancelarEleccion=cancelar;
  d.onclose=()=>{
   if(state.cancelarEleccion===cancelar)state.cancelarEleccion=null;
   d.remove();
   // Chromium puede restaurar el foco visual sin reactivar la entrada del lector físico.
   const lector=$('ims-scan-codigo');
   if(document.activeElement===lector){lector.blur();lector.focus({preventScroll:true});}
   resolve(d.returnValue||'cancelar');
  };
  document.body.append(d);d.showModal();
 });
}
// El catálogo conserva ceros iniciales. Una relación EAN solo vale en su cliente.
async function buscarLectura({c,id,valor,posicionIntento,clienteIntento}){
 const catalogo=state.centroDisponible?await api('/api/centro/ean?'+new URLSearchParams({inventario:id,codigo:valor})):{coincidencias:[]};
 const relaciones=catalogo.coincidencias;
 const porSku=new Map();
 for(const a of relaciones){
  if(!a.clienteId||!a.sku)throw Error('Relación EAN incompleta. Revisa el catálogo.');
  if(clienteIntento&&a.clienteId!==clienteIntento)continue;
  if(!porSku.has(a.sku))porSku.set(a.sku,new Set());
  porSku.get(a.sku).add(a.clienteId);
 }
 if(!relaciones.length)porSku.set(valor,null);
 if(!porSku.size)throw Error('El EAN no corresponde al cliente seleccionado.');
 const coincidencias=new Map(),series=new Map();
 let acumulado;
 for(const [sku,clientes] of porSku){
  const q=new URLSearchParams({buscar:sku,limite:'100',lectura:valor,agrupar:'1'});
  if(posicionIntento)q.set('posicion',posicionIntento);
  if(clienteIntento)q.set('cliente',clienteIntento);
  else if(clientes?.size===1)q.set('cliente',[...clientes][0]);
  let cursor='';
  do{
   if(!actual(c)||state.inv?.id!==id||posicionCaptura()!==posicionIntento||filtrosTabla.cliente!==clienteIntento)throw Error('La selección cambió. Repite la lectura.');
   if(cursor)q.set('cursor',cursor);
   const r=await api('/api/inventarios/'+id+'/lineas?'+q);validarPagina(r,'lineas');
   for(const l of r.datos){
    if(l.inventario_id!==id||!l.puede_contar||(clienteIntento&&l.cliente_id!==clienteIntento)||(clientes&&!clientes.has(l.cliente_id)))continue;
    if(!['','0','N/A'].includes(normalLectura(l.serie))&&normalLectura(l.serie)===normalLectura(valor))series.set(l.id,l);
    else if(normalLectura(l.sku)===normalLectura(sku)&&(!posicionIntento||normalLectura(l.posicion)===normalLectura(posicionIntento)))coincidencias.set(l.id,l);
   }
   if(r.acumulado&&porSku.size===1&&(!clientes||clientes.has(r.acumulado.cliente_id)))acumulado=r.acumulado;
   if(r.siguiente&&(r.siguiente<=cursor||!r.datos.length))throw Error('Lectura incompleta. Actualiza la tabla.');
   cursor=r.siguiente;
  }while(cursor&&!acumulado);
 }
 const todas=[...series.values()];
 const rs=todas.length?todas.filter(l=>!posicionIntento||normalLectura(l.posicion)===normalLectura(posicionIntento)):[...coincidencias.values()];
 return {rs,series:todas,acumulado,ean:relaciones.length>0};
}

// Vista temporal de las coincidencias en el lugar de la tabla. Conserva sus filtros y borradores.
function elegirFilaLectura(rs,valor,cantidadEntrada){
 const unidad=mostrarCantidad(cantidadCaptura(cantidadEntrada))==='1';
 const panel=$('ims-panel-conteo'),box=$('ims-scan-coincidencias'),lector=$('ims-scan-codigo');
 const tabla=el('div',undefined,'ims-filas-lectura'),cab=el('div'),cancelar=el('button','Cancelar lectura','secundario');
 const texto=el('strong',valor+' · '+rs.length+' filas. Elige la posición y verifica lote, partida y despacho.');
 texto.setAttribute('role','status');cancelar.type='button';cab.append(texto,cancelar);
 tabla.append(cab);
 return new Promise((resolve,reject)=>{
  const cerrar=row=>{
   if(state.cancelarEleccion!==cancelarLectura)return;
   state.cancelarEleccion=null;panel.classList.remove('ims-filtrando-lectura');tabla.remove();
   lector.readOnly=false;document.removeEventListener('keydown',escape);
   document.removeEventListener('ims:vista-operativa',cancelarLectura);
   if(row)resolve(row);else reject(Error('Lectura cancelada. No se registraron unidades.'));
  };
  const cancelarLectura=()=>cerrar(null),escape=e=>{if(e.key==='Escape')cancelarLectura();};
  state.cancelarEleccion=cancelarLectura;
  cancelar.onclick=cancelarLectura;lector.readOnly=true;lector.blur();
  document.addEventListener('keydown',escape);
  document.addEventListener('ims:vista-operativa',cancelarLectura);
  for(const l of rs){
   const fila=el('div'),datos=el('div'),etapa=siguienteEtapa(l);
   fila.dataset.linea=l.id;
   const detalle=[l.cliente,l.descripcion,...[['lote','Lote'],['partida','Partida'],['despacho','Despacho'],['pallet','Pallet'],['numero_pallet','Pallet'],['serie','Serie'],['unidad','Unidad'],['estado_mercancia','Estado'],['categoria','Categoría'],['codigo_cliente_erp','Cliente ERP'],['numero','Fila']].filter(([k])=>l[k]).map(([k,t])=>t+' '+l[k])];
   datos.append(el('strong',l.posicion||'Sin posición'),el('b',l.sku),el('small',detalle.filter(Boolean).join(' · ')));
   const previo=borradores.get(l.id)?.cantidad;
   if(previo)datos.append(el('small','Borrador C'+etapa+' · '+mostrarCantidad(previo)));
   const serial=!['','0','N/A'].includes(normalLectura(l.serie));
   const faltaSerie=serial&&normalLectura(l.serie)!==normalLectura(valor);
   const accion=el('button',!etapa?'Revisar conteos':faltaSerie?'Escanea la serie':('C'+etapa+' · '+(serial?'Validar serie':unidad?'Sumar 1':(previo?'Reemplazar por ':'Registrar ')+cantidadEntrada)),'primario');
   accion.type='button';accion.disabled=!etapa||faltaSerie;
   fila.onclick=()=>{for(const f of tabla.querySelectorAll('.elegida'))f.classList.remove('elegida');fila.classList.add('elegida');};
   accion.onclick=()=>cerrar(l);fila.append(datos,accion);tabla.append(fila);
  }
  panel.classList.add('ims-filtrando-lectura');
  box.replaceChildren();
  (vistaPlanilla?$('planilla-vista'):$('captura-tabla')).before(tabla);
  tabla.scrollIntoView({block:'start'});
 });
}
async function procesarLectura({c,id,valor,etapa,cantidadEntrada,posicionIntento,clienteIntento,forzarRevision}){
 if(!actual(c)||state.inv?.id!==id)throw Error('La lectura pertenece a otro inventario.');
 if(posicionCaptura()!==posicionIntento||filtrosTabla.cliente!==clienteIntento)throw Error('La ubicación cambió. Repite la lectura en la ubicación elegida.');
 state.scanOcupado=true;
 try{
  const r=await buscarLectura({c,id,valor,posicionIntento,clienteIntento});
  if(!actual(c)||state.inv?.id!==id||posicionCaptura()!==posicionIntento||filtrosTabla.cliente!==clienteIntento)throw Error('La ubicación cambió. Repite la lectura.');
  const {series,rs}=r;
  if(r.acumulado&&!series.length&&rs.length&&rs.every(l=>normalLectura(l.posicion)===normalLectura(r.acumulado.posicion)&&l.cliente_id===r.acumulado.cliente_id)){
   const g=r.acumulado;
   if(state.soloLectura||state.inv.estado!=='EN_PROCESO'||state.pendientes.length||borradores.size||edicionesCantidad.size)throw Error('Confirma los envíos y borradores antes de contar por cantidad en un inventario abierto.');
   const encabezado=[state.inv.codigo_operativo,g.cliente,g.sku,g.posicion,g.lote&&'Lote '+g.lote,'C'+g.etapa,g.aviso].filter(Boolean).join(' · ');
   const valorFisico=prompt(encabezado+'\nCantidad física total sin validar series. Para escanear serie por serie, cancela y lee cada serie.',Number(cantidadEntrada)>1?String(cantidadEntrada):'');
   if(valorFisico===null)return;
   if(!/^\d+$/.test(valorFisico.trim()))throw Error('Ingresa una cantidad entera de unidades.');
   const cantidad=cantidadCaptura(valorFisico.trim());
   if(!confirm(encabezado+'\n¿Registrar '+mostrarCantidad(cantidad)+' unidades sin validar series? El informe indicará que no se comprobó la identidad de cada unidad.'))return;
   if(!actual(c)||state.inv?.id!==id||posicionCaptura()!==posicionIntento||filtrosTabla.cliente!==clienteIntento)throw Error('Cambió la selección. Repite la lectura.');
   const solicitud={operacionId:crypto.randomUUID(),inventarioId:id,lineaId:g.id,etapa:g.etapa,versionEsperada:g.version,cantidad,firmaGrupo:g.firmaGrupo,sinSeries:true};
   const pendiente=await guardarPendiente({operacionId:solicitud.operacionId,actorId:c.actorId,lineaId:g.id,solicitud,codigo:state.inv.codigo_operativo,sku:g.sku,creado:new Date().toISOString()});
   if(!pendiente.nuevo)throw Error('Hay una captura pendiente. Revisa los envíos.');
   aviso('Registrando el grupo. Espera la confirmación.');
   await enviar(pendiente.registro,c);
   if(actual(c)&&state.inv?.id===id)await cargarLineas();
   return;
  }

  if(series.length&&!rs.length){
   tono('error');
   await revisarLectura({valor,posicion:posicionIntento,otras:[...new Set(series.map(l=>l.posicion||'Sin posición'))]});
   return;
  }
  if(!rs.length)throw Error('No hay una línea autorizada para ese código en esta ubicación.');
  const row=rs.length===1?rs[0]:await elegirFilaLectura(rs,valor,cantidadEntrada);
  if(!series.length&&!['','0','N/A'].includes(normalLectura(row.serie)))throw Error('Escanea la serie física de '+row.sku+' para contar esta unidad.');
  if(!actual(c)||state.inv?.id!==id||posicionCaptura()!==posicionIntento||filtrosTabla.cliente!==clienteIntento)throw Error('El inventario o la ubicación cambió. Repite la lectura.');
  const pendiente=siguienteEtapa(row);
  if(!pendiente){
   if([row.conteo_1,row.conteo_2,row.conteo_final].every(v=>v!==null)){document.dispatchEvent(new CustomEvent('ims:abrir-ajuste',{detail:{inventarioId:id,linea:row}}));aviso('C1, C2 y C3 completos. Revisa el ajuste e indica motivo y justificación; no se registró otra captura.');return;}
   throw Error('La secuencia heredada requiere revisión. Se conservan los conteos confirmados.');
  }
  etapa=pendiente;$('ims-scan-etapa').value=String(etapa);


  await escriturasBorrador.get(row.id);
  const anterior=borradores.get(row.id);
  if(borradorDesactualizado(row,anterior)||edicionesCantidad.has(row.id))throw Error('Revisa el borrador de la fila antes de seguir sumando.');
  if(state.pendientes.some(p=>p.lineaId===row.id))throw Error('La línea tiene un envío pendiente. Revisa las capturas pendientes.');
  const base=anterior?.cantidad||row['registrado_'+['conteo_1','conteo_2','conteo_final'][etapa-1]]||'0';
  const politica=politicaLectura({serie:row.serie,cantidadEntrada,anterior:base}),cantidad=cantidadCaptura(politica.cantidad);
  let registrar=politica.guardar;
  tono('lectura');
  if((politica.serie&&(pantallaLector.matches||forzarRevision))||(!politica.serie&&rs.length===1&&politica.guardar&&anterior?.cantidad)){
   const opcion=await revisarLectura({row,etapa,politica,base,valor});
   if(opcion==='cancelar')return;
   registrar=opcion==='registrar';
  }
  if(!actual(c)||state.inv?.id!==id||posicionCaptura()!==posicionIntento||filtrosTabla.cliente!==clienteIntento||state.soloLectura||state.inv.estado!=='EN_PROCESO'||state.bloquearScope||borradores.get(row.id)!==anterior)throw Error('La captura cambió. Revisa el inventario antes de continuar.');
  if(!vistaPlanilla)state.lineas=state.lineas.some(l=>l.id===row.id)?state.lineas.map(l=>l.id===row.id?row:l):[row,...state.lineas];
  filaElegida=JSON.stringify([id,row.id]);recordar();
  indicarLinea(row);
  await encolarBorrador(row,cantidad,politica.serie&&String(row.serie).trim().toUpperCase()===valor.trim().toUpperCase()?{serieEscaneada:valor}:{});ultimaCaptura=null;
  const box=$('ims-resultado-captura');box.hidden=false;box.className='resultado-captura resultado-borrador';box.replaceChildren(el('strong',(r.ean?valor+' → ':'Lectura preparada · ')+row.sku),el('p','C'+etapa+': '+mostrarCantidad(cantidad)+' · '+[row.posicion,row.partida&&'Partida '+row.partida,row.pallet&&'Pallet '+row.pallet,row.lote&&'Lote '+row.lote].filter(Boolean).join(' · ')),el('p',politica.serie?'Serie identificada: se registra exactamente 1 unidad.':registrar?'Registrando el total…':'Acumulado por unidades sin confirmar. Guardar masivo confirma las capturas seleccionadas.'));
  if(registrar){state.formulario=true;try{await enviarBorrador(row,borradores.get(row.id),c);if(actual(c)&&state.inv?.id===id){if($('ims-scan-cantidad').value===cantidadEntrada)$('ims-scan-cantidad').value='1';await cargarLineas();}}finally{state.formulario=false;await actualizarPendientes();}}
 }finally{state.scanOcupado=false;if(actual(c)&&state.inv?.id===id&&!document.querySelector('dialog[open]'))$('ims-scan-codigo').focus();}
}
$('ims-localizar-codigo').onclick=()=>{const codigo=$('ims-scan-codigo').value.trim()||$('ims-filtro-rapido').value.trim()||$('buscar-lineas').value.trim();if(!codigo){aviso('Escribe un SKU, EAN o serie para localizar sus ubicaciones.');return;}state.cancelarEleccion?.();document.dispatchEvent(new CustomEvent('ims:ver-localizacion',{detail:{inventarioId:state.inv?.id,codigo}}));};
$('ims-scan-form').onsubmit=e=>{
 e.preventDefault();if(state.cancelarEleccion||(state.formulario&&!state.scanOcupado)||state.guardandoMasivo||state.bloquearScope||!state.almacen||!state.inv||state.inv.estado!=='EN_PROCESO'||state.soloLectura){aviso('Espera a que termine el guardado antes de registrar otra lectura.',true);return;}
 const valor=$('ims-scan-codigo').value.trim();if(!valor)return;
 if(vistaPlanilla&&document.querySelector('#planilla-vista [data-editada]')){aviso('Guarda primero las notas de la tabla.',true);return;}
 const lectura={forzarRevision:desdeCamara,c:contexto(),id:state.inv.id,valor,etapa:Number($('ims-scan-etapa').value),cantidadEntrada:$('ims-scan-cantidad').value,posicionIntento:posicionCaptura(),clienteIntento:filtrosTabla.cliente};
 limpiarSugerencias();$('ims-scan-codigo').value='';$('ims-scan-codigo').focus();void lecturas.agregar(()=>procesarLectura(lectura)).catch(e=>{if(actual(lectura.c))tono('error');errorActual(e,lectura.c);});
};

function pintarRevisionBorradores(){let d=$('ims-revision-borradores');if(!d){d=el('details',undefined,'ims-herramientas');d.id='ims-revision-borradores';$('ims-borradores-estado').after(d);}d.hidden=!borradores.size;const abierto=d.open;d.replaceChildren(el('summary','Revisar borradores guardados · '+borradores.size),el('p','Estas cantidades siguen sin confirmarse. Si cambió la agrupación, revisa el borrador antes de descartarlo y registrar el total de la fila actual.'));
 for(const [id,b]of borradores){const p=el('p'),quitar=el('button','Descartar este borrador');quitar.type='button';p.append(el('strong',b.sku+' · C'+b.etapa+': '+mostrarCantidad(b.cantidad||null)),el('small',b.observacion||''));quitar.onclick=async()=>{if(!confirm('Descartar el borrador sin confirmar de '+b.sku+' · '+mostrarCantidad(b.cantidad||null)+' unidades. Las capturas confirmadas se conservan.'))return;const c=contexto(),invId=state.inv.id;try{await retirarBorrador(c.actorId,invId,id);if(actual(c)&&state.inv?.id===invId){borradores.delete(id);elegidas.delete(id);edicionesCantidad.delete(id);pintarLineas();}}catch(e){errorActual(e,c);}};p.append(quitar);d.append(p);}d.open=abierto;
}

// Refresco de lectura: nunca interrumpe capturas ni invalida borradores locales.
setInterval(()=>{if(document.hidden||!state.inv||!state.usuario||state.formulario||state.scanOcupado||state.cargandoLineas||state.guardandoMasivo||borradores.size||edicionesCantidad.size||state.pendientes.length||document.querySelector('dialog[open],[data-nota][data-editada]')||document.activeElement?.closest('input,textarea,select'))return;document.dispatchEvent(new Event('ims:actualizar-capturas'));},10000);

document.addEventListener('ims:politica-ui',e=>{const anterior=state.modulosUI?.conteo??true;state.modulosUI=e.detail?.modulos||{};if(state.modulosUI.stock===false){abrirStock.hidden=true;ocultarRevision();}if(state.inv&&anterior!==(state.modulosUI.conteo??true))pintarLineas();});

const trazabilidadBoton=document.createElement('button');trazabilidadBoton.type='button';trazabilidadBoton.textContent='Revisar trazabilidad';trazabilidadBoton.onclick=()=>{if(state.inv)abrirTrazabilidad({inventario:state.inv.id,api,buscarInicial:$('ims-scan-codigo')?.value||''});};$('ims-tabs').append(trazabilidadBoton);

document.addEventListener('ims:comprobar-modo',e=>{
 const r=e.detail;
 if(!state.inv||r.inventarioId!==state.inv.id||typeof r.conteoCiego!=='boolean'||r.conteoCiego!==state.mostrarTeorico)return;
 if(r.conteoCiego){
  state.mostrarTeorico=false;
  for(const l of state.lineas)for(const k of ['depot','fisico','desfase','ajuste','resultado'])delete l[k];
  metaTabla=null;filtrosTabla.resultado='';$('filtro-linea-resultado').value='';
  document.dispatchEvent(new CustomEvent('ims:avance',{detail:r}));
  pintarLineas();
 }
 if(!state.cargandoLineas&&!state.formulario&&!state.scanOcupado)void cargarLineas();
});
