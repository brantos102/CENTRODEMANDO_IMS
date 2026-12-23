import {$,nodo,api,enlace,boton,opciones,aviso,tabla} from './comun-centro.mjs';
const fecha=s=>s?new Date(s).toLocaleString('es-EC',{timeZone:'America/Guayaquil',hour12:false})+' · Ecuador':'Sin confirmar';
const estadoTexto=s=>s==='EN_CURSO'?'En proceso / validación':'Entregados';
const externo=(t,u)=>{const a=enlace(t,u,'boton');a.target='_blank';a.rel='noopener noreferrer';return a;};
const descripcion=i=>(i.fila?'Fila '+i.fila+' · ':'')+({GOOGLE_FECHA_INVALIDA:'Hay una fecha sin año verificable en la fuente.',ESCRITURA_NO_AUTORIZADA:'Consolidado en IMS; falta autorizar la publicación en Sheets.',GOOGLE_REPORTE_NO_IDENTIFICADO:'Revisar la asociación entre el cliente y su archivo.',GOOGLE_REPORTE_NO_CONFIRMADO:'Google no confirmó esta publicación. El corte IMS se conserva.',GOOGLE_FUENTE_CAMBIO:'La fuente cambió durante la lectura; se conserva el corte anterior.'}[i.codigo]||i.mensaje||i.codigo);
export function instalarReportesClientes({contexto,esperarTrabajo,encolar}){
 const seleccion=new Map();
 let seq=0,pagina=1,ultimo=null;
 async function directorio(){const ctx=contexto();if(ctx?.perfil.rol!=='ADMIN'||!ctx.perfil.sedes.includes('UIO')){$('reportes-directorio').hidden=true;return;}
  try{const d=await api('/api/centro/clientes/reportes-directorio'),t=nodo('table'),thead=nodo('thead'),tr=nodo('tr');
   for(const h of ['Cliente','Consolidado en IMS','Publicado en Google','Enlace del reporte','Novedades'])tr.append(nodo('th',h));thead.append(tr);t.append(thead);const body=nodo('tbody');
   const manual=nodo('button'),todos=$('reportes-google-publicar');
   manual.type='button';
   const actualizar=()=>{
    manual.textContent='Consolidar manualmente ('+seleccion.size+')';
    manual.disabled=todos.disabled||!seleccion.size||seleccion.size>100;
   };
   for(const id of seleccion.keys())if(!d.clientes.some(c=>c.id===id&&c.cliente===seleccion.get(id)))seleccion.delete(id);
   actualizar();
   manual.onclick=async()=>{
    if(todos.disabled||!seleccion.size||!confirm('¿Actualizar IMS y publicar en Sheets para '+[...seleccion.values()].join(', ')+'? Confirma que revisaste las diferencias. Esta acción conserva los conteos y ajustes.'))return;
    manual.disabled=true;
    try{await publicar({clientesSeleccionados:[...seleccion.keys()]});}finally{actualizar();}
   };
   for(const c of d.clientes){const row=nodo('tr'),nom=nodo('td'),bd=nodo('td'),gs=nodo('td'),link=nodo('td'),nov=nodo('td');if(c.id){
     const casilla=nodo('input');casilla.type='checkbox';casilla.checked=seleccion.has(c.id);
     casilla.setAttribute('aria-label','Consolidar '+c.cliente);
     casilla.onchange=()=>{if(casilla.checked)seleccion.set(c.id,c.cliente);else seleccion.delete(c.id);actualizar();};
     nom.append(casilla);
    }
    nom.append(c.id?boton(c.cliente,()=>{$('reporte-cliente').value=c.id;pagina=1;return cargar();}):nodo('strong',c.cliente));
    for(const estado of ['ENTREGADO','EN_CURSO']){const corte=c.cortes.find(x=>x.estado===estado);bd.append(nodo('div',estadoTexto(estado)+' · '+(corte?corte.filas+' filas · '+fecha(corte.consolidadoEn):'Pendiente de consolidar')));gs.append(nodo('div',estadoTexto(estado)+' · '+fecha(corte?.publicacion?.confirmadoEn),corte?.publicacion?.firma===corte?.firma&&corte?'reporte-correcto':'reporte-pendiente'));if(corte?.publicacion&&corte.publicacion.firma!==corte.firma)gs.append(nodo('small','Hay un corte IMS posterior pendiente de publicar.'));if(corte?.clientesVacios)nov.append(nodo('p',corte.clientesVacios+' filas sin cliente escrito; pertenecen al archivo registrado.','reporte-pendiente'));if(corte?.fechasInicioPendientes)nov.append(nodo('p',corte.fechasInicioPendientes+' filas sin fecha de inicio.','reporte-pendiente'));}
    link.append(externo('Abrir '+c.cliente+' en Sheets',c.url));for(const i of c.incidencias)nov.append(nodo('p',(i.hoja||i.etapa||'Reporte')+' · '+descripcion(i)+(i.http?' (HTTP '+i.http+')':''),'reporte-pendiente'));if(!nov.children.length)nov.textContent=c.cortes.length?'Sin incidencias registradas':'Sin consolidación registrada';for(const [j,td]of [nom,bd,gs,link,nov].entries())td.dataset.label=['Cliente','Consolidado en IMS','Publicado en Google','Enlace del reporte','Novedades'][j];row.append(nom,bd,gs,link,nov);body.append(row);
   }t.append(body);$('reportes-directorio-tabla').replaceChildren(nodo('p','Marca de 1 a 100 clientes de UIO. Se actualizarán entregados y en curso. Revisa antes los ajustes pendientes.'),manual,t);
  }catch(e){$('reportes-directorio-tabla').textContent=e.message;}
 }
 async function cargar(){
  const n=++seq,ctx=contexto();if(!ctx?.perfil.permisos.exportar)return;const qs=new URL(location.href).searchParams;
  if(!$('reporte-cliente').options.length){opciones($('reporte-cliente'),ctx.clientes);if(ctx.clientes.some(c=>c.id===qs.get('cliente')))$('reporte-cliente').value=qs.get('cliente');}
  if(!$('reporte-anio').dataset.iniciado){for(let a=Number(ctx.hoy.slice(0,4));a>=2020;a--)$('reporte-anio').append(new Option(String(a),String(a)));if([...$('reporte-anio').options].some(o=>o.value===qs.get('anio')))$('reporte-anio').value=qs.get('anio');if(qs.get('estado')==='EN_CURSO')$('reporte-estado').value='EN_CURSO';$('reporte-anio').dataset.iniciado='1';}
  const cliente=$('reporte-cliente').value;if(!cliente)return;
  if(['ADMIN','LIDER'].includes(ctx.perfil.rol)){
   let libros=$('libros-alcance');
   if(!libros){libros=nodo('div',undefined,'barra');libros.id='libros-alcance';$('cliente-reporte-form').before(libros);}
   const url='/api/centro/consulta-clientes?excel=1&vista=libro';
   libros.replaceChildren(nodo('strong','Activos y entregados · todas las fechas'),enlace('Excel de '+$('reporte-cliente').selectedOptions[0].textContent,url+'&cliente='+encodeURIComponent(cliente),'boton'),enlace('Excel de todos mis clientes',url,'boton'));
  }
  const q=new URLSearchParams({anio:$('reporte-anio').value,estado:$('reporte-estado').value,pagina:String(pagina)});for(const k of ['codigo','posicion','mercancia','resultado'])if($('reporte-'+k).value)q.set(k,$('reporte-'+k).value.trim());
  $('reporte-cliente-estado').textContent='Consultando el consolidado de IMS…';$('reporte-cliente-enlaces').replaceChildren();$('reporte-cliente-tabla').replaceChildren();$('reporte-paginacion').replaceChildren();
  try{const r=await api('/api/centro/clientes/'+cliente+'/reporte?'+q);if(n!==seq)return;ultimo=r;
   for(const a of r.aniosDisponibles||[])if(![...$('reporte-anio').options].some(o=>o.value===a))$('reporte-anio').append(new Option(a,a));
   const resumen=nodo('div',undefined,'reporte-resumen');for(const [k,v]of [['Líneas filtradas',r.totalFilas],['Inventarios',r.inventarios.length],['Consolidado en IMS',fecha(r.consolidadoEn)],['Publicado en Google',fecha(r.publicacion?.confirmadoEn)]]){const box=nodo('div');box.append(nodo('small',k),nodo('strong',String(v)));resumen.append(box);}
   $('reporte-cliente-estado').replaceChildren(nodo('h2',r.cliente.nombre+' · '+estadoTexto(r.estado)),nodo('p',r.totalFilas+' líneas · '+r.inventarios.length+' inventarios'),resumen,nodo('p','Original Google consultado: '+fecha(r.fuente?.consultadoEn)+' · Consulta IMS: '+fecha(r.actualizadoEn)));
   if(r.aviso)$('reporte-cliente-estado').append(nodo('p',r.aviso,'mensaje advertencia'));
   if(r.clientesVacios)$('reporte-cliente-estado').append(nodo('p',r.clientesVacios+' filas sin cliente escrito. Se conserva el valor original y la pertenencia al archivo registrado.','reporte-pendiente'));
   if(r.fechasInicioPendientes)$('reporte-cliente-estado').append(nodo('p',r.fechasInicioPendientes+' filas sin fecha de inicio. Se conservan vacías; el año usa la fecha final cuando está disponible.','reporte-pendiente'));
   if(r.publicacion?.firma!==r.firma||!r.publicacion)$('reporte-cliente-estado').append(nodo('p','La publicación de este corte en Google aún no está confirmada.','reporte-pendiente'));
   if(!r.totalFilas)$('reporte-cliente-estado').append(nodo('p','No hay filas para este filtro. '+(r.aniosDisponibles?.length?'Años con datos: '+r.aniosDisponibles.join(', ')+'. Selecciona Todos los años para consultarlos.':'')));
   q.delete('pagina');for(const [ext,label]of [['csv','Descargar reporte completo CSV'],['xlsx','Exportar XLSX'],['pdf','Exportar PDF']])$('reporte-cliente-enlaces').append(enlace(label,'/api/centro/clientes/'+cliente+'/reporte.'+ext+'?'+q,'boton'+(ext==='xlsx'?' principal':'')));
   $('reporte-cliente-enlaces').append(nodo('small','Las descargas incluyen todas las filas de los filtros actuales. PDF: máximo 20.000 filas.'));
   if(r.fuente?.url)$('reporte-cliente-enlaces').append(externo('Abrir Google Sheets del cliente',r.publicacion?.url||r.fuente.url));
   tabla($('reporte-cliente-tabla'),r.cabecera,r.filas);$('reporte-cliente-tabla').prepend(nodo('p','Los filtros superiores buscan en todo el consolidado. La búsqueda rápida y el orden de columnas se aplican a esta página.'));
   for(const [i,tr]of [...$('reporte-cliente-tabla').querySelectorAll('tbody tr')].entries()){const resultado=String(r.filas[i]?.[19]||'');tr.classList.toggle('reporte-diferencia',/FALT|SOBR|DIFER/i.test(resultado));if(tr.children[19]){tr.children[19].classList.add('reporte-resultado');tr.children[19].title=resultado;}}
   const anterior=boton('← Anterior',()=>{pagina--;return cargar();}),siguiente=boton('Siguiente →',()=>{pagina++;return cargar();});anterior.disabled=pagina<=1;siguiente.disabled=pagina>=r.paginas;$('reporte-paginacion').replaceChildren(anterior,nodo('span','Página '+pagina+' de '+r.paginas+' · hasta 100 filas por página'),siguiente);
   const url=new URL('/centro',location.origin);url.searchParams.set('cliente',cliente);url.searchParams.set('anio',q.get('anio'));url.searchParams.set('estado',q.get('estado'));url.hash='reportes';history.replaceState(null,'',url.pathname+url.search+url.hash);
  }catch(e){if(n===seq)$('reporte-cliente-estado').textContent=e.message;}
 }
 $('cliente-reporte-form').onsubmit=e=>{e.preventDefault();pagina=1;void cargar();};
 $('reporte-limpiar').onclick=()=>{for(const k of ['codigo','posicion','mercancia','resultado'])$('reporte-'+k).value='';pagina=1;void cargar();};
 $('reportes-google-publicar').onclick=()=>{if(confirm('¿Consolidar y publicar todos los clientes de UIO?'))return publicar({});};
 async function publicar(opciones){const b=$('reportes-google-publicar');b.disabled=true;try{$('reportes-google-estado').textContent='Leyendo las fuentes, consolidando en IMS y luego publicando en Google…';const j=await encolar('REPORTES_CLIENTES',opciones),r=await esperarTrabajo(j.trabajoId);
  if(r.resumen){
   $('reportes-google-estado').textContent=r.cortes+' cortes IMS · '+r.publicadas+' hojas publicadas · '+r.alertas+' incidencias.';
   await cargar();return;
  }
  $('reportes-google-estado').replaceChildren(nodo('p',(r.consolidados?.length||0)+' cortes guardados en IMS · '+r.reportes.length+' hojas publicadas · '+r.incidencias.length+' incidencias.'));for(const i of r.incidencias)$('reportes-google-estado').append(nodo('p',i.cliente+' · '+(i.hoja||i.etapa||'')+' · '+descripcion(i)));await cargar();aviso('');}catch(e){$('reportes-google-estado').textContent=e.message;}finally{b.disabled=false;await directorio();}};
 $('consolidado-proceso').onclick=async()=>{const b=$('consolidado-proceso');b.disabled=true;try{const j=await encolar('CONSOLIDADO_PROCESO',{}),r=await esperarTrabajo(j.trabajoId);$('consolidado-proceso-estado').replaceChildren(nodo('p',r.inventarios.length+' inventarios · '+r.filas+' líneas · corte '+fecha(r.corte)),enlace('Descargar consolidado general ZIP',r.descarga,'boton principal'));aviso('');}catch(e){$('consolidado-proceso-estado').textContent=e.message;}finally{b.disabled=false;}};
 const refresco=setInterval(()=>{if(!$('vista-reportes').hidden&&!document.hidden&&!document.activeElement?.matches('input,select,textarea')&&!$('reportes-google-publicar').disabled)void Promise.all([cargar(),directorio()]);},60000);window.addEventListener('pagehide',()=>clearInterval(refresco),{once:true});
 return async()=>{
  const pf=contexto()?.perfil;
  const todo=$('reportes-google-publicar');
  todo.hidden=!pf?.sedes.includes('UIO')||!(pf.rol==='ADMIN'||pf.rol==='LIDER'&&pf.permisos.exportar&&!pf.permisos.soloConsulta);
  todo.textContent='Consolidar todos los clientes · UIO';
  if(!todo.hidden)todo.closest('details').open=true;
  await Promise.all([cargar(),directorio()]);};
}
