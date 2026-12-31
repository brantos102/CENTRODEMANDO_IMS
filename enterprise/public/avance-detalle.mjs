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
 const estado=tag('p'),b=tag('button','Actualizar avance');
 b.type='button';b.onclick=leer;d.append(estado,b);
 contenido.textContent='Consultando avance…';
 let ocupado=false;
 const reloj=setInterval(leer,5000);
 document.addEventListener('visibilitychange',leer);
 d.onclose=()=>{clearInterval(reloj);document.removeEventListener('visibilitychange',leer);for(const k of ['ims:sesion-cerrada','ims:inventario'])document.removeEventListener(k,cerrarSesion);d.remove();};
 d.showModal();
 const nf=new Intl.NumberFormat('es-EC',{maximumFractionDigits:9});
 async function leer(){
  if(ocupado||document.hidden||!d.open)return;
  ocupado=true;
  try{
   const r=await cargar();if(!d.open)return;
   contenido.replaceChildren();
   if(r.alcance){
    const a=r.alcance,neto=a.original-a.excluidas;
    const panel=tag('article'),info=tag('div');
    info.append(tag('strong','Alcance autorizado · '+nf.format(neto?Math.floor(10000*a.contadas/neto)/100:0)+' %'),
     tag('small',nf.format(a.contadas)+' de '+nf.format(neto)+' líneas vigentes · '+nf.format(a.pendientes)+' pendientes'),
     tag('small',nf.format(a.excluidas)+' de '+nf.format(a.original)+' líneas excluidas'),
     tag('small','Unidades originales '+nf.format(a.stock)+' · Excluidas '+nf.format(a.fuera)+' · Vigentes '+nf.format(a.vigente)),
     tag('strong','Gráficos sobre el alcance original'));
    panel.append(info);contenido.append(panel);
   }
   for(const [clave,label] of [['unidades','Unidades previstas en líneas contadas'],['referencias','Referencias con C1'],['posiciones','Posiciones completas']]){
    const datos=r[clave],card=tag('article'),box=tag('div');contenido.append(card);card.append(box);
    if(datos){
     const a=Number(clave==='referencias'?datos.contadas??datos.completas:datos.completas),b=Number(datos.total);
     box.append(tag('strong',label));
     if(b>0){
      const aro=tag('b',nf.format(a===b?100:Math.min(99.99,Math.round(10000*a/b)/100))+' %');
      aro.style.setProperty('--completo',100*Number(datos.completas)/b+'%');
      aro.style.setProperty('--avance',100*a/b+'%');
      card.prepend(aro);
     }else box.append(tag('small','Sin base'));
     box.append(tag('small',nf.format(a)+' de '+nf.format(b)));
     const linea=(clase,valor,nombre)=>{
      const l=tag('small',nf.format(valor)+' '+nombre);l.className=clase;box.append(l);
     };
     if(clave==='referencias'){
      linea('completo',datos.completas,'completas');
      linea('parcial',a-datos.completas,'parciales');
     }
     linea('pendiente',b-a,clave==='referencias'?'sin C1':'pendientes');
    }
    if(clave==='unidades')box.append(tag('p','Unidades capturadas en C1 · '+nf.format(r.capturadas)),...(datos?[]:[tag('small','Total previsto oculto o sin base disponible.')]));
   }
   contenido.append(tag('small','Una referencia cuenta desde su primera línea con C1. Las referencias y posiciones se completan cuando todas sus líneas tienen C1.'));
   estado.textContent='Actualizado a las '+new Date().toLocaleTimeString('es-EC')+' · Cada 5 s';
  }catch(e){
   if(!d.open)return;
   contenido.textContent='No se pudo actualizar el avance.';
   estado.textContent='Se reintentará automáticamente.';
   if([401,403].includes(e.status))d.close();
  }finally{ocupado=false;}
 }
 void leer();
}
