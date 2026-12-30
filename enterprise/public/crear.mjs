import {aliasSede,codigoSede} from './sede-inventario.mjs';
import {instalarDestinoDrive} from './destino-drive.mjs';
import {rutaDestino} from './ruta-destino.mjs';
import {$,estado,nodo,aviso,api,fallo,opciones,mutar,sesion,instalarLogin,tabla} from './comun-centro.mjs';
import {decodificarStock,codigosStock,csvCodigos,camposAlcance,opcionesAlcance,filtrarAlcance,prepararCsv,sumaStock,diagnosticarStock,textoDiagnosticoStock} from './stock-csv.mjs';
import {formatearCantidad} from './cantidades.mjs';
const csvComplementarios=()=>[...complementos.entries()].filter(([id])=>!stock?.clientesAPI?.includes(id)).flatMap(([,fs])=>fs);
let ctx,eventos,conexiones=[],stock=null,consulta=null,temporizador,ocupado=false,autocodigo='';
let revisionStock=false,diagnosticos=[];
const valoresStock=id=>$(id).value.split(/[,;\n]+/).map(v=>v.trim().toUpperCase()).filter(Boolean);
let complementos=new Map(),aceptarPendientes=false;
const drive=instalarDestinoDrive({sede:()=>$('crear-sede').value,cambiar:()=>resumen()});
const seleccionados=()=>[...new Set([$('crear-cliente').value,...[...$('crear-clientes').selectedOptions].map(x=>x.value)])].filter(Boolean);
const principal=()=>ctx.clientes.find(x=>x.id===$('crear-cliente').value),vinculo=()=>document.querySelector('[name=vinculo]:checked').value;
let filtrosStock={},cambioAlcance=false;
function reiniciarAlcance(){
 filtrosStock={};cambioAlcance=false;$('stock-alcance').replaceChildren();
}
function selectorAlcance(datos,aplicar){
 reiniciarAlcance();
 const raiz=$('stock-alcance'),criterios={},estado=nodo('p'),boton=nodo('button','Aplicar filtros al stock'),limpiar=nodo('button','Restablecer filtros');
 boton.type=limpiar.type='button';estado.setAttribute('role','status');
 raiz.append(nodo('h3','Filtrar el stock leído'),nodo('p','Marca uno o varios valores por campo. Los campos se combinan. Sin marcas se incluyen todos los valores, también los vacíos. Buscar solo cambia la lista visible.'));
 const cambios=()=>{
  cambioAlcance=true;revisionStock=false;
  if($('stock-revisado'))$('stock-revisado').checked=false;
  estado.textContent='Cambios pendientes. Aplica los filtros para recalcular las líneas y unidades.';
  resumen();
 };
 for(const [k,titulo] of Object.entries(camposAlcance)){
  const valores=datos[k],grupo=nodo('details'),cab=nodo('summary'),modo=nodo('select'),busca=nodo('input'),lista=nodo('div'),mas=nodo('button','Mostrar más'),quitar=nodo('button','Todos · sin filtro');
  modo.append(new Option('Incluir seleccionados','incluir'),new Option('Excluir seleccionados','excluir'));
  modo.setAttribute('aria-label',titulo+' · modo');busca.type='search';busca.placeholder='Buscar en '+titulo;busca.setAttribute('aria-label',busca.placeholder);
  busca.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  mas.type=quitar.type='button';
  const marcados=new Set();let limite=50;
  const actualizar=()=>{quitar.setAttribute('aria-pressed',String(!marcados.size));quitar.textContent=marcados.size?'Volver a todos ('+valores.length+')':'✓ Todos ('+valores.length+') · sin filtro';cab.textContent=titulo+' · '+(marcados.size?(modo.value==='incluir'?'Incluir ':'Excluir ')+[...marcados].slice(0,4).map(x=>x||'(Vacío)').join(', ')+(marcados.size>4?' +'+(marcados.size-4):''):'Todos')+' ('+valores.length+')';};
  function pintar(){
   const opciones=valores.filter(v=>(v||'(VACÍO)').includes(busca.value.trim().toUpperCase()));
   lista.replaceChildren();
   for(const valor of opciones.slice(0,limite)){
    const l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.checked=marcados.has(valor);
    cb.onchange=()=>{if(cb.checked)marcados.add(valor);else marcados.delete(valor);actualizar();cambios();};
    l.append(cb,document.createTextNode(valor||'(Vacío)'));lista.append(l);
   }
   if(!opciones.length)lista.append(nodo('p','Sin coincidencias'));
   mas.hidden=opciones.length<=limite;actualizar();
  }
  criterios[k]={modo,marcados,restablecer(){marcados.clear();modo.value='incluir';busca.value='';limite=50;pintar();}};
  quitar.onclick=()=>{const previo=marcados.size;criterios[k].restablecer();if(previo)cambios();};
  mas.onclick=()=>{limite+=50;pintar();};busca.oninput=()=>{limite=50;pintar();};
  modo.onchange=()=>{actualizar();cambios();};grupo.append(cab,modo,busca,quitar,lista,mas);raiz.append(grupo);pintar();
 }
 limpiar.onclick=()=>{for(const c of Object.values(criterios))c.restablecer();cambios();};
 boton.onclick=async()=>{
  if(ocupado)return;
  const filtros={};
  for(const [k,c] of Object.entries(criterios))if(c.marcados.size)filtros[k]={modo:c.modo.value,valores:[...c.marcados]};
  ocupado=true;raiz.disabled=true;estado.textContent='Calculando selección…';resumen();
  try{
   await aplicar(filtros);
   if(!boton.isConnected)return;
   filtrosStock=filtros;cambioAlcance=false;
   estado.textContent=stock.filas?stock.filas+' líneas · '+formatearCantidad(stock.unidades)+' unidades. Revisa la selección antes de crear.':'Sin coincidencias. Cambia los filtros para continuar.';
  }catch(e){cambioAlcance=true;estado.textContent=e.message;}
  finally{raiz.disabled=false;ocupado=false;resumen();}
 };
 raiz.append(boton,limpiar,estado);
}
function codigosCuenta(c){
 const normal=x=>String(x??'').trim().toUpperCase();
 if(!c)return [];
 const sede=$('crear-sede').value;
 const codigos=conexiones.filter(x=>x.sede===sede&&(x.clienteId?x.clienteId===c.id:normal(x.clienteNombre)===normal(c.nombre))).flatMap(x=>x.codigosCliente??[]);
 if(['MIRGOR','MIRGOR_UIO'].includes(c.nombre.trim().toUpperCase()))return sede==='UIO'?['MIRGOR_UIO']:sede==='GYE'?['MIRGOR']:[];
 return codigos.length?codigos:[c.nombre];
}
let lecturaCsv=0;
function mostrarCodigos(codigos){
 const visibles=codigos.filter(k=>k.toUpperCase().includes($('csv-buscar').value.trim().toUpperCase()));
 $('csv-total').textContent=visibles.length+' de '+codigos.length+' SKU únicos. Vista de stock limitada a las primeras 15 filas.';
 $('csv-codigos').value=visibles.join('\n');
 $('csv-descarga').disabled=!visibles.length;
 $('csv-descarga').onclick=()=>{
  try{
   const url=URL.createObjectURL(new Blob([csvCodigos(visibles)],{type:'text/csv;charset=utf-8'}));
   const a=document.createElement('a');a.href=url;a.download='codigos-stock.csv';a.click();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
  }catch(e){fallo(e);}
 };
}
function limpiarStock(){lecturaCsv++;$('csv-lista').hidden=true;$('csv-codigos').value='';$('csv-buscar').oninput=null;$('csv-descarga').onclick=null;reiniciarAlcance();revisionStock=false;diagnosticos=[];$('stock-diagnostico').replaceChildren();stock=null;consulta=null;clearTimeout(temporizador);$('api-progreso').textContent='';$('stock-preview').replaceChildren();faltantes();resumen();}
function sugerirCodigo(){if(!principal()&&$('crear-codigo').value===autocodigo)$('crear-codigo').value='';const f=$('crear-fecha').value,c=principal();if(f&&c&&(!$('crear-codigo').value||$('crear-codigo').value===autocodigo)){autocodigo=f.slice(2,4)+f.slice(5,7)+f.slice(8,10)+'_'+aliasSede($('crear-sede').value,c.nombre);$('crear-codigo').value=autocodigo;}}
function actualizarEventos(){const es=eventos.filter(e=>e.sede===$('crear-sede').value&&e.cliente===principal()?.nombre&&e.estado!=='Entregado');opciones($('evento-id'),es.map(e=>({id:e.id,nombre:e.fecha_inicio+' · '+e.titulo+' · '+e.estado})),'Selecciona un evento');}
function destino(){try{return rutaDestino($('crear-sede').value,$('crear-fecha').value,principal()?.nombre).join(' / ');}catch{return 'Selecciona fecha y cliente para definir la carpeta.';}}
function pintarDestino(){$('destino-ruta').textContent=destino();$('crear-carpeta').disabled=$('destino-automatico').checked;$('crear-carpeta').required=!$('destino-automatico').checked;if(!$('destino-automatico').checked)$('crear-destino-manual').open=true;}
function carpetas(){const fs=ctx.carpetas.filter(x=>x.sede===$('crear-sede').value),map=new Map(fs.map(x=>[x.id,x]));function ruta(x,n=0){return n>10?x.nombre:(x.padre_id&&map.has(x.padre_id)?ruta(map.get(x.padre_id),n+1)+' / ':'')+x.nombre;}opciones($('crear-carpeta'),fs.map(x=>({id:x.id,nombre:ruta(x)})));const box=$('carpetas-arbol');box.replaceChildren();function rama(padre,contenedor,n=0){if(n>10)return;for(const f of fs.filter(f=>(f.padre_id||null)===padre)){const d=nodo('details'),sum=nodo('summary'),b=nodo('button',f.nombre);b.type='button';b.onclick=e=>{e.preventDefault();$('destino-automatico').checked=false;$('crear-carpeta').value=f.id;pintarDestino();resumen();};sum.append(b);d.append(sum);contenedor.append(d);rama(f.id,d,n+1);}}rama(null,box);pintarDestino();}
function cuentas(){const ids=seleccionados(),cs=conexiones.filter(x=>x.sede===$('crear-sede').value&&ctx.clientes.some(c=>ids.includes(c.id)&&(x.clienteId?x.clienteId===c.id:x.clienteNombre.trim().toUpperCase()===c.nombre.trim().toUpperCase())));$('api-cuentas').replaceChildren(...cs.map(c=>{const div=nodo('div',undefined,'panel'),l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.value=c.referencia;cb.dataset.cuenta='1';cb.checked=true;l.append(cb,document.createTextNode(c.clienteNombre+' · '+c.etiqueta));cb.onchange=limpiarStock;div.append(l);return div;}));faltantes();}
function sinStock(){const ids=seleccionados(),conStock=stock?.clientesAPI??[];return ids.filter(id=>!conStock.includes(id)&&!complementos.has(id));}
function faltantes(){if(!ctx)return;const box=$('api-faltantes');box.replaceChildren();const ids=seleccionados(),seleccionadas=[...document.querySelectorAll('[data-cuenta]:checked')].map(x=>x.value),cs=conexiones.filter(c=>seleccionadas.includes(c.referencia));const faltan=ids.filter(id=>{const c=ctx.clientes.find(c=>c.id===id);return !cs.some(a=>a.clienteId?a.clienteId===id:a.clienteNombre.trim().toUpperCase()===c.nombre.trim().toUpperCase())||stock&&!stock.clientesAPI?.includes(id);});
 for(const id of faltan){const c=ctx.clientes.find(c=>c.id===id),d=nodo('div',undefined,'revision-advertencia');d.append(nodo('strong',c.nombre+' · sin stock API disponible'),nodo('p','No hay una cuenta API seleccionada con stock validado para este cliente. Si faltan credenciales, notifica al administrador. Adjunta un CSV o continúa con carga manual pendiente.'));
  const file=nodo('input');file.type='file';file.accept='.csv,.txt';file.setAttribute('aria-label','CSV complementario sin filtros de '+c.nombre);const formato=nodo('select');opciones(formato,[{id:'punto_decimal',nombre:'Punto decimal'},{id:'coma_decimal',nombre:'Coma decimal'},{id:'coma_miles',nombre:'Coma de miles'}]);formato.setAttribute('aria-label','Formato de cantidades de '+c.nombre);const b=nodo('button','Validar CSV de '+c.nombre);b.type='button';file.onchange=formato.onchange=()=>{complementos.delete(id);resumen();};b.onclick=async()=>{try{const f=file.files[0];if(!f||f.size>24*1024*1024)throw Error('Selecciona un CSV o TXT de hasta 24 MB.');const fs=prepararCsv(decodificarStock(await f.arrayBuffer()),{codigosCliente:codigosCuenta(c),clienteId:id,formato:formato.value});if(fs.some(f=>f.clienteId!==id))throw Error('El CSV debe contener únicamente este cliente.');complementos.set(id,fs);resumen();faltantes();}catch(e){fallo(e);}};d.append(file,formato,b);if(complementos.has(id)){d.append(nodo('p',complementos.get(id).length+' líneas CSV validadas para '+c.nombre));const quitar=nodo('button','Quitar CSV');quitar.type='button';quitar.onclick=()=>{complementos.delete(id);resumen();faltantes();};d.append(quitar);}box.append(d);
 }
 if(faltan.some(id=>!complementos.has(id))){const l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.checked=aceptarPendientes;cb.onchange=()=>{aceptarPendientes=cb.checked;resumen();};l.append(cb,document.createTextNode('Continuar con esos clientes pendientes. El inventario quedará en preparación hasta cargar y activar todo el stock.'));box.append(l);}
}
function cuentasOrden(){
 const elegida=$('orden-cuenta').value||estado.sesion.usuario.actorId;
 const personas=ctx.personas.filter(u=>u.activo&&u.sedes.includes($('crear-sede').value));
 opciones($('orden-cuenta'),personas.map(u=>({id:u.actor_id,nombre:u.nombre+' · '+u.correo})));
 if(personas.some(u=>u.actor_id===elegida))$('orden-cuenta').value=elegida;
}
function cambiarClientes(){complementos.clear();aceptarPendientes=false;sugerirCodigo();cuentas();actualizarEventos();limpiarStock();}

