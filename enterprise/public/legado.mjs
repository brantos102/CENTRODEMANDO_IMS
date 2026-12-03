import {formatearCantidad,cantidadExportable} from './cantidades.mjs';
const $=id=>document.getElementById(id);
let version=0, inventario='', hoja='', desde=0;
const selector=document.createElement('select');
selector.id='legado-inventario';selector.setAttribute('aria-label','Inventario actual o anterior');
$('legado-hoja').before(selector);
async function cargar(path){
 const r=await fetch(path,{cache:'no-store',credentials:'same-origin',redirect:'error'});
 const d=await r.json();if(!r.ok)throw Error(d.mensaje||'No se pudo consultar la planilla.');return d;
}
async function mostrar(mas=false){
 const v=++version,id=selector.value;if(!id)return;
 try{
  const r=await cargar('/api/centro/archivo-legado?'+new URLSearchParams({inventario:id,hoja,desde:mas?desde:0}));
  if(v!==version)return;
  if(r.hojas){$('legado-hoja').replaceChildren(...r.hojas.map(h=>new Option(h,h)));hoja=$('legado-hoja').value;if(hoja)return mostrar();return;}
  const tabla=document.createElement('table');if(hoja==='CONTEOS ACTUALES'){const tr=document.createElement('tr');for(const texto of ['Fila','SKU','Posición','C1','C2','C3','Observación']){const th=document.createElement('th');th.textContent=texto;tr.append(th);}tabla.append(tr);}
  for(const fila of r.filas){const tr=document.createElement('tr');for(const valor of [fila.fila,...fila.celdas.map(c=>hoja==='CONTEOS ACTUALES'&&[3,4,5].includes(c.columna)?formatearCantidad(c.valor):['n','number'].includes(c.tipo)?cantidadExportable(c.valor):c.valor)]){const td=document.createElement('td');td.textContent=valor??'';tr.append(td);}tabla.append(tr);}
  $('legado-filas').replaceChildren(tabla);desde=r.siguiente;$('legado-mas').hidden=desde===null;
  $('legado-aviso').textContent=hoja==='CONTEOS ACTUALES'?'Capturas actuales del inventario seleccionado.':'Planilla del respaldo original del archivo seleccionado.';
 }catch(e){if(v===version)$('legado-aviso').textContent=e.message;}
}
async function iniciar(id){
 const v=++version;inventario=id;hoja='';desde=0;selector.replaceChildren();$('legado-filas').replaceChildren();$('legado-hoja').replaceChildren();$('legado-mas').hidden=true;
 if(!id)return;
 try{
  const detalle=await cargar('/api/operacion/inventarios/'+id);
  const registros=new Map();
  for(const perfil of detalle.inventario.perfiles){
   let cursor='';do{
    const r=await cargar('/api/inventarios?'+new URLSearchParams({cliente:perfil.cliente_id,cursor,limite:100}));
    if(v!==version)return;for(const item of r.datos)registros.set(item.id,item);cursor=r.siguiente;
   }while(cursor);
  }
  selector.replaceChildren(...[...registros.values()].sort((a,b)=>b.codigo_operativo.localeCompare(a.codigo_operativo,'es',{numeric:true})).map(i=>new Option(i.codigo_operativo+' · '+i.estado,i.id)));
  selector.value=id;await mostrar();
 }catch(e){if(v===version)$('legado-aviso').textContent=e.message;}
}
selector.onchange=()=>{hoja='';desde=0;void mostrar();};
$('legado-consultar').onclick=()=>iniciar($('op-inventario').value);
$('legado-hoja').onchange=()=>{hoja=$('legado-hoja').value;desde=0;void mostrar();};
$('legado-mas').onclick=()=>mostrar(true);
document.addEventListener('ims:sesion-cerrada',()=>void iniciar(''));
document.addEventListener('ims:inventario',e=>{if(e.detail?.id&&inventario!==e.detail.id)void iniciar(e.detail.id);});
