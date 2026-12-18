// Orden, búsqueda y filtros de encabezado sobre las filas cargadas, sin
// convertir códigos en cantidades.
//
// Cada columna ofrece un filtro al estilo de una hoja de cálculo: la lista de
// los valores que esa columna trae, con casillas, buscador y «seleccionar
// todo». Se aplica mientras se marca, sin botón de confirmar. Los valores que
// ofrece salen de las filas que pasan los demás filtros, igual que en Excel.
//
// Una columna marcada con data-sin-filtro no recibe ni orden ni filtro: son las
// de captura y notas, cuyo contenido son campos editables y no datos.
const memorias=new Map();
const normalizar=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLocaleLowerCase('es').trim();
const collator=new Intl.Collator('es',{numeric:true,sensitivity:'base'});
const MAXIMO_VALORES=400;
// Cuantos valores admite el servidor por columna cuando filtra el inventario entero.
const MAXIMO_REMOTO=30;
export function compararCelda(a,b,numerica=false){
 if(numerica){const decimal=s=>{s=String(s).trim().replace(/\s*%$/,'').replaceAll('.','').replace(',','.');if(!/^-?\d+(?:\.\d+)?$/.test(s))return null;const [i,f='']=s.split('.');return {n:BigInt(i+f),p:f.length};};const x=decimal(a),y=decimal(b);if(x&&y){const p=Math.max(x.p,y.p),v=x.n*10n**BigInt(p-x.p),w=y.n*10n**BigInt(p-y.p);return v<w?-1:v>w?1:0;}}
 return collator.compare(a,b);
}
/** Un filtro de columna: texto libre y, si la hay, la selección de valores.
 * `seleccion` en null significa «todos», que es distinto de «ninguno». */
const filtroVacio=()=>({texto:'',seleccion:null});
const filtroActivo=f=>!!f&&(!!f.texto||Array.isArray(f.seleccion));
export function pasaFiltro(valor,f){
 if(!filtroActivo(f))return true;
 if(f.texto&&!normalizar(valor).includes(normalizar(f.texto)))return false;
 return !Array.isArray(f.seleccion)||f.seleccion.includes(normalizar(valor));
}
/** Deja la tabla como estaba antes de prepararla, para volver a prepararla
 * cuando sus columnas cambian. Conserva la memoria de orden y filtros. */
