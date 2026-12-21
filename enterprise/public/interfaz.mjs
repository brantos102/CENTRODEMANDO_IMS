import {icono,iconoFuncion} from './iconos.mjs';
import {instalarNavegacionUI} from './navegacion-ui.mjs';
import {instalarAyudaIMS,fijarPerfilGuia} from './ayuda-ims.mjs';
/** Navegación común: conserva el inventario seleccionado al pasar entre áreas. */
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
document.body.classList.add('suite-ims');
try{document.body.classList.toggle('claro',localStorage.getItem('ims_tema')==='claro');}catch{}
const header=make('div',null,'suite-header'),brand=make('a',null,'suite-brand');brand.href='/centro';const logo=make('img');logo.src='/assets/itsa-marca.svg';logo.alt='Itsanet';logo.className='itsa-logotipo';brand.append(logo,make('span','IMS','suite-nombre'));const subtitulo=make('small','Centro de Mando · UIO / GYE');brand.lastChild.append(subtitulo);const estado=make('span','Acceso individual','suite-entorno'),tema=make('button','☾','suite-tema');tema.type='button';tema.setAttribute('aria-label','Cambiar tema de ITSANET IMS');tema.onclick=()=>{document.body.classList.toggle('claro');try{localStorage.setItem('ims_tema',document.body.classList.contains('claro')?'claro':'oscuro');}catch{}};header.append(brand,estado,tema);
const nav=make('nav',null,'suite-nav');nav.setAttribute('aria-label','Áreas de ITSANET IMS');const areas=[['Centro de Mando','/centro'],['Conteo','/ims'],['Gestión avanzada','/operacion'],['Stock ERP','/erp'],['Crear inventario','/crear'],['Ubicaciones','/catalogos']];
for(const [nombre,path]of areas){const a=make('a',nombre);a.href=path;if(path==='/ims'&&!['/ims','/inventarios'].includes(location.pathname)){a.target='_blank';a.rel='noopener noreferrer';}a.dataset.area=path;if(['/crear','/erp','/operacion'].includes(path))a.hidden=true;const actual=path==='/ims'&&['/ims','/inventarios','/wms'].includes(location.pathname)||location.pathname===path||(path==='/inventarios'&&location.pathname==='/wms')||(path==='/centro'&&location.pathname==='/');if(actual){a.classList.add('actual');a.setAttribute('aria-current','page');}nav.append(a);}document.body.prepend(nav);document.body.prepend(header);
function actualizarEnlacesInventario(id){if(!/^[a-f0-9-]{36}$/.test(id||''))return;for(const a of document.querySelectorAll('.suite-nav a,.suite-header a,#navegacion a,body>header a,aside .acciones a')){const destino=new URL(a.href,location.origin);if(destino.origin===location.origin&&['/centro','/ims','/inventarios','/operacion','/catalogos'].includes(destino.pathname)){destino.searchParams.set('inventario',id);a.href=destino.pathname+destino.search+destino.hash;}}}
function contexto(){actualizarEnlacesInventario(document.getElementById('op-inventario')?.value||new URL(location.href).searchParams.get('inventario'));}
document.addEventListener('ims:inventario',e=>{if(e.detail?.usuario?.actorId)identificarInterfaz(e.detail.usuario.actorId);actualizarEnlacesInventario(e.detail?.id);});document.getElementById('op-inventario')?.addEventListener('change',contexto);contexto();
window.addEventListener('storage',e=>{if(location.pathname==='/ims'){if(e.key==='ims_terminal_tema')document.body.classList.toggle('claro',e.newValue!=='oscuro');return;}if(e.key==='ims_tema')document.body.classList.toggle('claro',e.newValue==='claro');});
let navegacionUI;
async function permisos(){try{const r=await fetch('/api/sesion',{credentials:'same-origin',cache:'no-store'});if(!r.ok){fijarPerfilGuia(null);configurarAvisos(null,null);navegacionUI?.actualizar(null,null);nav.hidden=true;const propio=document.getElementById('navegacion');if(propio)propio.hidden=true;estado.textContent='Acceso individual';return;}const s=await r.json();identificarInterfaz(s.usuario?.actorId);let crear=false,perfil=null;exportarUI=false;nav.hidden=false;if(s.centroDisponible){const p=await fetch('/api/centro/perfil',{credentials:'same-origin',cache:'no-store'});if(p.ok){perfil=(await p.json()).perfil;fijarPerfilGuia(perfil.rol);
 if(perfil.permisos?.soloConsulta){
  if(location.pathname!=='/centro'){location.replace('/centro');return;}
  nav.hidden=true;exportarUI=false;actualizarDescargas();configurarAvisos(null,null);
  const menu=document.getElementById('navegacion');if(menu)menu.hidden=true;
  estado.textContent='Solo lectura';return;
 }
 crear=perfil?.permisos?.crear===true&&!perfil.cambiar_clave;exportarUI=perfil?.modulos?.reportes!==false&&!perfil.cambiar_clave;actualizarDescargas();}}else if(s.operacionNativa){const p=await fetch('/api/operacion',{credentials:'same-origin',cache:'no-store'});if(p.ok)crear=(await p.json()).ambitos?.length>0;}for(const a of nav.querySelectorAll('a')){if(['/crear','/erp','/operacion'].includes(a.dataset.area))a.hidden=!crear;if(perfil?.cambiar_clave)a.hidden=true;}actualizarDescargas();const propio=document.getElementById('navegacion');if(propio)propio.hidden=!!perfil?.cambiar_clave;estado.textContent=perfil?.cambiar_clave?'Completa tu clave inicial':'Sesión activa';navegacionUI?.actualizar(perfil,s,{crear});document.body.dataset.rolInterfaz=perfil?.rol||'';actualizarContexto(perfil);aplicarPolitica(perfil);configurarAvisos(perfil,s);}catch{}}