for(const b of document.querySelectorAll('[data-fuente]'))b.onclick=()=>{$('crear-fuente').value=b.dataset.fuente;cambiarFuente();};
function pintarFuente(){for(const b of document.querySelectorAll('[data-fuente]'))b.setAttribute('aria-pressed',String(b.dataset.fuente===$('crear-fuente').value));}
function cambiarFuente(){pintarFuente();const f=$('crear-fuente').value;$('fuente-api').hidden=f!=='API';$('fuente-csv').hidden=f!=='CSV';limpiarStock();}
document.addEventListener('ims:pendiente',resumen);
const directos=new Set();
function cargarDirectos(){
 directos.clear();
 const lista=$('operarios-directos'),buscar=$('buscar-operario'),sede=$('crear-sede').value;
 lista.replaceChildren();buscar.value='';
 const personas=ctx.personas.filter(u=>Number(u.activo)&&u.rol==='OPERARIO'&&u.rol_wms==='OPERADOR'&&u.sedes.includes(sede));
 function actualizar(){
  const filtro=buscar.value.trim().toLowerCase();
  let visibles=0;
  for(const l of lista.children){
   l.hidden=!l.textContent.toLowerCase().includes(filtro);
   if(!l.hidden)visibles++;
  }
  $('directos-resumen').textContent=personas.length?directos.size+' seleccionados · '+visibles+' visibles en '+sede:'Sin operarios habilitados en '+sede;
 }
 for(const u of personas){
  const l=document.createElement('label'),b=document.createElement('input');
  l.className='check';b.type='checkbox';
  b.onchange=()=>{if(b.checked)directos.add(u.actor_id);else directos.delete(u.actor_id);actualizar();resumen();};
  l.append(b,u.nombre+' · '+u.correo);lista.append(l);
 }
 buscar.oninput=actualizar;actualizar();
}
function resumen(){if(!ctx)return;pintarFuente();const f=$('crear-fuente').value,sel=principal(),v=vinculo();$('asignacion-directa').hidden=v!=='NINGUNO';$('evento-nuevo').hidden=v!=='NUEVO';$('evento-existente').hidden=v!=='EXISTENTE';const p=[];if(v==='NINGUNO'&&directos.size>100)p.push('seleccionar hasta 100 operarios');if(estado.creacionPendiente)p.push('comprobar o anular el intento de '+estado.creacionPendiente);if(cambioAlcance)p.push("aplicar los filtros de stock");if(stock?.filas===0)p.push('stock con líneas seleccionadas');if(stock&&!revisionStock)p.push('revisar SKU, categorías y estados del stock');if(($('orden-remitente').value||$('orden-enlace').value)&&!$('orden-asunto').value.trim())p.push('asunto de la orden');if(drive.pendiente())p.push('seleccionar carpeta de Google');if(!sel)p.push('cliente');if(!$('crear-codigo').value)p.push('nombre');if(!$('destino-automatico').checked&&!$('crear-carpeta').value)p.push('carpeta');pintarDestino();if(f==='CSV'&&!stock||f==='API'&&!stock&&document.querySelector('[data-cuenta]:checked'))p.push('stock validado');if(f==='API'&&sinStock().length&&!aceptarPendientes)p.push('CSV de clientes faltantes o confirmar carga manual');if(v==='EXISTENTE'&&!$('evento-id').value)p.push('evento');$('crear-resumen').textContent=[sel?.nombre||'Cliente pendiente',$('crear-sede').value+' · '+$('crear-codigo').value,'Google Drive: '+drive.ruta(),'Registro IMS: '+($('destino-automatico').checked?destino():$('crear-carpeta').selectedOptions[0]?.textContent||'Pendiente'),...($('orden-asunto').value.trim()?['Orden: '+$('orden-asunto').value,'Recibida por: '+($('orden-cuenta').selectedOptions[0]?.textContent||'')]:[]),'Fuente: '+f,f==='API'&&csvComplementarios().length?((stock?.filas??0)+csvComplementarios().length)+' líneas · '+formatearCantidad(sumaStock([{depot:stock?.unidades??'0.000000000'},...csvComplementarios()]))+' unidades (API + CSV)':stock?stock.filas+' líneas · '+formatearCantidad(stock.unidades)+' unidades':'En blanco · carga de líneas posterior',...(f==='API'&&sinStock().length?['Pendientes de carga manual: '+sinStock().map(id=>ctx.clientes.find(c=>c.id===id)?.nombre).join(', '),'Se conservará en preparación hasta completar y activar el stock.']:[]),v==='NUEVO'?'Evento nuevo':v==='EXISTENTE'?'Evento existente':'Sin evento · '+directos.size+' operarios asignados'].join('\n');$('crear-pendientes').textContent=p.length?'Pendiente: '+p.join(' · '):'Listo para crear';$('crear-enviar').disabled=p.length>0||ocupado;}
let catalogoClientes=[];
function clientesDeSede(){
 const sede=$('crear-sede').value,normal=x=>String(x||'').trim().toUpperCase();
 const nombres=new Set(eventos.filter(e=>e.sede===sede&&!e.eliminado).map(e=>normal(e.cliente)));
 ctx.clientes=catalogoClientes.filter(c=>c.sedes?.includes(sede)||nombres.has(normal(c.nombre))||
  conexiones.some(x=>x.sede===sede&&(x.clienteId?x.clienteId===c.id:normal(x.clienteNombre)===normal(c.nombre))));
 opciones($('crear-cliente'),ctx.clientes,'Selecciona un cliente');
 opciones($('crear-clientes'),ctx.clientes);
 $('crear-clientes-sugeridos').replaceChildren(...ctx.clientes.map(c=>new Option(c.nombre,c.nombre)));
 $('crear-cliente-buscar').value='';$('crear-cliente-buscar').setCustomValidity('');
 $('crear-cliente-ayuda').textContent=ctx.clientes.length?'Selecciona un cliente de '+sede:'Sin clientes asociados a '+sede+'. Solicita al administrador revisar el catálogo y las credenciales.';
 $('crear-codigo').value='';autocodigo='';
}
async function iniciar(){await sesion();ctx=await api('/api/centro/contexto');if(!ctx.perfil.permisos.crear)throw Error('Tu rol no tiene permiso para crear inventarios.');$('crear-apoyo').hidden=!ctx.perfil.permisos.usuarios||ctx.perfil.modulos?.usuarios===false;eventos=(await api('/api/centro/eventos')).eventos;opciones($('crear-sede'),ctx.perfil.sedes);if(ctx.perfil.sedes.includes('UIO'))$('crear-sede').value='UIO';catalogoClientes=ctx.clientes;for(const id of ['evento-responsable','evento-apoyos'])opciones($(id),ctx.personas.filter(x=>x.activo).map(x=>({id:x.actor_id,nombre:x.nombre})));$('evento-responsable').value=estado.sesion.usuario.actorId;$('crear-fecha').value=ctx.hoy;$('evento-fecha').value=ctx.hoy;cuentasOrden();carpetas();sugerirCodigo();actualizarEventos();if(estado.sesion.erpDisponible)try{conexiones=(await api('/api/erp/conexiones')).conexiones;}catch{conexiones=[];}clientesDeSede();actualizarEventos();cuentas();$('crear-form').hidden=false;for(let i=1;i<=12;i++)$('api-mes').append(new Option(new Date(2026,i-1,1).toLocaleString('es',{month:'long'}),String(i)));$('api-mes').value=String(Number(ctx.hoy.slice(5,7)));const eventoId=new URL(location.href).searchParams.get('evento');if(eventoId){const ev=eventos.find(e=>e.id===eventoId&&e.estado!=='Entregado');if(!ev)throw Error('La tarea no está disponible para crear un inventario. Vuelve al cronograma.');$('crear-sede').value=ev.sede;clientesDeSede();cuentasOrden();const cli=ctx.clientes.find(c=>c.nombre===ev.cliente);if(!cli)throw Error('El cliente de esta tarea no está registrado. Revisa la tarea antes de crear.');$('crear-cliente').value=cli.id;$('crear-cliente-buscar').value=cli.nombre;carpetas();cuentas();actualizarEventos();document.querySelector('[name=vinculo][value=EXISTENTE]').checked=true;$('evento-id').value=ev.id;$('evento-fecha').value=ev.fecha_inicio;if(ev.responsable_id)$('evento-responsable').value=ev.responsable_id;sugerirCodigo();}cargarDirectos();resumen();aviso('');}
async function extraer(){if(ocupado)return;limpiarStock();ocupado=true;resumen();try{const posiciones=$('api-modo').value==='POSICIONES',body={consultaId:crypto.randomUUID(),sede:$('crear-sede').value,modo:posiciones?'POSICIONES':'SKU',alcance:'CUENTAS',referencias:[...document.querySelectorAll('[data-cuenta]:checked')].map(x=>x.value),skus:posiciones?[]:$('api-skus').value.split(/[\s,;]+/).filter(Boolean),posiciones:posiciones?$('api-posiciones').value.split(/[\r\n,;]+/).map(x=>x.trim()).filter(Boolean):[],categorias:valoresStock('stock-categorias'),estados:valoresStock('stock-estados'),incluirVariantes:!posiciones&&$('api-variantes').checked};consulta=body.consultaId;$('api-progreso').textContent='Iniciando consulta ERP… La lectura de stock puede tardar hasta 90 segundos por cuenta. No repitas la solicitud.';await api('/api/erp/consultas',body);await consultar(consulta);}catch(e){ocupado=false;resumen();fallo(e);}}
async function consultar(id){try{const r=await api('/api/erp/consultas/'+id+'?opciones=1');if(id!==consulta)return;$('api-progreso').textContent='Cuentas consultadas: '+r.progreso.completadas+' de '+r.progreso.total+(r.estado==='CONSULTANDO'?' · En proceso'+(r.progreso.cuentaActual?' · '+r.progreso.cuentaActual:'')+' · Esperando respuesta y validación del ERP (hasta 90 segundos de lectura por cuenta).':'');if(r.estado==='CONSULTANDO'){temporizador=setTimeout(()=>void consultar(id),1300);return;}if(r.estado==='ERROR')throw Error(r.error?.mensaje||'No se completó la extracción.');if(r.estado!=='LISTA'||r.consultaId!==id)throw Error('Extracción incompleta.');pintarERP(r);if(r.expiraEn)$('api-progreso').textContent+=' · Stock disponible hasta '+new Date(r.expiraEn).toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'})+' (Ecuador continental).';
 if(r.opciones)selectorAlcance(r.opciones,async filtros=>{
  const vista=await api('/api/erp/consultas/'+id,{filtros});
  if(id===consulta)pintarERP(vista);
 });
 ocupado=false;resumen();}catch(e){ocupado=false;resumen();fallo(e);}}
