const formulario=document.querySelector('#login-form,#form-login');
if(formulario){
 const boton=document.createElement('button'),aviso=document.createElement('p');
 boton.type='button';boton.className='google-ingreso';boton.textContent='Ingresar con Google';boton.hidden=true;aviso.setAttribute('role','status');
 formulario.append(boton,aviso);
 fetch('/api/sesion/google/configuracion',{credentials:'same-origin',cache:'no-store',redirect:'error'}).then(async r=>{if(r.ok)boton.hidden=!(await r.json()).disponible;}).catch(()=>{});
 boton.addEventListener('click',async()=>{
  boton.disabled=true;aviso.textContent='Abriendo Google…';
  try{
   const r=await fetch('/api/sesion/google/iniciar',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({destino:location.pathname+location.search+location.hash})}),d=await r.json();
   if(!r.ok)throw Error(d.mensaje||'No se pudo iniciar el acceso. Intenta nuevamente.');
   const url=new URL(d.url);if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw Error('No se confirmó el acceso a Google.');
   location.assign(url.href);
  }catch(e){aviso.textContent=e.message;boton.disabled=false;}
 });
}