document.addEventListener('ims:sesion',()=>void permisos());void permisos();

instalarAyudaIMS();

// Preferencias de presentación por cuenta en este navegador; no cambian permisos.
let actorUI=null,preferencias={tema:'claro',ocultos:[]};
const modulosUI=()=>location.pathname==='/ims'?[['inicio','Inicio y mapa','#ims-tabs [data-vista="inicio"]'],['series','Series','#ims-tabs [data-vista="series"]'],['analisis','Análisis','#ims-tabs [data-vista="analisis"]'],['adicionales','Adicionales','#ims-tabs [data-vista="adicionales"]'],['tabla','Tabla del inventario','#ims-tabs [data-vista="tabla"]']]:[['metricas','Indicadores del panel','#kpis'],['monitor','Monitor de hoy','#monitor-hoy'],['agenda','Cronograma de actividades','#agenda-panel'],['operativo','Cronograma operativo','#cronograma-operativo-panel'],['actividad','Actividades actuales','#actividad-panel'],['archivos','Inventarios y documentos','#archivos-panel']];
const claveUI=()=> 'ims_presentacion_v1:'+actorUI;
function aplicarInterfaz(){document.body.dataset.uiActor=actorUI??'';document.body.classList.toggle('claro',preferencias.tema!=='oscuro');for(const [id,,selector] of modulosUI())for(const e of document.querySelectorAll(selector))e.dataset.uiOculto=preferencias.ocultos.includes(id)?'1':'0';}
function identificarInterfaz(actor){if(!/^[a-f0-9-]{36}$/.test(actor||''))return;if(actorUI!==actor){actorUI=actor;document.dispatchEvent(new Event('ims:columnas-usuario'));}preferencias={tema:'claro',ocultos:[]};try{const p=JSON.parse(localStorage.getItem(claveUI())||'null');if(p&&['claro','oscuro'].includes(p.tema)&&Array.isArray(p.ocultos))preferencias={tema:p.tema,ocultos:p.ocultos.filter(x=>typeof x==='string')};}catch{}aplicarInterfaz();}
function guardarInterfaz(){if(!actorUI)return;try{localStorage.setItem(claveUI(),JSON.stringify(preferencias));}catch{}aplicarInterfaz();}
function cambiarTemaUI(e){if(!actorUI)return;e.preventDefault();e.stopImmediatePropagation();preferencias.tema=preferencias.tema==='oscuro'?'claro':'oscuro';guardarInterfaz();}
for(const id of ['tema','ims-tema'])document.getElementById(id)?.addEventListener('click',cambiarTemaUI,true);tema.addEventListener('click',cambiarTemaUI,true);
const personalizar=make('button','Personalizar','suite-personalizar');personalizar.type='button';personalizar.setAttribute('aria-label','Personalizar tema y módulos');header.append(personalizar);
const personalizarConteo=personalizar.cloneNode(true);document.querySelector('.ims-header-acciones')?.prepend(personalizarConteo);
function abrirPreferencias(){if(!actorUI)return;const d=make('dialog',null,'ims-preferencias'),titulo=make('h2','Tu espacio de trabajo'),ayuda=make('p','Elige el aspecto y los módulos que usas. Se guarda para tu cuenta en este navegador. Los permisos los administra tu responsable.'),label=make('label','Aspecto'),select=make('select');select.setAttribute('aria-label','Aspecto');select.append(new Option('Día','claro'),new Option('Noche','oscuro'));select.value=preferencias.tema;select.onchange=()=>{preferencias.tema=select.value;guardarInterfaz();};label.append(select);d.append(titulo,ayuda,label);
 for(const [id,nombre,selector] of modulosUI()){const e=document.querySelector(selector);if(!e||e.hidden)continue;const l=make('label',null,'check'),c=make('input');c.type='checkbox';c.checked=!preferencias.ocultos.includes(id);c.onchange=()=>{preferencias.ocultos=preferencias.ocultos.filter(x=>x!==id);if(!c.checked)preferencias.ocultos.push(id);guardarInterfaz();if(location.pathname==='/ims'&&document.body.dataset.imsVista===id)document.querySelector('#ims-tabs [data-vista="conteo"]')?.click();};l.append(c,document.createTextNode(nombre));d.append(l);}
 const reset=make('button','Restaurar módulos'),cerrar=make('button','Listo');reset.type=cerrar.type='button';reset.onclick=()=>{preferencias.ocultos=[];guardarInterfaz();d.close();abrirPreferencias();};cerrar.onclick=()=>d.close();d.append(reset,cerrar);d.onclose=()=>d.remove();document.body.append(d);d.showModal();}
 personalizar.onclick=personalizarConteo.onclick=abrirPreferencias;
 navegacionUI=instalarNavegacionUI({header,nav,personalizar});
 window.addEventListener('storage',e=>{if(actorUI&&e.key===claveUI())identificarInterfaz(actorUI);});