export function reiniciarTabla(table){
 if(!table?.dataset.tablaInteractiva)return;
 table.previousElementSibling?.classList.contains('tabla-herramientas')&&table.previousElementSibling.remove();
 delete table.dataset.tablaInteractiva;
 table.dispatchEvent(new CustomEvent('ims:tabla-reiniciada'));
 prepararTabla(table);
}
export function prepararTabla(table){
 if(table.dataset.tablaInteractiva||!table.tHead||!table.tBodies.length||table.closest('[data-sin-orden]'))return;
 table.dataset.tablaInteractiva='true';const heads=[...table.tHead.rows[0].cells];if(heads.some(h=>h.colSpan>1))return;
 const titulo=h=>h.dataset.titulo??h.textContent;
 for(const h of heads)h.dataset.titulo??=h.textContent;
 const titulos=heads.map(titulo);
 // Modo remoto: la busqueda y el filtro de las columnas con data-campo los
 // resuelve el servidor sobre el inventario entero, no las filas cargadas.
 const remoto=table.dataset.busquedaRemota==='true',ordenRemoto=table.dataset.ordenRemoto==='true';
 const clave=(table.id||table.parentElement.id||'')+'|'+titulos.join('|'),m=memorias.get(clave)||{q:'',col:-1,dir:1};
 m.filtros??={};
 if(ordenRemoto){m.col=heads.findIndex(h=>h.dataset.campo===table.dataset.ordenCampo);m.dir=table.dataset.direccionOrden==='DESC'?-1:1;}
 if(table.dataset.sinBusqueda)m.q='';
 memorias.set(clave,m);
 const barra=document.createElement('div');barra.className='tabla-herramientas';
 const input=document.createElement('input'),info=document.createElement('small');
 input.type='search';input.placeholder=remoto?'Buscar en todo el inventario…':'Buscar en esta tabla…';
 if(remoto)input.maxLength=120;
 input.setAttribute('aria-label','Buscar en tabla '+(table.closest('section')?.querySelector('h2,h3')?.textContent||''));
 input.value=m.q;barra.append(input,info);if(table.dataset.sinBusqueda)input.hidden=true;table.before(barra);
 const texto=cell=>cell?.dataset.orden??cell?.querySelector('[data-orden]')?.dataset.orden??[...(cell?.querySelectorAll('input,select')||[])].map(e=>e.tagName==='SELECT'?e.selectedOptions[0]?.textContent:e.value).join(' ')+' '+(cell?.textContent||'');
 // Novedades: oculta las filas ya correctas de un listado de resultados.
 const resultados=heads.map((h,i)=>/^(resultado|estado)(?:\s|$)/i.test(titulo(h).trim())?i:-1).filter(i=>i>=0);
 const novedades=document.createElement('input');novedades.type='checkbox';novedades.checked=!!m.novedades;
 const etiquetaNovedades=document.createElement('label');
 etiquetaNovedades.append(novedades,document.createTextNode(' Solo novedades · ocultar correctos'));
 if(resultados.length&&!remoto)barra.append(etiquetaNovedades);
 novedades.onchange=()=>{m.novedades=novedades.checked;pintar();};
 const filtrables=heads.map((h,i)=>h.dataset.sinFiltro===undefined&&!/acciones|acción|detalle|revisión/i.test(titulo(h))?i:-1).filter(i=>i>=0);
 /** Columna que filtra el servidor: no se vuelve a filtrar aqui sobre las
  * filas cargadas, porque llegan ya filtradas. */
 const remotaCol=i=>remoto&&heads[i]?.dataset.campo!==undefined;
 // Una fila pasa el filtro de columna si lo pasa en todas menos, si se pide, en una.
 const pasaColumnas=(r,salvo=-1)=>filtrables.every(i=>i===salvo||remotaCol(i)||pasaFiltro(texto(r.cells[i]),m.filtros[i]));
 /** Lo que se manda al servidor: el valor tal como se ve, no su forma
  * normalizada, que es solo la clave con la que se compara aqui. */
 const columnasRemotas=()=>Object.fromEntries(Object.entries(m.filtros)
  .filter(([i,f])=>heads[i]?.dataset.campo&&filtroActivo(f))
  .map(([i,f])=>[heads[i].dataset.campo,Array.isArray(f.seleccion)?f.seleccion.map(k=>f.etiquetas?.[k]??k):f.texto]));
 const emitir=()=>table.dispatchEvent(new CustomEvent('ims:buscar-tabla',{bubbles:true,detail:{q:input.value,columnas:columnasRemotas()}}));
 const aplicar=i=>{pintar();if(remotaCol(i))emitir();};
 // No mover ni ocultar filas mientras se escribe: append() pierde el foco
 // incluso cuando el orden no cambia.
 const editando=()=>table.tBodies[0].contains(document.activeElement)&&document.activeElement.matches('input,textarea,select,[contenteditable]');
 const paneles=new Map();
 const pintar=()=>{
  if(editando())return;
  const body=table.tBodies[0],rows=[...body.rows],q=remoto?'':normalizar(m.q);let visibles=0;
  for(const r of rows){
   const estados=resultados.map(i=>normalizar(texto(r.cells[i]))).filter(Boolean);
   const correcta=!!m.novedades&&!remoto&&estados.length>0&&estados.every(v=>v==='correcto'||v==='correcta');
   r.hidden=correcta||!normalizar(r.textContent+' '+[...r.cells].map(texto).join(' ')).includes(q)||!pasaColumnas(r);
   if(!r.hidden)visibles++;
  }
  if(m.col>=0&&!ordenRemoto){
   const h=heads[m.col],num=h.dataset.numerica!==undefined||/unidades|referencias|posiciones|efectividad|cantidad|stock|teórica|física|desfase|c1|c2|c3/i.test(titulo(h));
   rows.sort((a,b)=>m.dir*compararCelda(texto(a.cells[m.col]).trim(),texto(b.cells[m.col]).trim(),num));
   for(const r of rows)body.append(r);
  }
  heads.forEach((h,i)=>{
   h.setAttribute('aria-sort',i===m.col?(m.dir===1?'ascending':'descending'):'none');
   const b=h.querySelector('.tabla-filtro-boton');
   if(b){const activo=filtroActivo(m.filtros[i]);b.classList.toggle('activo',activo);
    b.textContent=activo?'▼ filtrado':'▼';
    b.setAttribute('aria-label',(activo?'Cambiar filtro de ':'Filtrar ')+titulo(h));}
  });
  for(const [i,panel]of paneles)if(!panel.hidden)refrescarEstado(i,panel);
  info.textContent=visibles+' / '+rows.length+' filas cargadas';
 };
 function refrescarEstado(i,panel){
  const f=m.filtros[i]??=filtroVacio(),todo=panel.querySelector('.tabla-filtro-todo');
  todo.checked=!Array.isArray(f.seleccion);
  todo.indeterminate=Array.isArray(f.seleccion)&&f.seleccion.length>0;
  // Las casillas de los valores siguen a la seleccion: marcarlo todo o quitarlo
  // todo tiene que verse en la lista abierta, no solo en las filas.
  for(const c of panel.querySelectorAll('.tabla-filtro-lista input[type=checkbox]'))
   c.checked=!Array.isArray(f.seleccion)||f.seleccion.includes(c.dataset.valor);
  panel.querySelector('.tabla-filtro-limpiar').disabled=!filtroActivo(f);
 }
 function llenarPanel(i,panel){
  // La fila de «no hay datos» ocupa todas las columnas: no es un valor.
  const rows=[...table.tBodies[0].rows].filter(r=>r.cells.length>i&&!(r.cells.length===1&&r.cells[0].colSpan>1));
  const candidatas=rows.filter(r=>pasaColumnas(r,i));
  const valores=new Map();
  for(const r of candidatas){const v=texto(r.cells[i]).trim()||'(vacío)';const k=normalizar(texto(r.cells[i]));if(!valores.has(k))valores.set(k,{etiqueta:v,n:0});valores.get(k).n++;}
  const f=m.filtros[i]??=filtroVacio();
  // Se guarda como se ve cada valor para poder mandarlo al servidor despues.
  f.etiquetas={...f.etiquetas,...Object.fromEntries([...valores].map(([k,v])=>[k,v.etiqueta]))};
  const q=normalizar(panel.querySelector('.tabla-filtro-buscar').value);
  const lista=panel.querySelector('.tabla-filtro-lista');
  const ordenadas=[...valores.entries()].sort((a,b)=>collator.compare(a[1].etiqueta,b[1].etiqueta));
  const mostradas=ordenadas.filter(([k,v])=>!q||normalizar(v.etiqueta).includes(q)).slice(0,MAXIMO_VALORES);
  const marcada=k=>!Array.isArray(f.seleccion)||f.seleccion.includes(k);
  const nodos=mostradas.map(([k,v])=>{
   const l=document.createElement('label'),c=document.createElement('input');
   c.type='checkbox';c.checked=marcada(k);c.dataset.valor=k;
   c.onchange=()=>{
    const actual=m.filtros[i]??=filtroVacio();
    const base=Array.isArray(actual.seleccion)?new Set(actual.seleccion):new Set(ordenadas.map(([x])=>x));
    c.checked?base.add(k):base.delete(k);
    const siguiente=base.size===ordenadas.length?null:[...base];
    // El servidor acota cuantos valores admite por columna: se avisa antes de
    // mandar una consulta que rechazaria.
    if(remotaCol(i)&&Array.isArray(siguiente)&&siguiente.length>MAXIMO_REMOTO){
     c.checked=false;
     panel.querySelector('.tabla-filtro-aviso').textContent='Selecciona hasta '+MAXIMO_REMOTO+' valores por columna.';
     return;
    }
    panel.querySelector('.tabla-filtro-aviso').textContent='';
    actual.seleccion=siguiente;
    if(remotaCol(i)&&Array.isArray(siguiente)){actual.texto='';const libre=panel.querySelector('.tabla-filtro-texto');if(libre)libre.value='';}
    aplicar(i);
   };
   l.append(c,document.createTextNode(v.etiqueta+' ('+v.n+')'));return l;
  });
  if(!nodos.length){const vacio=document.createElement('small');vacio.textContent=q?'Ningún valor coincide con «'+panel.querySelector('.tabla-filtro-buscar').value+'».':'Esta columna no trae valores en las filas cargadas.';nodos.push(vacio);}
  else if(ordenadas.length>mostradas.length){const n=document.createElement('small');n.textContent='Se muestran '+mostradas.length+' de '+ordenadas.length+' valores. Usa el buscador para acotar.';nodos.push(n);}
  lista.replaceChildren(...nodos);
  refrescarEstado(i,panel);
  if(!panel.hidden)colocar(panel,heads[i].querySelector('.tabla-filtro-boton'));
 }
 function construirPanel(i,h){
  const panel=document.createElement('div');panel.className='tabla-filtro-panel';panel.hidden=true;
  panel.onclick=e=>e.stopPropagation();
  const buscar=document.createElement('input');buscar.type='search';buscar.className='tabla-filtro-buscar';
  buscar.placeholder='Buscar valor…';buscar.setAttribute('aria-label','Buscar valor de '+titulo(h));
  const libre=document.createElement('input');libre.type='search';libre.className='tabla-filtro-texto';
  libre.placeholder=remoto&&!h.dataset.campo?'Contiene… (en filas cargadas)':'Contiene…';
  if(remoto)libre.maxLength=120;
  libre.setAttribute('aria-label','Filtrar '+titulo(h)+' por texto contenido');
  const todoL=document.createElement('label');todoL.className='tabla-filtro-todo-fila';
  const todo=document.createElement('input');todo.type='checkbox';todo.className='tabla-filtro-todo';todo.checked=true;
  todoL.append(todo,document.createTextNode('(Seleccionar todo)'));
  const lista=document.createElement('div');lista.className='tabla-filtro-lista';
  const aviso=document.createElement('small');aviso.className='tabla-filtro-aviso';
  const limpiar=document.createElement('button');limpiar.type='button';limpiar.className='tabla-filtro-limpiar texto-boton';limpiar.textContent='Quitar filtro';
  const f=()=>m.filtros[i]??=filtroVacio();
  buscar.oninput=()=>llenarPanel(i,panel);
  libre.value=f().texto;
  libre.oninput=()=>{const x=f();x.texto=libre.value;if(remotaCol(i)&&libre.value)x.seleccion=null;aplicar(i);};
  todo.onchange=()=>{f().seleccion=todo.checked?null:[];aviso.textContent='';aplicar(i);};
  limpiar.onclick=()=>{m.filtros[i]=filtroVacio();libre.value='';buscar.value='';aviso.textContent='';aplicar(i);};
  panel.append(libre,buscar,todoL,lista,aviso,limpiar);
  paneles.set(i,panel);return panel;
 }
 const cerrarPaneles=salvo=>{for(const [i,p]of paneles)if(p!==salvo&&!p.hidden){p.hidden=true;heads[i].querySelector('.tabla-filtro-boton')?.setAttribute('aria-expanded','false');}};
 /** El panel va en posicion fija y se coloca aqui: dentro de la tabla lo
  * recortaba el contenedor con desplazamiento en cuanto el panel era mas alto
  * que las filas cargadas, y el boton de quitar el filtro quedaba fuera. */
 const colocar=(panel,boton)=>{
  const r=boton.getBoundingClientRect();
  panel.style.maxHeight=Math.max(180,innerHeight-24)+'px';
  const ancho=panel.offsetWidth||230,alto=panel.offsetHeight||260;
  const izq=Math.round(Math.min(Math.max(8,r.left),Math.max(8,innerWidth-ancho-8)));
  // Si no cabe debajo, se abre hacia arriba antes que salirse de la pantalla.
  const abajo=r.bottom+2,arriba=r.top-alto-2;
  const top=Math.round(abajo+alto<=innerHeight-8||arriba<8?Math.min(abajo,Math.max(8,innerHeight-alto-8)):arriba);
  panel.style.left=izq+'px';panel.style.top=top+'px';
 };
 const recolocar=()=>{for(const [i,p]of paneles)if(!p.hidden)colocar(p,heads[i].querySelector('.tabla-filtro-boton'));};
 addEventListener('scroll',recolocar,true);addEventListener('resize',recolocar);
 table.addEventListener('ims:tabla-reiniciada',()=>{removeEventListener('scroll',recolocar,true);removeEventListener('resize',recolocar);},{once:true});
 heads.forEach((h,i)=>{
  const nombre=titulo(h);
  if(!filtrables.includes(i)){const span=document.createElement('span');span.textContent=nombre;h.replaceChildren(span);return;}
  const b=document.createElement('button');b.type='button';b.className='tabla-orden';b.textContent=nombre+' ↕';b.title='Ordenar por '+nombre;
  const abrir=document.createElement('button');abrir.type='button';abrir.className='tabla-filtro-boton';abrir.textContent='▼';
  abrir.setAttribute('aria-expanded','false');abrir.setAttribute('aria-label','Filtrar '+nombre);
  const panel=construirPanel(i,h);
  abrir.onclick=e=>{e.stopPropagation();const abierto=panel.hidden;cerrarPaneles(panel);panel.hidden=!abierto;abrir.setAttribute('aria-expanded',String(abierto));if(abierto){llenarPanel(i,panel);colocar(panel,abrir);}};
  // El titulo y el desplegable van en una misma linea base: con titulos de dos
  // renglones, el triangulo se descolgaba a una esquina.
  const cabeza=document.createElement('span');cabeza.className='tabla-encabezado';
  cabeza.append(b,abrir);
  h.replaceChildren(cabeza,panel);
  b.onclick=()=>{
   m.dir=m.col===i?-m.dir:1;m.col=i;pintar();
   if(ordenRemoto)table.dispatchEvent(new CustomEvent('ims:orden-tabla',{bubbles:true,detail:{campo:h.dataset.campo,direccion:m.dir===1?'ASC':'DESC'}}));
  };
 });
 input.oninput=()=>{m.q=input.value;if(remoto)emitir();else pintar();};
 // Un solo gesto deja la tabla como estaba, con filtros de columna incluidos.
 const limpiarTodo=()=>{
  m.q='';m.filtros={};m.novedades=false;novedades.checked=false;input.value='';
  for(const p of paneles.values()){p.querySelector('.tabla-filtro-texto').value='';p.querySelector('.tabla-filtro-buscar').value='';p.querySelector('.tabla-filtro-aviso').textContent='';}
  pintar();
 };
 const borrar=document.createElement('button');borrar.type='button';borrar.className='tabla-limpiar';borrar.textContent='Limpiar filtros';
 borrar.onclick=()=>{limpiarTodo();if(remoto)emitir();};
 barra.append(borrar);
 const limpiarExterno=()=>limpiarTodo();
 table.addEventListener('ims:limpiar-tabla',limpiarExterno);
 const fueraDeFoco=()=>cerrarPaneles();
 document.addEventListener('click',fueraDeFoco);
 table.addEventListener('ims:tabla-reiniciada',()=>document.removeEventListener('click',fueraDeFoco),{once:true});
 table.tHead.addEventListener('keydown',e=>{if(e.key==='Escape')cerrarPaneles();});
 pintar();
 // Las páginas que añaden filas conservan su paginación y vuelven a aplicar el filtro.
 const cambios=new MutationObserver(()=>{pintar();refrescarListas();cambios.takeRecords();});
 cambios.observe(table.tBodies[0],{childList:true,subtree:true,characterData:true});
 const refrescarListas=()=>{for(const [i,p]of paneles)if(!p.hidden)llenarPanel(i,p);};
 table.addEventListener('input',e=>{if(table.tBodies[0].contains(e.target)){pintar();cambios.takeRecords();}});
 table.addEventListener('focusout',()=>queueMicrotask(()=>{pintar();refrescarListas();cambios.takeRecords();}));
 table.addEventListener('ims:filas',()=>{pintar();refrescarListas();cambios.takeRecords();});
 table.addEventListener('ims:tabla-reiniciada',()=>cambios.disconnect(),{once:true});
}
if(typeof document!=='undefined'){
 const revisar=()=>document.querySelectorAll('table:not([data-tabla-interactiva])').forEach(prepararTabla);
 new MutationObserver(cambios=>{if(cambios.some(c=>[...c.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('table')||n.querySelector?.('table')))))revisar();}).observe(document.documentElement,{childList:true,subtree:true});revisar();
}