for(const id of ['orden-asunto','orden-remitente','orden-enlace','orden-cuenta'])$(id).addEventListener('input',resumen);
$('destino-automatico').onchange=resumen;
$('crear-sede').onchange=()=>{clientesDeSede();cargarDirectos();cuentasOrden();carpetas();cambiarClientes();void drive.actualizar();};$('crear-cliente').onchange=()=>{$('crear-cliente-buscar').value=principal()?.nombre||'';cambiarClientes();};$('crear-cliente-buscar').oninput=()=>{const encontrados=ctx.clientes.filter(c=>c.nombre.toLocaleLowerCase('es')===$('crear-cliente-buscar').value.trim().toLocaleLowerCase('es'));$('crear-cliente').value=encontrados.length===1?encontrados[0].id:'';$('crear-cliente-buscar').setCustomValidity(encontrados.length===1?'':'Selecciona un cliente del catálogo.');$('crear-cliente-ayuda').textContent=encontrados.length===1?'Cliente validado: '+encontrados[0].nombre:'Escribe y selecciona una sugerencia del catálogo.';cambiarClientes();};$('crear-clientes').onchange=cambiarClientes;$('crear-fecha').onchange=()=>{sugerirCodigo();resumen();};$('crear-fuente').onchange=cambiarFuente;$('crear-form').oninput=resumen;
for(const el of document.querySelectorAll('[name=vinculo]'))el.onchange=resumen;$('api-extraer').onclick=()=>void extraer();$('api-modo').onchange=()=>{const p=$('api-modo').value==='POSICIONES';$('api-cuentas').hidden=false;$('sku-label').hidden=p;$('pos-label').hidden=!p;limpiarStock();};for(const id of ['api-skus','api-posiciones','api-variantes','csv-archivo','csv-formato','csv-skus','csv-variantes','stock-categorias','stock-estados'])$(id).addEventListener('change',limpiarStock);
function pintarDiagnostico(ds){diagnosticos=ds;revisionStock=false;const box=$('stock-diagnostico');box.replaceChildren(nodo('h3','Revisión del alcance del inventario'));for(const d of ds){box.append(nodo('strong',d.cuenta||'Archivo CSV'),nodo('pre',textoDiagnosticoStock(d)));}if(ds.some(d=>d.variantes.length))box.append(nodo('p','¿Añadir las variantes encontradas? Marca Incluir variantes y vuelve a extraer o validar. Si no las marcas, solo se incorporan los SKU exactos solicitados.'));
 const l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.id='stock-revisado';cb.onchange=()=>{revisionStock=cb.checked;resumen();};l.append(cb,document.createTextNode('He revisado los SKU, las variantes y los estados/categorías seleccionados.'));box.append(l);const b=nodo('button','Copiar borrador del correo de inicio');b.type='button';b.onclick=async()=>{const texto='Inicio de inventario '+$('crear-codigo').value+'\nCliente: '+(principal()?.nombre||'')+'\n'+ds.map(d=>(d.cuenta||'CSV')+'\n'+textoDiagnosticoStock(d)).join('\n\n')+'\nVariantes incluidas: '+(($('crear-fuente').value==='API'?$('api-variantes'):$('csv-variantes')).checked?'sí':'no')+'\nCategorías seleccionadas: '+(valoresStock('stock-categorias').join(', ')||'todas')+'\nEstados seleccionados: '+(valoresStock('stock-estados').join(', ')||'todos');try{await navigator.clipboard.writeText(texto);aviso('Borrador copiado. No se envió ningún correo.');}catch{const ta=nodo('textarea');ta.value=texto;ta.readOnly=true;box.append(ta);ta.select();}};box.append(b);}
