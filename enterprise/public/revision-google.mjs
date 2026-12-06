import {formatearCantidad,formatearCompacto} from './cantidades.mjs';
const numero=v=>Number.isSafeInteger(v)&&v>=0?v:0;
const etapa={conteo_1:'Conteo 1',conteo_2:'Conteo 2',conteo_final:'Conteo final'};
export const MOTIVOS_REVISION={
 IDENTIDAD_REPETIDA:'Hay filas con atributos repetidos; requieren identificar su correspondencia.',
 LINEAS_MYSQL_NO_CONCILIADAS:'Hay filas de IMS que todavía no tienen correspondencia en esta lectura.',
 LINEA_NUEVA_O_STOCK_DISTINTO:'La fuente contiene una fila nueva o un stock diferente al conservado en IMS.',
 CAPTURA_DIFERENTE_MYSQL_CONSERVADO:'Los conteos son diferentes. Se conserva la captura registrada en IMS.',
 ETAPAS_HEREDADAS_REQUIEREN_REVISION:'La secuencia de conteos de origen está incompleta y requiere revisión.',
 CONTEO_REINICIADO_EN_IMS:'El conteo se anuló en IMS para recontar. Esta lectura no repone las capturas anuladas.',
 AJUSTE_DISTINTO:'El ajuste de Google difiere del ajuste local. Revisa la conciliación.',
 CONFLICTOS_POR_REVISAR:'El grupo tiene conflictos; la incorporación automática lo conserva para revisión.',
 MYSQL_CAMBIO_DESDE_REVISION:'El inventario cambió después de esta lectura. Prepara una revisión nueva.',
 INVENTARIO_CERRADO_O_PENDIENTE:'El inventario está cerrado, en validación o pendiente de activar.',
 CODIGO_EXISTENTE_SIN_VINCULO_UNIVOCO:'El código ya existe y no hay un vínculo único con esta fuente.',
 CLIENTE_NO_IDENTIFICADO:'El cliente de la fuente necesita identificarse en el catálogo de IMS.',
 SIN_SUPERVISION_DE_TODOS_LOS_CLIENTES:'Tu cuenta necesita supervisión sobre todos los clientes del inventario.'
};
export function analizarRevisionGoogle(plan,{hoy,aplicados=[]}={}){
 const fecha=new Date(hoy+'T12:00:00Z');fecha.setUTCDate(fecha.getUTCDate()-29);const desde=fecha.toISOString().slice(0,10),ids=new Set(aplicados);
 const grupos=(plan.grupos||[]).map(g=>({...g,reciente:g.fechaInicio>=desde&&g.fechaInicio<=hoy,anterior:g.fechaInicio<desde,futuro:g.fechaInicio>hoy,
  situacion:ids.has(g.grupoId)?'INCORPORADO':g.bloqueo||g.entregaPendiente?'BLOQUEADO':numero(g.conflictos)>0?'REVISAR':g.aplicable?'LISTO':'SIN_CAMBIOS'}));
 const recientes=grupos.filter(g=>g.reciente),lectura=(plan.incidencias||[]).filter(i=>i.codigo!=='GOOGLE_INVENTARIO_PENDIENTE'),pendientes=(plan.incidencias||[]).filter(i=>i.codigo==='GOOGLE_INVENTARIO_PENDIENTE');
 return {grupos,desde,hasta:hoy,recientes:recientes.length,listos:recientes.filter(g=>g.situacion==='LISTO').length,
  revisar:recientes.filter(g=>['REVISAR','BLOQUEADO'].includes(g.situacion)).length,
  anteriores:grupos.filter(g=>g.anterior).length,futuros:grupos.filter(g=>g.futuro).length,conflictosAnteriores:grupos.filter(g=>g.anterior).reduce((n,g)=>n+numero(g.conflictos),0),
  lectura,pendientes,completa:lectura.length===0&&Number.isSafeInteger(plan.archivosConfirmados)&&plan.archivosConfirmados===(plan.archivosIntentados??plan.archivosLeidos),
  nuevas:grupos.filter(g=>g.aplicable&&!g.bloqueo&&!ids.has(g.grupoId)).length};
}
const el=(tag,texto,clase)=>{const e=document.createElement(tag);if(texto!==undefined)e.textContent=texto;if(clase)e.className=clase;return e;};
const boton=(texto,fn,clase)=>{const b=el('button',texto,clase);b.type='button';b.onclick=fn;return b;};
const enlace=(texto,href)=>{const a=el('a',texto,'boton');a.href=href;return a;};
const fecha=f=>f?new Date(f+'T12:00:00Z').toLocaleDateString('es-EC',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'Fecha pendiente';
const instante=f=>f?new Date(f).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'Fecha no disponible';
function tabla(cabecera,filas){const wrap=el('div',undefined,'revision-tabla scroll'),t=el('table'),h=el('thead'),tr=el('tr'),body=el('tbody');for(const c of cabecera)tr.append(el('th',c));h.append(tr);for(const fila of filas){const r=el('tr');for(const celda of fila)r.append(el('td',celda));body.append(r);}t.append(h,body);wrap.append(t);return wrap;}
const cantidad=v=>v===null||v===undefined?'Sin capturar':formatearCantidad(String(v));

/** Presentación local. Las selecciones y filtros no realizan escrituras. */
export function crearRevisionGoogleUI({hoy,alSeleccionar,alDefinirSede,sedes=()=>[]}){
 const resumen=document.getElementById('google-delta-resumen'),lista=document.getElementById('google-delta-seleccion'),aplicar=document.getElementById('google-delta-aplicar');
 let plan=null,seleccion=new Set(),aplicados=new Set(),detenidos=new Map(),filtro='RECIENTES',busqueda='',limite=15,bloqueado=false,soloConsulta=false,motivoConsulta=null,ultima=null;
 const ultimaCaja=el('div',undefined,'revision-ultima');ultimaCaja.id='google-ultima-incorporacion';resumen.before(ultimaCaja);
 const herramientas=el('div',undefined,'revision-herramientas'),tabs=el('div',undefined,'revision-vistas'),buscar=el('input');buscar.type='search';buscar.placeholder='Buscar inventario o sede…';buscar.setAttribute('aria-label','Buscar inventario en la revisión');buscar.oninput=()=>{busqueda=buscar.value.trim().toLocaleLowerCase('es');limite=15;pintarLista();};herramientas.append(tabs,buscar);lista.before(herramientas);herramientas.hidden=true;
 const pie=el('div',undefined,'revision-seleccion');pie.id='google-seleccion-resumen';aplicar.before(pie);
 const nombres={RECIENTES:'Recientes',LISTO:'Listos para incorporar',REVISAR:'Por revisar',SIN_CAMBIOS:'Sin cambios',ANTERIORES:'Histórico',PROGRAMADOS:'Programados'};
 function info(){return plan?analizarRevisionGoogle({...plan,grupos:plan.grupos.map(g=>detenidos.has(g.grupoId)?{...g,bloqueo:detenidos.get(g.grupoId)}:g)},{hoy:hoy(),aplicados:[...aplicados]}):null;}
 function notificar(){alSeleccionar([...seleccion]);pintarPie();}
 function pintarPie(){pie.replaceChildren();const gs=(plan?.grupos||[]).filter(g=>seleccion.has(g.grupoId)),capturas=gs.reduce((n,g)=>n+numero(g.capturasNuevas),0);pie.append(el('strong',gs.length?gs.length+' inventarios seleccionados · '+formatearCompacto(capturas)+' capturas por incorporar':'Selecciona los inventarios que revisaste para incorporarlos.'));if(gs.some(g=>g.conflictos))pie.append(el('small','La selección incluye diferencias pendientes. Revisa el detalle antes de continuar.'));if(gs.length){const limpiar=boton('Limpiar selección',()=>{seleccion.clear();pintarLista();notificar();});limpiar.disabled=bloqueado;pie.append(limpiar);}if(soloConsulta){pie.replaceChildren(el('strong','Vista de una lectura anterior. Para incorporar, prepara una nueva lectura.'));}const sinCambios=!plan||!info().nuevas;aplicar.hidden=sinCambios||soloConsulta||!gs.length;pie.parentElement.dataset.sinCambios=String(sinCambios||soloConsulta||!gs.length);pie.hidden=!plan||!gs.length;}
 function pintarUltima(){ultimaCaja.replaceChildren();if(ultima?.estado==='COMPLETO'){ultimaCaja.dataset.estado=numero(ultima.incidencias)?'revision':'confirmado';ultimaCaja.append(el('span',numero(ultima.incidencias)?'Incorporación con pendientes':'Incorporación confirmada','revision-chip '+(numero(ultima.incidencias)?'atencion':'bien')),el('strong',numero(ultima.inventariosNuevos)+' inventarios nuevos · '+formatearCompacto(numero(ultima.capturasAgregadas))+' capturas agregadas · '+numero(ultima.estadosActualizados)+' estados actualizados'),el('small','Aplicada el '+instante(ultima.fecha)));}else{ultimaCaja.dataset.estado='pendiente';ultimaCaja.append(el('strong',ultima?'Último intento de incorporación: '+ultima.estado:'La lectura y la incorporación son pasos distintos.'),el('small','Leer consulta Google. Aplicar registra en IMS únicamente la selección revisada.'));}}
 function pintarResumen(){const r=info();resumen.replaceChildren();if(!r)return;const estado=el('div',undefined,'revision-estado '+(r.completa?'bien':'atencion'));
  estado.append(el('strong',plan.alcance==='ARCHIVOS_PRIORITARIOS'?'Revisión de archivos prioritarios':r.completa?'Lectura completa':'Lectura parcial · hay fuentes sin confirmar'),el('p',plan.alcance==='ARCHIVOS_PRIORITARIOS'?'Esta revisión incluye una selección de archivos. Pulsa Revisar Google para consultar el panel completo.':r.completa?(r.revisar?r.revisar+' inventarios recientes requieren revisión.':r.listos?r.listos+' inventarios recientes listos para incorporar.':'Los inventarios recientes están actualizados.'):'Revisa las incidencias de lectura antes de confirmar la cobertura de la migración.'));
  if(r.completa&&!r.nuevas)estado.append(el('small','Los registros coincidentes ya están en IMS. Las diferencias conservadas se muestran en Por revisar e Histórico.'));
  const metricas=el('div',undefined,'revision-metricas');for(const [n,t]of [[(plan.archivosConfirmados??'—')+' / '+(plan.archivosIntentados??plan.archivosLeidos??'—'),'Archivos confirmados'],[r.listos,'Recientes listos'],[r.revisar,'Recientes por revisar'],[formatearCompacto(numero(plan.lineas)),'Líneas consultadas']]){const m=el('div');m.append(el('strong',String(n)),el('span',t));metricas.append(m);}
  if(soloConsulta)estado.append(el('small',motivoConsulta==='OTRA_CUENTA'?'Lectura preparada por otra cuenta. Puedes consultarla; para incorporar prepara tu propia revisión.':'Esta lectura se conserva para consulta. Vuelve a leer antes de incorporar nuevas capturas.'));resumen.append(estado,metricas,el('p','Lectura del '+instante(plan.creadoEn)+' · '+numero(plan.cerradosConservados)+' archivos cerrados conservados.','revision-meta'));
  if(r.anteriores)resumen.append(el('p',r.anteriores+' inventarios anteriores y '+r.conflictosAnteriores+' diferencias se consultan en Histórico.','revision-meta'));
  if(r.pendientes.length)resumen.append(el('p',r.pendientes.length+' archivos pendientes de iniciar conservados para revisión.','revision-meta'));
 }
 function tarjeta(g){const card=el('article',undefined,'revision-card');card.dataset.grupoGoogle=g.grupoId;card.dataset.situacion=g.situacion;const cab=el('div',undefined,'revision-card-cabecera'),label=el('div',undefined,'revision-elegir');label.append(el('strong',g.codigo));const textos={LISTO:['Listo para incorporar','bien'],REVISAR:['Diferencias por revisar','atencion'],BLOQUEADO:['Revisión necesaria','atencion'],SIN_CAMBIOS:['Sin cambios','neutro'],INCORPORADO:['Incorporado','bien']};const [t,c]=textos[g.situacion];cab.append(label,el('span',g.situacion==='INCORPORADO'&&g.conflictos?'Aplicado · revisar cifras':t,'revision-chip '+c));card.append(cab,el('p',g.sede+' · '+fecha(g.fechaInicio)+' · '+formatearCompacto(numero(g.filas))+' líneas · '+numero(g.capturasNuevas)+(g.situacion==='INCORPORADO'?' capturas incorporadas':' capturas nuevas'),'revision-meta'));
  if(g.bloqueo)card.append(el('p',MOTIVOS_REVISION[g.bloqueo]||'Revisa la identificación y el estado del inventario antes de incorporarlo.'));
  card.append(el('p','Google: '+g.estadoOrigen+' · IMS: '+(g.estadoActual||'Pendiente de incorporar'),'revision-meta'));
  if(g.ordenAsunto)card.append(el('p','Orden por correo: '+g.ordenAsunto));
  if(g.fechaFin)card.append(el('small','Fecha de entrega en Google: '+fecha(g.fechaFin)));
  if(g.fechaEntregaPendiente)card.append(el('small','Google confirma la entrega y todavía tiene pendiente registrar su fecha.'));
  if(g.entregaPendiente)card.append(el('p','Revisa la fecha de entrega en Google. Es anterior al inicio del inventario.'));
  if(g.conflictos&&g.cambioEstado)card.append(el('p','La entrega se registrará con diferencias pendientes de conciliación. La publicación de sus KPI quedará pendiente.'));
  if((g.muestraCapturas||[]).length||(g.detalleConflictos||[]).length){const d=el('details'),s=el('summary',g.conflictos?'Revisar diferencias · '+g.conflictos:'Ver capturas que se incorporarán');d.append(s);
   if(g.muestraCapturas?.length)d.append(tabla(['Fila','Producto','Ubicación','Etapa','En IMS','Desde Google'],g.muestraCapturas.flatMap(x=>Object.entries(x.incorporar).map(([campo,v])=>[x.fila,x.sku,x.posicion,etapa[campo]||campo,cantidad(x.antes?.[campo]),cantidad(v)]))));
   if(g.detalleConflictos?.length){d.append(tabla(['Fila','Producto','Ubicación','Qué revisar'],g.detalleConflictos.map(x=>[x.fila||'—',x.sku||'—',x.posicion||'—',(MOTIVOS_REVISION[x.motivo]||'Requiere revisar su correspondencia.')+(x.lineas?' '+x.lineas+' líneas.':'')])));for(const x of g.detalleConflictos.filter(x=>x.mysql&&x.google)){const comparacion=el('details');comparacion.append(el('summary','Comparar conteos · fila '+x.fila+' · '+x.sku),tabla(['Etapa','En IMS','En Google'],Object.entries(etapa).map(([k,t])=>[t,cantidad(x.mysql[k]),cantidad(x.google[k])])));d.append(comparacion);}}
   d.append(el('small','Muestra de hasta 20 líneas con cambios y 100 diferencias. Los indicadores contemplan todas las filas.'));card.append(d);}
  const acciones=el('div',undefined,'revision-card-acciones');
  if(g.aplicable&&!g.bloqueo&&!g.entregaPendiente&&!aplicados.has(g.grupoId)&&!detenidos.has(g.grupoId)&&!soloConsulta){
   const accion=g.cambioEstado&&g.estadoDestino==='ENTREGADO'?'Registrar entrega':g.accion==='CREAR'?'Incorporar inventario':'Actualizar datos';
   const guardar=boton(accion,()=>{seleccion=new Set([g.grupoId]);notificar();aplicar.click();},'principal');
   guardar.disabled=bloqueado;guardar.setAttribute('aria-label',accion+' '+g.codigo);acciones.append(guardar);
  }
  if(g.inventarioId)acciones.append(enlace('Abrir inventario en IMS','/ims?inventario='+g.inventarioId));if(g.archivo){const a=enlace('Consultar origen Google','https://docs.google.com/spreadsheets/d/'+g.archivo+'/edit');a.target='_blank';a.rel='noopener noreferrer';acciones.append(a);}card.append(acciones);return card;
 }
 function incidencia(x){const caja=el('article',undefined,'revision-incidencia');caja.append(el('strong','Fuente del panel · fila '+x.filaPanel),el('p',x.mensaje),el('small',x.codigo+(x.http?' · HTTP '+x.http:'')));if(x.archivo){const a=enlace('Consultar archivo de origen','https://docs.google.com/spreadsheets/d/'+x.archivo+'/edit');a.target='_blank';a.rel='noopener noreferrer';caja.append(a);}if(x.codigo==='SEDE_NO_DEFINIDA'){const select=el('select');select.setAttribute('aria-label','Sede del archivo de la fila '+x.filaPanel);select.append(new Option('Selecciona la sede',''),...sedes().map(s=>new Option(s,s)));const b=boton('Definir sede en IMS',async()=>{b.disabled=true;try{await alDefinirSede(x,select.value);}catch(e){caja.append(el('p',e.message));b.disabled=false;}});caja.append(select,b);}return caja;}
 function pintarLista(){const r=info();lista.replaceChildren();tabs.replaceChildren();if(!r)return;
  for(const [id,nombre]of Object.entries(nombres)){if(id==='PROGRAMADOS'&&!r.futuros)continue;const cantidad=id==='RECIENTES'?r.recientes:id==='LISTO'?r.listos:id==='REVISAR'?r.revisar:id==='ANTERIORES'?r.anteriores:id==='PROGRAMADOS'?r.futuros:r.grupos.filter(g=>g.reciente&&['SIN_CAMBIOS','INCORPORADO'].includes(g.situacion)).length;const b=boton(nombre+' · '+cantidad,()=>{filtro=id;limite=15;pintarLista();tabs.querySelector('[data-revision-filtro="'+id+'"]')?.focus({preventScroll:true});});b.disabled=bloqueado;b.dataset.revisionFiltro=id;b.setAttribute('aria-pressed',String(filtro===id));tabs.append(b);}
  if(r.lectura.length||r.pendientes.length){const problemas=el('details');problemas.className='revision-problemas';problemas.open=r.lectura.length>0;problemas.append(el('summary',r.lectura.length+' incidencias de lectura · '+r.pendientes.length+' archivos pendientes de iniciar'));for(const x of [...r.lectura,...r.pendientes])problemas.append(incidencia(x));lista.append(problemas);}
  const coincidencias=r.grupos.filter(g=>(filtro==='ANTERIORES'?g.anterior:filtro==='PROGRAMADOS'?g.futuro:g.reciente)&&(filtro==='LISTO'?g.situacion==='LISTO':filtro==='REVISAR'?['REVISAR','BLOQUEADO'].includes(g.situacion):filtro==='SIN_CAMBIOS'?['SIN_CAMBIOS','INCORPORADO'].includes(g.situacion):true)&&(!busqueda||(g.codigo+' '+g.sede).toLocaleLowerCase('es').includes(busqueda))).sort((a,b)=>({LISTO:0,REVISAR:1,BLOQUEADO:1,SIN_CAMBIOS:2,INCORPORADO:3}[a.situacion]-{LISTO:0,REVISAR:1,BLOQUEADO:1,SIN_CAMBIOS:2,INCORPORADO:3}[b.situacion])||b.fechaInicio.localeCompare(a.fechaInicio)||a.codigo.localeCompare(b.codigo));
  if(!coincidencias.length)lista.append(el('p',busqueda?'No hay inventarios que coincidan con la búsqueda.':filtro==='LISTO'?'No hay capturas nuevas aplicables en los inventarios recientes.':filtro==='REVISAR'?'No hay inventarios recientes pendientes de revisión.':'No hay inventarios en esta vista.','revision-vacio'));
  for(const g of coincidencias.slice(0,limite))lista.append(tarjeta(g));if(coincidencias.length>limite)lista.append(boton('Mostrar 15 inventarios más',()=>{limite+=15;pintarLista();}));
 }
 pintarUltima();pintarPie();
 return {
  invalidar(){soloConsulta=true;seleccion.clear();pintarLista();pintarResumen();notificar();},
  limpiar(){document.getElementById('google-delta-panel').dataset.revisionCargada='false';bloqueado=false;soloConsulta=false;motivoConsulta=null;plan=null;seleccion.clear();aplicados.clear();detenidos.clear();herramientas.hidden=true;resumen.replaceChildren();lista.replaceChildren();pintarPie();},
  cargar(r,opciones={}){document.getElementById('google-delta-panel').dataset.revisionCargada='true';plan=r;soloConsulta=!!opciones.soloConsulta;motivoConsulta=opciones.motivo||null;seleccion.clear();aplicados=new Set(opciones.aplicados||[]);detenidos.clear();busqueda='';buscar.value='';limite=15;filtro='RECIENTES';herramientas.hidden=false;pintarResumen();pintarLista();notificar();},
  seleccionarRecientes(){if(!plan||soloConsulta)return;busqueda='';buscar.value='';limite=15;seleccion=new Set(info().grupos.filter(g=>g.reciente&&g.situacion==='LISTO'&&!detenidos.has(g.grupoId)).map(g=>g.grupoId));filtro='LISTO';pintarLista();notificar();},
  estadoIncorporacion(a){ultima=a;pintarUltima();},
  confirmar(r){for(const g of r.gruposAplicados||[]){aplicados.add(g.grupoId);const original=plan?.grupos.find(x=>x.grupoId===g.grupoId);if(original)Object.assign(original,{inventarioId:g.inventarioId,estadoActual:g.estadoDestino||original.estadoActual});}for(const x of r.incidencias||[])if(x.grupoId)detenidos.set(x.grupoId,x.motivo||'MYSQL_CAMBIO_DESDE_REVISION');seleccion.clear();pintarResumen();pintarLista();notificar();},
  bloquear(v){bloqueado=v;pintarPie();buscar.disabled=v;for(const b of tabs.querySelectorAll('button'))b.disabled=v;pintarLista();},
  hayRecientes(){return !soloConsulta&&!!plan&&info().grupos.some(g=>g.reciente&&g.situacion==='LISTO'&&!detenidos.has(g.grupoId));}
 };
}