let exportarUI=false,inventarioDescarga=null,seqDocumentos=0;
function actualizarDescargas(){const panel=document.getElementById('ims-panel-conteo');if(!panel)return;let b=document.getElementById('ims-descargas');if(!b){b=make('details',null,'ims-exportaciones');b.id='ims-descargas';b.append(make('summary','Descargas de este inventario'));panel.append(b);}b.hidden=!exportarUI||!inventarioDescarga;if(b.hidden)return;const cuerpo=make('div',null,'barra');for(const [texto,tipo]of [['Excel completo','excel'],['Archivo plano CSV','csv'],['PDF completo','pdf']]){const a=make('a',texto,'boton');a.href='/api/centro/inventarios/'+inventarioDescarga+'/'+tipo;cuerpo.append(a);}cuerpo.append(make('p','La descarga conserva las líneas autorizadas y sus atributos. En conteo ciego omite stock teórico, diferencias y hojas originales. Las cantidades se exportan completas, sin abreviar K/M. Los consolidados por cliente conservan sus enlaces de Sheets.'));const documentos=make('div');documentos.className='ims-documentos';const consultar=make('button','Ver cobertura y enlaces de Sheets');consultar.type='button';consultar.onclick=async()=>{const id=inventarioDescarga,seq=++seqDocumentos;consultar.disabled=true;try{const r=await fetch('/api/centro/documentos-inventario?inventario='+id,{credentials:'same-origin',cache:'no-store'}),d=await r.json();if(seq!==seqDocumentos||id!==inventarioDescarga)return;if(!r.ok)throw Error(d.mensaje||'No se confirmó la consulta.');documentos.replaceChildren(make('p',d.codigo+' · '+d.lineas+' líneas · '+d.clientes.join(' / ')),make('p',d.notaSheets));for(const s of d.enlacesSheets){const a=make('a','Google Sheets · '+s.cliente,'boton');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';documentos.append(a,make('small','Consolidado confirmado: '+new Date(s.confirmadoEn).toLocaleString('es-EC',{timeZone:'America/Guayaquil'})));}if(!d.enlacesSheets.length)documentos.append(make('p','Este inventario no tiene un enlace de consolidado confirmado disponible para tu cuenta. Administración puede revisar la publicación de reportes de clientes.'));}catch(e){documentos.textContent=e.message;}finally{consultar.disabled=false;}};cuerpo.append(consultar,documentos);b.replaceChildren(make('summary','Descargas de este inventario'),cuerpo);}
document.addEventListener('ims:inventario',e=>{inventarioDescarga=e.detail?.id;actualizarDescargas();});

const descripcionesPantalla={
 '/centro':['Centro de Mando','Agenda, inventarios y seguimiento de tu equipo.'],
 '/crear':['Crear inventario','Selecciona clientes, prepara el stock y vincula la actividad.'],
 '/operacion':['Administrar inventarios','Revisa preparación, equipo, conteos y entrega.'],
 '/erp':['Stock ITSANET','Consulta existencias por las cuentas y clientes autorizados.'],
 '/catalogos':['Ubicaciones','Consulta posiciones, mapa y ocupación del almacén.'],
 '/ims':['Terminal de conteo','Elige un inventario y la ubicación que vas a contar.']
};
const rutaPantalla=document.body.classList.contains('centro-mando')?'/centro':['/wms','/inventarios'].includes(location.pathname)?'/ims':location.pathname;
const [nombrePantalla,descripcionPantalla]=descripcionesPantalla[rutaPantalla]||descripcionesPantalla['/centro'];
const contextoPantalla=make('div',null,'suite-contexto'),areaActual=make('strong',nombrePantalla,'suite-area-actual'),orientacion=make('p',descripcionPantalla);contextoPantalla.append(areaActual,orientacion);const principal=document.querySelector('main');principal?.prepend(contextoPantalla);
function actualizarContexto(perfil){if(!contextoPantalla)return;contextoPantalla.hidden=!!perfil?.cambiar_clave;if(rutaPantalla==='/centro'){const ayudas={ADMIN:'Coordina la operación, revisa las novedades y prepara al equipo.',LIDER:'Consulta tu agenda, abre el inventario y acompaña a tu equipo.',OPERARIO:'Abre tu inventario autorizado y selecciona la posición que vas a contar.',AUDITOR:'Consulta el avance y los resultados de tus inventarios autorizados.'};orientacion.textContent=ayudas[perfil?.rol]||descripcionPantalla;}}

let politicaPerfil=null;
function aplicarPolitica(perfil){politicaPerfil=perfil;const mods=perfil?.modulos||{};document.body.dataset.operario=String(perfil?.rol==='OPERARIO');document.body.dataset.capturaPolitica=String(mods.conteo!==false);const selectores={centro:'.suite-nav [data-area="/centro"],#navegacion [data-vista="dashboard"]',conteo:'#ims-tabs [data-vista="conteo"],#ims-scan-form,#ims-guardar-masivo',crear:'.suite-nav [data-area="/crear"],#crear-nav,#crear-lateral,#nuevo-evento,#nuevo-evento-lateral',gestion:'.suite-nav [data-area="/operacion"],#ims-tabs [data-vista="supervision"],#ims-admin,#ims-entregar',stock:'.suite-nav [data-area="/erp"],[data-fuente="API"]',ubicaciones:'.suite-nav [data-area="/catalogos"]',usuarios:'#navegacion [data-vista="usuarios"]',analitica:'#navegacion [data-vista="analitica"]',reportes:'#navegacion [data-vista="reportes"],#ims-descargas',series:'#ims-tabs [data-vista="series"]',adicionales:'#ims-tabs [data-vista="adicionales"]',mapa:'#ims-tabs [data-vista="inicio"],#ims-tabs [data-vista="mapa"]',notificaciones:'#enviar-reporte,#google-sincronizar'};for(const [m,selector]of Object.entries(selectores))for(const e of document.querySelectorAll(selector))e.dataset.adminOculto=mods[m]===false?'1':'0';if(perfil){const per=perfil.permisos||{};for(const [flag,ids]of Object.entries({administrar:['administracion-ui','auditar','publicar','ver-auditoria','codigos-carga','conexiones','fuentes','calidad','reportes-google-publicar','revisar-centro','usuarios-migrar','fuentes-actuales'],crear:['crear-nav','crear-lateral','nuevo-evento','nuevo-evento-lateral'],exportar:['descargar-zip']}))for(const id of ids){const el=document.getElementById(id);if(el)el.dataset.adminOculto=per[flag]===true?'0':'1';}for(const [v,k]of [['usuarios','usuarios'],['analitica','analitica'],['reportes','exportar']])for(const el of document.querySelectorAll('#navegacion [data-vista="'+v+'"]'))el.dataset.adminOculto=per[k]===true?'0':'1';}document.dispatchEvent(new CustomEvent('ims:politica-ui',{detail:{modulos:mods}}));}
function decorarIconos(){for(const b of document.querySelectorAll('#navegacion button,#navegacion a,.acciones>button,.acciones>a,#ims-tabs button,#ims-header-operativo button,.suite-nav a')){if(b.querySelector('.ims-icono'))continue;if(b.id==='ims-tema'){b.replaceChildren(icono('luna'));b.title='Modo día / noche';continue;}const texto=b.textContent.replace(/^[▦▣▤♙♟＋⬡]\s*/,''),span=make('span',texto);b.replaceChildren(icono(iconoFuncion(texto)),span);}}
decorarIconos();
setInterval(()=>{if(!document.hidden)void permisos();},300000);
document.addEventListener('ims:inventario',()=>{if(politicaPerfil)queueMicrotask(()=>aplicarPolitica(politicaPerfil));});

for(const marca of document.querySelectorAll('body.centro-mando>header .marca,body.crear-inventario>header .marca')){const img=make('img');img.src='/assets/itsa-marca.svg';img.alt='Itsanet';img.className='itsa-logotipo';marca.replaceChildren(img);}
const logoTerminal=document.querySelector('.ims-logo');if(logoTerminal){const img=make('img');img.src='/assets/itsa-marca.svg';img.alt='Itsanet';img.className='itsa-logotipo';logoTerminal.replaceChildren(img,make('strong','IMS'));}

// Misma bandeja en todos los módulos. Los mensajes de pantalla solo viven
// durante esta sesión. Las solicitudes y los trabajos se consultan en IMS.
let bandeja=null;
function avisarAsignaciones(actor){
 const dialog=make('dialog',null,'ims-asignacion'),leidas=new Set();
 dialog.setAttribute('aria-label','Inventarios asignados');
 let firma='',actuales=[];
 const clave=id=>'ims.asignacion.'+actor+'.'+id;
 function leida(id){try{return leidas.has(id)||localStorage.getItem(clave(id))==='1';}catch{return leidas.has(id);}}
 function marcar(id){leidas.add(id);try{localStorage.setItem(clave(id),'1');}catch{}}
 function posponer(){actuales.forEach(x=>marcar(x.id));dialog.close();}
 dialog.oncancel=posponer;
 const enlace=x=>{
  const a=make('a','Abrir inventario · '+x.sede+' · '+x.codigo_operativo);
  a.href='/ims?inventario='+encodeURIComponent(x.id);a.onclick=()=>marcar(x.id);return a;
 };
 function actualizar(filas){
  if(window.top!==window||document.hidden)return;
  const abierto=location.pathname==='/ims'&&(document.getElementById('op-inventario')?.value||new URL(location.href).searchParams.get('inventario'));
  const nuevas=filas.filter(x=>x.id!==abierto&&!leida(x.id));
  if(!nuevas.length){dialog.close();return;}
  if(!dialog.open&&(document.querySelector('dialog[open]')||document.activeElement?.matches('input,textarea,select,[contenteditable=true]')))return;
  const ids=JSON.stringify(nuevas.map(x=>x.id));
  if(dialog.open&&firma===ids)return;
  actuales=nuevas;firma=ids;
  const despues=make('button','Ver después');despues.type='button';despues.autofocus=true;despues.onclick=posponer;
  dialog.replaceChildren(make('h2',nuevas.length===1?'Tienes un inventario asignado':'Tienes '+nuevas.length+' inventarios asignados'),
   make('p','Abre el conteo ahora o vuelve a encontrarlo en Avisos → Inventarios asignados.'),...nuevas.map(enlace),despues);
  if(!dialog.open){document.body.append(dialog);dialog.showModal();}
 }
 return {actualizar,enlace,cerrar(){dialog.close();dialog.remove();}};
}
function configurarAvisos(perfil,s){
 bandeja?.cerrar();bandeja=null;
 if(!perfil||perfil.cambiar_clave||perfil.modulos?.notificaciones===false)return;
 const dialog=make('dialog',null,'ims-bandeja'),barra=make('div',null,'ims-bandeja-barra'),estadoAvisos=make('p'),lista=make('section'),local=make('section'),formulario=make('div');
 const boton=(texto,fn)=>{const b=make('button',texto);b.type='button';b.onclick=fn;return b;};
 let activo=true,abriendo=false,anterior='',pendientes=0;
 const botones=[header,document.querySelector('body.centro-mando>header'),document.querySelector('.ims-header-acciones')].filter(Boolean).map(h=>{
  const b=boton('Avisos',()=>{pendientes=0;marcar();dialog.showModal();void cargar();});b.hidden=true;h.append(b);b.hidden=false;return b;
 });
 let editorPlazo=null;
 function editarPlazo(x,accion){
  const extender=accion==='EXTENDER',titulo=extender?'Extender plazo':'Cancelar plazo';
  const d=make('dialog',null,'ims-bandeja ims-plazo'),form=make('form'),fecha=make('input'),motivo=make('textarea'),estado=make('p');
  editorPlazo=d;d.setAttribute('aria-label',titulo);
  form.append(make('h2',titulo),make('strong',[x.clase,x.sede,x.titulo].join(' · ')),make('p','Límite vigente en Ecuador · '+x.limite.replace('T',' ')));
  if(extender){
   const label=make('label','Nuevo límite · Ecuador (UTC−5)');
   fecha.type='datetime-local';fecha.step='1';fecha.required=true;fecha.min=x.limite;fecha.value=x.limite;
   label.append(fecha);form.append(label);
  }else form.append(make('p','Se retirará el límite y dejarán de generarse alertas de este plazo. La actividad, los conteos y los demás plazos se conservarán.'));
  const label=make('label','Motivo del cambio');
  motivo.maxLength=400;motivo.required=true;motivo.rows=3;label.append(motivo);
  const volver=boton('Volver',()=>d.close()),guardar=make('button',extender?'Guardar extensión':'Confirmar cancelación');
  guardar.type='submit';estado.setAttribute('role','alert');estado.className='error';
  form.append(label,estado,volver,guardar);d.append(form);document.body.append(d);
  d.onclose=()=>{d.remove();editorPlazo=null;};
  d.oncancel=e=>{if(guardar.disabled)e.preventDefault();};
  form.onsubmit=async e=>{
   e.preventDefault();if(guardar.disabled)return;
   if(!motivo.value.trim()){estado.textContent='Indica el motivo del cambio.';return;}
   guardar.disabled=volver.disabled=true;estado.textContent='Guardando…';
   try{
    const r=await consulta('cambiar-plazo',{id:x.id,plazo:x.plazo,clase:x.clase,accion,motivo:motivo.value.trim(),...(extender?{limite:fecha.value}:{})});
    d.close();anterior='';await cargar();
    estadoAvisos.textContent=r.limite?'Plazo extendido hasta '+r.limite.replace('T',' ')+' EC.':'Plazo cancelado. La actividad se conserva.';
    dialog.scrollTop=0;
   }catch(error){estado.textContent=error.message;guardar.disabled=volver.disabled=false;}
  };
  d.showModal();
 }
 function marcar(){for(const b of botones)b.textContent=pendientes?'Avisos · '+pendientes:'Avisos';}
 barra.append(make('h2','Avisos de IMS'),boton('Actualizar',()=>void cargar()),boton('Cerrar',()=>dialog.close()));
 estadoAvisos.setAttribute('role','status');dialog.setAttribute('aria-label','Avisos de IMS');dialog.append(barra,estadoAvisos,formulario,local,lista);document.body.append(dialog);
 const asignadas=avisarAsignaciones(s.usuario?.actorId);
 const cerrar=()=>{editorPlazo?.remove();asignadas.cerrar();activo=false;clearInterval(reloj);obs.disconnect();dialog.close();dialog.remove();botones.forEach(b=>b.remove());document.removeEventListener('ims:sesion-cerrada',cerrar);};
 const obs=new MutationObserver(ms=>{
  for(const m of ms){
   const el=m.target.nodeType===1?m.target:m.target.parentElement;
   const aviso=el?.closest('#aviso,#op-aviso,#erp-aviso,#alta-aviso,#api-progreso,#drive-estado,#catalogo-estado,#ims-sheets-estado,#reporte-estado,#erp-progreso');
   if(!aviso||aviso.hidden||aviso.closest('form[hidden]')||!aviso.getClientRects().length)continue;
   const texto=aviso.textContent.trim().slice(0,300);
   if(!texto||local.firstChild?.dataset.mensaje===texto)continue;
   const p=make('p',new Date().toLocaleTimeString('es-EC')+' · '+texto);p.dataset.mensaje=texto;
   if(aviso.matches('.error,.fallo,[role=alert]'))p.className='error';
   local.prepend(p);if(local.children.length>5)local.lastChild.remove();
   if(!dialog.open){pendientes++;marcar();}
  }
 });
 obs.observe(document.body,{childList:true,characterData:true,subtree:true});
 const reloj=setInterval(()=>{if(!document.hidden)void cargar();},15000);
 bandeja={cerrar};document.addEventListener('ims:sesion-cerrada',cerrar);
 async function consulta(ruta,body){
  const r=await fetch('/api/centro/'+ruta,{cache:'no-store',credentials:'same-origin',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-IMS-CSRF':s.csrf},body:JSON.stringify({operacionId:crypto.randomUUID(),...body})}:{})});
  if(!activo)throw Error('Sesión cerrada.');
  if(r.status===401){cerrar();throw Error('Sesión cerrada.');}
  const x=await r.json();if(!r.ok)throw Error(x.mensaje||'No se confirmó la operación.');return x;
 }
 async function ejecutar(b,ruta,body){
  if(b.disabled)return;
  b.disabled=true;estadoAvisos.textContent='Procesando…';
  try{const x=await consulta(ruta,body);if(!activo)return;
   if(ruta==='tomar'){location.assign('/ims?inventario='+encodeURIComponent(x.inventarioId));return;}
   if(ruta==='solicitud')formulario.querySelector('textarea').value='';
   await cargar();estadoAvisos.textContent=ruta==='atender'?'Solicitud atendida.':'Solicitud registrada para los responsables de la sede.';
  }catch(e){estadoAvisos.textContent=e.message;}finally{b.disabled=false;}
 }
 if(perfil.permisos.solicitar){
  const form=make('form'),sede=make('select'),clase=make('select'),detalle=make('textarea'),b=make('button','Enviar solicitud');
  sede.setAttribute('aria-label','Sede de solicitud');clase.setAttribute('aria-label','Tipo de solicitud');
  for(const x of perfil.sedes)sede.add(new Option(x,x));clase.add(new Option('Inventario','INVENTARIO'));clase.add(new Option('Evento','EVENTO'));
  detalle.placeholder='Cliente, fecha y motivo';detalle.maxLength=400;detalle.required=true;
  form.append(make('h3','Solicitar creación'),sede,clase,detalle,b);formulario.append(form);
  form.onsubmit=e=>{e.preventDefault();void ejecutar(b,'solicitud',{sede:sede.value,clase:clase.value,detalle:detalle.value});};
 }
 async function cargar(){
  if(abriendo||!activo)return;abriendo=true;
  try{
   const datos=await consulta('avisos');if(!activo)return;
   asignadas.actualizar(datos.asignaciones||[]);
   if(activo&&perfil.rol==='LIDER'&&!document.hidden&&!document.querySelector('dialog[open]')&&!document.activeElement?.matches('textarea,input,select,[contenteditable]')){
    const proximos=(datos.plazos||[]).filter(x=>{
     const ms=Date.parse(x.limite+'-05:00')-Date.now();
     return x.plazo&&ms>0&&ms<=1800000&&!sessionStorage.getItem('aviso:'+s.usuario.actorId+x.plazo+x.limite);
    });
    if(proximos.length){
     const aviso=make('dialog',null,'ims-bandeja');
     aviso.append(make('h2','Vencen en los próximos 30 minutos'));
     for(const x of proximos)aviso.append(make('p',[x.sede,x.titulo,x.limite.replace('T',' ')+' EC'].join(' · ')));
     aviso.append(boton('Entendido',()=>aviso.close()));aviso.onclose=()=>aviso.remove();
     document.body.append(aviso);aviso.showModal();
     for(const x of proximos)sessionStorage.setItem('aviso:'+s.usuario.actorId+x.plazo+x.limite,'1');
    }
   }
   const firma=JSON.stringify(datos);
   if(firma!==anterior){
    lista.replaceChildren();
    const grupo=(titulo,filas,pintar)=>{if(!filas.length)return;lista.append(make('h3',titulo));for(const x of filas){const fila=make('div',null,'ims-aviso-fila');pintar(fila,x);lista.append(fila);}};
    grupo('Solicitudes',datos.solicitudes,(fila,x)=>{
     fila.append(make('p',[x.sede,x.clase,x.nombre,x.detalle,Number(x.atendida)?'Atendida':'Pendiente'].join(' · ')));
     if(!Number(x.atendida)&&perfil.permisos.crear){const b=boton('Marcar atendida',()=>ejecutar(b,'atender',{autor:x.autor,solicitudId:x.id}));fila.append(b);}
    });
    grupo('Plazos abiertos',datos.plazos||[],(fila,x)=>{
     fila.append(make('p',[x.clase,x.sede,x.titulo,x.vencido?'Vencido':'Vence',x.limite.replace('T',' ')+' EC'].filter(Boolean).join(' · '),x.vencido?'error':''));
     if(x.plazo&&x.id)fila.append(boton('Extender plazo',()=>editarPlazo(x,'EXTENDER')),boton('Cancelar plazo',()=>editarPlazo(x,'CANCELAR')));
    });
    grupo('Inventarios asignados',datos.asignaciones||[],(fila,x)=>fila.append(asignadas.enlace(x)));
    grupo('Mis tareas',datos.tareas,(fila,x)=>fila.append(make('p',[String(x.fecha_inicio).slice(0,10),x.sede,x.titulo,x.estado].join(' · '))));
    grupo('Mis trabajos',datos.trabajos,(fila,x)=>fila.append(make('p',x.tipo.replaceAll('_',' ')+' · '+x.estado+(x.estado==='EJECUTANDO'?' · '+x.progreso+'%':''),x.estado==='ERROR'?'error':'')));
    grupo('Inventarios disponibles',datos.disponibles,(fila,x)=>{const b=boton((Number(x.tomado)?'Continuar conteo · ':'Tomar como operador · ')+x.codigo_operativo,()=>Number(x.tomado)?location.assign('/ims?inventario='+encodeURIComponent(x.id)):ejecutar(b,'tomar',{inventarioId:x.id}));fila.append(b);});
    if(!lista.children.length)lista.append(make('p','Sin solicitudes, trabajos ni tareas pendientes.'));
    if(!dialog.open){pendientes=anterior?pendientes+1:(datos.plazos||[]).filter(x=>x.vencido).length+datos.solicitudes.filter(x=>!Number(x.atendida)).length+datos.trabajos.filter(x=>x.estado==='ERROR').length;marcar();}
    anterior=firma;
   }
   estadoAvisos.textContent='Actualizado '+new Date().toLocaleTimeString('es-EC');
  }catch(e){estadoAvisos.textContent='Sin actualizar · '+e.message;}finally{abriendo=false;}
 }
 void cargar();
}

// Vista local. No se altera hidden, que pertenece a permisos y filtros.
{
 const instaladas=new WeakMap(),memoria=new Map();
 let abierto;
 function columnas(t){
  if(instaladas.has(t)||!t.tHead?.rows.length)return;
  const fila=t.tHead.rows[0];
  if(fila.cells.length<2||[...fila.cells].some(h=>h.colSpan!==1||h.rowSpan!==1))return;
  const cab=[...fila.cells],nombres=cab.map((h,i)=>(h.querySelector('.tabla-orden')||h).textContent.replace(/ ↕$/,'').trim()||'Columna '+(i+1));
  const campos=nombres.map((n,i)=>(cab[i].dataset.campo||n)+'-'+nombres.slice(0,i).filter(x=>x===n).length);
  const id=t.id||t.tBodies[0]?.id||t.parentElement.closest('[id]')?.id||'general';
  const firma=location.pathname+'|'+id+'|'+(t.id==='tabla-planilla'?'planilla':campos.join('|'));
  const boton=make('button','Columnas','ims-columnas');boton.type='button';
  boton.setAttribute('aria-haspopup','dialog');t.before(boton);
  let clave,ocultas=new Set();
  const indices=()=>cab.map((h,i)=>i).filter(i=>!cab[i].hidden&&cab[i].dataset.adminOculto!=='1');
  function aplicar(){
   const visibles=indices();
   if(visibles.length&&visibles.every(i=>ocultas.has(campos[i])))ocultas.delete(campos[visibles[0]]);
   const n=visibles.filter(i=>ocultas.has(campos[i])).length;
   boton.textContent=n?'Columnas · '+n+' ocultas':'Columnas';
   boton.hidden=t.hidden||visibles.length<2;
   const compacta=t.tBodies[0]?.id==='lineas';
   for(const row of t.rows){
    const mapa=compacta&&row.parentElement!==t.tHead?visibles:campos;
    if(row.cells.length!==mapa.length)continue;
    for(let j=0;j<row.cells.length;j++){
     const i=mapa===campos?j:mapa[j];
     row.cells[j].classList.toggle('ims-col-oculta',ocultas.has(campos[i]));
    }
   }
  }
  function cargar(){
   clave=actorUI?'ims.columnas.v1.'+actorUI+'.'+firma:null;
   let valores=memoria.get(clave)||[];
   try{if(clave&&!memoria.has(clave))valores=JSON.parse(localStorage.getItem(clave)||'[]');}catch{}
   ocultas=new Set(Array.isArray(valores)?valores:[]);aplicar();
  }
  boton.onclick=()=>{
   const d=make('dialog',null,'ims-columnas-panel'),lista=make('div'),avisar=make('p');
   abierto=d;d.origen=t;d.setAttribute('aria-label','Columnas visibles');avisar.setAttribute('role','status');
   const opciones=indices().map(i=>{
    const label=make('label'),input=make('input');input.type='checkbox';input.checked=!ocultas.has(campos[i]);
    label.append(input,document.createTextNode(nombres[i]));lista.append(label);return {i,input};
   });
   function accion(txt,fn){const b=make('button',txt);b.type='button';b.onclick=fn;return b;}
   const pie=make('footer');
   pie.append(accion('Cancelar',()=>d.close()),accion('Aplicar',()=>{
    if(!opciones.some(o=>o.input.checked)){avisar.textContent='Deja al menos una columna visible.';return;}
    for(const {i,input} of opciones)if(input.checked)ocultas.delete(campos[i]);else ocultas.add(campos[i]);
    if(clave){memoria.set(clave,[...ocultas]);try{localStorage.setItem(clave,JSON.stringify([...ocultas]));}catch{}}
    aplicar();d.close();
   }));
   d.append(make('strong','Columnas visibles'),make('small','Los filtros siguen activos aunque ocultes una columna.'),accion('Mostrar todas',()=>opciones.forEach(o=>o.input.checked=true)),lista,avisar,pie);
   d.onclose=()=>{if(abierto===d)abierto=null;d.remove();};
   document.body.append(d);d.showModal();
  };
  const obs=new MutationObserver(ms=>{
   if(ms.some(m=>m.type==='attributes'?(m.target===t||m.target.tagName==='TH'):[...m.addedNodes].some(n=>['TR','TBODY','TD','TFOOT'].includes(n.nodeName))))aplicar();
  });
  obs.observe(t,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  instaladas.set(t,{cargar,boton});cargar();
 }
 function actualizar(){abierto?.close();document.querySelectorAll('table').forEach(t=>instaladas.get(t)?.cargar());}
 document.addEventListener('ims:columnas-usuario',actualizar);
 document.addEventListener('ims:sesion-cerrada',()=>{actorUI=null;actualizar();});
 const revisar=n=>{if(n.matches('table'))columnas(n);else if(n.matches('thead,tr,th')&&n.closest('table'))columnas(n.closest('table'));n.querySelectorAll('table').forEach(columnas);};
 new MutationObserver(ms=>{
  for(const m of ms){
   for(const n of m.removedNodes)if(n.nodeName==='TABLE'&&!n.isConnected){instaladas.get(n)?.boton.remove();instaladas.delete(n);}
   for(const n of m.addedNodes)if(n.nodeType===1)revisar(n);
  }
  if(abierto&&!abierto.origen.isConnected)abierto.close();
 }).observe(document.body,{childList:true,subtree:true});
 revisar(document.body);
}