$('csv-validar').onclick=async()=>{limpiarStock();const ticket=lecturaCsv;try{const f=$('csv-archivo').files[0];if(!f||f.size>24*1024*1024)throw Error('Selecciona un CSV o TXT de hasta 24 MB.');aviso('Leyendo stock del archivo…');const buffer=await f.arrayBuffer();
 if(ticket!==lecturaCsv)return;
 const todas=prepararCsv(decodificarStock(buffer),{codigosCliente:codigosCuenta(principal()),clienteId:$('crear-cliente').value,formato:$('csv-formato').value}),skus=$('csv-skus').value.split(/[\s,;]+/).filter(Boolean).map(v=>v.toUpperCase()),categorias=valoresStock('stock-categorias'),estados=valoresStock('stock-estados');
 codigosStock(todas);
 const ids=seleccionados();
 if(todas.some(f=>!ids.includes(f.clienteId)))throw Error('Revisa el cliente seleccionado y los cliente_id del archivo.');
 const filas=todas.filter(f=>(!skus.length||skus.some(k=>f.sku.toUpperCase()===k||$('csv-variantes').checked&&f.sku.toUpperCase().startsWith(k)))&&(!categorias.length||categorias.includes(f.categoria?.trim().toUpperCase()||'SIN DATO'))&&(!estados.length||estados.includes(f.estadoMercancia?.trim().toUpperCase()||'SIN DATO'))).map((f,i)=>({...f,numero:i+1}));
 function pintarCSV(fs){
  const codigos=codigosStock(fs);
  $('csv-lista').hidden=false;
  $('csv-buscar').value='';
  $('csv-buscar').oninput=()=>mostrarCodigos(codigos);
  mostrarCodigos(codigos);
  stock={filas:fs.length,unidades:sumaStock(fs),datos:fs,tipo:'CSV'};
  pintarDiagnostico([diagnosticarStock(fs,skus)]);
  tabla($('stock-preview'),['SKU','Posición','Lote','Partida','Despacho','Categoría','Estado','Unidades'],fs.slice(0,15).map(f=>[f.sku,f.posicion,f.lote,f.partida,f.despacho,f.categoria,f.estadoMercancia,formatearCantidad(f.depot)]));
  resumen();
 }
 pintarCSV(filas);pintarDiagnostico([diagnosticarStock(todas,skus)]);
 selectorAlcance(opcionesAlcance(filas),f=>pintarCSV(filtrarAlcance(filas,f)));
 aviso(filas.length+' líneas · '+codigosStock(filas).length+' SKU únicos · '+sumaStock(filas)+' unidades. Revisa el stock antes de crear el inventario.');}catch(e){if(ticket===lecturaCsv){limpiarStock();fallo(e);}}};
