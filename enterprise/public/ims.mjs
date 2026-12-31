import {gestionarAlcance} from './alcance.mjs';
import {abrirAvance} from './avance-detalle.mjs';
import {memoriaVista} from './presentacion-conteo.mjs';
import {icono} from './iconos.mjs';
import {pintarResumenOcupacion} from './ocupacion-resumen.mjs';
import {crearVisorAlmacen} from './visor-almacen-3d.mjs';
const $=id=>document.getElementById(id),nodo=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e;};
let inv=null,centro=false,epoca=0,tab='conteo',mapa=null,progreso=[],cargado='',aux=null,auxPromesa=null,consultando=false,sucio=true,auxSecuencia=0,csrf=null,ubicacionActiva='',actorActual='',conteoCiego=true;
let ubicacionInicial=new URL(location.href).searchParams.get('posicion')||'';const inventarioInicial=new URL(location.href).searchParams.get('inventario');
let modulosUI={};const tabs=$('ims-tabs');if(location.pathname==='/ims'){document.body.classList.add('ims-terminal');try{document.body.classList.toggle('claro',localStorage.getItem('ims_terminal_tema')!=='oscuro');}catch{}}
async function api(url,body){const r=await fetch(url,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json','X-IMS-CSRF':csrf}:{},body:body?JSON.stringify(body):undefined,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(url==='/api/centro/ocupacion/actualizar'?90000:20000)});const d=await r.json();if(!r.ok)throw Error(d.mensaje||'No se completó la consulta.');return d;}
document.addEventListener('ims:ubicacion-completa',({detail})=>{
 if(!inv||inv.id!==detail.id||ubicacionActiva!==detail.posicion||conteoCiego||!$('ims-auto-posicion').checked)return;
 const ps=progreso.filter(p=>p.posicion),i=ps.findIndex(p=>p.posicion===ubicacionActiva);
 if(i>=0&&ps[i+1])contar(ps[i+1].posicion);
 else if(i>=0){pintarRecorrido();$('ims-pos-indice').textContent+=' · Fin del recorrido';}
});
function pintarRecorrido(){
 const ps=progreso.filter(p=>p.posicion),i=ps.findIndex(p=>p.posicion===ubicacionActiva);
 const anterior=$('ims-pos-anterior'),siguiente=$('ims-pos-siguiente'),indice=$('ims-pos-indice');
 anterior.disabled=i<=0;siguiente.disabled=i<0||i>=ps.length-1;
 anterior.textContent=anterior.disabled?'← Anterior':'← Anterior · '+ps[i-1].posicion;
 siguiente.textContent=siguiente.disabled?'Siguiente →':'Siguiente · '+ps[i+1].posicion+' →';
 indice.setAttribute('aria-live','polite');
 indice.textContent=i>=0?(i+1)+' de '+ps.length+' · '+ubicacionActiva+' · Orden alfanumérico ascendente':'Selecciona una posición';
}
function contar(posicion){lineaActiva=null;ubicacionActiva=posicion;$('ims-ubicacion-nombre').textContent=posicion;$('ims-etiqueta').href='/api/centro/inventarios/'+inv.id+'/etiqueta?'+new URLSearchParams({posicion});$('ims-etiqueta').hidden=false;pintarRecorrido();void latido();vista('conteo');document.dispatchEvent(new CustomEvent('ims:contar-posicion',{detail:{inventarioId:inv.id,posicion}}));}
function lista(){pintarRecorrido();const q=$('ims-posicion-buscar').value.trim().toUpperCase(),rows=progreso.filter(p=>!q||p.posicion.toUpperCase().includes(q));$('ims-posiciones').replaceChildren(...rows.map(p=>{const b=nodo('button');b.type='button';b.className='ims-ubicacion';b.append(nodo('strong',p.posicion||'Sin ubicación'),nodo('span',p.c1+'/'+p.lineas+' líneas con C1 · C2 '+p.c2+' · C3 '+p.c3));b.disabled=!p.posicion;b.onclick=()=>contar(p.posicion);return b;}));mapa?.filtrarTexto(q);}
async function cargarMapa(forzar=false){if(!inv||!centro||consultando||(!forzar&&!sucio&&cargado))return;consultando=true;const id=inv.id,e=epoca;$('ims-mapa-estado').textContent='Consultando el maestro y las capturas de este inventario…';$('ims-catalogo').hidden=true;
 try{const r=await api('/api/centro/mapa-inventario?inventario='+id);if(e!==epoca)return;progreso=r.posiciones.slice().sort((a,b)=>String(a.posicion).localeCompare(String(b.posicion),'es',{numeric:true}));lista();const total=progreso.reduce((a,p)=>({lineas:a.lineas+p.lineas,c1:a.c1+p.c1,validadas:a.validadas+(p.validadas??p.c1)}),{lineas:0,c1:0,validadas:0});$('ims-porcentaje').textContent=(total.lineas?Math.round(100*total.c1/total.lineas):0)+'%';$('ims-referencias').textContent=total.c1+' / '+total.lineas+' líneas';$('ims-ocupacion-sql').textContent='Actualizar ocupación SQL · '+inv.sede;$('ims-ocupacion-sql').hidden=!(r.puedeCargar&&['UIO','GYE'].includes(inv.sede));$('ims-totales').textContent=total.c1+' / '+total.lineas+' líneas con C1 · '+(total.lineas?Math.floor(100*total.c1/total.lineas):0)+'%';
 const ocup=await api('/api/centro/ocupacion-inventario?inventario='+id);if(e!==epoca)return;pintarResumenOcupacion($('ims-ocupacion-resumen'),ocup.resumen,{titulo:'Ocupación de las posiciones de este inventario',fuente:ocup.corte?'SQL Server · posiciones autorizadas del documento':'Sin corte SQL; posiciones del documento pendientes de verificar',fecha:ocup.corte?.actualizado_en});
 if(!r.catalogo){cargado='';mapa?.establecerDatos([]);$('ims-mapa-estado').textContent='El maestro de posiciones no está cargado en '+inv.sede+'. Las capturas están disponibles; carga '+(inv.sede==='GYE'?'POSICIONES_GYE.xlsx':'POS_ITSANET.csv')+' para dibujar las medidas reales en cm.';$('ims-catalogo').hidden=!r.puedeCargar;return;}
 if(cargado!==r.catalogo.id){let desde=null,filas=[];do{const q=new URLSearchParams({sede:inv.sede,tipo:'WTW',version:r.catalogo.id});if(desde!==null)q.set('desde',desde);const d=await api('/api/centro/catalogos?'+q);if(e!==epoca)return;if(d.catalogo?.id!==r.catalogo.id||!Array.isArray(d.filas)||filas.length+d.filas.length>50000)throw Error('El maestro cambió o está incompleto. Actualiza el mapa.');filas.push(...d.filas);desde=d.siguiente;}while(desde!==null);if(filas.length!==Number(r.catalogo.filas))throw Error('El maestro no se recibió completo. Actualiza el mapa.');mapa??=crearVisorAlmacen($('ims-mapa'),{alcance:'INVENTARIO',nombreUsuario:()=>$('ims-persona').textContent,alContarPosicion:p=>contar(p.posicion),alSeleccionarPosicion:p=>{if(!progreso.some(x=>x.posicion===p.posicion))return;lineaActiva=null;ubicacionActiva=p.posicion;$('ims-ubicacion-nombre').textContent=p.posicion;void latido();}});const layout=await api('/api/centro/layout?'+new URLSearchParams({sede:inv.sede,almacen:inv.sede==='UIO'?'CD_QUITO1':'CD_GUAYAQUIL1'}));if(e!==epoca)return;mapa.establecerPerfil(layout.perfil);mapa.establecerProgreso(progreso);mapa.establecerDatos(filas);cargado=r.catalogo.id;mapa.establecerPresencia(otros);}
 mapa.establecerProgreso(progreso);mapa.establecerOcupacion(ocup.corte?ocup.posiciones:[],ocup.corte?'SQL Server · corte '+new Date(ocup.corte.actualizado_en).toLocaleString('es-EC',{timeZone:'America/Guayaquil'}):'Ocupación sin verificar · falta corte SQL',{sql:true});sucio=false;lista();pintarUbicacionesProducto();const ficha=$('mapa-detalle'),lateral=$('ims-home').querySelector('.ims-home-lateral');if(ficha&&ficha.parentElement!==lateral)lateral.append(ficha);const nombres=new Set([...mapa.obtenerModelo().posiciones,...mapa.obtenerModelo().excluidas].map(p=>p.posicion)),faltan=progreso.filter(p=>p.posicion&&!nombres.has(p.posicion)).length;$('ims-mapa-estado').textContent=progreso.filter(p=>p.posicion).length+' ubicaciones solicitadas en este documento'+(faltan?' · '+faltan+' sin coincidencia en el maestro':'')+'. Colores de progreso: estado WMS de las líneas autorizadas. La ocupación SQL es un corte independiente.';if(ubicacionInicial&&id===inventarioInicial){const pos=ubicacionInicial;ubicacionInicial='';if(progreso.some(p=>p.posicion===pos))contar(pos);}
 }catch(err){if(e===epoca)$('ims-mapa-estado').textContent=err.message;}finally{if(e===epoca)consultando=false;}
}
async function panelOperacion(tipo){const id=inv.id,e=epoca,seq=++auxSecuencia,box=$('ims-panel-operacion');box.dataset.vista=tipo;box.dataset.cargando='true';
 try{if(!aux){auxPromesa??=(async()=>{const response=await fetch('/operacion',{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error('No se pudo abrir el módulo de operación.');const doc=new DOMParser().parseFromString(await response.text(),'text/html');for(const el of doc.querySelectorAll('script'))el.remove();box.replaceChildren(...[...doc.querySelector('main').children].map(n=>document.importNode(n,true)));box.classList.add('ims-operacion-integrada');aux=await import('./operacion.mjs');await import('./legado.mjs');return aux;})();await auxPromesa;}if(e!==epoca||seq!==auxSecuencia)return;await aux.abrirPanelIMS(id,tipo,{posicion:ubicacionActiva});if(e!==epoca||seq!==auxSecuencia)return;box.dataset.vista=tipo;box.dataset.cargando='false';}
 catch(err){if(!aux)auxPromesa=null;if(e===epoca&&seq===auxSecuencia){let aviso=$('ims-aux-error');if(!aviso){aviso=nodo('p');aviso.id='ims-aux-error';aviso.setAttribute('role','alert');box.prepend(aviso);}aviso.textContent=err.message;}}
}
function vista(v){if(!inv)return;const modulo=({inicio:'mapa',mapa:'mapa',conteo:'conteo',tabla:'conteo',series:'series',adicionales:'adicionales',analisis:conteoCiego?'conteo':'analitica',supervision:'gestion'})[v];if(modulosUI[modulo]===false){$('ims-borradores-estado').textContent='Este módulo está deshabilitado por administración.';return;}if(lineaActiva&&v!=='conteo'&&v!=='tabla'){lineaActiva=null;void latido();}tab=v;if(['conteo','tabla','analisis','inicio'].includes(v))memoriaVista(actorActual,inv.id,'tab').guardar({v});if(v==='analisis'&&conteoCiego)void revisarRuta();document.dispatchEvent(new CustomEvent('ims:vista-operativa',{detail:{vista:v,inventarioId:inv.id}}));$('ims-filtros-avanzados').open=v==='tabla'&&!matchMedia('(max-width:900px)').matches;$('ims-ranking-panel').hidden=!['inicio','mapa'].includes(v)||location.pathname!=='/ims';if(!['inicio','mapa'].includes(v))mapa?.pausarRecorrido?.();document.body.dataset.imsVista=v;for(const b of tabs.querySelectorAll('[data-vista]')){b.classList.toggle('actual',b.dataset.vista===v);b.setAttribute('aria-pressed',String(b.dataset.vista===v));}$('ims-home').hidden=!['inicio','mapa'].includes(v);$('ims-panel-conteo').hidden=!['conteo','tabla'].includes(v);$('ims-tabla-titulo').textContent=v==='tabla'?'Tabla del inventario':'Conteo físico por ubicación';$('ims-analisis-ciego').hidden=v!=='analisis'||!conteoCiego;$('ims-panel-operacion').hidden=!['series','analisis','adicionales','supervision'].includes(v)||(v==='analisis'&&conteoCiego);if(['inicio','mapa'].includes(v)){void cargarMapa();if(ubicacionActiva)mapa?.enfocar(ubicacionActiva);}if(['series','analisis','adicionales','supervision'].includes(v)&&!(v==='analisis'&&conteoCiego))return panelOperacion(v);}
function tablaTotal(){lineaActiva=null;ubicacionActiva='';void latido();pintarRecorrido();$('ims-etiqueta').hidden=true;$('ims-ubicacion-nombre').textContent='Todas las ubicaciones';vista('tabla');document.dispatchEvent(new CustomEvent('ims:tabla-total',{detail:{inventarioId:inv.id}}));}
for(const b of tabs.querySelectorAll('[data-vista]'))b.onclick=()=>b.dataset.vista==='series'?abrirSeries():b.dataset.vista==='tabla'?tablaTotal():b.dataset.vista==='conteo'&&ubicacionActiva?contar(ubicacionActiva):vista(b.dataset.vista);
$('ims-tabla-total').onclick=tablaTotal;
$('ims-cambiar').onclick=()=>location.pathname==='/ims'?document.dispatchEvent(new Event('ims:elegir-base')):document.body.classList.toggle('ims-cambiando');
$('ims-mapa-actualizar').onclick=()=>void cargarMapa(true);$('ims-posicion-buscar').oninput=lista;
$('ims-busqueda').onsubmit=e=>{e.preventDefault();if(!inv)return;document.dispatchEvent(new CustomEvent('ims:localizar-producto',{detail:{inventarioId:inv.id,codigo:$('ims-codigo-buscar').value}}));};
let resultadoUbicaciones=null;
function pintarUbicacionesProducto(){
 const d=resultadoUbicaciones,box=$('ims-busqueda-resultados');box.replaceChildren();box.hidden=!d?.codigo;
 if(!d||!d.codigo){mapa?.resaltarPosiciones?.([]);return;}
 if(d.cargando||d.error){box.append(nodo('p',d.error||'Buscando ubicaciones autorizadas…'));mapa?.resaltarPosiciones?.([]);return;}
 const grupos=new Map();for(const l of d.filas){if(!grupos.has(l.posicion))grupos.set(l.posicion,[]);grupos.get(l.posicion).push(l);}
 mapa?.resaltarPosiciones?.([...grupos.keys()]);box.append(nodo('strong',d.codigo+' · '+grupos.size+' ubicaciones'+(d.parcial?' · resultados parciales':'')));
 if(grupos.size)box.append(nodo('small','Contorno violeta: ubicaciones coincidentes en el mapa.'));
 if(!grupos.size)box.append(nodo('p','Sin coincidencias en este inventario.'));
 if(d.parcial)box.append(nodo('p','Se consultaron las primeras 2000 líneas coincidentes. Precisa el código para localizar las restantes.'));
 const limpiar=nodo('button','Limpiar búsqueda');limpiar.type='button';limpiar.onclick=()=>{resultadoUbicaciones=null;$('ims-codigo-buscar').value='';pintarUbicacionesProducto();};box.append(limpiar);
 for(const [pos,ls]of [...grupos].sort(([a],[b])=>String(a||'').localeCompare(String(b||''),'es',{numeric:true}))){const card=nodo('div');card.className='ims-producto-ubicacion';card.append(nodo('strong',pos||'Sin ubicación'),nodo('small',[...new Set(ls.map(l=>l.sku+(l.serie?' · Serie '+l.serie:'')))].join(' / ')),nodo('small',ls[0].descripcion||''));
 const ver=nodo('button','Ver en mapa'),contarBtn=nodo('button','Contar aquí');ver.type=contarBtn.type='button';ver.disabled=!pos||!mapa?.obtenerModelo().posiciones.some(p=>p.posicion===pos);ver.onclick=()=>{vista('inicio');mapa?.enfocar(pos);};contarBtn.disabled=!pos||!ls.some(l=>l.puede_contar);contarBtn.onclick=()=>contar(pos);card.append(ver,contarBtn);if(pos&&!mapa?.obtenerModelo().posiciones.some(p=>p.posicion===pos))card.append(nodo('small','Ubicación sin geometría confirmada; disponible en conteo.'));box.append(card);
 }
}
document.addEventListener('ims:ver-localizacion',e=>{if(e.detail?.inventarioId!==inv?.id)return;vista('inicio');$('ims-codigo-buscar').value=e.detail.codigo;document.dispatchEvent(new CustomEvent('ims:localizar-producto',{detail:e.detail}));});
document.addEventListener('ims:ubicaciones-producto',e=>{if(e.detail?.inventarioId!==inv?.id)return;resultadoUbicaciones=e.detail;pintarUbicacionesProducto();});
document.addEventListener('ims:inventario',e=>{if(!e.detail?.inventario)return;inv=e.detail.inventario;resultadoUbicaciones=null;pintarUbicacionesProducto();limpiarPresencia();conteoCiego=true;actorActual=e.detail.usuario?.actorId||'';centro=e.detail.centro;csrf=e.detail.csrf;ubicacionActiva='';$('ims-persona').textContent=e.detail.usuario?.nombre||'';$('ims-archivo').textContent=inv.codigo_operativo;$('ims-header-operativo').hidden=false;$('ims-ubicacion-chip').hidden=false;epoca++;consultando=false;sucio=true;cargado='';progreso=[];mapa?.establecerDatos([]);$('ims-posicion-buscar').value='';$('ims-mapa-estado').textContent='Mapa pendiente de consulta.';$('ims-tabs').hidden=false;document.body.classList.add('ims-seleccionado');document.body.classList.remove('ims-cambiando');$('ims-catalogo').href='/catalogos?inventario='+inv.id+'&sede='+inv.sede;const url=new URL(location.href);url.searchParams.set('inventario',inv.id);url.searchParams.delete('posicion');url.searchParams.delete('sku');history.replaceState(null,'',url);$('ims-ranking-panel').hidden=location.pathname!=='/ims';$('ims-ocupacion-resumen').replaceChildren();const previa=memoriaVista(actorActual,inv.id,'tab').leer().v;
if(previa==='conteo'){ubicacionActiva=memoriaVista(actorActual,inv.id,'lineas').leer().posicion||'';$('ims-ubicacion-nombre').textContent=ubicacionActiva||'Todas las ubicaciones';}
const inicial=new URL(location.href).searchParams.get('vista')==='analisis'?'analisis':['tabla','conteo','analisis'].includes(previa)?previa:location.pathname==='/ims'&&centro?'inicio':'conteo';vista(modulosUI[inicial==='inicio'?'mapa':'conteo']===false?'tabla':inicial);void latido();});
document.addEventListener('ims:captura-confirmada',e=>{if(e.detail?.id!==inv?.id)return;lineaActiva=null;void latido();sucio=true;if(['inicio','mapa'].includes(tab))void cargarMapa();});
document.addEventListener('ims:sesion-cerrada',()=>{inv=null;resultadoUbicaciones=null;pintarUbicacionesProducto();limpiarPresencia();epoca++;mapa?.establecerDatos([]);progreso=[];cargado='';document.body.classList.remove('ims-seleccionado');$('ims-header-operativo').hidden=true;$('ims-ubicacion-chip').hidden=true;$('ims-ranking-panel').hidden=true;$('ims-ranking').replaceChildren();csrf=null;aux?.cerrarSesionIMS();$('ims-posiciones').replaceChildren();$('ims-totales').textContent='';});

document.addEventListener('ims:avance',e=>{if(e.detail?.inventarioId!==inv?.id)return;const anterior=conteoCiego;conteoCiego=e.detail.conteoCiego!==false||modulosUI.analitica===false;tabs.querySelector('[data-vista=analisis]').hidden=false;if(tab==='analisis'&&anterior!==conteoCiego)void vista('analisis');tabs.querySelector('[data-vista=supervision]').hidden=e.detail.puedeSupervisar===false;$('ims-admin').hidden=e.detail.puedeSupervisar===false;$('ims-entregar').hidden=e.detail.puedeSupervisar===false;});

document.addEventListener('ims:tabla-resumen',e=>{if(e.detail?.inventarioId!==inv?.id)return;const t=e.detail.totales;if(t){$('ims-porcentaje').textContent=(t.lineas?Math.round(100*t.contadas/t.lineas):0)+'%';$('ims-referencias').textContent=t.contadas+' / '+t.lineas+' líneas';}});
document.addEventListener('ims:actualizar-capturas',()=>{sucio=true;if(['inicio','mapa'].includes(tab))void cargarMapa();});

$('ims-tema').onclick=()=>{document.body.classList.toggle('claro');try{localStorage.setItem('ims_terminal_tema',document.body.classList.contains('claro')?'claro':'oscuro');}catch{}};$('ims-salir').onclick=()=>$('salir').click();$('ims-admin').onclick=()=>vista('supervision');$('ims-entregar').onclick=async()=>{const id=inv?.id;await vista('supervision');if(id!==inv?.id)return;aux?.abrirEstadoIMS('ENTREGADO');};
setInterval(()=>{$('ims-reloj').textContent=new Date().toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'});},1000);
let lineaActiva=null,latidoEnCurso=false,repetirLatido=false,ultimaClasificacion=0,otros=[];
const avisosEquipo=nodo('dialog'),tituloEquipo=nodo('h2','Actividad del inventario'),listaAvisos=nodo('ol'),estadoEquipo=nodo('small'),cerrarEquipo=nodo('button','Cerrar'),abrirEquipo=nodo('button','Actividad');
avisosEquipo.className='ajuste-dialog';avisosEquipo.setAttribute('aria-label','Actividad del inventario');
cerrarEquipo.type=abrirEquipo.type='button';cerrarEquipo.onclick=()=>avisosEquipo.close();
abrirEquipo.onclick=()=>{avisosEquipo.showModal();void latido();};
listaAvisos.setAttribute('aria-live','polite');avisosEquipo.append(cerrarEquipo,tituloEquipo,estadoEquipo,listaAvisos);document.body.append(avisosEquipo);$('ims-presencia').after(abrirEquipo);document.addEventListener('ims:nota-guardada',()=>{void latido();void estadoSheets();});
let ultimaActividad='';
function verActividad(r){
 const lista=r.actividad||[],firma=JSON.stringify(lista);
 estadoEquipo.textContent='Última consulta '+new Date().toLocaleTimeString('es-EC')+' · Se actualiza cada 5 segundos.';
 if(firma===ultimaActividad)return;
 tituloEquipo.textContent='Actividad · '+(inv?.codigo_operativo||'Inventario');
 listaAvisos.replaceChildren(...lista.map(a=>nodo('li',[new Date(String(a.creado_en).replace(' ','T').replace(/Z?$/,'Z')).toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'}),a.nombre,a.accion,a.sku,a.posicion].filter(Boolean).join(' · '))));
 if(!lista.length)listaAvisos.append(nodo('li','Sin movimientos registrados.'));
 if(ultimaActividad&&!avisosEquipo.open&&lista.length)abrirEquipo.textContent='● Nueva actividad';
 ultimaActividad=firma;
}
avisosEquipo.onclose=()=>abrirEquipo.textContent='Actividad';
function limpiarPresencia(){
 ultimaActividad='';listaAvisos.replaceChildren();estadoEquipo.textContent='Consultando…';abrirEquipo.textContent='Actividad';if(avisosEquipo.open)avisosEquipo.close();
 lineaActiva=null;otros=[];ultimaClasificacion=0;mapa?.establecerPresencia?.([]);
 $('ims-equipo-posicion').hidden=true;$('ims-equipo-posicion').textContent='';$('ims-aviso-compartido').hidden=true;
}
function pintarEquipo(){
 const box=$('ims-equipo-posicion'), coinciden=otros.filter(u=>u.posicion&&u.posicion===ubicacionActiva);
 box.hidden=!otros.length;box.classList.toggle('coincidencia',!!coinciden.length);
 const aviso=coinciden.length?'Coincidencia en '+ubicacionActiva+' con '+coinciden.map(u=>u.nombre).join(', ')+'. Coordinen el SKU antes de confirmar. ':'';
 box.replaceChildren(nodo('strong',aviso||'Equipo en línea'),nodo('small','Ubicación seleccionada en IMS; no representa seguimiento físico ni GPS.'));for(const u of otros){const b=nodo('button',u.nombre+' · '+(u.sku?'contando '+u.sku+' · ':'')+(u.posicion||'Sin posición seleccionada'));b.type='button';b.disabled=!u.posicion;b.onclick=()=>{vista('mapa');mapa?.enfocar(u.posicion,{equipo:true});};box.append(b);}
 const alerta=$('ims-aviso-compartido');alerta.textContent=aviso;alerta.hidden=!aviso;
}
document.addEventListener('ims:linea-activa',e=>{
 if(!inv||inv.id!==e.detail?.inventarioId)return;
 lineaActiva=e.detail.lineaId||null;
 if(lineaActiva){ubicacionActiva=e.detail.posicion||'';$('ims-ubicacion-nombre').textContent=ubicacionActiva;}
 pintarEquipo();void latido();
});
async function latido(){
 if(!inv||!centro||!csrf||document.hidden)return;
 if(latidoEnCurso){repetirLatido=true;return;}
 latidoEnCurso=true;const id=inv.id,e=epoca,pos=ubicacionActiva;
 try{
  const r=await api('/api/centro/presencia',{inventarioId:id,posicion:pos,lineaId:lineaActiva});
  if(e!==epoca)return;
  verActividad(r);$('ims-presencia').textContent=r.personas.length+' activos';
  if(r.avance){$('ims-porcentaje').textContent=(r.avance.lineas?Math.round(100*r.avance.contadas/r.avance.lineas):0)+'%';$('ims-referencias').textContent=r.avance.contadas+' / '+r.avance.lineas+' líneas';}
  otros=r.personas.filter(u=>u.actor_id!==actorActual);
  pintarEquipo();mapa?.establecerPresencia?.(otros);
  if(Date.now()-ultimaClasificacion>=20000){
   ultimaClasificacion=Date.now();
   const ranking=await api('/api/centro/ranking?inventario='+id);
   if(e===epoca)$('ims-ranking').replaceChildren(...ranking.datos.map(u=>nodo('p',u.nombre+' · '+u.capturas+' capturas confirmadas')));
  }
 }catch{if(e===epoca){otros=[];pintarEquipo();mapa?.establecerPresencia?.([]);$('ims-presencia').textContent='Presencia pendiente';estadoEquipo.textContent='Sin actualizar. Reintentando…';}}
 finally{latidoEnCurso=false;if(repetirLatido){repetirLatido=false;void latido();}}
}
setInterval(()=>void latido(),5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void latido();});
$('ims-ocupacion-sql').onclick=async()=>{const b=$('ims-ocupacion-sql');b.disabled=true;try{await api('/api/centro/ocupacion/actualizar',{sede:inv.sede});sucio=true;await cargarMapa(true);}catch(e){$('ims-mapa-estado').textContent=e.message;}finally{b.disabled=false;}};
$('ims-verificar').onclick=async()=>{if(!inv)return;if(!ubicacionActiva){$('ims-borradores-estado').hidden=false;$('ims-borradores-estado').textContent='Selecciona primero una ubicación en el mapa. Esta consulta muestra la ocupación del WMS; no registra conteos ni mueve mercancía.';return;}try{const r=await api('/api/centro/ocupacion-inventario?inventario='+inv.id),ps=r.posiciones.filter(p=>p.posicion===ubicacionActiva);$('ims-borradores-estado').textContent=ps.length?ps.map(p=>p.almacen+' · '+p.bodega+' · '+p.estado).join(' / ')+' · corte '+r.corte.actualizado_en:'La ubicación no tiene un corte SQL disponible. No se declara libre por ausencia de datos.';}catch(e){$('ims-borradores-estado').textContent=e.message;}};
document.dispatchEvent(new Event('ims:solicitar-contexto'));

document.addEventListener('ims:abrir-ajuste',async e=>{const id=inv?.id;if(id!==e.detail?.inventarioId)return;if(!aux)await vista('analisis');if(inv?.id===id)aux?.seleccionarAjuste(e.detail.linea);});
document.addEventListener('ims:contar-posicion',e=>{if(inv?.id===e.detail?.inventarioId&&tab!=='conteo'){ubicacionActiva=e.detail.posicion;$('ims-ubicacion-nombre').textContent=ubicacionActiva;vista('conteo');}});

for(const [id,paso]of [['ims-pos-anterior',-1],['ims-pos-siguiente',1]])$(id).onclick=()=>{const ps=progreso.filter(p=>p.posicion),i=ps.findIndex(p=>p.posicion===ubicacionActiva);if(i>=0&&ps[i+paso])contar(ps[i+paso].posicion);};

let inventarioSeries=null;const seriesDialog=nodo('dialog');seriesDialog.id='ims-series-dialog';seriesDialog.className='ims-series-dialog';seriesDialog.setAttribute('aria-label','Registro de series del inventario');const seriesBarra=nodo('div'),seriesTitulo=nodo('strong','Series del inventario'),seriesCerrar=nodo('button','Volver al conteo');seriesCerrar.type='button';seriesCerrar.onclick=()=>seriesDialog.close();seriesBarra.className='series-dialog-cabecera';const seriesAyuda=nodo('button','Ayuda de series');seriesAyuda.type='button';seriesAyuda.className='ayuda-ims-boton';seriesAyuda.onclick=()=>document.querySelector('.ims-header-acciones .ayuda-ims-boton')?.click();seriesBarra.append(icono('series'),seriesTitulo,seriesAyuda,seriesCerrar);const seriesContexto=nodo('p');seriesContexto.className='series-contexto';seriesDialog.append(seriesBarra,seriesContexto);document.body.append(seriesDialog);const auxAncla=document.createComment('operación integrada');$('ims-panel-operacion').before(auxAncla);
async function abrirSeries(){if(!inv||modulosUI.series===false)return;const id=inv.id;inventarioSeries=id;seriesDialog.dataset.posicion=ubicacionActiva||'';mapa?.pausarRecorrido?.();seriesContexto.textContent=inv.codigo_operativo+' · '+(ubicacionActiva||'Selecciona la ubicación de la serie');seriesDialog.append($('ims-panel-operacion'));$('ims-panel-operacion').hidden=false;document.body.dataset.imsVista='series';seriesDialog.showModal();await panelOperacion('series');if(id===inv?.id&&seriesDialog.open)$('op-serie')?.focus();}
seriesDialog.addEventListener('close',()=>{document.body.dataset.imsVista=tab;auxAncla.after($('ims-panel-operacion'));$('ims-panel-operacion').hidden=!['series','analisis','adicionales','supervision'].includes(tab);if(['analisis','adicionales','supervision'].includes(tab))void panelOperacion(tab);});
document.addEventListener('ims:inventario',e=>{if(e.detail?.inventario&&e.detail.inventario.id!==inventarioSeries&&seriesDialog.open)seriesDialog.close();});document.addEventListener('ims:sesion-cerrada',()=>{if(seriesDialog.open)seriesDialog.close();});
document.addEventListener('ims:politica-ui',e=>{modulosUI=e.detail?.modulos||{};if(inv&&((['inicio','mapa'].includes(tab)&&modulosUI.mapa===false)||(tab==='conteo'&&modulosUI.conteo===false)))tablaTotal();});
document.addEventListener('ims:avance',e=>{if(e.detail?.inventarioId!==inv?.id)return;const box=$('ims-politica-conteo');box.querySelector('.ims-icono')?.remove();box.prepend(icono(e.detail.conteoCiego===false?'ojo':'ciego'));box.title=e.detail.conteoCiego===false?'Cantidades autorizadas por supervisión para esta cuenta.':'Conteo ciego: registra la cantidad observada; IMS mantiene oculto el stock teórico.';});

const ojoModo=nodo('button');ojoModo.id='ims-ojo-modo';ojoModo.type='button';ojoModo.hidden=true;
$('ims-guardar-masivo').after(ojoModo);

function rotuloModo(visible){
 ojoModo.replaceChildren(icono(visible?'ojo':'ciego'));
 ojoModo.dataset.visible=String(visible);
 ojoModo.title=visible?'Ocultar stock a los operarios':'Mostrar stock a los operarios';
 ojoModo.setAttribute('aria-label',ojoModo.title);ojoModo.setAttribute('aria-pressed',String(visible));
}
function mostrarModo(r){
 if(r.inventarioId!==inv?.id)return;
 $('ims-alcance').hidden=r.puedeExcluir!==true||modulosUI.gestion===false;
 ojoModo.hidden=r.puedeConfigurarCantidades!==true||modulosUI.gestion===false;
 rotuloModo(r.stockVisibleOperarios);
}
let popupModo;
ojoModo.onclick=async()=>{
 if(!inv||ojoModo.hidden||popupModo?.open)return;
 const id=inv.id,d=popupModo=nodo('dialog'),nota=nodo('p','Consultando el estado del inventario…');
 d.id='modo-dialogo';d.setAttribute('aria-label','Visibilidad del stock');nota.setAttribute('role','status');
 const cerrar=nodo('button','Cancelar'),cambiar=nodo('button');cambiar.className='primario';cambiar.hidden=true;
 cerrar.onclick=()=>d.close();d.onclose=()=>d.remove();
 const pie=nodo('div');pie.append(cerrar,cambiar);
 d.append(nodo('small',inv.sede+' · '+inv.codigo_operativo),nodo('h2','¿Qué verá el equipo?'),nota,pie);
 document.body.append(d);d.showModal();
 const vigente=()=>d.open&&inv?.id===id;
 try{
  const {inventario:n}=await api('/api/operacion/inventarios/'+id);
  if(!vigente())return;
  if(n.id!==id||!n.puedeConfigurarCantidades||typeof n.mostrarDepot!=='boolean')throw Error('No se confirmó el permiso para cambiar este inventario.');
  rotuloModo(n.mostrarDepot);
  const visible=!n.mostrarDepot;
  d.querySelector('h2').textContent=visible?'¿Mostrar el stock teórico?':'¿Activar el conteo ciego?';
  nota.textContent=visible?'Ahora el conteo es ciego. Todos los operarios de este inventario podrán ver las cantidades del corte y las diferencias.':'Ahora el stock está visible. Se ocultarán las cantidades teóricas y las diferencias a los operarios. Se conservan sus conteos.';
  cambiar.textContent=visible?'Mostrar stock':'Activar modo ciego';cambiar.hidden=false;
  cambiar.onclick=async()=>{
   if(!vigente()||cambiar.disabled)return;
   cambiar.disabled=cerrar.disabled=true;d.oncancel=e=>e.preventDefault();nota.textContent='Guardando…';
   const operacionId=crypto.randomUUID();
   try{
    const r=await api('/api/operacion/depot',{operacionId,inventarioId:id,versionEsperada:String(n.version),visible});
    if(!vigente())return;
    if(!r.ok||r.operacionId!==operacionId||r.inventarioId!==id||r.mostrarDepot!==visible)throw Error('Respuesta sin confirmar.');
    rotuloModo(visible);d.querySelector('h2').textContent=visible?'Stock visible':'Conteo ciego activo';
    nota.textContent='Cambio guardado. Los equipos conectados lo recibirán en su próxima actualización.';
    if($('op-depot'))$('op-depot').checked=visible;
   }catch(err){nota.textContent=err.message+' Cierra y vuelve a consultar el estado antes de reintentar.';}
   finally{d.oncancel=null;cambiar.hidden=true;cerrar.disabled=false;cerrar.textContent='Cerrar';}
  };
 }catch(err){nota.textContent=err.message;cerrar.textContent='Cerrar';}
};
for(const tipo of ['ims:inventario','ims:sesion-cerrada'])document.addEventListener(tipo,()=>{ojoModo.hidden=true;popupModo?.close();});
document.addEventListener('ims:avance',e=>mostrarModo(e.detail));
document.addEventListener('ims:modo-guardado',e=>{if(inv?.id===e.detail.id)rotuloModo(e.detail.visible);});

function pintarAvanceVivo(r){const t=r.totales;if(!t)return;const porcentaje=Number(t.lineas)?Math.round(Number(t.c1)*100/Number(t.lineas)):0;$('ims-porcentaje').textContent=porcentaje+'%';$('ims-referencias').textContent=t.c1+' / '+t.lineas+' líneas';$('ims-porcentaje').title='Avance C1 · última consulta '+new Date().toLocaleTimeString('es-EC');}
document.addEventListener('ims:avance',e=>{if(e.detail?.inventarioId===inv?.id)pintarAvanceVivo(e.detail);});
let consultandoAvance=false;setInterval(async()=>{if(document.hidden||!inv||consultandoAvance)return;const id=inv.id;consultandoAvance=true;try{const r=await api('/api/operacion/inventarios/'+id+'/avance');if(inv?.id===id){
 pintarAvanceVivo(r);mostrarModo(r);
 document.dispatchEvent(new CustomEvent('ims:comprobar-modo',{detail:r}));
}}catch{/* La próxima consulta reintenta; no interrumpe la captura. */}finally{consultandoAvance=false;}},10000);

let leyendoSheets=false;
async function estadoSheets(){if(leyendoSheets||!centro||!inv||document.hidden)return;const id=inv.id,e=epoca;leyendoSheets=true;try{const r=await api('/api/centro/conteos-google-estado?inventario='+id);if(e!==epoca)return;const b=$('ims-sheets-estado');document.dispatchEvent(new CustomEvent('ims:estado-hoja',{detail:{id,mensaje:r.mensaje}}));b.textContent=r.mensaje+(r.confirmadoEn?' · '+new Date(r.confirmadoEn).toLocaleTimeString('es-EC',{timeZone:'America/Guayaquil'}):'');b.className=r.pendiente||r.incidencias?'aviso':'nota';$('ims-sheets-revisar').hidden=!(r.incidencias&&r.puedeRevisar);}catch{if(e===epoca){const mensaje='No se pudo verificar Sheets. Las capturas locales conservan su estado.';$('ims-sheets-estado').textContent=mensaje;document.dispatchEvent(new CustomEvent('ims:estado-hoja',{detail:{id,mensaje}}));}}finally{leyendoSheets=false;}}
setInterval(()=>void estadoSheets(),15000);document.addEventListener('ims:actualizar-capturas',()=>void estadoSheets());

$('ims-sheets-revisar').onclick=async()=>{if(!inv)return;const id=inv.id;try{const r=await api('/api/centro/conteos-google-estado?inventario='+id+'&detalle=1');if(inv?.id!==id)return;const d=nodo('dialog'),cerrar=nodo('button','Cerrar'),tabla=nodo('table'),thead=nodo('thead'),tr=nodo('tr'),body=nodo('tbody');d.className='ajuste-dialog';d.setAttribute('aria-label','Diferencias entre IMS y Sheets');for(const t of ['SKU / serie / posición','Causa','IMS · C1 / C2 / C3','Sheets · C1 / C2 / C3','Revisión'])tr.append(nodo('th',t));thead.append(tr);tabla.append(thead,body);for(const x of r.detalle){const row=nodo('tr');row.append(nodo('td',[x.sku,x.serie,x.posicion,x.hoja].filter(Boolean).join(' · ')),nodo('td',String(x.motivo||'').replaceAll('_',' ')));for(const k of ['mysql','google'])row.append(nodo('td',x[k]?['conteo_1','conteo_2','conteo_final'].map(c=>x[k][c]??'—').join(' / '):'—'));const td=nodo('td');if(x.posicion){const b=nodo('button','Ir a esta posición');b.type='button';b.onclick=()=>{d.close();contar(x.posicion);};td.append(b);}row.append(td);body.append(row);}cerrar.type='button';cerrar.onclick=()=>d.close();d.append(nodo('h2','Diferencias entre IMS y Sheets'),nodo('p','Se conservaron los valores observados. Revisa la existencia y aplica el ajuste autorizado con motivo y justificación. Máximo 200 incidencias por consulta.'),tabla,cerrar);document.body.append(d);d.onclose=()=>d.remove();d.showModal();}catch(e){$('ims-sheets-estado').textContent=e.message;}};

// El lector y las cantidades conservan sus nodos y manejadores al rotar la pantalla.
if(location.pathname==='/ims'){
 const cuerpo=document.body;
 const mas=nodo('button','Más opciones');
 mas.type='button';mas.id='ims-movil-mas';
 mas.setAttribute('aria-controls','ims-header-operativo ims-tabs ims-resumen-conteo');
 function ampliar(activo){
  cuerpo.classList.toggle('ims-movil-ampliado',activo);
  mas.setAttribute('aria-expanded',String(activo));
  mas.textContent=activo?'Cerrar opciones':'Más opciones';
 }
 $('ims-archivo').parentElement.classList.add('ims-identidad');
 $('ims-header-operativo').querySelector('.ims-header-acciones').before(mas);
 ampliar(false);
 mas.onclick=()=>ampliar(!cuerpo.classList.contains('ims-movil-ampliado'));
 document.addEventListener('ims:inventario',()=>ampliar(false));
 document.addEventListener('ims:vista-operativa',()=>ampliar(false));
 const movil=matchMedia('(max-width:700px),(max-height:500px) and (max-width:960px) and (pointer:coarse)');
 const codigo=$('ims-scan-codigo'),modo=nodo('button','Lector físico');
 modo.type='button';modo.id='ims-movil-hardware';
 let hardware=false;
 const placeholder=codigo.placeholder;
 const localizar=$('ims-localizar-codigo'),textoLocalizar=localizar.textContent;
 const tabla=tabs.querySelector('[data-vista=tabla]');
 const textoTabla=tabla.textContent;
 tabla.setAttribute('aria-label',textoTabla);
 localizar.setAttribute('aria-label',textoLocalizar);
 function configurarLector(){
  const etiqueta=tabla.querySelector('span')||tabla;
  etiqueta.textContent=movil.matches?'Tabla':textoTabla;
  localizar.textContent=movil.matches?'Ubicaciones':textoLocalizar;
  $('ims-scan-regla').textContent=movil.matches||matchMedia('(pointer:coarse)').matches?'1 suma al borrador · Otra cantidad indica el total · Confirma antes de registrar':'1 acumula · Otra cantidad guarda el total · Serie guarda 1';
  codigo.placeholder=movil.matches?'EAN, SKU o serie':placeholder;
  if(hardware&&movil.matches)codigo.inputMode='none';
  else codigo.removeAttribute('inputmode');
  modo.setAttribute('aria-pressed',String(hardware));
  modo.textContent=hardware?'Lector activo ✓':'Lector físico';
 }
 modo.onclick=()=>{
  hardware=!hardware;configurarLector();
  codigo.focus({preventScroll:true});
  $('ims-scan-form').scrollIntoView({block:'nearest'});
 };
 movil.addEventListener('change',configurarLector);
 configurarLector();
 $('ims-camara-rapida').before(modo);
 // Mantener el resultado junto al lector sin robar el foco de una cantidad manual.
 new MutationObserver(()=>{
  if(!movil.matches||document.activeElement!==codigo)return;
  if(!$('ims-resultado-captura').hidden){
   const resultado=$('ims-resultado-captura');
   if(resultado.getBoundingClientRect().top<0&&codigo.getBoundingClientRect().bottom-resultado.getBoundingClientRect().top<innerHeight)
    resultado.scrollIntoView({block:'start'});
  }
 }).observe($('ims-resultado-captura'),{childList:true});
 new MutationObserver(()=>{
  const lista=$('ims-scan-coincidencias');
  if(movil.matches&&lista.childElementCount&&document.activeElement===codigo)lista.scrollIntoView({block:'start'});
 }).observe($('ims-scan-coincidencias'),{childList:true});
 const ir=nodo('button','Ver filas ↓');
 ir.type='button';ir.id='ims-movil-filas';
 ir.onclick=()=>{
  const tabla=$('planilla-vista').hidden?$('captura-tabla'):$('planilla-vista');
  (tabla.querySelector('tbody tr')||tabla).scrollIntoView({block:'start'});
 };
 $('ims-camara-rapida').after(ir);
 const volver=nodo('button','Volver al lector ↑');
 volver.id='ims-movil-lector';volver.type='button';
 volver.onclick=()=>{
  if(tab==='tabla'&&!$('ims-panel-conteo').classList.contains('lector-visible'))$('ims-ver-lector').click();
  $('ims-scan-codigo').focus({preventScroll:true});
  $('ims-scan-form').scrollIntoView({block:'start'});
 };
 $('ims-panel-conteo').querySelector('.pie-tabla').prepend(volver);
}

let turnoRuta=0;
async function revisarRuta(){
 const turno=++turnoRuta,id=inv.id,box=$('ims-avance-ciego');
 box.replaceChildren(nodo('p','Consultando capturas…'));
 const vigente=()=>turno===turnoRuta&&inv?.id===id&&tab==='analisis'&&conteoCiego;
 try{
  const {total,contadas,tareas}=await api('/api/inventarios/'+id+'/lineas?rutaConteo=1');
  if(!vigente())return;
  const actualizar=nodo('button','Actualizar');
  actualizar.onclick=revisarRuta;
  box.replaceChildren(nodo('strong',contadas+' de '+total+' grupos con C1 · '+(total?Math.round(100*contadas/total):0)+' %'),actualizar);
  for(const estado of ['Recontar','Sin contar','Solo C1']){
   const filas=tareas.filter(x=>x.estado===estado),d=nodo('details');
   d.open=estado==='Recontar';
   d.append(nodo('summary',estado+' ('+filas.length+')'));
   if(estado==='Solo C1')d.append(nodo('p','Segundo conteo solo si lo solicita el líder.'));
   if(estado==='Recontar')d.append(nodo('p','C1 y C2 distintos. Falta el conteo final.'));
   let i=0;
   const mas=nodo('button','Ver más');
   function pagina(){
    for(const x of filas.slice(i,i+40)){
     const b=nodo('button',(x.posicion||'Ver tabla')+' · '+x.sku+' · '+x.cliente);
     b.onclick=()=>x.posicion?contar(x.posicion):tablaTotal();d.append(b);
    }
    i+=40;if(i<filas.length)d.append(mas);else mas.remove();
   }
   mas.onclick=pagina;pagina();box.append(d);
  }
 }catch(e){if(vigente())box.textContent=e.message;}
}

$('ims-alcance').onclick=()=>{if(inv)void gestionarAlcance(inv.id,api);};
$('ims-detalle-avance').onclick=()=>{
 if(!inv)return;
 const id=inv.id;
 abrirAvance(inv.codigo_operativo,()=>api('/api/operacion/inventarios/'+id+'/avance?detalle=1'));
};