// Modal común del conteo. El servidor valida sede, clientes y visibilidad.
let secuenciaTrazabilidad=0;
export function abrirTrazabilidad({inventario,api,buscarInicial='',historico=''}){
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;},dialog=el('dialog');dialog.className='trazabilidad-modal';dialog.setAttribute('aria-label','Trazabilidad histórica del inventario');
 const h=el('h2',historico?'Inventario histórico · solo lectura':'Revisar trazabilidad histórica'),cerrar=el('button','Cerrar');cerrar.type='button';cerrar.onclick=()=>dialog.close();
 const form=el('form'),campo=el('select'),texto=el('input'),buscar=el('button','Buscar antecedentes'),status=el('p'),scroll=el('div'),nav=el('div');scroll.className='trazabilidad-scroll';
 campo.setAttribute('aria-label','Buscar antecedentes por');campo.append(new Option('Código SKU','PRODUCTO'),new Option('Posición','POSICIÓN'));texto.setAttribute('aria-label','Código o posición histórica');texto.placeholder='Escribe el código o la posición exacta';texto.maxLength=120;texto.value=buscarInicial;texto.required=!historico;buscar.type='submit';
 const novedades=el('input');novedades.type='checkbox';const etiqueta=el('label','Solo novedades · ocultar correctos');etiqueta.prepend(novedades);form.append(campo,texto,buscar,etiqueta);dialog.append(h,cerrar,el('p','Inventarios entregados · misma sede y clientes autorizados · corte diario MySQL. Un desfase anterior es un antecedente, no confirma la causa del actual.'),form,status,scroll,nav);document.body.append(dialog);dialog.showModal();
 const tablaId='tabla-trazabilidad-'+(++secuenciaTrazabilidad);let cursor='',paginas=[''],pagina=0,corte='',ordenar='FECHA INICIO',direccion='DESC',columnas={},seq=0,timer;
 dialog.addEventListener('close',()=>{seq++;clearTimeout(timer);memorias.delete(tablaId+'|'+(dialog.querySelector('table')?.dataset.titulosOriginales||''));dialog.remove();},{once:true});
 async function cargar(reset=false){
  if(reset){cursor='';paginas=[''];pagina=0;corte='';}const turno=++seq;buscar.disabled=true;status.textContent='Consultando antecedentes…';scroll.replaceChildren();nav.replaceChildren();
  const q=new URLSearchParams({inventario,columna:campo.value,buscar:texto.value.trim(),historico,cursor,corte,ordenar,direccion,columnas:JSON.stringify(columnas),novedades:novedades.checked?'1':'0'});
  try{const r=await api('/api/centro/trazabilidad-inventario?'+q);if(turno!==seq||!dialog.open)return;corte=r.corte||'';status.textContent=r.total+' filas · Página '+(pagina+1)+' · Último cambio de las filas (UTC): '+(r.corte||'sin datos');
   const table=el('table'),head=el('thead'),tr=el('tr'),body=el('tbody');table.id=tablaId;table.dataset.sinBusqueda='true';table.dataset.busquedaRemota='true';table.dataset.ordenRemoto='true';table.dataset.ordenCampo=ordenar;table.dataset.direccionOrden=direccion;table.dataset.titulosOriginales=[...r.columnas,'ACCIÓN'].join('|');
   for(const c of r.columnas){const th=el('th',c);th.dataset.campo=c;tr.append(th);}tr.append(el('th','ACCIÓN'));head.append(tr);table.append(head,body);
   for(const f of r.filas){const row=el('tr');for(const c of r.columnas){const td=el('td',f[c]??'');td.title=String(f[c]??'');row.append(td);}const td=el('td'),b=el('button','Abrir inventario '+(f.ID||''));b.type='button';b.onclick=()=>abrirTrazabilidad({inventario,api,historico:f.inventario_id_ims});td.append(b);row.append(td);body.append(row);}
   table.addEventListener('ims:orden-tabla',e=>{ordenar=e.detail.campo;direccion=e.detail.direccion;void cargar(true);});table.addEventListener('ims:buscar-tabla',e=>{columnas=e.detail.columnas;seq++;clearTimeout(timer);timer=setTimeout(()=>{if(dialog.open)void cargar(true);},400);});scroll.append(table);if(!r.filas.length)scroll.append(el('p','No hay antecedentes coincidentes en este corte. Esto no prueba que nunca se haya reportado una novedad.'));
   const anterior=el('button','Anterior'),siguiente=el('button','Siguiente');anterior.type=siguiente.type='button';anterior.disabled=pagina===0;siguiente.disabled=!r.cursor;anterior.onclick=()=>{pagina--;cursor=paginas[pagina];void cargar();};siguiente.onclick=()=>{pagina++;cursor=r.cursor;paginas[pagina]=cursor;void cargar();};nav.append(anterior,siguiente);
  }catch(e){if(turno===seq)status.textContent=e.message;}finally{if(turno===seq)buscar.disabled=false;}
 }
 novedades.onchange=()=>{if(historico||texto.value.trim())void cargar(true);};form.onsubmit=e=>{e.preventDefault();void cargar(true);};if(historico||buscarInicial)void cargar();else status.textContent='Busca un SKU o una posición para consultar sus antecedentes.';
}