// Los eventos change anteriores invalidan el stock y cualquier lectura pendiente.
for(const id of ['csv-archivo','csv-formato']){
 $(id).addEventListener('change',()=>{
  if($('crear-fuente').value==='CSV'&&$('csv-archivo').files.length){
   void $('csv-validar').onclick();
  }
 });
}
$('api-codigos').onclick=async()=>{try{const q=new URLSearchParams({sede:$('crear-sede').value,cliente:principal()?.nombre||'',mes:$('api-mes').value}),r=await api('/api/centro/codigos?'+q);if(!r.datos.length)throw Error('No hay códigos programados para ese cliente y mes.');$('api-skus').value=r.datos.map(x=>x.sku).join('\n');limpiarStock();aviso(r.datos.length+' códigos cargados. Revisa el filtro antes de extraer.');}catch(e){fallo(e);}};
$('carpeta-crear').onclick=async()=>{try{await mutar('/api/centro/carpeta',{sede:$('crear-sede').value,padreId:$('crear-carpeta').value||null,nombre:$('carpeta-nombre').value});ctx=await api('/api/centro/contexto');carpetas();$('carpeta-nombre').value='';aviso('Carpeta creada.');}catch(e){fallo(e);}};
$('crear-form').onsubmit=async e=>{e.preventDefault();if(ocupado||cambioAlcance||stock&&(!revisionStock||!stock.filas))return;ocupado=true;const progreso=$('creacion-progreso');progreso.oncancel=e=>e.preventDefault();try{progreso.showModal();resumen();const fuente=$('crear-fuente').value,cli=principal(),clientes=[...new Set([cli.id,...[...$('crear-clientes').selectedOptions].map(x=>x.value)])],r=await mutar('/api/centro/inventarios',{fuente,limite:$('crear-fecha-limite').value,diagnosticoStock:diagnosticos,...(drive.seleccion()?{seleccionDrive:drive.seleccion()}:{}),orden:{cuentaId:$('orden-cuenta').value,asunto:$('orden-asunto').value,remitente:$('orden-remitente').value,enlace:$('orden-enlace').value},sede:$('crear-sede').value,codigo:codigoSede($('crear-sede').value,cli.nombre,$('crear-codigo').value),fechaInicio:$('crear-fecha').value,fechaProgramada:$('evento-fecha').value,responsable:vinculo()==='NUEVO'?$('evento-responsable').selectedOptions[0]?.textContent||'':'',clientes,clientePrincipalId:cli.id,destinoAutomatico:$('destino-automatico').checked,carpetaId:$('crear-carpeta').value,vinculacion:vinculo(),...(vinculo()==='NINGUNO'&&directos.size?{operarios:[...directos]}:{}),...(fuente==='API'?{consultaId:consulta,...(Object.keys(filtrosStock).length?{filtrosStock}:{}),filasEsperadas:stock?.filas??0,unidadesEsperadas:stock?.unidades??'0.000000000',filasComplementarias:csvComplementarios().map((f,i)=>({...f,numero:i+1})),clientesPendientes:sinStock()}:fuente==='CSV'?{filas:stock.datos}:{}),...(vinculo()==='EXISTENTE'?{eventoId:$('evento-id').value}:vinculo()==='NUEVO'?{evento:{limite:$('evento-fecha-limite').value,sede:$('crear-sede').value,cliente:cli.nombre,titulo:$('evento-titulo').value,fechaInicio:$('evento-fecha').value||$('crear-fecha').value,fechaFin:$('evento-fin-plan').value||null,categoria:$('evento-categoria').value,responsableId:$('evento-responsable').value,responsableNombre:$('evento-responsable').selectedOptions[0]?.textContent||'',apoyos:[...$('evento-apoyos').selectedOptions].map(x=>x.value)}}:{})});if(window.parent!==window&&new URL(location.href).searchParams.get('integrado')==='1'){window.parent.postMessage({tipo:'ims:creado',inventarioId:r.inventarioId,borrador:r.borrador===true||r.borrador===1},location.origin);return;}window.location.href=(r.borrador?'/operacion?inventario=':'/ims?inventario=')+r.inventarioId;}catch(err){fallo(err);}finally{progreso.close();ocupado=false;resumen();}};
const iniciarConDrive=async()=>{await iniciar();await drive.actualizar();};
instalarLogin(iniciarConDrive);void iniciarConDrive().catch(fallo);

