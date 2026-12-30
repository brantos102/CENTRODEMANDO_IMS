import {abrirAvance} from './avance-detalle.mjs';
import {pintarCarga} from './carga-operarios.mjs';
import {instalarReportesClientes} from './reportes-clientes.mjs';
import {icono} from './iconos.mjs';
import {instalarAdministracionUI} from './administracion-ui.mjs';
import {crearRevisionGoogleUI} from './revision-google.mjs';
import {$,estado,nodo,aviso,api,fallo,boton,enlace,opciones,mutar,decidirEvento,sesion,instalarLogin,tabla} from './comun-centro.mjs';
import {filtrarMonitor} from './monitor-filtros.mjs';
import {formatearCantidad,formatearCompacto} from './cantidades.mjs';
const seleccionZIP=new Set();$('actividad-panel').after($('monitor-hoy'));
const abrirAdministracion=instalarAdministracionUI({api,mutar});$('administracion-ui').onclick=()=>abrirAdministracion().catch(fallo);
let ctx,datos,ancla,modo='semana',vista='dashboard',editar=null,panelLimite=30,seqDashboard=0;
const hoy=()=>ctx?.hoy||new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil'}).format(new Date());
const sumar=(f,n)=>new Date(Date.parse(f+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const lunes=f=>sumar(f,-((new Date(f+'T12:00Z').getUTCDay()+6)%7));
const fmt=f=>f?new Date(f+'T12:00Z').toLocaleDateString('es-EC',{timeZone:'UTC',day:'numeric',month:'short'}):'—';
function fechaOrden(f,etiqueta=fmt(f)){const span=nodo('span',etiqueta);span.dataset.orden=f||'';return span;}
function filtrados(){return datos.eventos.filter(e=>!$('sede').value||e.sede===$('sede').value);}
function mostrarVista(v){
 const permiso={usuarios:'usuarios',analitica:'analitica',reportes:'exportar'}[v];if(permiso&&ctx&&!ctx.perfil.permisos[permiso])v='dashboard';
 vista=v;for(const el of document.querySelectorAll('[id^=vista-]'))el.hidden=el.id!=='vista-'+v;for(const b of document.querySelectorAll('[data-vista]'))b.classList.toggle('activo',b.dataset.vista===v);
 if(v==='reportes')void cargarReporteCliente();if(v==='usuarios')void usuarios().catch(fallo);if(v==='analitica')void analitica().catch(fallo);window.location.hash=v;document.dispatchEvent(new CustomEvent('ims:vista',{detail:{titulo:({dashboard:'Centro de Mando',perfil:'Mi perfil',usuarios:'Usuarios y permisos',analitica:'Analítica del equipo',reportes:'Reportes por cliente'})[v]}}));
}
function tarjetas(){
 const ks=datos.indicadores,lista=[['Vencidos',ks.vencidos,'cronograma','rojo'],['Hoy',ks.hoy,'programados','amarillo'],['Próx. 7 días',ks.proximos,'en agenda','azul'],['Entregados año',ks.entregados,'en panel','verde'],['Clientes activos',ks.clientesActivos,'mes en curso','azul'],['Unidades',formatearCompacto(ks.unidades),'año',''],['Referencias',formatearCompacto(ks.referencias),'año',''],['Posiciones',formatearCompacto(ks.posiciones),'año',''],['Avance mes',Math.round(ks.avanceMes)+'%','entregados / total','verde'],['Cumplimiento año',Math.round(ks.cumplimientoAnio)+'%','programado / ejecutado','azul']];
 $('kpis').replaceChildren(...lista.map(([t,v,s,cl],idx)=>{const e=nodo(idx<3?'button':'div',undefined,'tarjeta');if(idx<3){e.type='button';e.classList.add('kpi-interactivo');e.onclick=()=>detalleIndicador(['vencidos','hoy','proximos'][idx],t);e.setAttribute('aria-label',t+': '+v+'. Ver tareas');}e.title=t==='Unidades'?formatearCantidad(ks.unidades)+' unidades':t==='Referencias'?String(ks.referencias):t==='Posiciones'?String(ks.posiciones):String(v);e.append(nodo('small',t),nodo('div',v,'cifra '+cl),nodo('small',s));return e;}));
 $('publicados').textContent=datos.publicados+' inventarios con resultado publicado.';
}
function detalleIndicador(tipo,titulo){const ids=new Set(datos.detalleIndicadores?.[tipo]||[]),es=datos.eventos.filter(e=>ids.has(e.id)),d=nodo('div');d.append(nodo('p',es.length+' tareas · corte '+hoy()+' · '+($('sede').value||'Todas las sedes')));const listado=nodo('div');d.append(listado);tabla(listado,['Fecha','Cliente / tarea','Responsable','Estado','Detalle'],es.map(e=>[fechaOrden(e.fecha_inicio),e.cliente+' · '+e.titulo,e.responsable_nombre||'Sin asignar',e.estado,boton('Ver tarea',()=>detalleEvento(e))]));if(!es.length)d.append(nodo('p','No hay tareas en este grupo.'));detalle(titulo,d);}
const mesesAgenda=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
function mesEvento(e){return e.planificacionGoogle?.mes||mesesAgenda[Number(e.fecha_inicio?.slice(5,7))-1]||'Sin mes';}
function prioridadEvento(e){return nodo('span',e.prioridad||'Sin prioridad','agenda-prioridad prioridad-'+String(e.prioridad||'').toLowerCase());}
function resumenAgenda(e,mostrarEstado=false){const d=nodo('div',undefined,'agenda-meta');d.append(nodo('span',mesEvento(e)+' · '+(e.frecuencia||'Sin frecuencia')),prioridadEvento(e));if(mostrarEstado)d.append(nodo('span',e.estado,'estado-pill'));d.title=mesEvento(e)+' · '+(e.categoria||'Sin categoría');return d;}
function tipoActividad(e){
 const texto=[e.categoria,e.titulo].join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase(),frecuencia=String(e.frecuencia||'').toUpperCase();
 const general=/\bWTW\b|WALL[ -]*TO[ -]*WALL|INVENTARIO GENERAL/.test(texto),emergente=frecuencia==='EMERGENTE'||/NO PROGRAMADO|EMERGENTE/.test(texto);
 const tipo=e.categoria?.trim().toUpperCase()==='SLOTTING'?'slotting':general?'wtw':emergente?'emergente':/SLOTTING/.test(texto)?'slotting':/CICLIC|INVENTARIO PROGRAMADO/.test(texto)?'ciclico':'tarea';
 return {tipo,nombre:{wtw:'WTW',emergente:'Emergente',slotting:'Slotting',ciclico:'Cíclico',tarea:'Tarea'}[tipo],emergente};
}
function identidadAgenda(e,abrir=detalleEvento){
 const t=tipoActividad(e),label=nodo('div',undefined,'agenda-identidad agenda-tipo-'+t.tipo),linea=nodo('div',undefined,'agenda-cliente'),badge=nodo('span',t.nombre,'agenda-tipo tipo-'+t.tipo);
 badge.title=t.tipo==='wtw'?'Inventario general WTW':t.nombre;
 linea.append(boton(e.cliente,()=>abrir(e)),badge);if(t.tipo==='wtw'&&t.emergente){const alerta=nodo('span','!','agenda-tipo tipo-emergente');alerta.title='Emergente';alerta.setAttribute('aria-label','Emergente');linea.append(alerta);}
 label.append(icono('calendario'),linea,nodo('small',e.titulo));label.title=[e.titulo,t.nombre,e.estado,e.prioridad,e.responsable_nombre,fmt(e.fecha_inicio)+' – '+fmt(fin(e))].filter(Boolean).join(' · ');return label;
}
function centrarHoy(){
 const out=$('calendario'),celda=out.querySelector('[aria-current="date"]');if(!celda)return;
 const r=celda.getBoundingClientRect(),b=out.getBoundingClientRect(),fijo=out.querySelector('.matriz-fila>strong,.semana-cabecera>div:first-child')?.getBoundingClientRect().width||0;
 out.scrollTo({left:Math.max(0,out.scrollLeft+r.left-b.left-fijo-(out.clientWidth-fijo-r.width)/2),top:modo==='mes'?Math.max(0,out.scrollTop+r.top-b.top-30):0,behavior:'instant'});
}
function datosEvento(e){const dl=nodo('dl',undefined,'evento-ficha');for(const [k,v]of [['Mes planificado',mesEvento(e)+(e.planificacionGoogle?.mes?' · Sheets':' · según inicio')],['Categoría',e.categoria||'Sin categoría'],['Frecuencia',e.frecuencia||'Sin frecuencia'],['Prioridad',e.prioridad||'Sin prioridad'],['Fecha de inicio',e.fecha_inicio||'Sin fecha'],['Fecha de fin',e.fecha_fin||fin(e)+' · estimada por duración'],...(e.limiteEvento?[['Plazo para alertas',e.limiteEvento.replace('T',' ')+' EC']]:[]),['Responsable',e.responsable_nombre||'Sin asignar'],['Sede',e.sede]])dl.append(nodo('dt',k),nodo('dd',v));return dl;}
function eventosAgenda(){const q=$('agenda-buscar').value.trim().toLocaleLowerCase('es'),estado=$('agenda-estado').value;return filtrados().filter(e=>(estado?e.estado===estado:!['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado))&&(!$('agenda-mes').value||mesEvento(e).toUpperCase()===$('agenda-mes').value)&&(!$('agenda-frecuencia').value||String(e.frecuencia).toUpperCase()===$('agenda-frecuencia').value)&&(!$('agenda-prioridad').value||e.prioridad===$('agenda-prioridad').value)&&(!q||[e.cliente,e.titulo,e.responsable_nombre,e.categoria,e.frecuencia,e.prioridad,e.observacion,mesEvento(e)].join(' ').toLocaleLowerCase('es').includes(q)));}
function calendario(){const scrollAgenda={left:$('calendario').scrollLeft,top:$('calendario').scrollTop};for(const id of ['gantt','semana','mes','anio']){$(id).classList.toggle('principal',modo===id);$(id).setAttribute('aria-pressed',String(modo===id));}
 if(['anio','gantt'].includes(modo)){matrizAnual();$('calendario').scrollTo(scrollAgenda);return;}
 const desde=modo==='semana'?lunes(ancla):ancla.slice(0,7)+'-01',hasta=modo==='semana'?sumar(desde,6):sumar((new Date(Date.parse(desde+'T12:00Z')).getUTCMonth()===11?String(Number(desde.slice(0,4))+1)+'-01-01':desde.slice(0,5)+String(Number(desde.slice(5,7))+1).padStart(2,'0')+'-01'),-1);
 $('periodo').textContent=fmt(desde)+' – '+fmt(hasta)+' '+desde.slice(0,4);const es=eventosAgenda().filter(e=>e.fecha_inicio<=hasta&&(e.fecha_final_calendario||fin(e))>=desde);const out=$('calendario');out.replaceChildren();
 if(modo==='semana'){
  const cab=nodo('div',undefined,'semana semana-cabecera');cab.append(nodo('div','Cliente / tarea'));for(let i=0;i<7;i++){const fecha=sumar(desde,i),c=nodo('div',fmt(fecha),'dia');if(fecha===hoy()){c.classList.add('dia-actual');c.setAttribute('aria-current','date');c.title='Hoy · '+fecha;}cab.append(c);}out.append(cab);
  for(const e of es){const r=nodo('div',undefined,'semana');r.append(identidadAgenda(e));for(let i=0;i<7;i++){const f=sumar(desde,i),cl=[e.fecha_inicio<=f&&fin(e)>=f?(e.estado==='Entregado'?'entregado':e.estado==='Pausado'?'pausado':e.estado==='En curso'?'en-curso':fin(e)<hoy()?'vencido':'rango'):'',f===hoy()?'hoy':''].join(' ');const cel=nodo('div','',cl);if(e.fecha_inicio<=f&&fin(e)>=f){const b=boton('●',()=>detalleEvento(e),'agenda-celda');b.setAttribute('aria-label',e.cliente+' · '+e.titulo+' · '+f);b.title=e.estado+' · '+f;cel.append(b);}r.append(cel);}out.append(r);}
 }else{
  const grid=nodo('div',undefined,'mes'),inicio=lunes(desde);for(let i=0;i<42;i++){const f=sumar(inicio,i),cel=nodo('div');cel.append(nodo('strong',fmt(f)));if(f===hoy()){cel.classList.add('dia-actual');cel.setAttribute('aria-current','date');}for(const e of es.filter(e=>e.fecha_inicio<=f&&fin(e)>=f))cel.append(boton(e.cliente,()=>detalleEvento(e),'evento-mini'));grid.append(cel);}out.append(grid);
 }
 if(!es.length)out.append(nodo('p','No hay eventos en este periodo.'));out.scrollTo(scrollAgenda);
}
function fin(e){const f=sumar(e.fecha_inicio,Math.max(1,Number(e.duracion)||1)-1);return e.fecha_fin&&e.fecha_fin>=e.fecha_inicio?e.fecha_fin:f;}
function cronograma(){
 const filtro=$('filtro').value,rango=$('rango').value,q=$('buscar').value.toLocaleLowerCase('es'),desde=lunes(ancla),mes=ancla.slice(0,7);
 const lista=filtrados().filter(e=>(!q||(e.cliente+' '+e.titulo+' '+e.responsable_nombre).toLocaleLowerCase('es').includes(q))&&(rango==='todos'||rango==='mes'&&e.fecha_inicio.slice(0,7)===mes||rango==='semana'&&e.fecha_inicio<=sumar(desde,6)&&fin(e)>=desde)&&(filtro==='todos'||filtro==='entregados'&&e.estado==='Entregado'||filtro==='pendientes'&&!['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado)||filtro==='urgentes'&&!['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado)&&(e.fecha_inicio<hoy()||['Alta','Urgente'].includes(e.prioridad))||filtro==='proximos'&&(datos.detalleIndicadores?.proximos||[]).includes(e.id)||filtro==='sin-archivo'&&!e.archivo_drive&&!e.inventarios.length||filtro==='mios'&&(e.responsable_id===estado.sesion.usuario.actorId||e.equipo.some(q=>q.actor_id===estado.sesion.usuario.actorId&&q.estado==='ACTIVO'))));
 tabla($('cronograma'),['Inicio','Fin','Cliente / tarea','Planificación','Responsable','Estado','Acciones'],lista.map(e=>{const desc=nodo('div');desc.className='tarea-identidad';desc.append(icono('conteo'),nodo('strong',e.cliente),nodo('div',e.titulo),nodo('small',e.sede+' · '+e.categoria));const a=nodo('div',undefined,'acciones');a.append(boton('Ver',()=>detalleEvento(e)));const propio=ctx.perfil.permisos.crear;if(!['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado)&&propio){a.append(boton(e.estado==='En curso'?'Pausar':'Iniciar',()=>accion(e,e.estado==='En curso'?'pausar':'iniciar')),boton('Finalizar tarea',()=>finalizar(e)));}desc.append(nodo('small',e.observacion||'Sin observaciones','agenda-observacion'));const plan=nodo('div');plan.append(resumenAgenda(e));return [fechaOrden(e.fecha_inicio),fechaOrden(fin(e)),desc,plan,e.responsable_nombre||'Sin responsable',nodo('span',e.estado,'estado-pill'),a];}));
}
function archivos(){
 const buscar=$('buscar-panel').value.trim().toLocaleLowerCase('es');
 const usuarios=new Map(ctx.personas.map(u=>[u.actor_id,u]));
 const responsables=new Map();
 for(const evento of datos.eventos){
  const persona=usuarios.get(evento.responsable_id);
  if(!persona)continue;
  for(const i of evento.inventarios){
   if(!responsables.has(i.inventario_id))responsables.set(i.inventario_id,new Map());
   responsables.get(i.inventario_id).set(persona.actor_id,persona);
  }
 }
 const responsablesDisponibles=[...new Set(datos.panel.flatMap(p=>[p.responsable,...datos.eventos.filter(e=>e.inventarios.some(v=>(p.inventarios||[]).some(i=>i.id===v.inventario_id))).map(e=>e.responsable_nombre)]).filter(Boolean))].sort();const elegido=$('panel-responsable').value;opciones($('panel-responsable'),responsablesDisponibles,'Todos los responsables');$('panel-responsable').value=elegido;
 const panel=datos.panel.filter(p=>{
  if($('panel-estado').value&&String(p.estado).toLowerCase()!==$('panel-estado').value.toLowerCase())return false;
  if($('panel-responsable').value&&p.responsable!==$('panel-responsable').value&&!datos.eventos.some(e=>e.responsable_nombre===$('panel-responsable').value&&e.inventarios.some(v=>(p.inventarios||[]).some(i=>i.id===v.inventario_id))))return false;
  const terminos=[p.cliente,p.sede,p.responsable,p.archivo_drive,p.ordenOriginal];
  for(const i of p.inventarios||[])terminos.push(i.codigo,i.orden?.asunto,i.orden?.remitente);
  return (!$('sede').value||p.sede===$('sede').value)&&terminos.join(' ').toLocaleLowerCase('es').includes(buscar);
 }).sort((a,b)=>String(b.fecha_inicio||'').localeCompare(String(a.fecha_inicio||'')));
 const columnas=['Cliente','Sede','Archivo','Inicio / entrega','Estado','Responsable','Orden por correo','Unidades','Referencias','Posiciones'];
 const indicadores=['efectividadUnidades','efectividadRef','efectividadPos'];
 if(ctx.perfil.permisos.exportar)columnas.push('Efectividad unidades','Efectividad referencias','Efectividad posiciones');
 columnas.push('Observaciones / seguimiento');
 tabla($('panel-archivos'),columnas,(ctx.perfil.rol==='ADMIN'?panel:panel.slice(0,panelLimite)).map(p=>{
  const archivos=nodo('div'),orden=nodo('div'),equipo=new Map(),invs=p.inventarios||[];
  if(p.ordenOriginal)orden.append(nodo('div',p.ordenOriginal));
  for(const i of invs){
   const l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.checked=seleccionZIP.has(i.id);
   cb.onchange=()=>cb.checked?seleccionZIP.add(i.id):seleccionZIP.delete(i.id);
   l.append(cb,enlace(i.codigo,(i.nativo?'/ims':'/inventarios')+'?inventario='+i.id));archivos.append(l);
   if(ctx.perfil.permisos.recordatorios)archivos.append(boton('Correo de inicio / entrega',()=>correoInventario(i)),enlace('XLSX','/api/centro/inventarios/'+i.id+'/excel'),document.createTextNode(' · '),enlace('PDF','/api/centro/inventarios/'+i.id+'/pdf'));
   for(const [id,u] of responsables.get(i.id)||[])equipo.set(id,u);
   if(i.orden){
    const {asunto,remitente,enlace:url}=i.orden;
    const item=nodo('div');item.append(url?enlace(asunto,url):nodo('span',asunto));
    if(remitente)item.append(nodo('small','De: '+remitente));
    item.append(nodo('small','Recibida por: '+i.orden.titular+' · '+i.orden.cuenta));orden.append(item);
   }
  }
  if(p.archivo_drive)archivos.append(enlace('Referencia original','https://docs.google.com/spreadsheets/d/'+encodeURIComponent(p.archivo_drive)));
  const estadoCelda=nodo('div',p.estado);for(const i of invs.filter(i=>i.nativo&&['EN_PROCESO','EN_VALIDACION','ENTREGADO'].includes(i.estado)))if(ctx.perfil.permisos.crear)estadoCelda.append(boton('Estado ▾ '+i.codigo,()=>gestionarEstadoInventario(i)));const lider=nodo('div');
  for(const u of equipo.values())lider.append(nodo('div',u.nombre),nodo('small',u.correo));
  for(const e of datos.eventos.filter(e=>ctx.perfil.permisos.crear&&['ADMIN','COORDINADOR','LIDER'].includes(ctx.perfil.rol)&&e.inventarios.some(v=>invs.some(i=>i.id===v.inventario_id))))lider.append(boton('Asignar responsable ▾',()=>asignarResponsable(e)));const fila=[p.cliente,p.sede,archivos,fechaOrden(p.fecha_inicio,fmt(p.fecha_inicio)+' / '+fmt(p.fecha_fin)),estadoCelda,lider.childElementCount?lider:p.responsable||'—',orden.childElementCount?orden:'—',p.unidades==null?'—':formatearCantidad(p.unidades),formatearCantidad(p.referencias),formatearCantidad(p.posiciones)];
  if(ctx.perfil.permisos.exportar)for(const [j,k] of indicadores.entries()){
   const publicados=invs.filter(i=>i.kpis?.[k]!=null);
   fila.push((publicados.map(i=>(invs.length>1?i.codigo+' · ':'')+formatearCantidad(String(i.kpis[k]))+' %').join(' / ')||porcentajePanel(p.efectividadPanel?.[j])));
  }
  const notas=nodo('div');for(const i of invs){if(i.observacion)notas.append(nodo('p',i.observacion.observacion+' · Seguimiento: '+i.observacion.responsable));if(ctx.perfil.permisos.crear)notas.append(boton('Observación · '+i.codigo,()=>observarInventario(i)));}fila.push(notas.childNodes.length?notas:'Sin observación');return fila;
 }));
 for(const [n,tr]of [...$('panel-archivos').querySelectorAll('tbody tr')].entries()){const p=panel[n],v=indicadores.map((k,j)=>p.inventarios?.find(i=>i.kpis?.[k]!=null)?.kpis[k]??p.efectividadPanel?.[j]);const ns=v.map(x=>x==null||x===''?null:Number(String(x).replace('%','').trim().replace(',','.')));tr.dataset.efectividad=ns.some(x=>x!==null&&Number.isFinite(x)&&x!==100)?'revision':ns.every(x=>x===100)?'completo':'sin-dato';}
 $('panel-archivos').querySelector('table').dataset.sinBusqueda='true';
 $('ver-mas-panel').hidden=ctx.perfil.rol==='ADMIN'||panel.length<=panelLimite;
}
function tendencia(){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 720 170');svg.setAttribute('role','img');svg.setAttribute('aria-label','Inventarios entregados por mes');const max=Math.max(1,...datos.indicadores.tendencia.map(x=>x.entregados));for(const [i,r] of datos.indicadores.tendencia.entries()){const b=document.createElementNS(ns,'rect');b.setAttribute('x',String(i*59+12));b.setAttribute('y',String(140-r.entregados*110/max));b.setAttribute('width','35');b.setAttribute('height',String(r.entregados*110/max));const t=document.createElementNS(ns,'text');t.setAttribute('x',String(i*59+15));t.setAttribute('y','158');t.textContent=String(r.mes).padStart(2,'0');const v=document.createElementNS(ns,'text');v.setAttribute('x',String(i*59+15));v.setAttribute('y',String(133-r.entregados*110/max));v.textContent=r.entregados;svg.append(b,t,v);}$('tendencia').replaceChildren(svg);}

function actividades(){const es=filtrados().filter(e=>!e.cerradoSinConsolidar&&e.estado==='En curso').sort((a,b)=>b.fecha_inicio.localeCompare(a.fecha_inicio));tabla($('actividades-actuales'),['Cliente / tarea','Responsable / apoyos','Inventarios','Estado'],es.map(e=>[(()=>{const d=nodo('div',undefined,'tarea-identidad');d.append(icono(e.estado==='Entregado'?'check':'conteo'),boton(e.cliente,()=>detalleEvento(e)),nodo('small',e.titulo));return d;})(),e.equipo.filter(q=>['ACTIVO','FINALIZADO'].includes(q.estado)).map(q=>q.nombre).join(' · ')||e.responsable_nombre||'Sin asignar',(()=>{const d=nodo('div');for(const i of e.inventarios)d.append(enlace(i.codigo_operativo+' · '+i.estado,'/ims?inventario='+i.inventario_id),nodo('br'));return d;})(),e.estado]));pintarCarga({eventos:filtrados(),contenedor:$('carga-operarios'),detalle,verEvento:detalleEvento,fmt,nodo,boton,enlace,tabla});}

async function actualizar(){const seq=++seqDashboard,sedeActual=$('sede').value,r=await api('/api/centro/dashboard'+(sedeActual?'?sede='+encodeURIComponent(sedeActual):''));if(seq!==seqDashboard||$('sede').value!==sedeActual)return;datos=r;if(ctx)ctx.hoy=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Guayaquil'}).format(new Date(r.actualizadoEn));$('consulta').textContent='Última consulta: '+new Date(datos.actualizadoEn).toLocaleString('es-EC',{timeZone:'America/Guayaquil'})+' · Ecuador · vista automática cada 15 s';$('origen').textContent=datos.ultimaLecturaPanel?'Panel Google consultado el '+new Date(datos.ultimaLecturaPanel).toLocaleString('es-EC',{timeZone:'America/Guayaquil'})+' · lectura programada: cada 5 min cuando está habilitada · inventarios IMS cada 15 s':'Panel del respaldo importado · actualiza las métricas para consultar Google.';tarjetas();calendario();cronograma();archivos();tendencia();actividades();monitor();}
function sincronizarFinPlan(){
 const inicio=$('evento-inicio').value,fin=$('evento-fin-plan'),dias=$('evento-duracion'),limite=$('evento-inicio-limite');
 fin.min=inicio;limite.min=inicio?inicio+'T00:00':'';
 const n=(Date.parse(fin.value)-Date.parse(inicio))/86400000+1;
 fin.setCustomValidity(n>3660?'La duración máxima es de 3660 días.':'');
 dias.readOnly=!!fin.value;
 if(n>=1&&n<=3660)dias.value=n;else if(!fin.value)dias.value=editar&&!editar.fecha_fin?editar.duracion||1:1;
}
$('evento-fin-plan').oninput=$('evento-inicio').oninput=sincronizarFinPlan;
function nuevoEvento(e){
 const cerrado=e&&(['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado)||e.cerradoSinConsolidar);
 const definido=e&&Object.hasOwn(e,'limiteEvento');
 $('evento-inicio-campo').hidden=!!(definido||cerrado);
 $('evento-inicio-limite').value='';
 $('evento-plazo-actual').hidden=!definido;
 $('evento-plazo-actual').textContent=e?.limiteEvento?'Alerta programada para '+e.limiteEvento.replace('T',' ')+' EC. Para cambiarla, abre Avisos → Plazos abiertos.':'El plazo para alertas fue cancelado.';
 $('evento-fin-plan').disabled=!!cerrado;
 $('evento-fin-plan').value=e?.fecha_fin||'';
 editar=e||null;for(const[k,v]of [['categoria',e?.categoria],['frecuencia',e?.frecuencia]]){const select=$('evento-'+k);select.querySelectorAll('[data-legado]').forEach(o=>o.remove());if(v&&![...select.options].some(o=>o.value===v)){const o=new Option(v,v);o.dataset.legado='true';select.add(o);}}$('evento-titulo-form').textContent=e?'Editar evento':'Nuevo evento';$('evento-sede').value=e?.sede||$('sede').value||ctx.perfil.sedes[0];$('evento-cliente').value=e?.cliente||'';$('evento-titulo').value=e?.titulo||'';$('evento-categoria').value=e?.categoria||'Inventario Cíclico';$('evento-frecuencia').value=e?.frecuencia||'MENSUAL';$('evento-inicio').value=e?.fecha_inicio||hoy();$('evento-duracion').value=e?.duracion||1;sincronizarFinPlan();$('evento-responsable').value=e?(e.responsable_id||''):estado.sesion.usuario.actorId;$('evento-prioridad').value=e?.prioridad||'Media';$('evento-observacion').value=e?.observacion||'';for(const op of $('evento-apoyos').options)op.selected=!!e?.equipo.some(x=>x.actor_id===op.value&&x.papel==='APOYO'&&x.estado==='ACTIVO');$('dialog-evento').showModal();}
async function accion(e,accion,extras={}){await mutar('/api/centro/accion',{eventoId:e.id,version:e.version,accion,...extras});aviso('Evento actualizado.');await actualizar();}
function detalle(titulo,contenido){$('dialog-detalle').classList.toggle('detalle-carga',contenido.classList.contains('carga-detalle'));$('detalle-titulo').textContent=titulo;$('detalle-contenido').replaceChildren(contenido);if(!$('dialog-detalle').open)$('dialog-detalle').showModal();}
function puedeGestionarEvento(e){return ctx.perfil.permisos.crear;}
const agendaAncla=document.createComment('agenda en el panel');$('agenda-panel').before(agendaAncla);function ampliarAgenda(){$('agenda-ampliada').append($('agenda-panel'));if(!$('dialog-agenda').open)$('dialog-agenda').showModal();}
$('agenda-ampliar').onclick=ampliarAgenda;$('agenda-cerrar').onclick=()=>$('dialog-agenda').close();$('dialog-agenda').addEventListener('close',()=>agendaAncla.after($('agenda-panel')));for(const id of ['agenda-buscar','agenda-estado','agenda-mes','agenda-frecuencia','agenda-prioridad'])$(id).addEventListener(id==='agenda-buscar'?'input':'change',()=>{const n=['agenda-mes','agenda-frecuencia','agenda-prioridad'].filter(k=>$(k).value).length;$('agenda-filtros-resumen').textContent='Más filtros'+(n?' · '+n+' activos':'');calendario();});
function detalleEvento(e,volver){const d=nodo('div',undefined,'tarea-detalle');if(volver)d.append(boton('← Volver a tareas asignadas',volver,'carga-volver'));const encabezado=nodo('div',undefined,'tarea-detalle-cabecera');encabezado.append(icono(e.estado==='Entregado'?'check':'calendario'),nodo('strong',e.cliente),nodo('span',e.estado,'estado-pill'));d.append(encabezado);d.append(nodo('p',e.titulo,'evento-titulo-completo'),datosEvento(e),nodo('h3','Observaciones / motivo de la actividad'),nodo('p',e.observacion||'Sin observaciones registradas. La prioridad indica el orden de atención; no consta una justificación adicional.','evento-observacion'),nodo('h3','¿Por qué aparece este estado?'),nodo('p',e.explicacionEstado||'Estado registrado en IMS.'));
if(e.planificacionGoogle){const g=e.planificacionGoogle;if(g.responsable_nombre&&g.responsable_nombre!==e.responsable_nombre)d.append(nodo('p','Responsable planificado en Sheets: '+g.responsable_nombre+'. La asignación del equipo en IMS se conserva.'));d.append(nodo('small','Cronograma de Sheets · fila '+g.origen_fila+(datos.ultimaLecturaAgenda?' · lectura '+new Date(datos.ultimaLecturaAgenda).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'')));if(Number(e.version)>0||e.origen==='NATIVO'){const comp=nodo('details');comp.append(nodo('summary','Ver planificación de Google y comparar con IMS'));const contenido=nodo('div');comp.append(contenido);tabla(contenido,['Dato','Google Sheets','IMS'],[['Categoría','categoria'],['Frecuencia','frecuencia'],['Prioridad','prioridad'],['Inicio','fecha_inicio'],['Fin','fecha_fin'],['Observaciones','observacion'],['Estado','estado']].map(([label,key])=>[label,g[key]||'Sin registrar',e[key]||'Sin registrar']));d.append(comp);}}
d.append(nodo('h3','Equipo asignado'));for(const q of e.equipo)d.append(nodo('p',q.nombre+' · '+q.papel+' · '+q.estado));d.append(nodo('h3','Inventarios vinculados'));if(!e.inventarios.length)d.append(nodo('p','Esta tarea todavía no tiene un inventario vinculado.'));for(const i of e.inventarios){const p=nodo('p',undefined,'tarea-documento');p.append(enlace(i.codigo_operativo+' · '+i.estado,'/ims?inventario='+i.inventario_id),document.createTextNode(' · '),enlace('Excel','/api/centro/inventarios/'+i.inventario_id+'/excel'),document.createTextNode(' · '),enlace('CSV','/api/centro/inventarios/'+i.inventario_id+'/csv'));d.append(p);}if(ctx.perfil.rol==='OPERARIO'&&e.responsable_id===estado.sesion.usuario.actorId&&e.estado!=='Entregado')d.append(boton('Avisar al equipo',()=>recordatorio(e)));if(ctx.perfil.permisos.recordatorios){d.append(boton('Comprobar Calendar y correos',()=>comprobarAgenda(e)));d.append(boton('Enviar recordatorio',()=>recordatorio(e)),boton('Sincronizar con Google Calendar',()=>encolar('CALENDARIO',{eventoId:e.id})));}if(e.archivo_drive)d.append(enlace('Abrir referencia original de Google','https://docs.google.com/spreadsheets/d/'+encodeURIComponent(e.archivo_drive),'boton'));const a=nodo('div',undefined,'barra');if(ctx.perfil.permisos.crear&&puedeGestionarEvento(e)&&e.estado!=='Entregado'){if(!e.inventarios.length)d.append(enlace('Crear inventario para esta tarea','/crear?evento='+e.id,'boton principal'));a.append(boton('Vincular inventario',()=>vincularExistente(e)));}if(ctx.perfil.permisos.crear&&puedeGestionarEvento(e)&&e.estado!=='Entregado')a.append(boton('Editar tarea y colaboradores',()=>{$('dialog-detalle').close();nuevoEvento(e);}));if(e.estado!=='Entregado'&&ctx.perfil.permisos.contar)a.append(boton('Unirme como apoyo',async()=>{await accion(e,'apoyar');$('dialog-detalle').close();}));if(a.children.length){const gestion=nodo('details',undefined,'tarea-gestion');gestion.append(nodo('summary','Gestionar tarea y equipo'),a);d.append(gestion);}
if(puedeGestionarEvento(e)&&['ADMIN','LIDER'].includes(ctx.perfil.rol)&&ctx.perfil.sedes.includes(e.sede)){
 const bloque=nodo('div',undefined,'evento-baja');
 bloque.append(nodo('small','Evento #'+e.id.slice(0,8)+' · '+e.sede),eliminarEvento(e));
 d.append(bloque);
}
if(e.referenciasConservadas?.length){const r=nodo('details');r.append(nodo('summary',e.referenciasConservadas.length+' referencias conciliadas'));for(const x of e.referenciasConservadas)r.append(nodo('p',x.titulo+' · '+fmt(x.fecha)+' · '+x.motivo));d.append(r);}detalle('Detalle de la tarea',d);}
function referenciaEvento(e){
 return [e.cliente,e.titulo,e.sede,e.fecha_inicio,e.responsable_nombre||'Sin responsable','#'+e.id.slice(0,8)].join(' · ');
}
async function resolverEvento(e,accion,b,extras={}){
 if(b.disabled)return;
 const dialogo=$('dialog-detalle'),contenedor=$('detalle-contenido').firstElementChild;
 const mensaje=contenedor.querySelector('[data-decision]')||nodo('p');
 mensaje.dataset.decision='1';mensaje.setAttribute('role','alert');mensaje.className='aviso';
 b.after(mensaje);b.disabled=true;
 const borrar=accion==='eliminar';
 mensaje.textContent=borrar?'Eliminando evento de IMS…':'Registrando entrega del evento…';
 try{
  await decidirEvento(e,accion,extras);
 }catch(err){
  b.disabled=false;
  mensaje.className='aviso error';
  mensaje.textContent=err.message+(err.status>=500||!err.status?' Verifica la agenda antes de repetir.':'');
  mensaje.scrollIntoView({block:'nearest'});return;
 }
 // Descartar lecturas anteriores. El panel de indicadores puede tardar
 // aunque la transacción del evento ya esté confirmada.
 ++seqDashboard;
 const texto=(accion==='preentrega'?'Slotting en pre-entrega (Pausado). ':borrar?'Evento eliminado de IMS. ':'Entrega del evento registrada. ')+referenciaEvento(e);
 mensaje.textContent=texto;
 if(contenedor.isConnected)dialogo.close();
 aviso(texto);
 try{
  if(borrar)datos.eventos=datos.eventos.filter(x=>x.id!==e.id);
  else if(accion==='preentrega')Object.assign(e,{estado:'Pausado',version:String(BigInt(e.version)+1n)});
  else Object.assign(e,{estado:'Entregado',fecha_fin:extras.fechaFin,avance:100,version:String(BigInt(e.version)+1n)});
  calendario();cronograma();actividades();
  await actualizar();
 }catch{aviso(texto+' No se pudo actualizar todo el panel. Recarga sin repetir la acción.',true);}
}
function eliminarEvento(e){
 const b=boton('Eliminar evento',()=>{
  if(confirm('¿Eliminar únicamente este evento de IMS?\n'+referenciaEvento(e)+'\n'+(e.inventarios.length?'Inventarios vinculados: '+e.inventarios.map(i=>i.codigo_operativo).join(', '):'Sin inventario vinculado.')+'\nSe conservan los inventarios, la auditoría y la fila de Sheets.'))return resolverEvento(e,'eliminar',b);
 });
 return b;
}
function finalizar(e){
 const d=nodo('form'),label=nodo('label','Fecha de entrega'),f=nodo('input');
 f.type='date';f.required=true;f.min=e.fecha_inicio;f.value=hoy();label.append(f);
 const evidencia=camposEntrega(),b=nodo('button','Registrar entrega','principal');
 d.append(nodo('p',referenciaEvento(e)));
 const pendientes=e.inventarios.filter(i=>i.version!=null&&i.estado!=='ENTREGADO');
 if(pendientes.length){
  d.append(nodo('p','Revisa los inventarios vinculados. Los inventarios nativos deben estar entregados antes de finalizar esta tarea.'));
  for(const i of pendientes){
   const link=nodo('a',i.codigo_operativo+' · '+i.estado);link.href='/operacion?inventario='+encodeURIComponent(i.inventario_id);d.append(link,nodo('br'));
  }
 }
 const independiente=e.categoria?.trim().toUpperCase()==='SLOTTING'&&!e.inventarios.length;
 const calidad=nodo('select');
 if(independiente){
  const l=nodo('label','Efectividad de Slotting declarada por el responsable');
  calidad.required=true;calidad.append(new Option('Selecciona el resultado',''),new Option('100 %','completo'),new Option('Con novedades','diferencias'));
  l.append(calidad);d.append(l,nodo('p','Sin inventario vinculado, esta tarea no genera líneas de stock para el consolidado.'));
 }
 d.append(evidencia.form,nodo('p','Si la tarea se creó por error, usa Eliminar evento en su detalle. Esta acción registra una entrega real.'),label,b);
 d.onsubmit=ev=>{
  ev.preventDefault();
  if(independiente&&calidad.value==='diferencias'&&!confirm('Hay novedades. Cancelar deja Slotting en pre-entrega (Pausado). ¿Registrar como Entregado con el resultado actual?'))
   return resolverEvento(e,'preentrega',b);
  return resolverEvento(e,'finalizar',b,{fechaFin:f.value,...evidencia.valores(),...(independiente?{calidadSlotting:calidad.value}:{})});
 };
 detalle('Finalizar '+e.cliente,d);
}

async function usuarios(){const r=await api('/api/centro/usuarios');ctx.personas=r.usuarios;for(const id of ['evento-responsable','evento-apoyos']){const e=$(id),seleccion=new Set([...e.selectedOptions].map(x=>x.value));opciones(e,r.usuarios.filter(u=>u.activo).map(u=>({id:u.actor_id,nombre:u.nombre})),id==='evento-responsable'?'Sin asignar':undefined);for(const o of e.options)o.selected=seleccion.has(o.value);}$('usuarios-resumen').textContent=r.usuarios.length+' cuentas · '+r.usuarios.filter(u=>u.activo).length+' activas · una cuenta por persona para Centro y conteo';opciones($('nuevo-rol'),r.roles);modoAlta();tabla($('usuarios-lista'),['Nombre','Usuario o correo','Perfil de acceso','Sedes','Estado','Acción'],r.usuarios.filter(u=>{const q=$('usuarios-buscar').value.toLocaleLowerCase('es'),f=$('usuarios-estado').value;return (!q||(u.nombre+' '+u.correo).toLocaleLowerCase('es').includes(q))&&(!f||u.activo===(f==='activo'));}).map(u=>{const a=nodo('div',undefined,'acciones');if(ctx.perfil.rol==='ADMIN'&&u.editable!==false&&u.actor_id!==estado.sesion.usuario.actorId)a.append(boton('Editar perfil',()=>editarUsuario(u)),boton('Restablecer clave',()=>claveUsuario(u)),boton(u.activo?'Desactivar':'Activar',async()=>{await mutar('/api/centro/usuario-estado',{actorId:u.actor_id,activo:!u.activo});await usuarios();}));return[u.nombre,u.correo,u.rol+' · '+(u.rol_wms==='ADMIN'?'gestiona conteos':u.rol_wms==='OPERADOR'?'captura':'consulta'),u.sedes.join(', ')+(u.clientesLectura?' · '+(ctx.clientes.filter(x=>u.clientesLectura.includes(x.id)).map(x=>x.nombre).join(', ')||'Sin clientes') : ''),u.activo?'Activo':u.cambiar_clave?'Pendiente de clave / activación':'Inactivo',a];}));}
function editarUsuario(u){
 const d=nodo('form'),l=nodo('label','Perfil del Centro de Mando'),rol=nodo('select'),w=nodo('label','Permiso de conteo'),wms=nodo('select');
 opciones(rol,u.correo.includes('@')?['ADMIN','COORDINADOR','LIDER','OPERARIO','AUDITOR']:['OPERARIO']);rol.value=u.rol;
 opciones(wms,['ADMIN','OPERADOR','AUDITOR']);wms.value=u.rol_wms;l.append(rol);w.append(wms);
 const ls=nodo('fieldset'),resumen=nodo('p'),mensaje=nodo('p'),guardar=nodo('button','Guardar permisos','principal');
 ls.append(nodo('legend','Sedes autorizadas'));mensaje.setAttribute('role','alert');
 const marcas=ctx.perfil.sedes.map(sede=>{
  const label=nodo('label',undefined,'check'),cb=nodo('input');
  cb.type='checkbox';cb.value=sede;cb.checked=u.sedes.includes(sede);
  label.append(cb,document.createTextNode(sede));ls.append(label);return cb;
 });
 const seleccion=()=>marcas.filter(c=>c.checked).map(c=>c.value);
 function mostrar(){const elegidas=seleccion();guardar.disabled=!elegidas.length;resumen.textContent=elegidas.length?'Acceso al guardar · '+elegidas.join(' y '):'Selecciona al menos una sede.';}
 ls.onchange=mostrar;mostrar();ls.append(resumen);
 const lectura=clientesDeLectura(rol,u.clientesLectura,wms);
 d.append(l,w,ls,lectura.caja,mensaje,guardar);
 d.onsubmit=async e=>{
  e.preventDefault();if(guardar.disabled)return;
  const sedes=seleccion();
  if(!sedes.length)return;
  guardar.disabled=true;ls.disabled=true;mensaje.textContent='Guardando permisos…';
  try{
   await mutar('/api/centro/usuario-rol',{actorId:u.actor_id,rol:rol.value,rolWms:wms.value,clientesLectura:lectura.valor(),sedes,sedesAnteriores:u.sedes});
  }catch(err){mensaje.textContent=err.message;mensaje.className='aviso error';ls.disabled=false;mostrar();return;}
  try{
   await usuarios();
   const actual=ctx.personas.find(x=>x.actor_id===u.actor_id);
   if(!actual||actual.sedes.length!==sedes.length||!sedes.every(x=>actual.sedes.includes(x)))throw Error();
   if(d.isConnected)$('dialog-detalle').close();
   aviso(u.nombre+' · Acceso confirmado en '+sedes.join(' y ')+'. Se cerraron las sesiones anteriores.');
  }catch{mensaje.textContent='IMS recibió el cambio. Actualiza Usuarios para verificar las sedes antes de volver a editar.';}
 };
 detalle(u.nombre+' · Perfil',d);
}
function claveUsuario(u){const d=nodo('form'),l=nodo('label','Nueva contraseña temporal · mínimo 12 caracteres'),f=nodo('input'),operacionId=crypto.randomUUID();f.type='password';f.minLength=12;f.required=true;f.autocomplete='new-password';l.append(f);d.append(l,nodo('p','La persona deberá cambiarla al entrar. No se envía por correo ni se conserva en el navegador.'),nodo('button','Restablecer contraseña','principal'));d.onsubmit=async e=>{e.preventDefault();try{await api('/api/centro/usuario-clave',{operacionId,actorId:u.actor_id,contrasena:f.value});f.value='';$('dialog-detalle').close();aviso('Contraseña restablecida. Se cerraron las sesiones anteriores de la cuenta.');}catch(err){fallo(err);}};detalle('Restablecer contraseña de '+u.nombre,d);}

async function analitica(){const r=await api('/api/centro/analitica');tabla($('analitica-lista'),['Nombre','Responsable','Apoyos','Exclusiones','Asignados','Entregados','En curso','Pendientes'],r.usuarios.map(u=>[u.nombre,u.responsabilidades,u.apoyos,u.exclusiones,u.asignados,u.entregados,u.enCurso,u.pendientes]));const box=nodo('section');box.append(nodo('h2','KPI de inventarios por cliente'),nodo('p',r.alcance));const contenidoKpi=nodo('div');box.append(contenidoKpi);tabla(contenidoKpi,['Cliente','Sede','Estado','Inventarios','Avance %','Correctos','Faltantes','Sobrantes','Pendientes','Efectividad unidades %','Referencias %','Posiciones %'],r.clientes.map(c=>[c.cliente,c.sede,estadoAuditoria(c.estado),c.inventarios,c.avance.porcentaje,c.resultados.CORRECTO,c.resultados.FALTANTE,c.resultados.SOBRANTE,c.resultados.PENDIENTE,c.kpis.efectividadUnidades,c.kpis.efectividadRef,c.kpis.efectividadPos]));$('analitica-lista').append(box);for(const [key,title]of [['motivos','Motivos de ajustes'],['justificaciones','Justificaciones de ajustes']]){const b=nodo('section');b.append(nodo('h3',title));const categoriasTabla=nodo('div');b.append(categoriasTabla);tabla(categoriasTabla,['Cliente','Sede','Estado','Categoría','Líneas','% de categorías registradas'],r.clientes.flatMap(c=>{const total=Object.values(c[key]).reduce((a,b)=>a+b,0);return Object.entries(c[key]).map(([n,v])=>[c.cliente,c.sede,c.estado,n,v,total?Math.round(v*10000/total)/100:0]);}));$('analitica-lista').append(b);}}
async function consolidar(publicar){if(publicar&&!confirm('Publicar los KPI de los inventarios Entregados después de su verificación WMS.'))return;aviso('Verificando inventarios y cantidades exactas…');const j=await mutar('/api/centro/trabajos',{tipo:publicar?'PUBLICACION':'AUDITORIA'});const r=await esperarTrabajo(j.trabajoId);const d=nodo('div');d.append(nodo('p',r.entregadosVerificados+' entregados verificados · '+r.publicados+' publicados · '+r.incidencias.length+' incidencias.'));if(r.incidencias.length)tabla(d,['Inventario','Motivo'],r.incidencias.map(x=>[x.inventarioId,x.motivo]));detalle('Resultado de consolidación',d);await actualizar();}
const mesesCortos=['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC'];
let vistaCodigo=null,seqCodigos=0;
async function consultarCodigos(){if(!$('codigo-cliente').value.trim()){$('codigos-resumen').textContent='Selecciona el cliente para consultar su programación.';$('codigos-lista').replaceChildren();$('codigos-meses').replaceChildren();return;}const seq=++seqCodigos,q=new URLSearchParams({sede:$('codigo-sede').value,cliente:$('codigo-cliente').value,buscar:$('codigo-buscar').value,mes:$('codigo-mes').value});try{const r=await api('/api/centro/codigos?'+q);if(seq!==seqCodigos)return;$('codigos-resumen').textContent=$('codigo-cliente').value+' · '+r.totalCodigos+' códigos · '+r.totalCoincidencias+' coinciden con el filtro'+(r.totalCoincidencias>r.datos.length?' · mostrando los primeros '+r.datos.length:'');$('codigos-meses').replaceChildren(...r.totalesPorMes.map((n,i)=>{const b=boton(mesesCortos[i]+' · '+n,()=>{$('codigo-mes').value=String(i+1);invalidarCodigo();return consultarCodigos();},'codigo-mes-tarjeta');b.classList.toggle('activo',Number($('codigo-mes').value)===i+1);b.title='Consultar '+mesesCortos[i];return b;}));tabla($('codigos-lista'),['SKU','ABC',...mesesCortos],r.datos.map(x=>[x.sku,x.abc,...mesesCortos.map((m,i)=>nodo('span',x.meses.includes(i+1)?'●':'—',x.meses.includes(i+1)?'codigo-programado':'codigo-sin-programar'))]));}catch(e){$('codigos-resumen').textContent=e.message;}}
function solicitudCodigo(){const alcance=document.querySelector('input[name=codigo-alcance]:checked')?.value;if(!alcance)throw Error('Elige Solo el mes seleccionado o Los meses de la tabla antes de revisar.');const txt=$('codigo-tabla').value.trim();if(!txt)throw Error('Pega la tabla o lista de SKU.');return {sede:$('codigo-sede').value,cliente:$('codigo-cliente').value,mes:$('codigo-mes').value?Number($('codigo-mes').value):undefined,alcance,filas:txt.split(/\r?\n/).map(x=>x.split('\t'))};}
function invalidarCodigo(){vistaCodigo=null;$('codigo-guardar').disabled=true;$('codigo-preview').replaceChildren();}

async function iniciar(){const retornoGoogle=location.hash==='#conexiones',retornoCuenta=location.hash==='#configuracion-google',retornoCierre=location.hash==='#cierre',retornoValidacion=location.hash==='#validacion-google';await sesion();const p=await api('/api/centro/perfil');$('contenido').hidden=false;$('perfil-nombre').value=estado.sesion.usuario.nombre;$('perfil-telefono').value=p.perfil.telefono;if(esConsulta(p.perfil.rol)){
 $('navegacion').hidden=true;$('notificaciones').hidden=true;$('perfil-form').hidden=true;
 if(!p.perfil.cambiar_clave){aviso('');return panelLectura(p);}
}if(p.perfil.cambiar_clave){mostrarVista('perfil');aviso('Actualiza tu contraseña inicial antes de operar. Debe tener al menos 12 caracteres.');return;}ctx=await api('/api/centro/contexto');if(ctx.perfil.permisos.analitica&&!document.getElementById('abrir-consolidado-mysql')){const b=boton('Ver consolidado diario MySQL',()=>abrirConsolidadoMysql());b.id='abrir-consolidado-mysql';$('publicados').after(b);}document.dispatchEvent(new Event('ims:sesion'));estado.contexto=ctx;ancla=ctx.hoy;opciones($('sede'),ctx.perfil.sedes,'Todas las sedes');for(const id of ['evento-sede','nuevo-sedes','codigo-sede'])opciones($(id),ctx.perfil.sedes);for(const id of ['evento-responsable','evento-apoyos'])opciones($(id),ctx.personas.filter(x=>x.activo).map(x=>({id:x.actor_id,nombre:x.nombre})),id==='evento-responsable'?'Sin asignar':undefined);$('clientes').replaceChildren(...ctx.clientes.map(x=>new Option(x.nombre,x.nombre)));for(const [n,i]of ['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'].map((x,i)=>[x,i]))$('codigo-mes').append(new Option(n,String(i+1)));for(const b of document.querySelectorAll('[data-vista]'))if(['usuarios','analitica','reportes'].includes(b.dataset.vista))b.hidden=!ctx.perfil.permisos[b.dataset.vista==='analitica'?'analitica':b.dataset.vista==='reportes'?'exportar':'usuarios'];for(const id of ['nuevo-evento','nuevo-evento-lateral','crear-nav','crear-lateral'])$(id).hidden=!ctx.perfil.permisos.crear;for(const id of ['administracion-ui','auditar','publicar','ver-auditoria','codigos-carga','conexiones','fuentes','calidad','reportes-google-publicar','revisar-centro','usuarios-migrar'])$(id).hidden=!ctx.perfil.permisos.administrar;$('auditar').hidden=$('consolidado-proceso').hidden=!ctx.perfil.permisos.consolidar;for(const id of ['descargar-zip','enviar-reporte'])$(id).hidden=!ctx.perfil.permisos.exportar||ctx.perfil.permisos.soloConsulta;$('enviar-reporte').hidden=!ctx.perfil.permisos.recordatorios||!ctx.perfil.permisos.exportar;$('google-sincronizar').hidden=!ctx.perfil.permisos.recordatorios;await actualizar();if(ctx.perfil.permisos.administrar&&ctx.perfil.sedes.length<2){
 for(const id of ['conexiones','fuentes','calidad','ver-auditoria','usuarios-migrar','revisar-centro','fuentes-actuales'])$(id).hidden=true;
}else if(ctx.perfil.permisos.administrar){$('fuentes-actuales').hidden=false;void estadoFuentes();}mostrarVista(['perfil','usuarios','analitica','reportes'].includes(location.hash.slice(1))?location.hash.slice(1):'dashboard');aviso('');if(ctx.perfil.rol==='ADMIN'){if(retornoGoogle)await abrirConexiones('diagnostico');if(retornoCuenta)await abrirConexiones('cuenta');if(retornoValidacion)await abrirConexiones('inventarios');if(retornoCierre)$('fuentes-cierre').click();}}
for(const b of document.querySelectorAll('[data-vista]'))b.addEventListener('click',()=>mostrarVista(b.dataset.vista));for(const b of document.querySelectorAll('[data-cerrar]'))b.addEventListener('click',()=>$(b.dataset.cerrar).close());
$('tema').onclick=()=>{document.body.classList.toggle('claro');localStorage.setItem('ims_tema',document.body.classList.contains('claro')?'claro':'oscuro');};if(localStorage.getItem('ims_tema')==='claro')document.body.classList.add('claro');
$('actualizar').onclick=()=>actualizarMetricas().catch(fallo);$('sede').onchange=()=>actualizar().catch(fallo);$('filtro').onchange=cronograma;$('rango').onchange=cronograma;$('buscar').oninput=cronograma;$('buscar-panel').oninput=archivos;$('ver-mas-panel').onclick=()=>{panelLimite+=50;archivos();};
for(const [id,n]of [['anterior',-1],['siguiente',1]])$(id).onclick=()=>{ancla=modo==='anio'?(Number(ancla.slice(0,4))+n)+'-01-01':modo==='semana'?sumar(ancla,n*7):new Date(Date.UTC(Number(ancla.slice(0,4)),Number(ancla.slice(5,7))-1+n,1,12)).toISOString().slice(0,10);calendario();cronograma();};for(const id of ['semana','mes','anio','gantt'])$(id).onclick=()=>{modo=id;calendario();if(id==='anio')ampliarAgenda();centrarHoy();};$('hoy').onclick=()=>{ancla=hoy();calendario();cronograma();centrarHoy();};$('ver-calendario').onclick=()=>{$('tendencia').hidden=true;$('calendario').hidden=false;$('cal-controles').hidden=false;};$('ver-tendencia').onclick=()=>{$('tendencia').hidden=false;$('calendario').hidden=true;$('cal-controles').hidden=true;};
for(const id of ['nuevo-evento','nuevo-evento-lateral'])$(id).onclick=()=>nuevoEvento();$('imprimir').onclick=()=>window.print();$('auditar').onclick=()=>consolidar(false).catch(fallo);$('publicar').onclick=()=>consolidar(true).catch(fallo);
$('evento-form').onsubmit=async e=>{e.preventDefault();try{await mutar('/api/centro/evento',{...(editar?{eventoId:editar.id,version:editar.version}:{}),limite:$('evento-inicio-limite').value,fechaFin:$('evento-fin-plan').value||null,sede:$('evento-sede').value,cliente:$('evento-cliente').value,titulo:$('evento-titulo').value,categoria:$('evento-categoria').value,frecuencia:$('evento-frecuencia').value,fechaInicio:$('evento-inicio').value,duracion:Number($('evento-duracion').value),responsableId:$('evento-responsable').value,responsableNombre:$('evento-responsable').value?$('evento-responsable').selectedOptions[0].textContent:(editar?.responsable_id?'':editar?.responsable_nombre||''),prioridad:$('evento-prioridad').value,observacion:$('evento-observacion').value,apoyos:[...$('evento-apoyos').selectedOptions].map(x=>x.value)});$('dialog-evento').close();await actualizar();aviso('Evento guardado.');}catch(err){fallo(err);}};
$('perfil-form').onsubmit=async e=>{e.preventDefault();try{await mutar('/api/centro/perfil',{nombre:$('perfil-nombre').value,telefono:$('perfil-telefono').value});aviso('Perfil guardado.');}catch(err){fallo(err);}};
$('clave-form').onsubmit=async e=>{e.preventDefault();if($('clave-nueva').value!==$('clave-confirmacion').value){aviso('La confirmación de contraseña no coincide.',true);return;}try{await mutar('/api/centro/clave',{actual:$('clave-actual').value,contrasena:$('clave-nueva').value});$('clave-form').reset();aviso('Contraseña actualizada. Las otras sesiones se cerraron.');await iniciar();}catch(err){fallo(err);}};
function modoAlta(){
 const local=$('nuevo-rol').value==='OPERARIO';
 $('etiqueta-acceso').textContent=local?'Usuario o correo':'Correo';
 $('nuevo-correo').type=local?'text':'email';
 $('nuevo-correo').placeholder=local?'Ej. gye.ana01':'nombre@empresa.com';
 $('ayuda-acceso').hidden=!local;
}
$('nuevo-rol').onchange=modoAlta;
$('nuevo-usuario').onclick=()=>{
 if(altaLectura){$('nuevo-rol').removeEventListener('change',altaLectura.mostrar);altaLectura.caja.remove();}
 altaLectura=clientesDeLectura($('nuevo-rol'));$('usuario-form').querySelector('.dialog-barra').before(altaLectura.caja);
 modoAlta();$('dialog-usuario').showModal();};$('usuario-form').onsubmit=async e=>{e.preventDefault();try{await mutar('/api/centro/usuario',{nombre:$('nuevo-nombre').value,correo:$('nuevo-correo').value,telefono:$('nuevo-telefono').value,rol:$('nuevo-rol').value,clientesLectura:altaLectura.valor(),sedes:[...$('nuevo-sedes').selectedOptions].map(x=>x.value),contrasena:$('nuevo-password').value});$('nuevo-password').value='';$('dialog-usuario').close();await usuarios();aviso('Cuenta creada.');}catch(err){fallo(err);}};
$('fuentes').onclick=()=>{const d=nodo('div');tabla(d,['Hoja','Filas conservadas','Cobertura'],ctx.fuentes.map(f=>[boton(f.metadatos.nombre,()=>verLegado(f.clave)),f.filas,f.metadatos.completa?'Completa':'Parcial conservada']));detalle('Datos migrados · Procedencia',d);};$('ver-auditoria').onclick=async()=>{try{const r=await api('/api/centro/auditoria'),d=nodo('div');tabla(d,['Fecha','Acción','Operación'],r.datos.map(x=>[x.creado_en,x.tipo,x.operacion_id]));detalle('Auditoría administrativa',d);}catch(e){fallo(e);}};
$('codigos').onclick=()=>{$('dialog-codigos').showModal();void consultarCodigos().catch(fallo);};$('codigos-buscar').onsubmit=e=>{e.preventDefault();void consultarCodigos().catch(fallo);};$('codigo-previsualizar').onclick=async()=>{const b=$('codigo-previsualizar');b.disabled=true;invalidarCodigo();try{const s=solicitudCodigo(),r=await api('/api/centro/codigos/previsualizar',s);if(JSON.stringify(s)!==JSON.stringify(solicitudCodigo()))return;vistaCodigo={s,firma:r.firma};const m=r.resumen;$('codigo-preview').replaceChildren(nodo('strong',m.cliente+' · '+m.sede+' · '+m.mesesNombres.join(', ')),nodo('p',m.codigosCargados+' SKU cargados · '+m.codigosModificados+' códigos cambiarán · '+m.asignacionesAgregadas+' asignaciones nuevas · '+m.asignacionesRetiradas+' se retirarán.'),nodo('p','Las capturas, el stock y los otros clientes se conservan.'));if(r.muestra.length){const t=nodo('div');tabla(t,['SKU','Antes','Después'],r.muestra.map(x=>[x.sku,x.antes.map(m=>mesesCortos[m-1]).join(', '),x.meses.map(m=>mesesCortos[m-1]).join(', ')]));$('codigo-preview').append(t);}$('codigo-guardar').disabled=false;}catch(e){$('codigo-preview').textContent=e.message;}finally{b.disabled=false;}};
$('codigo-guardar').onclick=async()=>{if(!vistaCodigo)return;const p=vistaCodigo,b=$('codigo-guardar');b.disabled=true;try{const r=await mutar('/api/centro/codigos',{...p.s,firmaEsperada:p.firma});invalidarCodigo();await consultarCodigos();$('codigo-preview').textContent='Programación actualizada para '+r.cliente+' · '+r.mesesNombres.join(', ')+'.';}catch(e){$('codigo-preview').textContent=e.message;b.disabled=false;}};
for(const id of ['codigo-sede','codigo-cliente','codigo-mes','codigo-tabla'])$(id).addEventListener('input',invalidarCodigo);for(const r of document.querySelectorAll('input[name=codigo-alcance]'))r.onchange=invalidarCodigo;
instalarLogin(iniciar);void iniciar().catch(fallo);

async function verLegado(fuente,desde=0){const r=await api('/api/centro/legado?'+new URLSearchParams({fuente,desde})),d=nodo('div'),cols=Math.min(30,Math.max(1,...r.filas.flatMap(f=>f.celdas.map(c=>c.columna))));tabla(d,['Fila',...Array.from({length:cols},(_,i)=>String(i+1))],r.filas.map(f=>[f.fila,...Array.from({length:cols},(_,i)=>f.celdas.find(c=>c.columna===i+1)?.valor??'')]));if(r.siguiente)d.append(boton('Siguientes filas',()=>verLegado(fuente,r.siguiente)));detalle(r.nombre+' · Respaldo conservado',d);}

async function esperarTrabajo(id,alProgreso){for(;;){const r=await api('/api/centro/trabajos/'+id);if(r.estado==='COMPLETO')return r.resultado;if(['ERROR','CANCELADO'].includes(r.estado))throw Error(r.resultado.mensaje||'El trabajo no se confirmó.');alProgreso?.(r);aviso(({REPORTES_CLIENTES:'Actualizando reportes por cliente',CONSOLIDADO_PROCESO:'Preparando consolidado general en proceso',GOOGLE_ESTADOS:'Consultando estados del panel',GOOGLE_DELTA:'Leyendo inventarios de Google',GOOGLE_APLICAR:'Incorporando novedades'}[r.tipo]||r.tipo.replaceAll('_',' ').toLowerCase())+'… '+(r.progreso||''));await new Promise(resolve=>setTimeout(resolve,1800));}}
async function encolar(tipo,body){const j=await mutar('/api/centro/trabajos',{tipo,...body});aviso('Trabajo registrado. Puedes consultar su estado en Trabajos y descargas.');return j;}
async function recordatorio(e){try{const r=await api('/api/centro/recordatorio-destinatarios?'+new URLSearchParams({evento:e.id})),d=nodo('form'),invitados=new Set(),seleccion=new Set(r.destinatarios.map(u=>u.correo));d.append(nodo('p',e.cliente+' · '+e.titulo+' · '+e.fecha_inicio),nodo('p','Líderes de la sede incluidos por defecto. Elige a quién avisar por correo. Este aviso no cambia permisos.'));for(const u of r.destinatarios){const l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.checked=true;cb.onchange=()=>cb.checked?seleccion.add(u.correo):seleccion.delete(u.correo);l.append(cb,document.createTextNode(u.nombre+' · '+u.correo));d.append(l);}if(r.invitables?.length){
 const otros=nodo('details');otros.append(nodo('summary','Invitar a otras personas de la sede'),nodo('p','Solo por correo, sin observaciones internas ni permisos de conteo.'));
 for(const u of r.invitables){const l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.onchange=()=>cb.checked?invitados.add(u.actor_id):invitados.delete(u.actor_id);l.append(cb,document.createTextNode(u.nombre+' · '+u.rol));otros.append(l);}
 d.append(otros);
}const b=nodo('button','Enviar a seleccionados','principal');b.disabled=!r.destinatarios.length&&!r.invitables?.length;d.append(b);d.onsubmit=async ev=>{ev.preventDefault();try{if(!seleccion.size&&!invitados.size)throw Error('Selecciona al menos una persona.');if(seleccion.size+invitados.size>30)throw Error('Máximo 30 destinatarios por envío.');b.disabled=true;await mutar('/api/centro/avisar-equipo',{eventoId:e.id,invitados:[...invitados],destinatarios:[...seleccion]});aviso('Aviso en cola. Consulta el resultado en Mis trabajos.');$('dialog-detalle').close();}catch(err){b.disabled=false;fallo(err);}};detalle('Avisar al equipo por correo',d);}catch(err){fallo(err);}}

$('descargar-zip').onclick=async()=>{try{if(!seleccionZIP.size)throw Error('Marca los inventarios que vas a descargar.');const j=await encolar('ZIP',{inventarios:[...seleccionZIP]}),r=await esperarTrabajo(j.trabajoId);const d=nodo('div');d.append(enlace('Descargar ZIP de '+r.inventarios+' inventarios',r.descarga,'boton principal'));detalle('Descarga preparada',d);aviso('');}catch(e){fallo(e);}};
$('trabajos').onclick=async()=>{try{const r=await api('/api/centro/dashboard'),d=nodo('div');tabla(d,['Tipo','Estado','Actualización','Resultado'],r.trabajos.map(j=>{const res=j.resultado||{},box=nodo('div'),inc=res.incidencias?.length||0,conf=(res.grupos||[]).reduce((n,g)=>n+Number(g.conflictos||0),0);let resumen=typeof res==='string'?res:res.mensaje||'Consulta el detalle del resultado.';if(j.tipo==='GOOGLE_DELTA')resumen=(res.archivosIntentados??res.archivosLeidos??0)+' archivos intentados · '+(res.archivosConfirmados??'sin detalle')+' confirmados · '+(res.grupos||[]).filter(g=>g.aplicable).length+' grupos aplicables · '+inc+' incidencias · '+conf+' conflictos. La lectura no cambia las capturas.';if(j.tipo==='GOOGLE_APLICAR')resumen=(res.inventariosNuevos||0)+' inventarios nuevos · '+(res.capturasAgregadas||0)+' capturas incorporadas · '+inc+' incidencias.';if(j.tipo==='PUBLICACION')resumen=(res.entregadosVerificados||0)+' Entregados verificados · '+(res.publicados||0)+' publicados.';box.append(nodo('p',resumen));if(res.descarga)box.append(enlace('Descargar ZIP',res.descarga));const detalle=nodo('details');detalle.append(nodo('summary','Detalle para soporte'),nodo('pre',JSON.stringify(res,null,2)));box.append(detalle);const v=j.actualizado_en,f=v instanceof Date?v.toISOString():String(v||'').replace(' ','T')+'Z';return [j.tipo,j.estado==='COMPLETO'&&(inc||conf)?'Finalizada con incidencias':j.estado,v?new Date(f).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'—',box];}));detalle('Trabajos y descargas',d);}catch(e){fallo(e);}};
$('conexiones').onclick=()=>abrirConexiones().catch(fallo);
$('smtp-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/centro/conexiones',{operacionId:crypto.randomUUID(),tipo:'SMTP',config:{host:$('smtp-host').value,puerto:Number($('smtp-puerto').value),usuario:$('smtp-usuario').value,password:$('smtp-password').value,remitente:$('smtp-remitente').value,automaticos:$('smtp-auto').checked}});$('smtp-password').value='';aviso('Conexión de correo guardada. Consulta el estado del primer envío en Trabajos.');$('dialog-conexiones').close();}catch(err){fallo(err);}};
$('google-guardar-acceso').onclick=()=>guardarCuentaGoogle(false).catch(fallo);
async function guardarCuentaGoogle(autorizar=true){await api('/api/centro/conexiones',{operacionId:crypto.randomUUID(),tipo:'GOOGLE_APP',config:{correo:$('google-correo').value,ingresoUsuarios:$('google-ingreso-usuarios').checked,calendarioUio:$('google-calendario-uio').value,calendario:$('google-calendario').value,clienteId:$('google-cliente').value,clienteSecreto:$('google-secreto').value,automaticos:$('google-auto').checked,sincronizarAgenda:$('google-agenda').checked,notificarEquipo:$('google-equipo-avisar').checked,invitarMandos:$('google-mandos').checked,reportesSheets:$('google-reportes').checked,lecturaProgramada:$('google-lectura-programada').checked,permitirScripts:$('google-scripts').checked,plantillasInventario:$('google-plantillas').checked,permitirDrive:$('google-drive').checked,permitirHojas:$('google-hojas').checked}});$('google-secreto').value='';if(!autorizar){aviso('Acceso con Google guardado. Verifica que la URI de retorno esté registrada en Google Cloud.');return;}const r=await api('/api/centro/google/iniciar',{}),u=new URL(r.url);if(u.origin!=='https://accounts.google.com'||u.pathname!=='/o/oauth2/v2/auth')throw Error('No se confirmó la dirección de autorización.');window.location.assign(u.href);}
$('google-form').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{await guardarCuentaGoogle();}catch(err){fallo(err);}finally{b.disabled=false;}};

$('enviar-reporte').onclick=()=>{try{if(!seleccionZIP.size)throw Error('Marca los inventarios que vas a enviar.');const d=nodo('form'),l=nodo('label','Destinatarios del reporte · separados por coma'),f=nodo('input');f.required=true;l.append(f);d.append(nodo('p',seleccionZIP.size+' inventarios seleccionados. El ZIP se genera desde los datos autorizados de MySQL.'),l,nodo('button','Enviar reporte','principal'));d.onsubmit=async e=>{e.preventDefault();try{await encolar('REPORTE',{inventarios:[...seleccionZIP],destinatarios:f.value.split(/[,;\s]+/).filter(Boolean).map(x=>x.toLowerCase())});$('dialog-detalle').close();}catch(err){fallo(err);}};detalle('Enviar reporte por correo',d);}catch(e){fallo(e);}};

function vincularExistente(e){const d=nodo('form'),l=nodo('label','Inventario nativo'),s=nodo('select'),is=datos.panel.filter(p=>p.sede===e.sede).flatMap(p=>p.inventarios||[]).filter(i=>i.nativo);opciones(s,is.map(i=>({id:i.id,nombre:i.codigo})));l.append(s);d.append(l,nodo('p','Se vincula el conteo seleccionado. Los datos y la fecha del inventario se conservan.'),nodo('button','Vincular','principal'));d.onsubmit=async ev=>{ev.preventDefault();try{await mutar('/api/centro/vincular',{eventoId:e.id,inventarioId:s.value});$('dialog-detalle').close();await actualizar();aviso('Inventario vinculado.');}catch(err){fallo(err);}};detalle('Vincular a '+e.cliente,d);}

async function abrirConexiones(seccion='inventarios'){const r=await api('/api/centro/google/configuracion');
 const selector=$('ocupacion-sede');
 opciones(selector,ctx.perfil.sedes);
 selector.value=ctx.perfil.sedes.includes('UIO')?'UIO':'GYE';
 selector.onchange=()=>{
  const sede=selector.value,gye=sede==='GYE';
  $('ocupacion-password').value='';$('ocupacion-estado').textContent='';$('ocupacion-diagnostico').hidden=true;$('ocupacion-diagnostico-json').value='';
  const oc=r.conexiones.find(x=>x.tipo==='OCUPACION_SQL_'+sede);
  $('ocupacion-ayuda').textContent=gye?'Guayaquil · DEPOTWMSGGTWV400 / GGTWV400. Deja el puerto vacío para consultar SQL Browser o indica el puerto TCP real de la instancia.':'Quito · DEPOTWMS. Usa el puerto TCP real de la instancia.';
  $('ocupacion-puerto').required=!gye;$('ocupacion-base').readOnly=gye;
  $('ocupacion-host').value=oc?.host||'192.168.4.12';$('ocupacion-puerto').value=oc?.puerto??(gye?'':1433);
  $('ocupacion-base').value=gye?'GGTWV400':oc?.base||'';$('ocupacion-usuario').value=oc?.usuario||'';
  $('ocupacion-certificado').checked=!!oc?.certificadoInterno;$('ocupacion-auto').checked=!!oc?.automatico;
 };
 selector.onchange();
 const app=r.conexiones.find(x=>x.tipo==='GOOGLE_APP'),activa=r.conexiones.find(x=>x.tipo==='GOOGLE_CALENDAR'),smtp=r.conexiones.find(x=>x.tipo==='SMTP');if(smtp){for(const k of ['host','puerto','usuario','remitente'])$('smtp-'+k).value=smtp[k];$('smtp-auto').checked=smtp.automaticos===true;}$('smtp-password').value='';$('smtp-password').required=!smtp;$('google-callback').textContent=r.callback;$('google-login-callback').textContent=new URL('/api/sesion/google/callback',r.callback).href;$('google-ingreso-usuarios').checked=app?.ingresoUsuarios===true;$('google-correo').value=app?.correo||'bespinoza@itsanet.com';$('google-cliente').value=app?.clienteId||'';$('google-cliente').closest('details').open=!app;$('google-calendario-uio').value=app?.calendarioUio||'';$('google-calendario').value=app?.calendario||'primary';$('google-auto').checked=app?.automaticos===true;$('google-agenda').checked=app?.sincronizarAgenda===true;$('google-equipo-avisar').checked=app?.notificarEquipo===true;$('google-mandos').checked=app?.invitarMandos===true;$('google-reportes').checked=app?.reportesSheets===true;$('google-lectura-programada').checked=app?.lecturaProgramada===true;$('google-scripts').checked=app?.permitirScripts===true;$('google-plantillas').checked=app?.plantillasInventario===true;$('google-drive').checked=app?.permitirDrive===true;$('google-hojas').checked=app?.permitirHojas===true;$('google-secreto').value='';const d=$('conexiones-estado');d.replaceChildren(nodo('strong',activa?.cuenta?'Cuenta Google autorizada: '+activa.cuenta:activa?'Calendar configurado manualmente':'Google pendiente de autorización'),nodo('p',smtp?'Envío activo: SMTP · '+smtp.remitente+' · '+smtp.host+':'+smtp.puerto:activa?.correoAutorizado?'Envío activo: Gmail · '+activa.cuenta:'Correo pendiente de configuración'));if(activa?.hojasLectura)d.append(nodo('p','Lectura de Google Sheets autorizada para revisar inventarios de las sedes autorizadas.'));if(activa?.driveArchivos)d.append(nodo('p','Drive autorizado para las carpetas y fotos creadas por IMS.'));if(app&&activa?.cuenta&&app.correo!==activa.cuenta)d.append(nodo('p','Reemplazo pendiente: '+app.correo+'. La conexión actual se conserva hasta completar la autorización.'));abrirSeccionConexiones(typeof seccion==='string'?seccion:'inventarios');$('dialog-conexiones').showModal();void cargarDiagnosticoGoogle();void estadoFuentes();if(!planGoogle&&!leyendoGoogle)void recuperarRevisionGoogle();}
$('google-sincronizar').onclick=()=>encolar('CALENDARIO_LOTE',{sede:$('sede').value||'',desde:hoy().slice(0,4)+'-01-01',hasta:hoy().slice(0,4)+'-12-31'}).catch(fallo);
$('calidad').onclick=async()=>{try{const r=await api('/api/centro/calidad'),d=nodo('div');d.append(nodo('p',r.inventarios.historicos+' históricos · '+r.inventarios.nativos+' nativos · '+r.lineas.total+' líneas conservadas.'),nodo('p',r.lineas.etapasHeredadasParaRevisar+' líneas con secuencias de captura heredadas que requieren revisión; se conservaron sus valores.'),nodo('p',r.nota));d.append(boton('Auditoría por inventario',()=>void abrirAuditoriaInventarios()),nodo('h3','Cobertura real por cliente y sede'));const clientes=nodo('div'),buscarCliente=nodo('input');buscarCliente.type='search';buscarCliente.placeholder='Buscar cliente o sede';buscarCliente.setAttribute('aria-label','Buscar cobertura de cliente');const pintarClientes=()=>{const q=buscarCliente.value.trim().toLocaleLowerCase('es');tabla(clientes,['Sede','Cliente','Inventarios','Entregados','Líneas / C1','KPI publicados','Sheets confirmado'],(r.clientes||[]).filter(c=>!q||(c.nombre+' '+c.sede).toLocaleLowerCase('es').includes(q)).map(c=>[c.sede,c.nombre,c.inventarios,c.entregados,c.lineas+' / '+c.c1,c.kpiPublicados,c.sheetsConfirmado?'Consolidado: '+c.sheetsFilas+' filas · '+new Date(c.sheetsFecha).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'Sin comprobante reciente en IMS; no significa que no exista un archivo Google']));};buscarCliente.oninput=pintarClientes;d.append(buscarCliente,clientes,nodo('p','Sheets corresponde al último trabajo de publicación confirmado de entregados. Las líneas de inventarios abiertos siguen en MySQL.'));pintarClientes();const h=nodo('h3','Inventarios sin vínculo de cronograma');d.append(h);const t=nodo('div');tabla(t,['Sede','Inventario','Consulta'],r.sinVinculo.map(x=>[x.sede,x.codigo_operativo,enlace('Revisar','/operacion?inventario='+x.id)]));d.append(t,nodo('h3','Cobertura de fuentes'));const f=nodo('div');tabla(f,['Hoja','Filas conservadas','Cobertura'],r.fuentes.map(x=>[x.metadatos.nombre,x.filas,x.metadatos.completa?'Completa en el respaldo':'Parcial, conservada para revisión']));d.append(f);detalle('Revisión de datos · sin modificar cantidades',d);}catch(e){fallo(e);}};

$('ocupacion-form').onsubmit=async e=>{e.preventDefault();
 const selector=$('ocupacion-sede'),sede=selector.value;
 selector.disabled=true;
 try{await api('/api/centro/conexiones',{operacionId:crypto.randomUUID(),tipo:'OCUPACION_SQL_'+$('ocupacion-sede').value,config:{host:$('ocupacion-host').value,puerto:$('ocupacion-puerto').value||null,base:$('ocupacion-base').value,usuario:$('ocupacion-usuario').value,password:$('ocupacion-password').value,certificadoInterno:$('ocupacion-certificado').checked,automatico:$('ocupacion-auto').checked}});$('ocupacion-password').value='';$('ocupacion-diagnostico').hidden=true;$('ocupacion-diagnostico-json').value='';$('ocupacion-estado').textContent=sede+' · Configuración guardada cifrada. Usa Consultar para verificar el corte.';}catch(err){$('ocupacion-estado').textContent=err.message;}finally{selector.disabled=false;}};
$('ocupacion-probar').onclick=async()=>{const b=$('ocupacion-probar');b.disabled=$('ocupacion-sede').disabled=true;$('ocupacion-diagnostico').hidden=true;$('ocupacion-diagnostico-json').value='';$('ocupacion-estado').textContent='Consultando la conexión guardada de SQL Server en modo de lectura…';try{const r=await api('/api/centro/ocupacion/actualizar',{sede:$('ocupacion-sede').value});$('ocupacion-estado').textContent=r.filas+' registros de ocupación verificados. El stock y las capturas de inventario se conservaron.';}catch(e){$('ocupacion-estado').textContent=e.message;if(e.diagnostico?.formato==='ims-ocupacion-sql-diagnostico-v1'){$('ocupacion-diagnostico-json').value=JSON.stringify(e.diagnostico,null,2);$('ocupacion-diagnostico').hidden=false;$('ocupacion-diagnostico').open=true;}}finally{b.disabled=$('ocupacion-sede').disabled=false;}};

$('codigo-origen-consultar').onclick=async()=>{const b=$('codigo-origen-consultar');b.disabled=true;$('codigo-origen-estado').textContent='Leyendo los proyectos autorizados…';try{const r=await api('/api/centro/codigo-origen',{});tabla($('codigo-origen-estado'),['Proyecto','Archivos','SHA-256'],r.proyectos.map(p=>[p.proyecto,p.archivos,p.sha256]));}catch(e){$('codigo-origen-estado').textContent=e.message;}finally{b.disabled=false;}};

$('google-copiar-callback').onclick=async()=>{try{await navigator.clipboard.writeText($('google-callback').textContent);$('google-copiar-callback').textContent='URI copiada';}catch{const r=document.createRange();r.selectNodeContents($('google-callback'));getSelection().removeAllRanges();getSelection().addRange(r);$('google-copiar-callback').textContent='URI seleccionada · usa Copiar';}};

let planGoogle=null,gruposGoogle=new Set(),operacionGoogle=null,leyendoGoogle=false,epocaGoogle=0;
const revisionGoogle=crearRevisionGoogleUI({hoy,sedes:()=>ctx?.perfil.sedes||[],alSeleccionar:ids=>{gruposGoogle=new Set(ids);operacionGoogle=null;$('google-delta-aplicar').disabled=!ids.length;},alDefinirSede:async(x,sede)=>{await api('/api/centro/google/sede-archivo',{operacionId:crypto.randomUUID(),planId:planGoogle.planId,archivo:x.archivo,sede});planGoogle=null;epocaGoogle++;gruposGoogle.clear();revisionGoogle.invalidar();$('google-delta-resultado').textContent='Sede guardada. Vuelve a Leer y revisar novedades antes de aplicar.';$('google-delta-recientes').disabled=true;$('google-delta-aplicar').disabled=true;}});
$('google-delta-preparar').onclick=async()=>{const b=$('google-delta-preparar');leyendoGoogle=true;epocaGoogle++;b.disabled=true;$('google-delta-recientes').disabled=true;$('google-delta-aplicar').disabled=true;planGoogle=null;gruposGoogle.clear();operacionGoogle=null;revisionGoogle.limpiar();$('google-delta-resultado').replaceChildren();$('google-delta-resumen').textContent='Leyendo los inventarios de Google. Espera a que termine la consulta…';$('google-delta-panel').setAttribute('aria-busy','true');try{const inicio=Date.now(),j=await encolar('GOOGLE_DELTA',{}),r=await esperarTrabajo(j.trabajoId,()=>{const segundos=Math.floor((Date.now()-inicio)/1000);$('google-delta-resumen').textContent='Lectura en curso · '+Math.floor(segundos/60)+' min '+segundos%60+' s. Google se consulta por etapas; espera a que aparezca el resultado.';});planGoogle=r;revisionGoogle.cargar(r);$('google-delta-recientes').disabled=!revisionGoogle.hayRecientes();await estadoFuentes();}catch(e){$('google-delta-resumen').textContent=e.message;}finally{leyendoGoogle=false;b.disabled=false;$('google-delta-panel').setAttribute('aria-busy','false');}};
function recienteGoogle(g){return g.aplicable&&!g.conflictos&&g.fechaInicio>=sumar(hoy(),-29)&&g.fechaInicio<=hoy();}
$('google-delta-recientes').onclick=()=>{if(!planGoogle)return;revisionGoogle.seleccionarRecientes();aviso(gruposGoogle.size+' inventarios recientes sin conflictos seleccionados. Revisa la selección antes de incorporarla.');};
$('google-delta-aplicar').onclick=async()=>{if(!planGoogle||!gruposGoogle.size)return;const b=$('google-delta-aplicar');b.disabled=true;$('google-delta-recientes').disabled=true;$('google-delta-preparar').disabled=true;revisionGoogle.bloquear(true);try{const seleccion=[...gruposGoogle].sort();if(!operacionGoogle)operacionGoogle={id:crypto.randomUUID(),grupos:seleccion};const j=await api('/api/centro/trabajos',{operacionId:operacionGoogle.id,tipo:'GOOGLE_APLICAR',planId:planGoogle.planId,grupos:operacionGoogle.grupos,sincronizar:true,soloPublicar:true}),r=await esperarTrabajo(j.trabajoId);$('google-delta-resultado').replaceChildren(nodo('strong',r.incidencias.length?(r.gruposAplicados.length?'Incorporación con pendientes':'Revisión necesaria antes de incorporar'):'Incorporación confirmada'),nodo('p',r.inventariosNuevos+' inventarios nuevos · '+r.capturasAgregadas+' capturas agregadas · '+(r.estadosActualizados||0)+' estados actualizados · '+r.incidencias.length+' incidencias.'));$('google-delta-resultado').dataset.estado=r.incidencias.length?'revision':'confirmado';for(const x of r.incidencias)$('google-delta-resultado').append(nodo('p',x.codigo+' · '+x.motivo));for(const g of r.gruposAplicados){const link=nodo('p');link.append(enlace('Abrir '+g.codigo,'/ims?inventario='+g.inventarioId));if(g.eventoId)link.append(boton('Asignar líder y colaboradores',async()=>{await actualizar();const e=datos.eventos.find(e=>e.id===g.eventoId);if(!e)throw Error('La tarea no está disponible en esta sede.');$('dialog-conexiones').close();detalleEvento(e);}));$('google-delta-resultado').append(link);}revisionGoogle.confirmar(r);$('google-delta-resultado').scrollIntoView({block:'nearest'});$('google-delta-resultado').append(boton('Copiar resumen de incorporación',copiarIncorporacionGoogle));await esperarSincronizacion(j.trabajoId);await actualizar();await estadoFuentes();}catch(e){$('google-delta-resultado').textContent=e.message;$('google-delta-resultado').dataset.estado='error';}finally{b.disabled=!gruposGoogle.size;$('google-delta-recientes').disabled=!revisionGoogle.hayRecientes();$('google-delta-preparar').disabled=false;revisionGoogle.bloquear(false);}};


async function cargarDiagnosticoGoogle(){const b=$('google-diagnostico-actualizar');b.disabled=true;$('google-diagnostico-copiar').disabled=true;try{const r=await api('/api/centro/google/diagnostico');$('google-diagnostico-json').value=JSON.stringify(r,null,2);$('google-diagnostico-copiar').disabled=false;const ultimo=r.intentos[0];$('google-diagnostico-estado').textContent=ultimo?ultimo.estado+(ultimo.diagnostico?' · '+(ultimo.diagnostico.etapa||'RETORNO')+' · '+ultimo.diagnostico.codigo+' · '+ultimo.diagnostico.mensaje:''): 'Todavía no hay intentos registrados.';}catch(e){$('google-diagnostico-json').value='';$('google-diagnostico-estado').textContent=e.message;}finally{b.disabled=false;}}
$('google-diagnostico-actualizar').onclick=cargarDiagnosticoGoogle;
$('google-diagnostico-copiar').onclick=async()=>{const e=$('google-diagnostico-json');try{await navigator.clipboard.writeText(e.value);$('google-diagnostico-estado').textContent='Resumen de diagnóstico copiado.';}catch{e.focus();e.select();$('google-diagnostico-estado').textContent='Resumen seleccionado; utiliza Copiar.';}};

async function estadoFuentes(){if(!ctx?.perfil.permisos.administrar)return;try{const r=await api('/api/centro/sincronizacion');revisionGoogle.estadoIncorporacion(r.incorporacionGoogle?.aplicacion);const nombres={GOOGLE_ESTADOS:'Consulta automática de estados y agenda',GOOGLE_DELTA:'Lectura de inventarios Sheets',GOOGLE_APLICAR:'Incorporación de capturas Sheets',CENTRO_REVISION:'Lectura del cronograma y usuarios',CENTRO_APLICAR:'Incorporación del cronograma y usuarios',CALENDARIO_CAMBIO:'Actualización de evento Calendar',CALENDARIO_LOTE:'Sincronización de agenda Calendar',REPORTES_CLIENTES:'Publicación de reportes de clientes'};const leida=r.operaciones.find(x=>x.tipo==='GOOGLE_DELTA')?.ultimaConfirmacion,aplicada=r.operaciones.find(x=>x.tipo==='GOOGLE_APLICAR')?.ultimaConfirmacion;$('fuentes-ultimo').textContent='Lectura '+(leida?new Date(leida).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'sin confirmar')+' · incorporación '+(aplicada?new Date(aplicada).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'sin confirmar');tabla($('fuentes-estado'),['Proceso','Último estado','Última confirmación'],Object.entries(nombres).map(([tipo,nombre])=>{const j=r.operaciones.find(x=>x.tipo===tipo);return [nombre,estadoFuente(j,r.incorporacionGoogle),j?.ultimaConfirmacion?new Date(j.ultimaConfirmacion).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'Aún no confirmada'];}));}catch(e){$('fuentes-estado').textContent=e.message;}}
$('fuentes-actualizar').onclick=()=>void estadoFuentes();$('fuentes-revisar-google').onclick=async()=>{await abrirConexiones();document.getElementById('google-delta-preparar').closest('details')?.setAttribute('open','');document.getElementById('google-delta-preparar').scrollIntoView({block:'center'});};
let soloMiEquipo=false,actualizandoMonitor=false,monitorVisibles=[];
for(const id of ['monitor-dias','monitor-estado'])$(id).onchange=monitor;
function monitor(){
 if(!datos?.monitor)return;const m=datos.monitor,actor=estado.sesion.usuario.actorId,q=$('monitor-buscar').value.trim().toLocaleLowerCase('es'),mios=new Set(datos.eventos.filter(e=>e.responsable_id===actor||e.equipo.some(x=>x.actor_id===actor&&x.estado==='ACTIVO')).flatMap(e=>e.inventarios.map(i=>i.inventario_id))),rs=filtrarMonitor(m.inventarios,{hoy:m.fecha,dias:$('monitor-dias').value,estado:$('monitor-estado').value,buscar:q,equipo:soloMiEquipo?mios:null});
 $('monitor-metricas').replaceChildren(...[['Inventarios en esta vista',rs.length],['Referencias contadas hoy',rs.reduce((n,i)=>n+i.referenciasHoy,0)],['Pendientes C1',rs.reduce((n,i)=>n+i.lineas-i.contadas,0)]].map(([t,v])=>{const d=nodo('div',undefined,'monitor-metrica');d.append(nodo('small',t),nodo('strong',formatearCompacto(v)));d.title=String(v);return d;}));
 $('monitor-red').textContent=navigator.onLine?'En línea':'Sin conexión';$('monitor-alertas').replaceChildren(...rs.filter(i=>i.estado!=='CERRADO_SIN_CONSOLIDAR'&&i.contadas<i.lineas).slice(0,8).map(i=>nodo('p',i.codigo_operativo+' · '+(i.lineas-i.contadas)+' pendientes'+(!i.ultimaCaptura?' · Sin actividad registrada':''))));
 $('monitor-inventarios').replaceChildren(...rs.map(i=>{const a=enlace('','/ims?inventario='+i.id,'monitor-inventario');a.setAttribute('aria-label','Contar '+i.codigo_operativo);const circulo=nodo('span',i.porcentaje+'%','monitor-progreso');circulo.style.setProperty('--avance',i.porcentaje+'%');a.dataset.nivel=i.porcentaje>=100?'listo':i.porcentaje>0?'curso':'inicio';a.append(circulo,nodo('strong',i.cliente),nodo('small',i.codigo_operativo),nodo('span',i.estado==='CERRADO_SIN_CONSOLIDAR'?'Cerrado sin consolidar':i.estado==='EN_VALIDACION'?'Pre-entrega':'En conteo','monitor-estado'),nodo('small','Inicio '+fmt(String(i.fecha_inicio).slice(0,10))),nodo('small',i.contadas+' / '+i.lineas+' con C1'),nodo('small',i.ultimaCaptura?'Última captura '+new Date(i.ultimaCaptura).toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'}):'Sin actividad registrada en IMS'));return a;}));monitorVisibles=rs;if(!rs.length)$('monitor-inventarios').append(nodo('p','No hay inventarios para el periodo, estado y equipo seleccionados.'));$('monitor-rango').textContent='Vista de '+$('monitor-dias').selectedOptions[0].textContent.toLowerCase()+' · '+rs.length+' inventarios. Los cerrados sin consolidar se consultan por separado.';$('notificaciones-total').textContent=String(proximosAvisos().length);$('monitor-actualizado').textContent='Actualizado '+new Date(datos.actualizadoEn).toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'})+' · vista automática cada 15 s. El avance incluye ceros confirmados.';
}
$('monitor-buscar').oninput=monitor;$('monitor-mios').onclick=()=>{soloMiEquipo=!soloMiEquipo;$('monitor-mios').setAttribute('aria-pressed',String(soloMiEquipo));monitor();};$('monitor-copiar').onclick=async()=>{try{await navigator.clipboard.writeText(['ITSANET IMS · Monitor '+datos.monitor.fecha,...monitorVisibles.map(i=>i.cliente+' · '+i.codigo_operativo+' · '+i.contadas+'/'+i.lineas+' · '+i.porcentaje+'%')].join('\n'));aviso('Resumen copiado.');}catch{aviso('El navegador no permitió copiar el resumen.',true);}};
const refrescoMonitor=setInterval(async()=>{if(document.hidden||vista!=='dashboard'||!estado.sesion||!ctx||actualizandoMonitor||document.querySelector('dialog[open]')||document.activeElement?.matches('input,select,textarea'))return;actualizandoMonitor=true;try{await actualizar();}catch{$('monitor-red').textContent='Actualización pendiente';}finally{actualizandoMonitor=false;}},15000);window.addEventListener('pagehide',()=>clearInterval(refrescoMonitor),{once:true});

$('usuarios-buscar').oninput=()=>void usuarios().catch(fallo);$('usuarios-estado').onchange=()=>void usuarios().catch(fallo);
const cargarReporteCliente=instalarReportesClientes({contexto:()=>ctx,esperarTrabajo,encolar});

function proximosAvisos(){if(!datos||!ctx)return [];const id=estado.sesion.usuario.actorId;return datos.eventos.filter(e=>e.estado==='Pendiente'&&!e.responsable_id&&!e.responsable_nombre?.trim()&&!Number(e.avance)&&!e.equipo.some(q=>q.estado==='ACTIVO')&&!e.inventarios.length&&!e.cerradoSinConsolidar&&e.fecha_inicio>=hoy()&&e.fecha_inicio<=sumar(hoy(),7)&&(['ADMIN','COORDINADOR','LIDER'].includes(ctx.perfil.rol)||e.responsable_id===id||e.equipo.some(q=>q.actor_id===id&&q.estado==='ACTIVO'))).sort((a,b)=>a.fecha_inicio.localeCompare(b.fecha_inicio));}
$('notificaciones').onclick=()=>{const d=nodo('div');for(const e of proximosAvisos())d.append(boton(fmt(e.fecha_inicio)+' · '+e.cliente+' · '+e.titulo,()=>detalleEvento(e)));if(!d.children.length)d.append(nodo('p','No tienes conteos próximos en los siguientes siete días.'));d.append(nodo('p','El correo diario y la agenda de Google se activan desde Conexiones.'));detalle('Tus próximos conteos',d);};

$('google-lectura-programada').onchange=()=>{if($('google-lectura-programada').checked)$('google-hojas').checked=true;};

function matrizAnual(anclaLocal=ancla,modoLocal=modo,fuente=eventosAgenda(),destino=$('calendario'),titulo=$('periodo'),abrir=detalleEvento){const ancla=anclaLocal,modo=modoLocal;const year=ancla.slice(0,4),anual=modo==='anio',desde=anual?year+'-01-01':ancla.slice(0,7)+'-01',hasta=anual?year+'-12-31':sumar(new Date(Date.UTC(Number(year),Number(ancla.slice(5,7)),1,12)).toISOString().slice(0,10),-1),dias=Math.round((Date.parse(hasta)-Date.parse(desde))/86400000)+1,es=fuente.filter(e=>e.fecha_inicio<=hasta&&fin(e)>=desde),box=nodo('div',undefined,'matriz-anual');titulo.textContent=(anual?'Gantt anual · ':'Gantt del mes · ')+fmt(desde)+' – '+fmt(hasta)+' '+year;box.style.setProperty('--dias',String(dias));box.classList.toggle('matriz-mensual',!anual);const cab=nodo('div',undefined,'matriz-fila'),label=nodo('strong','Cliente / tarea'),fechas=nodo('div',undefined,'matriz-pista matriz-dias');cab.append(label,fechas);for(let d=0;d<dias;d++){const fecha=sumar(desde,d),s=nodo('span',fecha.slice(8));s.title=fecha;s.className=fecha===hoy()?'matriz-hoy':'';if(fecha===hoy()){s.setAttribute('aria-current','date');s.title='Hoy · '+fecha;}fechas.append(s);}const mr=nodo('div',undefined,'matriz-fila'),ml=nodo('strong',anual?year:desde.slice(0,7)),mt=nodo('div',undefined,'matriz-pista matriz-meses');for(let i=0;i<12;i++){const ini=year+'-'+String(i+1).padStart(2,'0')+'-01',finm=sumar(new Date(Date.UTC(Number(year),i+1,1,12)).toISOString().slice(0,10),-1);if(ini>hasta||finm<desde)continue;const m=nodo('strong',mesesCortos[i]);m.style.gridColumn=(Math.max(0,Math.round((Date.parse(ini)-Date.parse(desde))/86400000))+1)+' / '+(Math.min(dias,Math.round((Date.parse(finm)-Date.parse(desde))/86400000)+1)+1);mt.append(m);}mr.append(ml,mt);if(anual)box.append(mr);box.append(cab);for(const e of es){const row=nodo('div',undefined,'matriz-fila'),l=identidadAgenda(e,abrir),track=nodo('div',undefined,'matriz-pista'),a=Math.max(0,Math.round((Date.parse(e.fecha_inicio)-Date.parse(desde))/86400000)),b=Math.min(dias,Math.round((Date.parse(fin(e))-Date.parse(desde))/86400000)+1),bar=boton(b-a<3?(e.estado==='Entregado'?'✓':'●'):e.estado==='Entregado'?'100%':e.estado,()=>abrir(e),'matriz-barra '+(e.estado==='Entregado'?'entregado':e.estado==='Pausado'?'pausado':e.estado==='En curso'?'en-curso':fin(e)<hoy()?'vencido':'rango'));const diaHoy=Math.round((Date.parse(hoy())-Date.parse(desde))/86400000);if(diaHoy>=0&&diaHoy<dias){track.classList.add('pista-con-hoy');track.style.setProperty('--hoy-x',(diaHoy*100/dias)+'%');track.style.setProperty('--hoy-ancho',(100/dias)+'%');}bar.style.gridColumn=(a+1)+' / '+(b+1);bar.title=e.estado+' · '+e.fecha_inicio+' – '+fin(e)+' · '+e.titulo;bar.setAttribute('aria-label',e.cliente+' · '+bar.title);l.title=e.cliente+' · '+e.titulo+' · '+(e.responsable_nombre||'Sin responsable');track.append(bar);row.append(l,track);box.append(row);}destino.replaceChildren(box);if(!es.length)destino.append(nodo('p','No hay tareas en este periodo.'));}

let planCentro=null,operacionCentro=null;
function abrirMigracionCentro(){planCentro=null;operacionCentro=null;$('centro-migracion-aplicar').disabled=true;$('centro-migracion-resumen').textContent='';$('centro-migracion-muestra').replaceChildren();$('centro-migracion-resultado').textContent='';$('centro-migracion-anio').value=hoy().slice(0,4);opciones($('centro-migracion-sedes'),ctx.perfil.sedes);for(const o of $('centro-migracion-sedes').options)o.selected=true;$('dialog-migracion-centro').showModal();}
$('revisar-centro').onclick=abrirMigracionCentro;$('usuarios-migrar').onclick=abrirMigracionCentro;
$('centro-migracion-leer').onclick=async()=>{const b=$('centro-migracion-leer');b.disabled=true;planCentro=null;operacionCentro=null;$('centro-migracion-aplicar').disabled=true;$('centro-migracion-resumen').textContent='Leyendo el cronograma y los perfiles actuales de Google…';try{const j=await api('/api/centro/trabajos',{operacionId:crypto.randomUUID(),tipo:'CENTRO_REVISION',anio:$('centro-migracion-anio').value}),r=await esperarTrabajo(j.trabajoId);planCentro=r.planId;$('centro-migracion-resumen').textContent=r.tareas.length+' tareas · '+r.usuarios.length+' cuentas de origen · '+r.incidencias.length+' incidencias. No se han modificado datos.';const t=nodo('div');tabla(t,['Cliente','Tarea','Inicio','Estado','Acción','Motivo'],r.tareas.map(x=>[x.cliente,x.titulo,x.fechaInicio,x.estado,x.accion,x.motivo||'']));const u=nodo('div');u.append(nodo('h3','Cuentas existentes y nuevas'));const ut=nodo('div');u.append(ut);tabla(ut,['Nombre','Correo','Rol','Acción'],r.usuarios.map(x=>[x.nombre,x.correo,x.rol,x.accion]));$('centro-migracion-muestra').replaceChildren(t,u);$('centro-migracion-aplicar').disabled=false;}catch(e){$('centro-migracion-resumen').textContent=e.message;}finally{b.disabled=false;}};
$('centro-migracion-aplicar').onclick=async()=>{if(!planCentro)return;const b=$('centro-migracion-aplicar'),s={planId:planCentro,cronograma:$('centro-migracion-cronograma').checked,usuarios:$('centro-migracion-usuarios').checked,sedesUsuarios:[...$('centro-migracion-sedes').selectedOptions].map(x=>x.value)};b.disabled=true;try{if(!operacionCentro||JSON.stringify(operacionCentro.s)!==JSON.stringify(s))operacionCentro={id:crypto.randomUUID(),s};const j=await api('/api/centro/trabajos',{operacionId:operacionCentro.id,tipo:'CENTRO_APLICAR',...s}),r=await esperarTrabajo(j.trabajoId);$('centro-migracion-resultado').textContent=r.eventosNuevos+' tareas nuevas · '+r.eventosActualizados+' actualizadas · '+r.usuariosNuevos+' cuentas nuevas pendientes de clave · '+r.usuariosExistentesConservados+' cuentas existentes conservadas · '+r.incidencias.length+' incidencias. Revisa Usuarios para restablecer las claves pendientes y activar las cuentas.';if(r.incidencias.length){const t=nodo('div');tabla(t,['Fila / tarea','Motivo'],r.incidencias.map(x=>[x.fila||x.eventoId||'',x.codigo]));$('centro-migracion-resultado').append(t);}await actualizar();await usuarios();}catch(e){$('centro-migracion-resultado').textContent=e.message;}finally{b.disabled=false;}};

async function copiarIncorporacionGoogle(){try{const r=await api('/api/centro/sincronizacion'),texto=JSON.stringify(r.incorporacionGoogle,null,2);await navigator.clipboard.writeText(texto);aviso('Resumen de revisión e incorporación copiado. No incluye claves ni filas de inventario.');}catch(e){fallo(e);}}
$('fuentes-copiar-incorporacion').onclick=copiarIncorporacionGoogle;

// Consulta administrativa: sin aplicar planes, cambiar estados ni enviar avisos.
$('fuentes-cierre').onclick=async()=>{
 const b=$('fuentes-cierre');b.disabled=true;
 try{
  const r=await api('/api/centro/cierre'),d=nodo('div'),cuentas=r.cuentasOperacion;
  d.append(nodo('p',r.pendientes.length?r.pendientes.length+' puntos requieren atención antes del cierre.':'Los datos y accesos consultados no muestran pendientes. Falta confirmar la validación en campo.'),
   nodo('p','Periodo: '+r.periodo.desde+' a '+r.periodo.hasta+' · '+cuentas.lideresActivos+' líderes activos · '+cuentas.operariosActivos+' operarios activos · '+cuentas.conAccesoDeCaptura+' personas con acceso a captura.'),
   nodo('p','Capturas locales del periodo: C1 '+r.capturasLocales30Dias.c1+' · C2 '+r.capturasLocales30Dias.c2+' · C3 '+r.capturasLocales30Dias.c3+'. Las incorporaciones de Google se consultan por separado.'));
  const aplicada=r.google.aplicacion;d.append(nodo('p',aplicada?'Último intento de incorporación Google: '+aplicada.estado+' · '+aplicada.inventariosNuevos+' inventarios nuevos · '+aplicada.capturasAgregadas+' capturas agregadas.':'No hay una incorporación de Google registrada.'));
  const pendientes=nodo('div');tabla(pendientes,['Pendiente','Acción'],r.pendientes.map(x=>[x.cantidad?x.cantidad+(x.cantidad===1?' caso':' casos'):'Por confirmar',x.accion]));d.append(pendientes,nodo('h3','Inventarios recientes y equipo habilitado'));
  const recientes=nodo('div');tabla(recientes,['Sede','Inventario','Estado','Asignación'],r.recientes.map(i=>[i.sede,i.codigo,i.borrador?'Stock pendiente':({EN_PROCESO:'En conteo',EN_VALIDACION:'En validación'}[i.estado]||i.estado),i.clientesSinLider||i.clientesSinEquipoHabilitado?i.clientesSinLider+(i.clientesSinLider===1?' cliente sin líder':' clientes sin líder')+' · '+i.clientesSinEquipoHabilitado+' sin equipo habilitado':'Equipo habilitado para todos los clientes']));d.append(recientes);
  if(r.google.revision?.fuentesPendientesDeIniciar)d.append(nodo('p',r.google.revision.fuentesPendientesDeIniciar+' fuentes pendientes de iniciar se conservan separadas.'));
  if(r.google.conflictosAnteriores)d.append(nodo('p',r.google.conflictosAnteriores+' conflictos de inventarios anteriores se conservan para revisión separada.'));
  if(r.google.periodoReciente.comprobacion==='INCOMPLETA_POR_FUENTES_NO_CONFIRMADAS')d.append(nodo('p','La lectura es parcial: que no aparezcan novedades no confirma que todos los archivos estén incorporados.'));
  if(r.google.revision?.detalleIncidencias?.length){d.append(nodo('h3','Fuentes que requieren atención'));const t=nodo('div');tabla(t,['Fila del panel','Estado HTTP','Acción'],r.google.revision.detalleIncidencias.map(i=>[i.filaPanel||'Sin referencia',i.http||i.codigo,i.accion]));d.append(t);}
  d.append(nodo('p',r.validacionEnCampo));const copiar=nodo('button','Copiar informe para soporte');copiar.type='button';copiar.onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(r,null,2));aviso('Informe de cierre copiado. No incluye contraseñas ni datos de conexión.');}catch(e){fallo(e);}};d.append(copiar);detalle('Cierre operativo',d);
 }catch(e){fallo(e);}finally{b.disabled=false;}
};

function abrirSeccionConexiones(id){
 document.querySelector('.conexiones-cuerpo').scrollTop=0;
 for(const b of document.querySelectorAll('[data-conexion]')){const activo=b.dataset.conexion===id;b.setAttribute('aria-selected',String(activo));b.tabIndex=activo?0:-1;document.getElementById(b.getAttribute('aria-controls')).hidden=!activo;}
}
for(const b of document.querySelectorAll('[data-conexion]')){b.onclick=()=>abrirSeccionConexiones(b.dataset.conexion);b.onkeydown=e=>{const tabs=[...document.querySelectorAll('[data-conexion]')],i=tabs.indexOf(b);let siguiente;if(e.key==='ArrowRight')siguiente=tabs[(i+1)%tabs.length];if(e.key==='ArrowLeft')siguiente=tabs[(i+tabs.length-1)%tabs.length];if(e.key==='Home')siguiente=tabs[0];if(e.key==='End')siguiente=tabs.at(-1);if(siguiente){e.preventDefault();siguiente.click();siguiente.focus();}};}

document.addEventListener('ims:conexiones',e=>{if(ctx?.perfil.permisos.administrar)abrirConexiones(e.detail?.seccion==='cuenta'?'cuenta':'inventarios').catch(fallo);});

async function recuperarRevisionGoogle(){const epoca=epocaGoogle;try{const r=await api('/api/centro/revision-google');if(epoca!==epocaGoogle||leyendoGoogle||!r.lectura)return;planGoogle=r.lectura;revisionGoogle.cargar(r.lectura,r);if(!$('conexion-panel-inventarios').hidden)document.querySelector('.conexiones-cuerpo').scrollTop=0;$('google-delta-recientes').disabled=!revisionGoogle.hayRecientes();}catch(e){if(epoca===epocaGoogle&&!leyendoGoogle)$('google-delta-resumen').textContent='La última lectura no está disponible para esta cuenta. Puedes preparar una consulta nueva.';}}

function estadoFuente(j,google){if(!j)return 'Sin ejecución registrada';if(j.estado!=='COMPLETO')return ({PENDIENTE:'En cola',EJECUTANDO:'En curso',ERROR:'Requiere revisión',CANCELADO:'Cancelado'})[j.estado]||j.estado;if(j.tipo==='GOOGLE_DELTA'){const r=google?.revision;return r?.alcance==='ARCHIVOS_PRIORITARIOS'?'Revisión de archivos prioritarios · '+(r.archivosConfirmados??'—')+' confirmados. Usa Revisar Google para consultar el panel completo.':r?.otrasIncidencias?'Lectura parcial · '+r.otrasIncidencias+' fuentes por verificar':'Lectura completa · '+(r?.archivosConfirmados??'—')+' archivos · '+(google?.periodoReciente.gruposConConflictos||0)+' inventarios recientes por revisar';}if(j.tipo==='GOOGLE_APLICAR')return j.incidencias?'Incorporación con '+j.incidencias+' incidencias pendientes':'Incorporación confirmada · '+(j.capturasAgregadas??0)+' capturas';return j.incidencias?'Finalizado con '+j.incidencias+' avisos':'Completado';}

// Creación dentro del Centro: conserva agenda y filtros mientras se prepara el inventario.
const crearDialog=nodo('dialog',undefined,'crear-workspace');crearDialog.id='dialog-crear-inventario';crearDialog.setAttribute('aria-label','Crear inventario en el Centro de Mando');const crearBarra=nodo('div',undefined,'crear-workspace-barra'),crearCerrar=boton('Volver al Centro',()=>crearDialog.close()),crearFrame=nodo('iframe');crearFrame.title='Crear inventario · UIO / GYE';crearFrame.id='crear-inventario-frame';crearBarra.append(nodo('strong','Preparar inventario'),crearCerrar);crearDialog.append(crearBarra,crearFrame);document.body.append(crearDialog);let crearRuta='';
document.addEventListener('click',e=>{const a=e.target.closest('a');if(!a||e.ctrlKey||e.metaKey||e.shiftKey)return;const u=new URL(a.href,location.origin);if(u.origin!==location.origin||u.pathname!=='/crear'||!ctx?.perfil.permisos.crear)return;e.preventDefault();u.searchParams.set('integrado','1');const ruta=u.pathname+u.search;if(crearRuta!==ruta){crearFrame.src=ruta;crearRuta=ruta;}crearDialog.showModal();},true);
window.addEventListener('message',e=>{if(e.origin!==location.origin||e.source!==crearFrame.contentWindow)return;if(e.data?.tipo==='ims:crear-cerrar'){crearDialog.close();return;}if(e.data?.tipo==='ims:creado'&&/^[a-f0-9-]{36}$/.test(e.data.inventarioId)){crearDialog.close();location.href=(e.data.borrador?'/operacion':'/ims')+'?inventario='+e.data.inventarioId;}});

const ventanaConteo=$('dialog-conteo'),terminalConteo=ventanaConteo.querySelector('iframe');
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==terminalConteo.contentWindow||!ventanaConteo.open)return;
 if(e.data?.tipo==='ims:salida')location.reload();
 if(e.data?.tipo==='ims:ir-perfil'){ventanaConteo.close();mostrarVista('perfil');}
});
document.addEventListener('click',e=>{
 const a=e.target.closest('a');
 if(!a||a.id==='conteo-pestana'||e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
 const url=new URL(a.href,location.href);
 if(url.origin!==location.origin||url.pathname!=='/ims')return;
 e.preventDefault();terminalConteo.src=url.href;$('conteo-pestana').href=url.href;ventanaConteo.showModal();
});
function puedeCerrarTerminal(){
 return terminalConteo.contentDocument?.dispatchEvent(new Event('ims:cerrar-ventana',{cancelable:true}))!==false;
}
$('conteo-cerrar').onclick=()=>{if(puedeCerrarTerminal())ventanaConteo.close();else avisoTerminal();};
function avisoTerminal(){terminalConteo.contentWindow.alert('Termina o cancela la captura abierta antes de cerrar esta ventana.');}
ventanaConteo.addEventListener('cancel',e=>{if(!puedeCerrarTerminal()){e.preventDefault();avisoTerminal();}});
ventanaConteo.addEventListener('close',()=>terminalConteo.removeAttribute('src'));
$('conteo-pestana').addEventListener('click',e=>{
 if(!puedeCerrarTerminal()){e.preventDefault();avisoTerminal();return;}
 const url=new URL(terminalConteo.contentWindow.location.href);
 if(url.origin===location.origin&&url.pathname==='/ims')e.currentTarget.href=url.href;
 setTimeout(()=>ventanaConteo.close(),0);
});

function correoInventario(inventario){
 const dialog=nodo('dialog'),form=nodo('form'),tipo=nodo('select'),destino=nodo('input'),referencia=nodo('input'),enviar=nodo('button','Enviar con reporte adjunto'),cerrar=nodo('button','Cerrar'),estado=nodo('p');
 tipo.append(new Option('Inicio del inventario','INICIO'),new Option('Entrega del inventario','ENTREGA'));
 destino.type='email';destino.required=true;referencia.type='url';referencia.placeholder='https://…';cerrar.type='button';cerrar.onclick=()=>dialog.close();
 for(const [texto,input] of [['Comunicación',tipo],['Correo destinatario',destino],['Enlace al correo de la orden o entrega',referencia]]){const label=nodo('label',texto);label.append(input);form.append(label);}
 form.prepend(nodo('h2',inventario.codigo));form.append(estado,enviar,cerrar);dialog.append(form);document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 const operacionId=crypto.randomUUID();
 form.onsubmit=async event=>{event.preventDefault();enviar.disabled=true;try{
  const r=await api('/api/centro/trabajos',{operacionId,tipo:'REPORTE',inventarios:[inventario.id],destinatarios:[destino.value.trim().toLowerCase()],comunicacion:tipo.value,referencia:referencia.value.trim()});
  estado.textContent='Preparando el reporte y enviando…';await esperarTrabajo(r.trabajoId);estado.textContent='Envío confirmado. La referencia queda registrada en el trabajo.';
 }catch(e){estado.textContent=e.message;enviar.disabled=false;}};
}

async function actualizarMetricas(){
 if(!ctx?.perfil.permisos.administrar)return actualizar();
 const b=$('actualizar');b.disabled=true;
 try{
  await actualizar();
  const configuracion=await api('/api/centro/google/configuracion');
  if(!configuracion.conexiones.some(c=>c.tipo==='GOOGLE_CALENDAR'&&c.hojasLectura)){
   aviso('Métricas IMS actualizadas. Autoriza la lectura de Google en Validación y conexiones para actualizar sus fuentes.');return;
  }
  const j=await encolar('GOOGLE_ESTADOS',{sincronizar:true,urgente:true,anio:hoy().slice(0,4)});
  const pendientes=await esperarSincronizacion(j.trabajoId);
  await actualizar();await estadoFuentes();
  aviso(pendientes?'Actualización terminada con '+pendientes+' incidencias para revisar en Validación y conexiones.':'Inventarios, cronograma y métricas actualizados.');
 }finally{b.disabled=false;}
}

async function esperarSincronizacion(id){
  let pendientes=0;
  const hasta=Date.now()+30*60*1000;
  while(id){
   if(Date.now()>hasta)throw Error('La actualización continúa en segundo plano. Consulta Trabajos y descargas.');
   const t=await api('/api/centro/trabajos/'+id);
   aviso(({GOOGLE_ESTADOS:'Consultando estados y agenda de Google',GOOGLE_DELTA:'Leyendo inventarios y métricas de Google',GOOGLE_APLICAR:'Actualizando inventarios',CENTRO_REVISION:'Revisando cronograma',CENTRO_APLICAR:'Actualizando cronograma',PUBLICACION:'Consolidando métricas',PANEL_METRICAS:'Actualizando indicadores del panel madre',REPORTES_CLIENTES:'Actualizando reportes de clientes en Sheets'})[t.tipo]||'Actualizando fuentes…');
   if(['ERROR','CANCELADO'].includes(t.estado))throw Error(t.resultado?.mensaje||'La actualización no se completó. Revisa Trabajos y descargas.');
   if(t.estado==='COMPLETO'&&t.resultado.sincronizacionContinuada){
    if(t.resultado.errorSincronizacion)throw Error(t.resultado.errorSincronizacion);
    pendientes+=(t.resultado.incidencias||[]).length;
    pendientes+=(t.resultado.grupos||[]).filter(g=>g.conflictos||g.bloqueo||g.entregaPendiente).length;
    id=t.resultado.siguienteTrabajo;
   }else await new Promise(r=>setTimeout(r,1500));
  }
  return pendientes;
}

function camposEntrega(){const form=nodo('div'),asunto=nodo('input'),justificacion=nodo('textarea');asunto.maxLength=500;justificacion.maxLength=2000;for(const [t,x] of [['Asunto del correo de entrega (opcional)',asunto],['Justificación sin correo (opcional)',justificacion]]){const l=nodo('label',t);l.append(x);form.append(l);}form.append(nodo('small','Se conservará en la auditoría. Registrar el asunto no envía un correo.'));return {form,valores:()=>({asuntoEntrega:asunto.value,justificacionEntrega:justificacion.value})};}
async function gestionarEstadoInventario(i){
 const r=await api('/api/operacion/inventarios/'+i.id),inv=r.inventario,d=nodo('form'),destino=nodo('select'),fecha=nodo('input'),confirmacion=nodo('input'),ev=camposEntrega();
 const permitidos={EN_PROCESO:[['ENTREGADO','Entregado'],['EN_VALIDACION','Pre-entrega']],EN_VALIDACION:[['EN_PROCESO','En proceso'],['ENTREGADO','Entregado']],ENTREGADO:[['EN_PROCESO','Reabrir en proceso'],['EN_VALIDACION','Reabrir pendiente']]};
 if(!permitidos[inv.estado]||!inv.perfiles.every(p=>p.rol==='SUPERVISOR'))throw Error('Este inventario no admite cambios de estado para tu cuenta.');
 destino.setAttribute('aria-label','Estado');opciones(destino,permitidos[inv.estado].map(([id,nombre])=>({id,nombre})));fecha.type='date';fecha.value=hoy();confirmacion.type='checkbox';const l=nodo('label','Confirmo entregar con líneas pendientes después de revisar los resultados');l.prepend(confirmacion);
 const estadoLabel=nodo('label','Estado');estadoLabel.append(destino);const fechaLabel=nodo('label','Fecha de entrega');fechaLabel.append(fecha);const bloque=nodo('div');bloque.append(fechaLabel,ev.form,l);destino.onchange=()=>{bloque.hidden=destino.value!=='ENTREGADO';};destino.onchange();const motivo=nodo('textarea');motivo.required=inv.estado==='ENTREGADO';motivo.minLength=10;motivo.maxLength=2000;motivo.placeholder='Motivo de reapertura · conserva las capturas';motivo.hidden=inv.estado!=='ENTREGADO';const feedback=nodo('p');feedback.setAttribute('role','alert');const guardar=nodo('button','Guardar estado','principal');guardar.type='submit';
 d.append(nodo('p',inv.codigo+' · '+inv.estado),estadoLabel,bloque,motivo,nodo('p','El líder decide la entrega con los resultados actuales. Las diferencias quedan para auditoría y no bloquean la consolidación.'),enlace('Revisar análisis','/ims?inventario='+i.id+'&vista=analisis'),feedback,guardar);
 d.onsubmit=async e=>{e.preventDefault();guardar.disabled=true;try{const body={inventarioId:i.id,versionEsperada:inv.version,estado:destino.value};if(inv.estado==='ENTREGADO')body.motivo=motivo.value;if(destino.value==='ENTREGADO')Object.assign(body,ev.valores(),{fechaEntrega:fecha.value,confirmarIncompleto:confirmacion.checked});try{await mutar('/api/operacion/estado',body);}catch(err){
 if(err.codigo!=='PREENTREGA_REQUERIDA')throw err;
 if(confirm(err.message)){body.confirmarDiferencias=true;body.confirmarIncompleto=true;await mutar('/api/operacion/estado',body);}
 else if(inv.estado!=='EN_VALIDACION'){body.estado='EN_VALIDACION';await mutar('/api/operacion/estado',{inventarioId:i.id,versionEsperada:inv.version,estado:body.estado});}
 else body.estado='EN_VALIDACION';
 }$('dialog-detalle').close();await actualizar();aviso(body.estado==='EN_VALIDACION'?'Pre-entrega · fuera del consolidado de entregados.':'Estado registrado con auditoría.');}catch(err){feedback.textContent=err.message;fallo(err);}finally{guardar.disabled=false;}};detalle('Cambiar estado del inventario',d);
}

function porcentajePanel(v){if(v==null||v==='')return '—';const s=String(v).trim().replace(/\s*%$/,'').replace(',','.');return /^-?\d+(?:\.\d{1,9})?$/.test(s)?formatearCantidad(s)+' %':String(v);}

function asignarResponsable(e){const form=nodo('form'),selector=nodo('select'),label=nodo('label','Responsable del inventario'),error=nodo('p');selector.required=true;selector.setAttribute('aria-label','Responsable del inventario');opciones(selector,ctx.personas.filter(p=>p.activo&&p.sedes.includes(e.sede)).map(p=>({id:p.actor_id,nombre:p.nombre+' · '+p.correo})), 'Selecciona una persona');selector.value=e.responsable_id||'';label.append(selector);form.append(label,nodo('p','Actualiza la asignación y conserva el estado y los conteos registrados.'),error,nodo('button','Guardar responsable','principal'));form.onsubmit=async ev=>{ev.preventDefault();try{await mutar('/api/centro/responsable',{eventoId:e.id,version:e.version,responsableId:selector.value});$('dialog-detalle').close();await actualizar();}catch(err){error.textContent=err.message;}};detalle('Asignar responsable · '+e.cliente,form);}

const inventariosAncla=document.createComment('inventarios en panel');$('historial-inventarios').before(inventariosAncla);
function ampliarInventarios(){$('historial-inventarios').open=true;$('inventarios-contenido').append($('historial-inventarios'));if(!$('dialog-inventarios').open)$('dialog-inventarios').showModal();}
$('inventarios-nav').onclick=ampliarInventarios;$('inventarios-ampliar').onclick=ampliarInventarios;$('inventarios-cerrar').onclick=()=>$('dialog-inventarios').close();$('dialog-inventarios').onclose=()=>inventariosAncla.after($('historial-inventarios'));for(const id of ['panel-estado','panel-responsable'])$(id).onchange=archivos;

function estadoAuditoria(t){return nodo('span',t.replaceAll('_',' '),'audit-pill '+(['CONFIRMADO','CONSOLIDADO'].includes(t)?'confirmado':t==='INCIDENCIA'?'error':'pendiente'));}
async function abrirAuditoriaInventarios(){try{const r=await api('/api/centro/auditoria-inventarios'),d=nodo('div');d.append(nodo('p',r.nota));const box=nodo('div');tabla(box,['Sede','Cliente','Inventario','Estado','Consolidación IMS','Incidencias','Sheets','Última confirmación','Explicación / acción'],r.inventarios.map(i=>[i.sede,i.cliente,enlace(i.codigo,'/ims?inventario='+i.id+'&vista=analisis'),estadoAuditoria(i.estado),estadoAuditoria(i.consolidacion),i.incidencias,estadoAuditoria(i.sheets),i.sheetsFecha||i.publicadoEn||'—',i.explicacion]));d.append(box);detalle('Auditoría de consolidación por inventario',d);}catch(e){fallo(e);}}
function observarInventario(i){const d=nodo('dialog'),form=nodo('form'),h=nodo('h2','Seguimiento de '+i.codigo),txt=nodo('textarea'),responsable=nodo('input'),guardar=boton('Guardar observación',()=>{}),cerrar=boton('Cancelar',()=>d.close()),err=nodo('p');d.className='ajuste-dialog';txt.setAttribute('aria-label','Observación del inventario');txt.placeholder='Explica la diferencia o por qué queda pendiente el ajuste';txt.required=true;txt.minLength=10;txt.maxLength=4000;txt.value=i.observacion?.observacion||'';responsable.setAttribute('aria-label','Responsable del seguimiento');responsable.placeholder='Responsable del seguimiento';responsable.required=true;responsable.maxLength=255;responsable.value=i.observacion?.responsable||'';guardar.type='submit';form.append(h,txt,responsable,err,guardar,cerrar);form.onsubmit=async e=>{e.preventDefault();guardar.disabled=true;try{await mutar('/api/centro/observacion-inventario',{inventarioId:i.id,version:i.observacion?.version||'',observacion:txt.value,responsable:responsable.value});d.close();await actualizar();}catch(e){err.textContent=e.message;}finally{guardar.disabled=false;}};d.append(form);d.onclose=()=>d.remove();document.body.append(d);d.showModal();}

const auditarInventarios=boton('Auditoría de consolidación',()=>void abrirAuditoriaInventarios());$('inventarios-ampliar').after(auditarInventarios);document.addEventListener('ims:sesion',()=>{auditarInventarios.hidden=!ctx?.perfil?.permisos.exportar;});

async function comprobarAgenda(e){
 const d=nodo('div');d.append(nodo('p','Consultando el evento en Google y los trabajos de correo…'));detalle('Calendar y recordatorios · '+e.titulo,d);
 try{
  const r=await api('/api/centro/agenda-diagnostico?evento='+encodeURIComponent(e.id));d.replaceChildren();
  d.append(nodo('p',r.nota),nodo('p','Comprobado: '+new Date(r.consultadoEn).toLocaleString('es-EC')),nodo('h3','Google Calendar'));
  d.append(nodo('p',r.calendar.error||(!r.calendar.encontrado?'Evento no encontrado en Google.':r.calendar.cancelado?'Evento cancelado en Google.':'Evento encontrado en Google.')));
  if(!r.calendar.error)d.append(nodo('p','Sincronización automática: '+(r.calendar.automatico?'activa':'inactiva')+' · Avisos al equipo: '+(r.calendar.notificarEquipo?'activos':'inactivos')+' · Líderes por defecto al invitar al equipo · Coordinadores y administradores de sede: '+(r.calendar.invitarMandos&&r.calendar.notificarEquipo?'incluidos':'solo asignados')));
  const faltan=r.calendar.faltantes||[];
  if(r.calendar.encontrado&&!r.calendar.cancelado&&faltan.length){
   d.append(nodo('p','Faltan '+faltan.length+' de '+r.equipo.length+' invitados previstos.','error'));
   if(r.calendar.notificarEquipo&&r.estado!=='Entregado'){
    const reparar=nodo('button','Sincronizar e invitar al equipo','principal'),estado=nodo('p');
    reparar.onclick=async()=>{
     if(!confirm('Google notificará cambios al equipo de esta tarea. ¿Sincronizar el evento?'))return;
     reparar.disabled=true;estado.textContent='Comprobando la sincronización…';
     try{const j=await encolar('CALENDARIO',{eventoId:e.id});await esperarTrabajo(j.trabajoId);await comprobarAgenda(e);}
     catch(err){estado.textContent=err.message+' Actualiza la comprobación antes de repetir.';}
    };
    d.append(reparar,estado);
   }
  }
  const t=nodo('div',undefined,'scroll');d.append(t);const nombres={accepted:'Aceptada',declined:'Rechazada',tentative:'Tentativa',needsAction:'Pendiente de respuesta'};
  tabla(t,['Destinatario de Calendar','Correo','Invitación en Google'],r.equipo.map(u=>{const a=r.calendar.invitados?.find(a=>a.correo?.toLowerCase()===u.correo.toLowerCase());return [u.nombre,u.correo,r.calendar.error?'Sin verificar':a?(nombres[a.respuesta]||a.respuesta):'No figura como invitado'];}));
  d.append(nodo('h3','Correos de recordatorio'),nodo('p',r.correo.configurado?'Canal: '+r.correo.canal+' · Automáticos: '+(r.correo.automaticos?'activos':'inactivos'):'No hay un canal de correo configurado.'));
  d.append(nodo('p','Destinatarios predeterminados: '+(r.asignados.join(', ')||'sin destinatarios activos')+'.'),
   nodo('p',!r.requiereInicio?'Aviso de inicio desactivado por asignación, avance o cierre.':'Periodo automático: '+r.correo.desde+' a '+r.correo.hasta+(r.estado==='Entregado'?' · Tarea entregada':r.correo.enPeriodo?' · Dentro del periodo':' · Fuera del periodo')));
  if(!r.trabajos.some(x=>x.tipo==='RECORDATORIO'))d.append(nodo('p','No aparecen recordatorios en los últimos trabajos de esta tarea.'));
  if(r.asignados.length&&r.estado!=='Entregado')d.append(boton('Preparar recordatorio',()=>recordatorio(e)));
  d.append(nodo('h3','Historial de Calendar y correo'));
  const j=nodo('div',undefined,'scroll');d.append(j);tabla(j,['Tipo','Estado','Fecha','Confirmación','Destinatarios confirmados'],r.trabajos.map(x=>[x.tipo,x.estado,x.fecha,x.omitido?'Omitido':x.enviado?'Envío confirmado por proveedor':x.sincronizado?'Calendar sincronizado':'Sin confirmación de envío',x.destinatarios?.join(', ')||'No registrados en este trabajo']));
  if(!r.trabajos.length)d.append(nodo('p','No hay trabajos individuales registrados para este evento. La consulta remota también detecta eventos sincronizados por lote.'));
  d.append(boton('Actualizar comprobación',()=>comprobarAgenda(e)),boton('Volver a la tarea',()=>detalleEvento(e)));
 }catch(err){d.replaceChildren(nodo('p',err.message));}
}

async function abrirConsolidadoMysql(lectura=null){
 const alcance=lectura||ctx;
 const dialog=nodo('dialog',undefined,'consolidado-modal');dialog.setAttribute('aria-label','Consolidado diario de inventarios');
 const titulo=nodo('h2','Inventarios consolidados · MySQL'),estadoCorte=nodo('p'),form=nodo('form',undefined,'barra'),lista=nodo('div',undefined,'consolidado-hoja'),nav=nodo('div',undefined,'barra');
 const sede=nodo('select'),cliente=nodo('select'),resultado=nodo('select'),columna=nodo('select'),buscar=nodo('input');
 sede.setAttribute('aria-label','Sede');cliente.setAttribute('aria-label','Cliente');resultado.setAttribute('aria-label','Estado del inventario');columna.setAttribute('aria-label','Columna para filtrar');buscar.setAttribute('aria-label','Texto a buscar en todo el consolidado');buscar.placeholder='Buscar en todas las filas';buscar.maxLength=200;
 opciones(sede,alcance.perfil.sedes,'Todas mis sedes');opciones(cliente,alcance.clientes,'Todos los clientes');opciones(resultado,['EN_PROCESO','EN_VALIDACION','ENTREGADO'],'Todos los estados');
 const aplicar=nodo('button','Aplicar filtros');aplicar.type='submit';const cerrar=boton('Cerrar',()=>dialog.close());
 form.append(sede,cliente,resultado,columna,buscar,aplicar);dialog.append(titulo,cerrar,nodo('p','Corte diario a las 18:00 Ecuador · lectura de MySQL · filtros sobre todas las filas, no solo la página visible.'),form,estadoCorte,lista,nav);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.querySelectorAll('table').forEach(t=>t.dispatchEvent(new Event('ims:limpiar-tabla')));dialog.remove();},{once:true});dialog.showModal();
 if(lectura){
  cliente.value=lectura.clientes[0].id;cliente.disabled=true;
  resultado.value='ENTREGADO';resultado.disabled=true;
  titulo.textContent=lectura.clientes[0].nombre+' · Inventarios entregados';
  if(lectura.descarga)form.append(lectura.descarga);
  form.append(boton('Limpiar filtros',()=>{columnasFiltro={};buscar.value='';novedades.checked=false;sede.value='';ordenar='';return cargar(true);}));
  buscar.oninput=()=>{clearTimeout(timerColumnas);timerColumnas=setTimeout(()=>{if(dialog.open)void cargar(true);},400);};
 }
 let pagina=0,cursores=[null],corte=null,seq=0,ordenar='',direccion='ASC',columnasFiltro={},timerColumnas;const novedades=nodo('input');novedades.type='checkbox';const etiquetaNovedades=nodo('label','Solo novedades · ocultar correctos');etiquetaNovedades.prepend(novedades);form.append(etiquetaNovedades);novedades.onchange=()=>cargar(true);
 async function cargar(reset=false){
  if(reset){pagina=0;cursores=[null];corte=null;}const n=++seq;estadoCorte.textContent='Consultando consolidado…';lista.replaceChildren();nav.replaceChildren();aplicar.disabled=true;
  const q=new URLSearchParams({sede:sede.value,cliente:cliente.value,estado_inventario:resultado.value,columna:columna.value,buscar:buscar.value,columnas:JSON.stringify(columnasFiltro),novedades:novedades.checked?'1':'0',ordenar,direccion});if(cursores[pagina])q.set('cursor',cursores[pagina]);if(corte)q.set('corte',corte);
  if(lectura){
   q.set('vista','consolidado');
   if(lectura.descarga){
    const exportar=new URLSearchParams(q);exportar.delete('cursor');exportar.set('excel','1');exportar.set('entregados','1');
    lectura.descarga.href='/api/centro/consulta-clientes?'+exportar;
   }
  }
  try{const r=await api((lectura?'/api/centro/consulta-clientes?':'/api/centro/consolidado-mysql?')+q);if(n!==seq||!dialog.open)return;
   if(!columna.options.length)opciones(columna,r.columnas);corte=r.corte;
   estadoCorte.textContent=r.total.toLocaleString('es-EC')+' filas coincidentes · Página '+(pagina+1)+' · Último cambio de las filas (UTC): '+(r.corte||'Sin datos');
   if(r.resumenSede){
    const t=r.resumenSede;
    lista.append(nodo('p',sede.value+' · '+t.inventarios+' inventarios entregados · Líneas según filtros · '+Number(t.correctas)+' correctas · '+Number(t.faltantes)+' con faltante · '+Number(t.sobrantes)+' con sobrante · '+Number(t.pendientes)+' pendientes'));
   }
   // Tabla propia: no aplicar el filtro genérico limitado a filas cargadas.
   const table=nodo('table'),thead=nodo('thead'),hr=nodo('tr');table.id='tabla-consolidado-diario';table.dataset.ordenRemoto='true';table.dataset.ordenCampo=ordenar;table.dataset.direccionOrden=direccion;table.addEventListener('ims:orden-tabla',e=>{ordenar=e.detail.campo;direccion=e.detail.direccion;void cargar(true);});table.dataset.busquedaRemota='true';table.dataset.sinBusqueda='true';for(const c of [...r.columnas,'sede','estado_inventario','origen']){const th=nodo('th',c==='estado_inventario'?'ESTADO INVENTARIO':c.toUpperCase());th.dataset.campo=c;hr.append(th);}table.addEventListener('ims:buscar-tabla',e=>{columnasFiltro=e.detail.columnas;seq++;clearTimeout(timerColumnas);timerColumnas=setTimeout(()=>{if(dialog.open)void cargar(true);},500);});thead.append(hr);table.append(thead);const body=nodo('tbody');
   for(const fila of r.filas){const tr=nodo('tr');for(const c of [...r.columnas,'sede','estado_inventario','origen']){const td=nodo('td',fila[c]??'');td.title=String(fila[c]??'');if(lectura&&['ABC','RESULTADO UNIDADES','RESULTADO SERIES'].includes(c))td.replaceChildren(insigniaIMS(fila[c]));else if(['RESULTADO UNIDADES','RESULTADO SERIES'].includes(c))td.className=fila[c]==='CORRECTO'?'consolidado-correcto':/FALTANTE|SOBRANTE/.test(fila[c]||'')?'consolidado-diferencia':'';tr.append(td);}body.append(tr);}table.append(body);lista.append(table);
   if(!r.filas.length)lista.append(nodo('p','No hay filas que coincidan con los filtros.'));
   const anterior=boton('Anterior',()=>{pagina--;void cargar();}),siguiente=boton('Siguiente',()=>{cursores[pagina+1]=r.cursor;pagina++;void cargar();});anterior.disabled=pagina===0;siguiente.disabled=!r.cursor;nav.append(anterior,siguiente,boton('Actualizar corte',()=>cargar(true)));
  }catch(err){if(n===seq){estadoCorte.textContent=err.message;nav.append(boton('Actualizar',()=>cargar(true)));}}finally{if(n===seq)aplicar.disabled=false;}
 }
 if(!lectura)for(const codigo of alcance.perfil.sedes)form.append(boton('Entregados · '+codigo,()=>{
  clearTimeout(timerColumnas);columnasFiltro={};buscar.value='';cliente.value='';novedades.checked=false;
  sede.value=codigo;resultado.value='ENTREGADO';return cargar(true);
 }));
 form.onsubmit=e=>{e.preventDefault();void cargar(true);};await cargar();
}

function esConsulta(rol){return ['COORDINADOR','AUDITOR'].includes(rol);}
function clientesDeLectura(rol,asignados=[],wms){
 const caja=nodo('fieldset',undefined,'ancho clientes-lectura'),buscar=nodo('input'),lista=nodo('div',undefined,'scroll'),total=nodo('small');
 caja.append(nodo('legend','Clientes autorizados · solo lectura'));
 const admin=ctx.perfil.rol==='ADMIN';
 caja.append(nodo('p',admin?'Marca uno o varios clientes. Sin marcas la cuenta no verá inventarios. La selección se aplica en las sedes elegidas.':'Administración deberá asignar clientes para habilitar la consulta.'));
 const ids=new Set(asignados);
 function pintar(){
  total.textContent=ids.size+' seleccionados';
  lista.replaceChildren();
  for(const c of ctx.clientes.filter(c=>c.nombre.toUpperCase().includes(buscar.value.trim().toUpperCase()))){
   const l=nodo('label',undefined,'check'),cb=nodo('input');cb.type='checkbox';cb.checked=ids.has(c.id);
   cb.onchange=()=>{if(cb.checked)ids.add(c.id);else ids.delete(c.id);total.textContent=ids.size+' seleccionados';};
   l.append(cb,document.createTextNode(c.nombre+' · '+c.id.slice(0,8)));lista.append(l);
  }
 }
 if(admin){
  buscar.type='search';buscar.placeholder='Buscar cliente';buscar.setAttribute('aria-label',buscar.placeholder);
  buscar.oninput=pintar;buscar.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
  caja.append(buscar,total,boton('Quitar todos',()=>{ids.clear();pintar();}),lista);pintar();
 }
 const mostrar=()=>{caja.hidden=!esConsulta(rol.value);if(wms){wms.disabled=!caja.hidden;if(wms.disabled)wms.value='AUDITOR';}};
 rol.addEventListener('change',mostrar);mostrar();
 return {caja,mostrar,valor:()=>esConsulta(rol.value)&&admin?[...ids]:[]};
}
let altaLectura,intervaloConsulta;
async function panelLectura(p){
 clearInterval(intervaloConsulta);
 $('perfil-form').hidden=true;$('notificaciones').hidden=true;$('navegacion').hidden=true;
 $('vista-lectura')?.remove();
 const panel=nodo('section',undefined,'panel'),barra=nodo('div',undefined,'barra'),elegir=nodo('select'),tablaLista=nodo('div',undefined,'scroll'),info=nodo('p');
 panel.id='vista-lectura';$('contenido').prepend(panel);mostrarVista('lectura');
 elegir.setAttribute('aria-label','Cliente autorizado');
 panel.append(nodo('h1','Inventarios por cliente'),nodo('p','Solo lectura · El avance indica las líneas con primer conteo de cada cliente.'),barra,info,tablaLista);
 const indicadores=nodo('div',undefined,'resumen-lector'),hojas=nodo('div',undefined,'barra');
 tablaLista.before(indicadores,hojas);
 let consulta=0;
 async function redactar(i){
  try{
   const r=await api('/api/centro/consulta-clientes?'+new URLSearchParams({cliente:i.cliente_id,inventario:i.id,resumenSKU:'1'}));
   const d=nodo('div',undefined,'carga-detalle'),estado=nodo('p'),vista=nodo('div'),intro=nodo('div');
   vista.style.cssText='font:14px Arial,sans-serif;color:#102f50;background:white;padding:18px;overflow:auto';
   intro.contentEditable='plaintext-only';intro.style.whiteSpace='pre-wrap';
   intro.textContent='Estimado equipo,\n\nCompartimos los resultados de '+i.codigo+' · '+i.cliente+' · '+i.sede+'.';
   const asunto=nodo('input');asunto.value='Inventario '+i.codigo+' · '+i.cliente;
   asunto.setAttribute('aria-label','Asunto del correo');
   const {kpis,detalleEfectividad:{unidades:u},avance}=r.analisis;
   vista.append(intro,nodo('p',i.estado.replaceAll('_',' ')+' · Primer conteo '+avance.contadas+' de '+avance.lineas+' líneas'));
   const colores={A:'#92d050',B:'#ffff00',C:'#ff6565',CORRECTO:'#d9f4e4',FALTANTE:'#fde0e3',SOBRANTE:'#ffe6bd',PENDIENTE:'#e7ecf5',DIFERENCIAS:'#ffe6bd'};
   function cuadro(titulo,cab,filas){
    const t=nodo('table');t.style.cssText='border-collapse:collapse;width:100%;font:13px Arial,sans-serif;color:#102f50';
    vista.append(nodo('h3',titulo),t);
    for(const [j,row]of [cab,...filas].entries()){
     const tr=nodo('tr');t.append(tr);
     for(const [k,v]of row.entries()){
      const td=nodo(j?'td':'th',v);
      const color=['ABC','Validación'].includes(cab[k])&&Object.hasOwn(colores,v)?colores[v]:j%2?'#ffffff':'#f0f6fb';
      td.style.cssText='padding:6px;border:1px solid #b2c5da;text-align:center;background:'+(j?color:'#073763')+';color:'+(j?'#102f50':'white');
      tr.append(td);
     }
    }
    return t;
   }
   const efectividad=cuadro('Efectividad',['Unidades','Referencias','Posiciones'],[[kpis.efectividadUnidades,kpis.efectividadRef,kpis.efectividadPos].map(x=>x+' %')]);
   for(const td of efectividad.querySelectorAll('td')){
    const barra=nodo('div');barra.style.cssText='margin-top:5px;height:7px;background:#00a67d;width:'+Math.min(100,Math.max(0,parseFloat(td.textContent)))+'%';td.append(barra);
   }
   cuadro('Unidades',['Total','Validadas','Diferencias','Faltantes','Sobrantes'],[[u.total,u.validadas,u.conDiferencia,u.faltantes,u.sobrantes].map(formatearCantidad)]);
   const columnas=['Código','ABC','Físico','Depot','Validación','Unidad'];
   const linea=x=>[x.sku,x.abc,formatearCantidad(x.fisico),formatearCantidad(x.depot),x.resultado,x.unidad||'—'];
   cuadro('Todos los códigos del inventario ('+r.codigos.length+')',columnas,r.codigos.map(linea));
   const sinStock=r.codigos.filter(x=>x.depot==='0'&&x.fisico==='0');
   if(sinStock.length)cuadro('Sin stock en el corte · para excluir del próximo conteo',columnas,sinStock.map(linea));
   else vista.append(nodo('p','Sin exclusiones confirmadas por stock cero.'));
   if(r.fuera.length)cuadro('Programados fuera del corte · verificar disponibilidad',['Código','Estado'],r.fuera.map(s=>[s,'Stock sin confirmar']));
   vista.append(nodo('p','Saludos cordiales.'));
   const copiar=boton('Copiar correo con tablas',async()=>{
    const texto=vista.innerText;
    try{
     await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([vista.outerHTML],{type:'text/html'}),'text/plain':new Blob([texto],{type:'text/plain'})})]);
     estado.textContent='Contenido copiado con formato. Pégalo en el cuerpo del correo.';
    }catch{
     const sel=getSelection(),rango=document.createRange();rango.selectNodeContents(vista);sel.removeAllRanges();sel.addRange(rango);
     estado.textContent='Contenido seleccionado. Usa Copiar y pégalo en tu correo.';
    }
   });
   d.append(nodo('p','Revisa el asunto y edita el saludo antes de copiar. No se envía automáticamente.'),asunto,copiar,estado,vista);
   detalle('Preparar correo',d);
  }catch(e){info.textContent=e.message;}
 }
 const filtros=nodo('div',undefined,'barra'),sede=nodo('select'),situacion=nodo('select'),buscar=nodo('input');
 const agenda=nodo('section'),mes=nodo('input'),agendaLista=nodo('div',undefined,'scroll'),nota=nodo('p');
 const puedeExcel=p.perfil.modulos?.reportes!==false;
 opciones(sede,p.perfil.sedes,'Todas las sedes');sede.setAttribute('aria-label','Sede');
 situacion.setAttribute('aria-label','Estado del inventario');
 buscar.type='search';buscar.placeholder='Buscar inventario o cliente';buscar.setAttribute('aria-label',buscar.placeholder);
 mes.type='month';mes.setAttribute('aria-label','Mes del cronograma');
 const rango=nodo('select'),fecha=nodo('input'),estadoAgenda=nodo('select');
 opciones(rango,[{id:'gantt',nombre:'Gantt mensual'},{id:'anual',nombre:'Gantt anual'},{id:'todo',nombre:'Todas las fechas'},{id:'semana',nombre:'Semana'},{id:'mes',nombre:'Mes'},{id:'anio',nombre:'Año'}]);
 rango.setAttribute('aria-label','Periodo del cronograma');fecha.type='date';fecha.value=hoy();fecha.setAttribute('aria-label','Fecha del cronograma');
 mes.value=fecha.value.slice(0,7);estadoAgenda.setAttribute('aria-label','Estado del evento');
 const cambiarPeriodo=n=>{
  if(rango.value==='semana')fecha.value=sumar(fecha.value||hoy(),7*n);
  else{
   const d=new Date((mes.value||hoy().slice(0,7))+'-01T12:00Z');
   d.setUTCMonth(d.getUTCMonth()+n*(['anio','anual'].includes(rango.value)?12:1));mes.value=d.toISOString().slice(0,7);
  }
  pintarAgenda();
 };
 const anterior=boton('Anterior',()=>cambiarPeriodo(-1)),siguiente=boton('Siguiente',()=>cambiarPeriodo(1));
 const filaMes=nodo('div',undefined,'barra');agendaLista.classList.add('gantt-lector');
 filaMes.append(rango,boton('Hoy',()=>{fecha.value=hoy();mes.value=hoy().slice(0,7);if(rango.value==='todo')rango.value='gantt';pintarAgenda();}),anterior,fecha,mes,siguiente,estadoAgenda);
 agenda.append(nodo('h2','Cronograma de mis clientes'),filaMes,nota,agendaLista);
 rango.onchange=fecha.onchange=estadoAgenda.onchange=pintarAgenda;
 filtros.append(sede,situacion,buscar);
 tablaLista.before(nodo('h2','Inventarios actuales e históricos'),filtros);
 panel.append(agenda);
 let datos=null,eventos=null;
 function pintarAgenda(){
  if(!eventos)return;
  const semana=rango.value==='semana',todo=rango.value==='todo';
  fecha.hidden=!semana;mes.hidden=todo||semana;anterior.hidden=siguiente.hidden=todo;
  const desde=lunes(fecha.value||hoy()),hasta=sumar(desde,6),periodo=(mes.value||hoy()).slice(0,['anio','anual'].includes(rango.value)?4:7);
  const previo=estadoAgenda.value;
  opciones(estadoAgenda,[...new Set(eventos.map(e=>e.estado).filter(Boolean))],'Todos los estados');
  estadoAgenda.value=[...estadoAgenda.options].some(o=>o.value===previo)?previo:'';
  const filas=eventos.filter(e=>(!sede.value||e.sede===sede.value)&&(!estadoAgenda.value||e.estado===estadoAgenda.value)&&
   (todo||(semana?e.fecha_inicio<=hasta&&fin(e)>=desde:e.fecha_inicio.slice(0,periodo.length)<=periodo&&fin(e).slice(0,periodo.length)>=periodo)));
  nota.textContent=(semana?fmt(desde)+' – '+fmt(hasta)+' · ':'')+(filas.length?filas.length+' eventos · Solo lectura':'Sin eventos para esta selección.');
  if(['gantt','anual'].includes(rango.value)){
   matrizAnual((mes.value||hoy().slice(0,7))+'-01',rango.value==='anual'?'anio':'gantt',filas,agendaLista,nota,e=>{
    const cuerpo=nodo('div');
    cuerpo.append(nodo('h3',e.titulo),nodo('p',e.fecha_inicio+' – '+fin(e)+' · '+e.sede),
     nodo('p',(e.responsable_nombre||'Sin responsable')+' · '+(e.estado||'Sin estado')+' · '+(e.avance==null?'Sin avance informado':e.avance+' %')));
    detalle(e.cliente+' · Solo lectura',cuerpo);
   });
   return;
  }
  tabla(agendaLista,['Inicio','Fin','Sede','Cliente','Actividad','Responsable','Prioridad','Estado','Avance'],
   filas.map(e=>[e.fecha_inicio,fin(e),e.sede,e.cliente,e.titulo,e.responsable_nombre||'Sin asignar',e.prioridad,e.estado,e.avance==null?'—':Number(e.avance)+' %']));
 }
 function excel(q){
  return enlace('Descargar Excel','/api/centro/consulta-clientes?'+new URLSearchParams({...q,excel:'1'}),'lector-excel');
 }
 function pintar(){
  if(!datos)return;
  const texto=buscar.value.trim().toLocaleUpperCase('es');
  const universo=datos.filter(i=>(!sede.value||sede.value===i.sede)&&
   (i.codigo+' '+i.cliente).toLocaleUpperCase('es').includes(texto));
  let monitor=panel.querySelector('.monitor-lectura');
  if(!monitor){monitor=nodo('section',undefined,'monitor-lectura');indicadores.after(monitor);}
  const hoy=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guayaquil'}).format(new Date());
  const ahora=universo.filter(i=>['EN_PROCESO','EN_VALIDACION'].includes(i.estado));
  const cuadros=nodo('div',undefined,p.perfil.rol==='COORDINADOR'?'avance-coordinador':'lista-ims');
  monitor.replaceChildren(nodo('h3','Monitor operativo de hoy · '+hoy+' · En proceso y pre-entrega'),cuadros);
  const novedades=items=>{
   const box=nodo('div',undefined,'novedades-coordinador');
   for(const [texto,valor] of [['Faltantes',i=>i.faltantes],['Sobrantes',i=>i.sobrantes],['Pendientes C1',i=>i.total-i.contadas]]){
    const x=nodo('span',texto);x.append(nodo('strong',String(items.reduce((s,i)=>s+Number(valor(i)),0))));box.append(x);
   }
   return box;
  };
  const detalle=p.perfil.rol==='COORDINADOR'&&ahora.length&&ahora.every(i=>i.faltantes!=null&&i.sobrantes!=null);
  if(detalle)cuadros.before(nodo('small','Líneas de los inventarios visibles · diferencias del conteo vigente'),novedades(ahora));
  for(const i of ahora){
   const tarjeta=nodo('article');
   tarjeta.append(boton(i.codigo,()=>lineasLectura(i),'principal'),nodo('span',i.cliente+' · '+i.sede+' · '+i.estado),avanceLectura(i));
   if(p.perfil.rol==='COORDINADOR'){
    const n=Number(i.contadas),t=Number(i.total),pct=porcentajeC1(i);
    const aro=nodo('span',String(pct).replace('.',',')+'%','monitor-progreso');
    aro.style.setProperty('--avance',pct+'%');tarjeta.dataset.nivel=pct===100?'listo':pct?'curso':'inicio';
    tarjeta.prepend(aro,nodo('strong','Avance por líneas · C1'));if(detalle)tarjeta.append(novedades([i]));
   }
   tarjeta.append(boton('Avance detallado',()=>abrirAvance(i.codigo,()=>api('/api/centro/consulta-clientes?'+new URLSearchParams({cliente:i.cliente_id,inventario:i.id,vista:'avance'})))));
   cuadros.append(tarjeta);
  }
  if(!ahora.length)cuadros.textContent='Sin actividad para esta selección.';
  indicadores.replaceChildren();
  const unicos=filas=>new Set(filas.map(i=>i.id)).size;
  const lista=universo.filter(i=>!situacion.value||i.estado===situacion.value);
  const activos=universo.filter(i=>i.estado==='EN_PROCESO');
  const sum=k=>activos.reduce((n,i)=>n+Number(i[k]),0);
  const cards=[['Inventarios',unicos(universo),''],['En proceso',unicos(activos),'EN_PROCESO'],
   ...['EN_VALIDACION','ENTREGADO','CANCELADO'].map((estado,k)=>[
    ['En validación','Entregados','Cancelados'][k],unicos(universo.filter(i=>i.estado===estado)),estado]),
   ['Avance C1 en proceso',sum('total')?(100*sum('contadas')/sum('total')).toFixed(1)+' %':'—','EN_PROCESO']];
  for(const [label,total,estado] of cards){
   const tarjeta=nodo('article');
   const filtro=boton(label,()=>{situacion.value=estado;pintar();});
   filtro.setAttribute('aria-pressed',String(situacion.value===estado));
   filtro.append(nodo('strong',String(total)));tarjeta.append(filtro);indicadores.append(tarjeta);
  }
  if(!lista.length){tablaLista.textContent='Sin inventarios visibles con esta selección.';return;}
  const desplazamiento=tablaLista.firstElementChild?.scrollTop||0;
  tablaLista.replaceChildren();
  const grupo=nodo('div',undefined,'lista-ims');
  tablaLista.append(grupo);
  for(const i of lista.sort((a,b)=>Number(b.estado==='EN_PROCESO')-Number(a.estado==='EN_PROCESO'))){
   const fila=nodo('article'),titulo=nodo('div'),d=nodo('div',undefined,'acciones-lector');
   titulo.append(nodo('small',i.sede+' · '+i.cliente),nodo('h3',i.codigo),
    nodo('small',i.estado.replaceAll('_',' ')+' · '+String(i.fecha_entrega||i.fecha_inicio||'Sin fecha').slice(0,10)));
   d.append(boton('Abrir IMS',()=>lineasLectura(i),'principal'));
   if(puedeExcel)d.append(excel({cliente:i.cliente_id,inventario:i.id}));
   if(p.perfil.rol==='COORDINADOR')d.append(boton('Preparar correo',()=>redactar(i)));
   fila.append(titulo,avanceLectura(i),d);grupo.append(fila);
  }
  grupo.scrollTop=desplazamiento;
 }
 sede.onchange=()=>{pintar();pintarAgenda();};situacion.onchange=pintar;buscar.oninput=pintar;mes.onchange=pintarAgenda;
 async function refrescar(){
  if(!panel.isConnected)return;
  const turno=++consulta;
  info.textContent='Consultando asignaciones…';
  try{
   const r=await api('/api/centro/consulta-clientes');
   if(turno!==consulta||!panel.isConnected)return;
   const previo=elegir.value;
   opciones(elegir,r.clientes,r.clientes.length?'Todos mis clientes':'Sin clientes asignados');
   elegir.value=r.clientes.length===1?r.clientes[0].id:r.clientes.some(c=>c.id===previo)?previo:'';
   elegir.disabled=!r.clientes.length;
   const cliente=elegir.value;
   barra.querySelector('.libro-alcance')?.remove();
   if(puedeExcel&&p.perfil.rol==='COORDINADOR'&&r.clientes.length){
    const links=nodo('div',undefined,'barra libro-alcance');
    const url='/api/centro/consulta-clientes?excel=1&vista=libro';
    if(cliente)links.append(enlace('Excel del cliente',url+'&cliente='+encodeURIComponent(cliente),'boton'));
    links.append(enlace('Excel de todos mis clientes',url,'boton'));
    barra.append(links);
   }
   consolidado.disabled=!cliente;consolidado.hidden=p.perfil.modulos?.analitica===false;
   info.textContent=!r.clientes.length?'Sin asignaciones activas. Administración debe revisar Usuarios → Clientes autorizados y sedes.':
    r.clientes.length+' clientes asignados · '+new Date().toLocaleTimeString('es-EC')+(!cliente?' · Elige un cliente para ver su consolidado.':'');
   datos=r.inventarios.filter(i=>!cliente||i.cliente_id===cliente);
   const previoEstado=situacion.value;
   opciones(situacion,[...new Set(['EN_PROCESO','EN_VALIDACION','ENTREGADO','CANCELADO',...datos.map(i=>i.estado)])].map(id=>({id,nombre:id.replaceAll('_',' ')})),'Todos los estados');
   situacion.value=previoEstado;
   hojas.replaceChildren();
   for(const c of r.clientes)if(c.hoja&&(!cliente||cliente===c.id)){
    const a=enlace('Google Sheets · '+c.nombre,c.hoja);a.target='_blank';a.rel='noopener noreferrer';hojas.append(a);
   }
   pintar();eventos=null;agendaLista.replaceChildren();nota.textContent='Consultando cronograma…';
   if(!r.clientes.length){eventos=[];pintarAgenda();return;}
   try{
    const calendario=await api('/api/centro/consulta-clientes?agenda=1'+(cliente?'&cliente='+encodeURIComponent(cliente):''));
    if(turno===consulta){eventos=calendario.eventos;pintarAgenda();}
   }catch(e){if(turno===consulta)nota.textContent='Cronograma no disponible. '+e.message;}
  }catch(e){
   if(turno!==consulta)return;
   datos=null;eventos=null;
   opciones(elegir,[],'Consulta no disponible');elegir.disabled=true;
   opciones(situacion,[],'Todos los estados');
   consolidado.disabled=true;indicadores.replaceChildren();hojas.replaceChildren();tablaLista.replaceChildren();
   agendaLista.replaceChildren();nota.textContent='';info.textContent='No se pudo consultar el panel. Pulsa Actualizar para reintentar.';
   if(e.status===401){clearInterval(intervaloConsulta);location.reload();}
  }
 }
 elegir.onchange=()=>{buscar.value='';situacion.value='';return refrescar();};
 const consolidado=boton('Consolidado de entregados',()=>{
  const cliente=elegir.value;
  if(!cliente){info.textContent='Selecciona primero un cliente.';return;}
  return abrirConsolidadoMysql({perfil:p.perfil,clientes:[{id:cliente,nombre:elegir.selectedOptions[0].textContent}],descarga:puedeExcel?excel({cliente,entregados:'1'}):null});
 });
 consolidado.disabled=true;
 barra.append(elegir,consolidado,boton('Actualizar',refrescar),boton('Cambiar contraseña',()=>{mostrarVista('perfil');}));
 const volver=boton('Volver a mis inventarios',()=>{mostrarVista('lectura');return refrescar();});
 $('volver-lectura')?.remove();volver.id='volver-lectura';$('vista-perfil').prepend(volver);
 intervaloConsulta=setInterval(()=>{if(!document.hidden)void refrescar();},60000);await refrescar();
}
function porcentajeC1(i){
 const n=Number(i.contadas),t=Number(i.total);
 return t>0?(n===t?100:Math.min(99.99,Math.round(n*10000/t)/100)):0;
}
function avanceLectura(i){
 const box=nodo('div',undefined,'avance-ims'),bar=nodo('progress');
 bar.max=Number(i.total)||1;bar.value=Number(i.contadas);
 bar.setAttribute('aria-label','Avance del primer conteo');
 box.append(nodo('strong',String(porcentajeC1(i)).replace('.',',')+' % · C1 '+i.contadas+' / '+i.total),bar,
  nodo('small',(i.total-i.contadas)+' pendientes · C2 '+i.recontadas+' · Final '+i.finales));
 if(i.estado==='ENTREGADO'&&i.total>i.contadas)box.append(nodo('strong','Entregado con líneas sin primer conteo.'));
 return box;
}
function insigniaIMS(valor){
 const texto=String(valor||'—').trim().toUpperCase();
 const marca=nodo('span',texto,'marca-ims');
 marca.dataset.valor=texto;
 return marca;
}
async function lineasLectura(i){
 const d=nodo('div',undefined,'carga-detalle'),busca=nodo('input'),form=nodo('form',undefined,'barra'),salida=nodo('div',undefined,'scroll'),pie=nodo('div',undefined,'barra');
 busca.type='search';busca.placeholder='SKU, posición o serie';busca.setAttribute('aria-label',busca.placeholder);
 const avance=nodo('div'),estado=nodo('small'),dialog=$('dialog-detalle');
 const tabs=nodo('div',undefined,'barra tabs-lectura');
 let vista='mapa',visor=null,exacta='',posiciones=[],refrescarLista;
 d.classList.add('lectura-operativa');
 const marca=nodo('div',undefined,'marca-lectura'),logo=nodo('img'),ubicacion=nodo('strong');
 logo.src='/assets/itsa-marca.svg';logo.alt='Itsanet IMS';
 marca.append(logo,nodo('strong',i.codigo+' · '+i.cliente),avance,estado);
 const selector=nodo('select');selector.setAttribute('aria-label','Posición de conteo');
 selector.onchange=()=>cambiar('conteo',selector.value);
 form.prepend(selector);
 function opcionesPosicion(){
  opciones(selector,posiciones.filter(p=>p.posicion).map(p=>p.posicion),'Todas las posiciones');
  selector.value=exacta;
 }
 function cerrarMapa(){visor?.destruir();visor=null;}
 function cambiar(key,posicion='',consulta=''){
  cerrarMapa();vista=key;exacta=posicion;texto=busca.value=consulta;paginas.length=1;
  opcionesPosicion();
  form.hidden=!['','conteo','traza'].includes(vista);
  for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.vista===vista));
  return cargar();
 }
 for(const [key,label] of [['mapa','Inicio'],['conteo','Conteo'],['','Tabla'],['series','Series'],['analisis','Análisis'],['adicionales','Adicionales'],['traza','Revisar trazabilidad']]){
  const b=boton(label,()=>cambiar(key));b.dataset.vista=key;b.setAttribute('aria-pressed',String(key===vista));tabs.append(b);
 }
 tabs.append(boton('Cambiar inventario',()=>dialog.close()));
 const estadosAnalisis=new Set();
 function analizar(ps,datos,lineas){
  const tarjetas=nodo('div',undefined,'efectividad-lector');
  for(const [campo,titulo,kpi] of [['unidades','Unidades','efectividadUnidades'],['referencias','Referencias','efectividadRef'],['posiciones','Posiciones','efectividadPos']]){
   if(!datos)continue;
   const tarjeta=nodo('article'),barra=nodo('progress'),porcentaje=datos.kpis[kpi];
   barra.max=100;barra.value=Number(porcentaje);
   tarjeta.append(nodo('b','Efectividad · '+titulo),nodo('strong',porcentaje.replace('.',',')+' %'),barra);
   for(const [k,label] of [['total','Totales a contar'],['validadas','Validadas'],['conDiferencia','Con diferencia'],['faltantes','Faltantes'],['sobrantes','Sobrantes']]){
    const linea=nodo('div',label);linea.append(nodo('b',formatearCantidad(datos.detalleEfectividad[campo][k])));tarjeta.append(linea);
   }
   const det=datos.detalleEfectividad[campo],base=campo==='unidades'?det.total:Number(det.validadas)+Number(det.conDiferencia);
   tarjeta.append(nodo('small','Base de efectividad · '+formatearCantidad(det.validadas)+' / '+formatearCantidad(base)+(campo==='unidades'?' unidades previstas':' con conteo')));
   if(campo!=='unidades')tarjeta.append(nodo('small','Sin conteo · '+(Number(det.total)-base)));
   tarjetas.append(tarjeta);
  }
  const resumen=nodo('div',undefined,'barra');
  const todas=boton('Todos · '+lineas.length,()=>{estadosAnalisis.clear();analizar(ps,datos,lineas);});
  todas.setAttribute('aria-pressed',String(!estadosAnalisis.size));
  resumen.append(todas);
  for(const label of ['CORRECTO','FALTANTE','SOBRANTE','PENDIENTE']){
   const activo=estadosAnalisis.has(label);
   const marca=insigniaIMS(label);
   marca.append(' · '+lineas.filter(l=>l.resultado===label).length);
   const filtro=boton('',()=>{
    if(activo)estadosAnalisis.delete(label);else estadosAnalisis.add(label);
    analizar(ps,datos,lineas);
   });
   filtro.setAttribute('aria-pressed',String(activo));
   filtro.setAttribute('aria-label','Filtrar '+label);
   if(activo)filtro.append('✓ ');
   filtro.append(marca);resumen.append(filtro);
  }
  const visibles=lineas.filter(l=>!estadosAnalisis.size||estadosAnalisis.has(l.resultado));
  resumen.append(nodo('span',visibles.length+' de '+lineas.length+' líneas'));
  tabla(salida,['Posición','SKU','ABC','Descripción','Serie','Lote','Teórico','C1','C2','Final','Ajuste','Físico','Desfase','Resultado'],visibles.map(l=>[
   l.posicion?boton(l.posicion,()=>cambiar('',l.posicion)):'Sin posición',l.sku,l.abc||'—',l.descripcion,l.serie,l.lote,
   ...[l.depot,l.conteo_1,l.conteo_2,l.conteo_final,l.ajuste,l.fisico,l.desfase].map(formatearCantidad),insigniaIMS(l.resultado)]));
  salida.prepend(tarjetas,resumen);
 }
 async function mapa(r,actual){
  if(!visor){
   if(!r.geometria.length){salida.textContent='Sin posiciones en el maestro 3D para este inventario. Consulta Análisis.';return;}
   const {crearVisorAlmacen}=await import('./visor-almacen-3d.mjs');
   if(actual!==turno)return;
   const host=nodo('div'),raiz=host.attachShadow({mode:'open'}),css=nodo('link'),caja=nodo('div');
   css.rel='stylesheet';css.href='/assets/ims.css';raiz.append(css,caja);const layout=nodo('div',undefined,'inicio-lector'),lateral=nodo('aside'),filtro=nodo('input'),lista=nodo('div'),sku=nodo('input');
   filtro.placeholder='Buscar ubicación';sku.placeholder='SKU o serie';
   const abrir=()=>{const valor=sku.value.trim();void cambiar('','',valor);};
   sku.onkeydown=e=>{if(e.key==='Enter')abrir();};
   lateral.append(nodo('h3','Búsqueda rápida'),sku,boton('Buscar líneas',abrir),nodo('h3','Registros generales'),filtro,lista);
   refrescarLista=()=>{
    const scroll=lista.scrollTop;
    lista.replaceChildren(...posiciones.filter(p=>p.posicion&&p.posicion.toUpperCase().includes(filtro.value.trim().toUpperCase())).map(p=>{
     const b=boton(p.posicion,()=>cambiar('conteo',p.posicion));
     b.append(nodo('small',p.c1+' / '+p.lineas+' con C1 · C2 '+p.c2+' · C3 '+p.c3));
     b.onmouseenter=()=>visor?.resaltarPosiciones([p.posicion]);b.onmouseleave=()=>visor?.resaltarPosiciones([]);
     return b;
    }));lista.scrollTop=scroll;
   };
   filtro.oninput=refrescarLista;layout.append(lateral,host);salida.replaceChildren(layout);
   visor=crearVisorAlmacen(caja,{alcance:'INVENTARIO',etiquetasIniciales:false,nombreUsuario:()=>'Vista previa',etiquetaPosicion:'Ver líneas',alContarPosicion:p=>cambiar('conteo',p.posicion)});
   visor.establecerPerfil(r.perfil);visor.establecerProgreso(r.posiciones);visor.establecerDatos(r.geometria);
  }else visor.establecerProgreso(r.posiciones);
  if(r.personas)visor.establecerPresencia(r.personas);
  refrescarLista();
  pie.append(nodo('span','Solo posiciones autorizadas · Doble clic para consultar líneas'));
 }
 let texto='',turno=0,ocupado=false;const paginas=[''];
 async function cargar(auto=false){
  ocupado=true;
  const actual=++turno;
  const q=new URLSearchParams({cliente:i.cliente_id,inventario:i.id,cursor:paginas.at(-1),buscar:texto});
  if(exacta)q.set('posicion',exacta);
  if(['mapa','analisis','series','adicionales'].includes(vista))q.set('vista',visor?'analisis':vista);
  if(!auto){salida.textContent='Consultando…';pie.replaceChildren();}
  try{
   const r=await api('/api/centro/consulta-clientes?'+q);if(actual!==turno)return;
   if(!r.avance)throw new Error('Inventario no disponible. Actualiza tus clientes.');
   if(r.posiciones){posiciones=r.posiciones;opcionesPosicion();}
   ubicacion.textContent='UBICACIÓN · '+(exacta||'Todas las ubicaciones')+'   ·   '+r.avance.total+' líneas · '+(r.avance.total-r.avance.contadas)+' sin C1';
   avance.replaceChildren(avanceLectura(r.avance),boton('Avance detallado',()=>abrirAvance(i.codigo,()=>api('/api/centro/consulta-clientes?'+new URLSearchParams({cliente:i.cliente_id,inventario:i.id,vista:'avance'})))));
   estado.textContent=r.avance.estado.replaceAll('_',' ')+' · Actualizado '+new Date().toLocaleTimeString('es-EC')+' · Cada 15 s';
   const scroll=[salida.scrollLeft,salida.scrollTop];
   pie.replaceChildren();
   if(vista==='mapa'){await mapa(r,actual);return;}
   if(vista==='analisis')analizar(r.posiciones,r.analisis,r.detalle);
   else if(vista==='adicionales')tabla(salida,['SKU','Descripción','Posición','Serie','Lote','Cantidad','Observación'],r.items.map(x=>[x.sku,x.descripcion,x.posicion,x.serie,x.lote,formatearCantidad(x.cantidad),x.observacion]));
   else if(vista==='traza')tabla(salida,['SKU','Posición','Última operación IMS','Usuario','C1','C2','Final','Ajuste'],r.lineas.map(x=>[x.sku,x.posicion,x.ultimaOperacion?.fecha||'Sin registro local',x.ultimaOperacion?.usuario||'—',...[x.conteo_1,x.conteo_2,x.conteo_final,x.ajuste].map(formatearCantidad)]));
   else if(vista==='series')tabla(salida,['Serie','SKU','Posición','Registro IMS'],r.series.map(x=>[x.serie,x.sku||'—',x.posicion,x.creado_en?.slice(0,19)]));
   else tabla(salida,['SKU','ABC','Descripción','Posición','Resultado','Teórico','C1','C2','Final','Ajuste','Físico','Desfase','Serie','Lote','Última operación IMS','Usuario'],
    r.lineas.map(x=>[x.sku,insigniaIMS(x.abc),x.descripcion,x.posicion,insigniaIMS(x.resultado),
     ...[x.depot,x.conteo_1,x.conteo_2,x.conteo_final,x.ajuste,x.fisico,x.desfase].map(formatearCantidad),
     x.serie,x.lote,x.ultimaOperacion?.fecha?.slice(0,19)||'Sin registro local',x.ultimaOperacion?.usuario||'—']));
   if(vista==='analisis')return;
   if(auto)salida.scrollTo(...scroll);
   if(paginas.length>1)pie.append(boton('Anterior',()=>{paginas.pop();return cargar();}));
   pie.append(nodo('span',(r.items||r.series||r.lineas).length?'Página '+paginas.length:'Sin coincidencias'));
   if(r.siguiente)pie.append(boton('Siguiente',()=>{paginas.push(r.siguiente);return cargar();}));
  }catch(e){if(actual===turno){cerrarMapa();avance.replaceChildren();pie.replaceChildren();estado.textContent='Consulta interrumpida';salida.textContent=e.message;}}
  finally{if(actual===turno)ocupado=false;}
 }
 form.append(busca,nodo('button','Buscar'));form.onsubmit=e=>{e.preventDefault();paginas.length=1;texto=busca.value;void cargar();};
 d.append(marca,ubicacion,tabs,form,salida,pie);form.hidden=true;detalle('Ventana de conteo · Solo lectura',d);
 const reloj=setInterval(()=>{
  if(!dialog.open||!d.isConnected){clearInterval(reloj);return;}
  if(!document.hidden&&!ocupado&&!salida.contains(document.activeElement))void cargar(true);
 },15000);
 dialog.addEventListener('close',()=>{clearInterval(reloj);cerrarMapa();turno++;},{once:true});
 await cargar();
}
