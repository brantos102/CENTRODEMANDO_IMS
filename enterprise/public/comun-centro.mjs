import './tablas.mjs';
import './ingreso-google.mjs';
export const $=id=>document.getElementById(id);
export const estado={sesion:null,contexto:null};
export function nodo(tag,txt,cls){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e;}
export function aviso(txt,error=false){const e=$('aviso');e.textContent=txt;e.className=error?'aviso error':'aviso';}
export async function api(path,body){
 const r=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(120000),headers:body?{'Content-Type':'application/json','X-IMS-CSRF':estado.sesion?.csrf??''}:{},body:body?JSON.stringify(body):undefined});
 let d;try{d=await r.json();}catch{throw Object.assign(Error('El servidor respondió sin datos válidos'+(r.status?' (HTTP '+r.status+')':'')+'. Vuelve a consultar; si persiste, comparte la hora y este mensaje.'),{status:r.status,codigo:'RESPUESTA_NO_JSON'});}if(!r.ok)throw Object.assign(Error(d.mensaje||'No se completó la solicitud.'),{status:r.status,codigo:d.error,diagnostico:d.diagnostico});return d;
}
export function fallo(e){aviso(e.message,true);if(e.status===401)$('login')?.removeAttribute('hidden');if(e.codigo==='CAMBIAR_CLAVE')window.location.href='/centro#perfil';}
export function boton(t,fn,cls=''){const b=nodo('button',t,cls);b.type='button';b.addEventListener('click',()=>Promise.resolve().then(fn).catch(fallo));return b;}
export function enlace(t,url,cls=''){const a=nodo('a',t,cls);a.href=url;if(/^\/(ims|inventarios)(?:[?#]|$)/.test(url)){a.target='_blank';a.rel='noopener noreferrer';}return a;}
export function opciones(select,items,vacio){select.replaceChildren(...(vacio?[new Option(vacio,'')]:[]),...items.map(x=>new Option(x.nombre??x.label??x,x.id??x.value??x)));}
let dbPromesa;
function basePendientes(){return dbPromesa??=new Promise((resolve,reject)=>{const r=indexedDB.open('ims_centro_mando',1);r.onupgradeneeded=()=>r.result.createObjectStore('pendientes',{keyPath:'actor'});r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>reject(Error('No se pudo abrir el resguardo de guardados. La consulta sigue disponible.'));});}
const alta='/api/centro/inventarios';
async function pendiente(){
 const actor=estado.sesion.usuario.actorId,db=await basePendientes();
 return new Promise((resolve,reject)=>{
  const t=db.transaction('pendientes','readonly'),st=t.objectStore('pendientes');
  const general=st.get(actor),altaLocal=st.get(actor+'|crear');
  t.oncomplete=()=>{
   const anterior=general.result;
   resolve(location.pathname==='/crear'?(anterior?.path===alta?anterior:altaLocal.result??anterior):anterior??altaLocal.result);
  };
  t.onabort=()=>reject(Error('No se pudo consultar el guardado pendiente.'));
 });
}
async function conservar(p){
 const db=await basePendientes();
 return new Promise((resolve,reject)=>{
  const t=db.transaction('pendientes','readwrite'),st=t.objectStore('pendientes');
  const anterior=st.get(estado.sesion.usuario.actorId),actual=st.get(p.actor);
  let motivo='No se pudo resguardar el guardado. No se envió la solicitud.';
  actual.onsuccess=()=>{
   if(actual.result||anterior.result?.path===alta){
    motivo='Hay un guardado sin confirmar. Usa Recuperar guardado antes de continuar.';
    t.abort();
   }else st.add(p);
  };
  t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(Error(motivo));
 });
}
async function olvidar(p){const db=await basePendientes();return new Promise((resolve,reject)=>{const t=db.transaction('pendientes','readwrite'),st=t.objectStore('pendientes'),r=st.get(p.actor);r.onsuccess=()=>{if(r.result?.body.operacionId===p.body.operacionId)st.delete(p.actor);};t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(Error('El servidor respondió. Recupera la confirmación para retirar el guardado local.'));});}
export async function mutar(path,body){
 const p={actor:estado.sesion.usuario.actorId+(path===alta?"|crear":""),path,body:{...body,operacionId:crypto.randomUUID()}},resguardo={...p,body:{...p.body}};
 if(Object.hasOwn(body,'contrasena')){delete resguardo.body.contrasena;delete resguardo.body.actual;resguardo.requiereClave=true;}
 try{await conservar(resguardo);return await confirmar(p);}catch(e){await prepararRecuperacion();throw e;}
}
async function confirmar(p){
 if(p.requiereClave)throw Error('Verifica primero la solicitud de cuenta.');
 let r;
 try{
  r=await api(p.path,p.body);
  if(p.path===alta&&!r?.inventarioId)throw Error('Respuesta incompleta.');
 }catch(e){
  if(e.status>=400&&e.status<500&&!(p.path===alta&&[408,499].includes(e.status))){
   await olvidar(p);await prepararRecuperacion();throw e;
  }
  if(p.path!==alta)throw e;
  aviso('Comprobando si IMS creó '+p.body.codigo+'…');
  const {operacionId,sede}=p.body;
  try{r=await api('/api/centro/resolver-creacion',{operacionId,sede,accion:'RETIRAR'});}
  catch{throw Error('IMS no responde. Usa Anular intento al recuperar la conexión. Se conservará cualquier inventario confirmado.');}
  if(r.estado==='RETIRADA'){
   await olvidar(p);
   throw Error('Intento anulado. No se creó el inventario. Revisa el formulario y vuelve a crear.');
  }
  if(r.estado!=='CONFIRMADA'||!r.inventarioId)throw Error('No se pudo comprobar el resultado. Usa Anular intento.');
 }
 await olvidar(p);await prepararRecuperacion();return r;
}
function abrirResultado(r){if(r.inventarioId){if(window.parent!==window&&location.pathname==='/crear'&&new URL(location.href).searchParams.get('integrado')==='1')window.parent.postMessage({tipo:'ims:creado',inventarioId:r.inventarioId,borrador:!!r.borrador},location.origin);else window.location.href=(r.borrador?'/operacion?inventario=':'/ims?inventario=')+r.inventarioId;}else window.location.reload();}
export async function prepararRecuperacion(){
 const b=$('recuperar');if(!b)return;
 const panel=$('detalle-guardado')??nodo('div');
 panel.id='detalle-guardado';panel.replaceChildren();b.after(panel);
 try{
  const p=await pendiente(),creacion=p?.path===alta;
  const etiqueta=creacion?[p.body.sede,p.body.codigo].join(' · '):'';
  estado.creacionPendiente=etiqueta;
  document.dispatchEvent(new Event('ims:pendiente'));
  b.hidden=!p;b.disabled=false;
  if(!p)return;
  b.textContent=p.requiereClave?'Recuperar guardado · '+(p.path.endsWith('/clave')?'Mi contraseña':'Cuenta de usuario'):creacion?'Recuperar guardado · '+etiqueta:'Recuperar guardado';
  async function actuar(accion,credenciales){
   if(b.disabled)return;
   b.disabled=true;panel.replaceChildren();
   try{
    const actual=await pendiente();
    if(actual?.body.operacionId!==p.body.operacionId||actual.actor!==p.actor){
     await prepararRecuperacion();aviso('El guardado cambió en otra pestaña. Revisa el inventario antes de continuar.',true);return;
    }
    if(p.requiereClave){
     const tipo=p.path.split('/').pop(),propia=tipo==='clave';
     const nombre=propia?'Cambio de tu contraseña':tipo==='usuario'?'Creación de cuenta':'Restablecimiento de contraseña';
     if(!['clave','usuario','usuario-clave'].includes(tipo)||p.path!=='/api/centro/'+tipo)throw Error('Solicitud de cuenta desconocida.');
     const descripcion=[nombre,p.body.nombre,p.body.correo,p.body.rol,p.body.sedes?.join(', '),p.body.actorId].filter(Boolean).join(' · ');
     if(accion==='COMPLETAR'){
      aviso('Guardando '+descripcion+'…');
      await confirmar({...p,requiereClave:false,body:{...p.body,...credenciales}});
      aviso(descripcion+' · Guardado confirmado.');return;
     }
     aviso('Verificando '+descripcion+'…');
     const r=await api('/api/centro/resolver-cuenta',{tipo,operacionId:p.body.operacionId,accion});
     if(['CONFIRMADA','RETIRADA'].includes(r.estado)){
      await olvidar(p);await prepararRecuperacion();
      aviso(descripcion+(r.estado==='CONFIRMADA'?' · IMS confirmó esta operación. No se volvió a enviar.':' · Intento retirado. No se modificaron cuentas ni contraseñas.'));
      return;
     }
     if(r.estado!=='SIN_CONFIRMAR')throw Error('No se confirmó el estado del guardado.');
     aviso('Solicitud pendiente. Revisa los datos antes de continuar.');
     const form=nodo('form',undefined,'panel');
     form.append(nodo('strong',descripcion),nodo('p','IMS no conserva contraseñas. Completa esta solicitud o retira el intento si ya no lo necesitas.'));
     function campo(t,actual=false){
      const l=nodo('label',t),i=nodo('input');
      i.type='password';i.required=true;i.autocomplete=actual?'current-password':'new-password';
      if(!actual)i.minLength=12;
      l.append(i);form.append(l);return i;
     }
     const actual=propia?campo('Tu contraseña actual de IMS',true):null;
     const nueva=campo(propia?'Nueva contraseña de IMS · mínimo 12 caracteres':'Contraseña temporal para esta cuenta · mínimo 12 caracteres'),repetir=campo('Repite la contraseña');
     const guardar=nodo('button','Completar solicitud','principal');guardar.type='submit';
     form.append(guardar,boton('Retirar intento pendiente',()=>{
      if(confirm('¿Retirar este intento? '+descripcion+'. Se conservan las cuentas y los cambios ya confirmados.'))return actuar('RETIRAR');
     }));
     repetir.oninput=nueva.oninput=()=>repetir.setCustomValidity('');
     form.onsubmit=ev=>{
      ev.preventDefault();
      if(nueva.value!==repetir.value){repetir.setCustomValidity('Las contraseñas no coinciden.');repetir.reportValidity();return;}
      const valores={contrasena:nueva.value,...(actual?{actual:actual.value}:{})};
      form.reset();void actuar('COMPLETAR',valores);
     };
     panel.append(form);(actual||nueva).focus();return;
    }
    if(creacion){
     aviso('Comprobando '+etiqueta+' en IMS…');
     const {operacionId,sede}=p.body;
     const r=await api('/api/centro/resolver-creacion',{operacionId,sede,accion:'RETIRAR'});
     if(r.estado==='CONFIRMADA'&&r.inventarioId){await olvidar(p);await prepararRecuperacion();abrirResultado(r);return;}
     if(r.estado!=='RETIRADA')throw Error('No se confirmó la anulación. Vuelve a comprobar la conexión.');
     await olvidar(p);await prepararRecuperacion();aviso('Intento anulado. Puedes crear '+etiqueta+' con el formulario actual.');return;
    }
    aviso('Recuperando solicitud original…');
    const r=await confirmar(p);aviso('Guardado confirmado.');abrirResultado(r);
   }catch(e){await prepararRecuperacion();fallo(e);}
   finally{b.disabled=false;}
  }
  b.onclick=()=>actuar('CONSULTAR');
  if(creacion){
   panel.append(nodo('p','Si IMS ya creó el inventario, se abrirá. En caso contrario se anulará el intento sin reenviar los datos.'),
    boton('Anular intento · '+etiqueta,()=>actuar('RETIRAR')));
  }
 }catch(e){fallo(e);}
}
export async function sesion(){
 estado.sesion=await api('/api/sesion');if(!estado.sesion.centroDisponible)throw Error('Esta versión todavía no tiene el Centro de Mando activado.');
 $('login')?.setAttribute('hidden','');$('usuario').textContent=estado.sesion.usuario.nombre||estado.sesion.usuario.correo;await prepararRecuperacion();return estado.sesion;
}
export function instalarLogin(iniciar){
 $('login-form')?.addEventListener('submit',async e=>{e.preventDefault();try{const r=await api('/api/sesion',{correo:$('correo').value,contrasena:$('contrasena').value});$('contrasena').value='';estado.sesion=r;await iniciar();}catch(err){fallo(err);}});
 $('salir')?.addEventListener('click',async()=>{try{await api('/api/sesion/cerrar',{});window.location.href='/centro';}catch(e){fallo(e);}});
}
export function tabla(contenedor,cabeceras,rows){const table=nodo('table'),h=nodo('tr');for(const x of cabeceras)h.append(nodo('th',x));const thead=nodo('thead');thead.append(h);const b=nodo('tbody');for(const r of rows){const tr=nodo('tr');for(const c of r){const td=nodo('td');td.append(c instanceof Node?c:document.createTextNode(String(c??'')));tr.append(td);}b.append(tr);}table.append(thead,b);contenedor.replaceChildren(table);}

// El servidor bloquea el evento y compara su versión. Repetir la misma
// decisión recupera la respuesta auditada, incluso después de recargar.
export async function decidirEvento(e,accion,extras={}){
 if(!['finalizar','eliminar','preentrega'].includes(accion))throw Error('Acción desconocida.');
 const body={eventoId:e.id,version:e.version,accion,...extras};
 const datos=new TextEncoder().encode(JSON.stringify([estado.sesion.usuario.actorId,body]));
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',datos)).slice(0,16);
 bytes[6]=(bytes[6]&15)|128;bytes[8]=(bytes[8]&63)|128;
 const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 const operacionId=[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
 const r=await api('/api/centro/accion',{...body,operacionId});
 if(r.eventoId!==e.id||r.accion!==accion||String(r.version)!==String(BigInt(e.version)+1n))throw Error('Respuesta sin confirmar. Actualiza la agenda antes de continuar.');
 return r;
}
