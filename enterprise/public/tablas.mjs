// Orden y búsqueda sobre las filas cargadas, sin convertir códigos en cantidades.
const memorias=new Map();
const normalizar=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim();
const collator=new Intl.Collator('es',{numeric:true,sensitivity:'base'});
export function compararCelda(a,b,numerica=false){
 if(numerica){const decimal=s=>{s=String(s).trim().replace(/\s*%$/,'').replaceAll('.','').replace(',','.');if(!/^-?\d+(?:\.\d+)?$/.test(s))return null;const [i,f='']=s.split('.');return {n:BigInt(i+f),p:f.length};};const x=decimal(a),y=decimal(b);if(x&&y){const p=Math.max(x.p,y.p),v=x.n*10n**BigInt(p-x.p),w=y.n*10n**BigInt(p-y.p);return v<w?-1:v>w?1:0;}}
 return collator.compare(a,b);
}
export function prepararTabla(table){
 if(table.dataset.tablaInteractiva||!table.tHead||!table.tBodies.length||table.closest('[data-sin-orden]'))return;
 table.dataset.tablaInteractiva='true';const heads=[...table.tHead.rows[0].cells];if(heads.some(h=>h.colSpan>1))return;
 const titulos=heads.map(h=>h.textContent);
 const clave=(table.id||table.parentElement.id||'')+'|'+heads.map(h=>h.textContent).join('|'),m=memorias.get(clave)||{q:'',col:-1,dir:1};m.filtros??={};if(table.dataset.ordenRemoto==='true'){m.col=heads.findIndex(h=>h.dataset.campo===table.dataset.ordenCampo);m.dir=table.dataset.direccionOrden==='DESC'?-1:1;}if(table.dataset.sinBusqueda)m.q='';memorias.set(clave,m);
 const barra=document.createElement('div');barra.className='tabla-herramientas';const input=document.createElement('input'),info=document.createElement('small');input.type='search';input.placeholder='Buscar en esta tabla…';input.setAttribute('aria-label','Buscar en tabla '+(table.closest('section')?.querySelector('h2,h3')?.textContent||''));input.value=m.q;barra.append(input,info);if(table.dataset.sinBusqueda)input.hidden=true;table.before(barra);
 const texto=cell=>cell?.dataset.orden??cell?.querySelector('[data-orden]')?.dataset.orden??[...(cell?.querySelectorAll('input,select')||[])].map(e=>e.tagName==='SELECT'?e.selectedOptions[0]?.textContent:e.value).join(' ')+' '+(cell?.textContent||'');
 const remoto=table.dataset.busquedaRemota==='true',controles=[];
 const resultados=heads.map((h,i)=>/^(resultado|estado)(?:\s|$)/i.test(h.textContent.trim())?i:-1).filter(i=>i>=0);
 const novedades=document.createElement('input');novedades.type='checkbox';novedades.checked=!!m.novedades;const etiqueta=document.createElement('label');etiqueta.append(novedades,document.createTextNode(' Solo novedades · ocultar correctos'));if(resultados.length&&!remoto)barra.append(etiqueta);novedades.onchange=()=>{m.novedades=novedades.checked;pintar();};
 const emitir=()=>table.dispatchEvent(new CustomEvent('ims:buscar-tabla',{bubbles:true,detail:{q:input.value,columnas:Object.fromEntries(Object.entries(m.filtros).filter(([i,v])=>v&&heads[i]?.dataset.campo).map(([i,v])=>[heads[i].dataset.campo,v]))}}));
 // No mover ni ocultar filas mientras se escribe: append() pierde el foco incluso con el mismo orden.
 const editando=()=>table.tBodies[0].contains(document.activeElement)&&document.activeElement.matches('input,textarea,select,[contenteditable]');
 const pintar=()=>{if(editando())return;const body=table.tBodies[0],rows=[...body.rows],q=remoto?'':normalizar(m.q);let visibles=0;for(const r of rows){const estados=resultados.map(i=>normalizar(texto(r.cells[i]))).filter(Boolean);r.hidden=!!m.novedades&&!remoto&&estados.length>0&&estados.every(v=>v==='correcto'||v==='correcta')||!normalizar(r.textContent+' '+[...r.cells].map(texto).join(' ')).includes(q)||Object.entries(m.filtros).some(([i,v])=>!(remoto&&heads[i]?.dataset.campo)&&!(Array.isArray(v)?v.some(x=>normalizar(texto(r.cells[Number(i)]))===normalizar(x)):normalizar(texto(r.cells[Number(i)])).includes(normalizar(v))));if(!r.hidden)visibles++;}if(m.col>=0&&table.dataset.ordenRemoto!=='true'){const num=/unidades|referencias|posiciones|efectividad|cantidad|stock|teórica|física|desfase|c1|c2|c3/i.test(titulos[m.col]);rows.sort((a,b)=>m.dir*compararCelda(texto(a.cells[m.col]).trim(),texto(b.cells[m.col]).trim(),num));for(const r of rows)body.append(r);}heads.forEach((h,i)=>h.setAttribute('aria-sort',i===m.col?(m.dir===1?'ascending':'descending'):'none'));for(const {i,select,f} of controles){const elegidos=Array.isArray(m.filtros[i])?m.filtros[i]:[];
 const valores=[...new Set([...elegidos,...(heads[i].dataset.campo==='resultado'?['PENDIENTE','CORRECTO','FALTANTE','SOBRANTE']:[]),...rows.map(r=>texto(r.cells[i]).trim()).filter(v=>v&&(!remoto||v.length<=120))])].sort(collator.compare);
 const firma=JSON.stringify([valores,elegidos]);if(select.dataset.valores!==firma){
  select.replaceChildren(new Option('Todos',''),...valores.map(v=>new Option(v,v,false,elegidos.includes(v))));
  select.dataset.valores=firma;select.previousSibling.textContent=elegidos.length?'✓ '+elegidos.length+' seleccionados':'Elegir valores';
 }
 }info.textContent=visibles+' / '+rows.length+' filas cargadas';};
 heads.forEach((h,i)=>{if(/acciones|acción|detalle|revisión/i.test(h.textContent))return;const b=document.createElement('button');b.type='button';b.className='tabla-orden';b.textContent=h.textContent+' ↕';b.title='Ordenar por '+h.textContent;const f=document.createElement('input');f.type='search';if(remoto)f.maxLength=120;f.className='tabla-filtro-columna';f.placeholder='Filtrar…';f.setAttribute('aria-label','Filtrar '+h.textContent);f.value=typeof m.filtros[i]==='string'?m.filtros[i]:'';f.oninput=()=>{m.filtros[i]=f.value;pintar();if(remoto&&h.dataset.campo)emitir();else pintar();};if(remoto&&!h.dataset.campo)f.placeholder='En filas cargadas…';const select=document.createElement('select');select.className='tabla-filtro-columna';select.setAttribute('aria-label','Elegir filtro '+h.textContent);const menu=document.createElement('details'),titulo=document.createElement('summary');
 select.multiple=true;select.size=6;select.style.cssText='height:auto;min-width:9rem;max-width:18rem';menu.append(titulo,select);
 titulo.style.cursor='pointer';titulo.title='Elige varias opciones. Todos quita la selección.';
 const aplicar=valores=>{if(remoto&&valores.length>30){select.dataset.valores='';pintar();alert('Selecciona hasta 30 valores por columna.');return;}f.value='';m.filtros[i]=valores.length?valores:'';pintar();if(remoto&&h.dataset.campo)emitir();};
 select.onmousedown=e=>{if(e.target.tagName!=='OPTION'||e.button!==0)return;e.preventDefault();const v=e.target.value,prev=Array.isArray(m.filtros[i])?m.filtros[i]:[];aplicar(!v?[]:prev.includes(v)?prev.filter(x=>x!==v):[...prev,v]);};
 select.onchange=()=>aplicar([...select.selectedOptions].map(o=>o.value).filter(Boolean));
 controles.push({i,select,f});h.replaceChildren(b,f,menu);b.onclick=()=>{m.dir=m.col===i?-m.dir:1;m.col=i;pintar();if(table.dataset.ordenRemoto==='true')table.dispatchEvent(new CustomEvent('ims:orden-tabla',{bubbles:true,detail:{campo:h.dataset.campo,direccion:m.dir===1?'ASC':'DESC'}}));};});input.oninput=()=>{m.q=input.value;if(remoto)emitir();else pintar();};const limpiar=()=>{m.q='';m.filtros={};m.novedades=false;novedades.checked=false;input.value='';table.querySelectorAll('.tabla-filtro-columna').forEach(f=>f.value='');pintar();};const borrar=document.createElement('button');borrar.type='button';borrar.textContent='Limpiar filtros';borrar.onclick=()=>{limpiar();if(remoto)emitir();};barra.append(borrar);table.addEventListener('ims:limpiar-tabla',limpiar);if(remoto){input.placeholder='Buscar en todo el inventario…';input.maxLength=120;}pintar();
 // Las páginas que añaden filas conservan su paginación y vuelven a aplicar el filtro.
 const cambios=new MutationObserver(()=>{pintar();cambios.takeRecords();});table.addEventListener('input',e=>{if(table.tBodies[0].contains(e.target)){pintar();cambios.takeRecords();}});table.addEventListener('focusout',()=>queueMicrotask(()=>{pintar();cambios.takeRecords();}));cambios.observe(table.tBodies[0],{childList:true,subtree:true,characterData:true});table.addEventListener('ims:filas',()=>{pintar();cambios.takeRecords();});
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
