const el=(tipo,t)=>{const e=document.createElement(tipo);if(t!=null)e.textContent=t;return e;};
const boton=(texto,fn)=>{const b=el('button',texto);b.type='button';b.onclick=fn;return b;};
const fmt=n=>Number(n).toLocaleString('es-EC',{maximumFractionDigits:9});
export async function gestionarAlcance(id,api){
 if(document.getElementById('alcance-ims'))return;
 const d=el('dialog'),contenido=el('section'),estado=el('p','Consultando inventario…');
 d.id='alcance-ims';d.setAttribute('aria-label','Gestionar alcance');estado.setAttribute('role','status');
 const cerrar=()=>d.close();
 d.append(boton('Cerrar',cerrar),el('h2','Gestionar alcance'),contenido,estado);
 document.body.append(d);d.showModal();
 const eventos=['ims:inventario','ims:sesion-cerrada'];
 eventos.forEach(k=>document.addEventListener(k,cerrar));
 d.onclose=()=>{eventos.forEach(k=>document.removeEventListener(k,cerrar));d.remove();};
 async function cargar(mensaje=''){
  const r=await api('/api/operacion/inventarios/'+id+'/alcance');
  if(!d.open)return;
  const a=r.resumen,editable=['EN_PROCESO','EN_VALIDACION'].includes(r.estado);
  contenido.replaceChildren(el('strong',r.codigo+' · '+r.estado),
   el('p',fmt(a.contadas)+' de '+fmt(a.original)+' líneas con C1 · '+fmt(a.excluidas)+' excluidas · '+fmt(a.pendientes)+' pendientes'),
   el('p','Unidades originales '+fmt(a.stock)+' · Excluidas '+fmt(a.fuera)+' · Vigentes '+fmt(a.vigente)));
  estado.textContent=mensaje;
  if(!editable||!r.pendientes.length)return;
  const accion=el('select'),busca=el('input'),lista=el('div'),motivo=el('textarea'),saldo=el('strong');
  accion.add(new Option('Excluir pendientes','excluir'));accion.add(new Option('Reintegrar líneas','reintegrar'));
  accion.setAttribute('aria-label','Acción de alcance');
  busca.placeholder='Línea, cliente, SKU o posición';busca.setAttribute('aria-label',busca.placeholder);
  lista.className='alcance-lista';motivo.placeholder='Motivo y autorización de la solicitud (mínimo 10 caracteres)';motivo.maxLength=500;motivo.setAttribute('aria-label','Motivo de la decisión');
  const seleccion=new Map();
  const aplicar=boton('Revisar y confirmar',async()=>{
   const lineas=[...seleccion.values()].map(({id,version})=>({id,version}));
   if(!lineas.length||motivo.value.trim().length<10){estado.textContent='Selecciona líneas y explica el motivo.';return;}
   const body={inventarioId:id,operacionId:crypto.randomUUID(),versionEsperada:r.version,accion:accion.value,motivo:motivo.value.trim(),lineas};
   if(!confirm(r.codigo+' · '+accion.selectedOptions[0].text+'\n'+saldo.textContent+'\n'+body.motivo+'\nSe conservará el inventario original y se registrará tu decisión. ¿Confirmas?'))return;
   contenido.inert=true;estado.textContent='Guardando…';
   try{
    await api('/api/operacion/alcance',body);
    if(!d.open)return;
    contenido.replaceChildren();
    await cargar('Decisión registrada. El avance original por líneas se conserva.');
   }catch(e){estado.textContent=e.message+' Cierra y vuelve a consultar antes de reintentar.';}
  });
  function actualizar(){
   const unidades=[...seleccion.values()].reduce((s,f)=>s+Number(f.depot),0);
   saldo.textContent=seleccion.size+' líneas seleccionadas · '+fmt(unidades)+' unidades';
   aplicar.disabled=!seleccion.size||seleccion.size>1000;
  }
  let visibles=[];
  function pintar(){
   const filtro=busca.value.toUpperCase().trim();
   visibles=r.pendientes.filter(f=>f.excluida===(accion.value==='reintegrar')&&[f.numero,f.sku,f.cliente,f.posicion].some(x=>String(x??'').toUpperCase().includes(filtro)));
   lista.replaceChildren(el('small',visibles.length+' coincidencias · Máximo 1.000 por operación'));
   for(const f of visibles){
    const fila=el('label'),check=el('input');check.type='checkbox';check.disabled=!f.elegible;check.checked=seleccion.has(f.id);
    check.onchange=()=>{if(check.checked)seleccion.set(f.id,f);else seleccion.delete(f.id);actualizar();};
    fila.append(check,document.createTextNode(['N.º '+f.numero,f.cliente,f.sku,f.posicion,fmt(f.depot)+' uds.',f.motivo,!f.elegible?'Revisar recuentos o ajuste':''].filter(Boolean).join(' · ')));
    lista.append(fila);
   }
   actualizar();
  }
  accion.onchange=()=>{seleccion.clear();pintar();};busca.oninput=()=>{seleccion.clear();pintar();};
  contenido.append(accion,busca,boton('Seleccionar visibles',()=>{if(visibles.length>1000){estado.textContent='Filtra hasta 1.000 líneas.';return;}for(const f of visibles)if(f.elegible)seleccion.set(f.id,f);pintar();}),boton('Limpiar',()=>{seleccion.clear();pintar();}),lista,saldo,motivo,aplicar);
  contenido.inert=false;pintar();
 }
 try{await cargar();}catch(e){estado.textContent=e.message;}
}