if(window.parent!==window&&new URL(location.href).searchParams.get('integrado')==='1'){document.body.classList.add('crear-integrado');document.addEventListener('click',e=>{const a=e.target.closest('a');if(a&&new URL(a.href,location.origin).pathname==='/centro'){e.preventDefault();window.parent.postMessage({tipo:'ims:crear-cerrar'},location.origin);}});}

$('crear-apoyo').onclick=()=>{const dlg=nodo('dialog'),form=nodo('form'),nombre=nodo('input'),correo=nodo('input'),clave=nodo('input'),guardar=nodo('button','Crear y seleccionar apoyo'),cerrar=nodo('button','Cancelar'),mensaje=nodo('p');form.append(nodo('h2','Nuevo operador de apoyo'),nodo('p','Se crea como operario de esta sede. Deberá cambiar su clave inicial al entrar.'));for(const [titulo,input,tipo]of [['Nombre',nombre,'text'],['Usuario o correo del operario',correo,'text'],['Clave inicial',clave,'password']]){input.type=tipo;input.required=true;input.maxLength=tipo==='password'?128:254;const l=nodo('label',titulo);l.append(input);form.append(l);}correo.placeholder='Ej. gye.ana01 o nombre@empresa.com';correo.autocapitalize='none';correo.spellcheck=false;form.append(nodo('small','Sin correo, elige un usuario único de 3 a 40 caracteres. Los avisos se consultan en IMS.'));clave.minLength=12;clave.id='nuevo-password';cerrar.type='button';cerrar.onclick=()=>dlg.close();form.append(guardar,cerrar,mensaje);dlg.append(form);document.body.append(dlg);dlg.onclose=()=>dlg.remove();form.onsubmit=async e=>{e.preventDefault();guardar.disabled=true;try{const r=await mutar('/api/centro/usuario',{nombre:nombre.value,correo:correo.value,contrasena:clave.value,rol:'OPERARIO',cambiarClaveInicial:true,sedes:[$('crear-sede').value]});const nuevos=await api('/api/centro/contexto');ctx.personas=nuevos.personas;const opt=new Option(nombre.value,r.actorId,true,true);$('evento-apoyos').append(opt);dlg.close();aviso('Operador creado y seleccionado como apoyo del evento.');}catch(e){mensaje.textContent=e.message;guardar.disabled=false;}};dlg.showModal();nombre.focus();};

function pintarERP(r){stock={filas:r.totales.lineas,unidades:r.totales.unidades,tipo:'API',clientesAPI:ctx.clientes.filter(c=>r.cuentas.some(a=>a.lineas>0&&a.clienteNombre.trim().toUpperCase()===c.nombre.trim().toUpperCase())).map(c=>c.id)};pintarDiagnostico(r.diagnostico||[]);faltantes();tabla($('stock-preview'),['Cuenta','Filas recibidas','Líneas','Unidades'],r.cuentas.map(c=>[c.etiqueta,c.filasRecibidas,c.lineas,formatearCantidad(c.unidades)]));const muestra=nodo('div');tabla(muestra,['SKU','Descripción','Posición','Lote','Partida','Despacho','Categoría','Estado','Unidades'],r.filas.slice(0,15).map(f=>[f.sku,f.descripcion,f.posicion,f.lote,f.partida,f.despacho,f.categoria,f.estadoMercancia,formatearCantidad(f.depot)]));$('stock-preview').append(nodo('h3','Muestra de productos y ubicaciones'),muestra);$('api-progreso').textContent='Stock extraído. Revisa las líneas y unidades antes de crear.';}
