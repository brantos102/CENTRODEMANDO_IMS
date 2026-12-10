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
 const clave=(table.id||table.parentElement.id||'')+'|'+heads.map(h=>h.textContent).join('|'),m=memorias.get(clave)||{q:'',col:-1,dir:1};m.filtros??={};if(table.dataset.sinBusqueda)m.q='';memorias.set(clave,m);
 const barra=document.createElement('div');barra.className='tabla-herramientas';const input=document.createElement('input'),info=document.createElement('small');input.type='search';input.placeholder='Buscar en esta tabla…';input.setAttribute('aria-label','Buscar en tabla '+(table.closest('section')?.querySelector('h2,h3')?.textContent||''));input.value=m.q;barra.append(input,info);if(table.dataset.sinBusqueda)input.hidden=true;table.before(barra);
 const texto=cell=>cell?.dataset.orden??cell?.querySelector('[data-orden]')?.dataset.orden??[...(cell?.querySelectorAll('input,select')||[])].map(e=>e.tagName==='SELECT'?e.selectedOptions[0]?.textContent:e.value).join(' ')+' '+(cell?.textContent||'');
 const remoto=table.dataset.busquedaRemota==='true';
 const emitir=()=>table.dispatchEvent(new CustomEvent('ims:buscar-tabla',{bubbles:true,detail:{q:input.value,columnas:Object.fromEntries(Object.entries(m.filtros).filter(([i,v])=>v&&heads[i]?.dataset.campo).map(([i,v])=>[heads[i].dataset.campo,v]))}}));
 const pintar=()=>{const body=table.tBodies[0],rows=[...body.rows],q=remoto?'':normalizar(m.q);let visibles=0;for(const r of rows){r.hidden=!normalizar(r.textContent+' '+[...r.cells].map(texto).join(' ')).includes(q)||Object.entries(m.filtros).some(([i,v])=>!(remoto&&heads[i]?.dataset.campo)&&!normalizar(texto(r.cells[Number(i)])).includes(normalizar(v)));if(!r.hidden)visibles++;}if(m.col>=0){const num=/unidades|referencias|posiciones|efectividad|cantidad|stock|teórica|física|desfase|c1|c2|c3/i.test(heads[m.col].textContent);rows.sort((a,b)=>m.dir*compararCelda(texto(a.cells[m.col]).trim(),texto(b.cells[m.col]).trim(),num));for(const r of rows)body.append(r);}heads.forEach((h,i)=>h.setAttribute('aria-sort',i===m.col?(m.dir===1?'ascending':'descending'):'none'));info.textContent=visibles+' / '+rows.length+' filas cargadas';};
 heads.forEach((h,i)=>{if(/acciones|acción|detalle|revisión/i.test(h.textContent))return;const b=document.createElement('button');b.type='button';b.className='tabla-orden';b.textContent=h.textContent+' ↕';b.title='Ordenar por '+h.textContent;const f=document.createElement('input');f.type='search';f.className='tabla-filtro-columna';f.placeholder='Filtrar…';f.setAttribute('aria-label','Filtrar '+h.textContent);f.value=m.filtros[i]||'';f.oninput=()=>{m.filtros[i]=f.value;if(remoto&&h.dataset.campo)emitir();else pintar();};if(remoto&&!h.dataset.campo)f.placeholder='En filas cargadas…';h.replaceChildren(b,f);b.onclick=()=>{m.dir=m.col===i?-m.dir:1;m.col=i;pintar();};});input.oninput=()=>{m.q=input.value;if(remoto)emitir();else pintar();};if(remoto){input.placeholder='Buscar en todo el inventario…';input.maxLength=120;table.addEventListener('ims:limpiar-tabla',()=>{m.q='';m.filtros={};input.value='';table.querySelectorAll('.tabla-filtro-columna').forEach(f=>f.value='');pintar();});}pintar();
 // Las páginas que añaden filas conservan su paginación y vuelven a aplicar el filtro.
 const cambios=new MutationObserver(()=>{pintar();cambios.takeRecords();});cambios.observe(table.tBodies[0],{childList:true});table.addEventListener('ims:filas',()=>{pintar();cambios.takeRecords();});
}
if(typeof document!=='undefined'){
 const revisar=()=>document.querySelectorAll('table:not([data-tabla-interactiva])').forEach(prepararTabla);
 new MutationObserver(cambios=>{if(cambios.some(c=>[...c.addedNodes].some(n=>n.nodeType===1&&(n.matches?.('table')||n.querySelector?.('table')))))revisar();}).observe(document.documentElement,{childList:true,subtree:true});revisar();
}
