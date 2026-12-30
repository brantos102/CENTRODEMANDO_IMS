const tag=(t,v)=>{const e=document.createElement(t);if(v!=null)e.textContent=v;return e;};
export function abrirAvance(codigo,cargar){
 const anterior=document.getElementById('avance-detallado');
 if(anterior?.open)return;
 const d=tag('dialog'),cerrar=tag('button','Cerrar'),contenido=tag('section'),titulo=tag('h2','Avance detallado');
 d.id='avance-detallado';d.setAttribute('aria-label','Avance detallado');cerrar.type='button';cerrar.onclick=()=>d.close();
 d.append(cerrar,titulo,tag('p',codigo+' · Primer conteo'),contenido);
 document.body.append(d);
 const cerrarSesion=()=>d.close();
 for(const k of ['ims:sesion-cerrada','ims:inventario'])document.addEventListener(k,cerrarSesion);
 d.onclose=()=>{for(const k of ['ims:sesion-cerrada','ims:inventario'])document.removeEventListener(k,cerrarSesion);d.remove();};
 d.showModal();
 const nf=new Intl.NumberFormat('es-EC',{maximumFractionDigits:9});
 async function leer(){
  contenido.textContent='Consultando avance…';
  try{
   const r=await cargar();if(!d.open)return;
   contenido.replaceChildren();
   for(const [clave,label] of [['unidades','Unidades previstas en líneas contadas'],['referencias','Referencias completas'],['posiciones','Posiciones completas']]){
    const datos=r[clave],box=tag('article');contenido.append(box);
    if(datos){
     const a=Number(datos.completas),b=Number(datos.total);
     box.append(tag('strong',label),tag('b',b>0?nf.format(a===b?100:Math.min(99.99,Math.round(10000*a/b)/100))+' %':'Sin base'));
     if(b>0){const bar=tag('progress');bar.max=b;bar.value=a;bar.setAttribute('aria-label',label);box.append(bar);}
     box.append(tag('small',nf.format(a)+' de '+nf.format(b)+' · Pendientes '+nf.format(b-a)));
    }
    if(clave==='unidades')box.append(tag('p','Unidades capturadas en C1 · '+nf.format(r.capturadas)),...(datos?[]:[tag('small','Total previsto oculto o sin base disponible.')]));
   }
   contenido.append(tag('small','Cada referencia y posición se completa cuando todas sus líneas tienen C1. Las diferencias se revisan en Análisis.'));
  }catch(e){contenido.textContent=e.message;}
  const b=tag('button','Actualizar avance');b.type='button';b.onclick=leer;contenido.append(b);
 }
 void leer();
}
