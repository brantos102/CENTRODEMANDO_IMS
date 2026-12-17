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
 const clave=(table.id||table.parentElement.id||'')+'|'+heads.map(titulo).join('|'),m=memorias.get(clave)||{q:'',col:-1,dir:1};
 m.filtros??={};if(table.dataset.sinBusqueda)m.q='';memorias.set(clave,m);
 for(const h of heads)h.dataset.titulo??=h.textContent;
 const barra=document.createElement('div');barra.className='tabla-herramientas';
 const input=document.createElement('input'),info=document.createElement('small');
 input.type='search';input.placeholder='Buscar en esta tabla…';
 input.setAttribute('aria-label','Buscar en tabla '+(table.closest('section')?.querySelector('h2,h3')?.textContent||''));
 input.value=m.q;barra.append(input,info);if(table.dataset.sinBusqueda)input.hidden=true;table.before(barra);
 const texto=cell=>cell?.dataset.orden??cell?.querySelector('[data-orden]')?.dataset.orden??[...(cell?.querySelectorAll('input,select')||[])].map(e=>e.tagName==='SELECT'?e.selectedOptions[0]?.textContent:e.value).join(' ')+' '+(cell?.textContent||'');
 const filtrables=heads.map((h,i)=>h.dataset.sinFiltro===undefined&&!/acciones|acción|detalle|revisión/i.test(titulo(h))?i:-1).filter(i=>i>=0);
 // Una fila pasa el filtro de columna si lo pasa en todas menos, si se pide, en una.
 const pasaColumnas=(r,salvo=-1)=>filtrables.every(i=>i===salvo||pasaFiltro(texto(r.cells[i]),m.filtros[i]));
 const paneles=new Map();
 const pintar=()=>{
  const body=table.tBodies[0],rows=[...body.rows],q=normalizar(m.q);let visibles=0;
  for(const r of rows){
   r.hidden=!normalizar(r.textContent+' '+[...r.cells].map(texto).join(' ')).includes(q)||!pasaColumnas(r);
   if(!r.hidden)visibles++;
  }
  if(m.col>=0){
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
    actual.seleccion=base.size===ordenadas.length?null:[...base];
    pintar();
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
  libre.placeholder='Contiene…';libre.setAttribute('aria-label','Filtrar '+titulo(h)+' por texto contenido');
  const todoL=document.createElement('label');todoL.className='tabla-filtro-todo-fila';
  const todo=document.createElement('input');todo.type='checkbox';todo.className='tabla-filtro-todo';todo.checked=true;
  todoL.append(todo,document.createTextNode('(Seleccionar todo)'));
  const lista=document.createElement('div');lista.className='tabla-filtro-lista';
  const limpiar=document.createElement('button');limpiar.type='button';limpiar.className='tabla-filtro-limpiar texto-boton';limpiar.textContent='Quitar filtro';
  const f=()=>m.filtros[i]??=filtroVacio();
  buscar.oninput=()=>llenarPanel(i,panel);
  libre.value=f().texto;
  libre.oninput=()=>{f().texto=libre.value;pintar();};
  todo.onchange=()=>{f().seleccion=todo.checked?null:[];pintar();};
  limpiar.onclick=()=>{m.filtros[i]=filtroVacio();libre.value='';buscar.value='';pintar();};
  panel.append(libre,buscar,todoL,lista,limpiar);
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
  abrir.onclick=e=>{e.stopPropagation();const abierto=panel.hidden;cerrarPaneles(panel);panel.hidden=!abierto;abrir.setAttribute('aria-expanded',String(abierto));if(abierto){llenarPanel(i,panel);colocar(panel,abrir);panel.querySelector('.tabla-filtro-buscar').focus();}};
  // El titulo y el desplegable van en una misma linea base: con titulos de dos
  // renglones, el triangulo se descolgaba a una esquina.
  const cabeza=document.createElement('span');cabeza.className='tabla-encabezado';
  cabeza.append(b,abrir);
  h.replaceChildren(cabeza,panel);
  b.onclick=()=>{m.dir=m.col===i?-m.dir:1;m.col=i;pintar();};
 });
 input.oninput=()=>{m.q=input.value;pintar();};
 const fueraDeFoco=()=>cerrarPaneles();
 document.addEventListener('click',fueraDeFoco);
 table.addEventListener('ims:tabla-reiniciada',()=>document.removeEventListener('click',fueraDeFoco),{once:true});
 table.tHead.addEventListener('keydown',e=>{if(e.key==='Escape')cerrarPaneles();});
 pintar();
 // Las páginas que añaden filas conservan su paginación y vuelven a aplicar el filtro.
 const cambios=new MutationObserver(()=>{pintar();refrescarListas();cambios.takeRecords();});cambios.observe(table.tBodies[0],{childList:true});
 const refrescarListas=()=>{for(const [i,p]of paneles)if(!p.hidden)llenarPanel(i,p);};
 table.addEventListener('ims:filas',()=>{pintar();refrescarListas();cambios.takeRecords();});
 table.addEventListener('ims:tabla-reiniciada',()=>cambios.disconnect(),{once:true});
}
if(typeof document!=='undefined'){
 const revisar=()=>document.querySelectorAll('table:not([data-tabla-interactiva])').forEach(prepararTabla);
 new MutationObserver(cambios=>{if(cambios.some(c=>[...c.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('table')||n.querySelector?.('table')))))revisar();}).observe(document.documentElement,{childList:true,subtree:true});revisar();
}
