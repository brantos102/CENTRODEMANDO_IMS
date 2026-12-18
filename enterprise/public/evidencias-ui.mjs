const nodo=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e;};
let dbPromise,dialogo,epoca=0;
function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open('ims_evidencias_privadas_v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('pendientes',{keyPath:'clave'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(Error('No se pudo resguardar la foto en este dispositivo.'));});}
async function local(tipo,clave,valor){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction('pendientes',tipo==='get'?'readonly':'readwrite'),s=t.objectStore('pendientes'),r=tipo==='get'?s.get(clave):tipo==='put'?s.put(valor):s.delete(clave);let result;r.onsuccess=()=>result=r.result;t.oncomplete=()=>resolve(result);t.onerror=()=>reject(Error('No se confirmó el resguardo local de la foto.'));});}
async function prepararFoto(f){if(!f||!['image/jpeg','image/png'].includes(f.type)||f.size>20*1024*1024)throw Error('Selecciona una foto JPEG o PNG de hasta 20 MB; se ajustará para el envío.');const bitmap=await createImageBitmap(f);try{const escala=Math.min(1,1600/Math.max(bitmap.width,bitmap.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*escala));c.height=Math.max(1,Math.round(bitmap.height*escala));c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);const datos=c.toDataURL('image/jpeg',.84).split(',')[1];if(datos.length>4194304)throw Error('La foto sigue superando 3 MB. Selecciona una imagen menor.');return datos;}finally{bitmap.close();}}
export async function abrirEvidencias({linea,actorId,puedeGuardar,api,vigente}){
 const e=++epoca;if(dialogo?.open)dialogo.close();dialogo?.remove();const d=dialogo=nodo('dialog');d.className='evidencias-dialogo';const titulo=nodo('h2','Fotos de novedades · '+linea.sku),cerrar=nodo('button','Cerrar'),aviso=nodo('p'),galeria=nodo('div'),form=nodo('form'),input=nodo('input'),nota=nodo('textarea'),guardar=nodo('button','Guardar foto'),reintentar=nodo('button','Recuperar envío pendiente');cerrar.type=reintentar.type='button';input.type='file';input.accept='image/jpeg,image/png';input.setAttribute('capture','environment');input.required=true;input.setAttribute('aria-label','Fotografía de la novedad');nota.maxLength=2000;nota.placeholder='Describe el daño, empaque o novedad';nota.setAttribute('aria-label','Descripción de la novedad');galeria.className='evidencias-galeria';form.append(input,nota,guardar,reintentar);form.hidden=!puedeGuardar;d.append(cerrar,titulo,nodo('p',linea.posicion||'Sin posición'),form,aviso,galeria);document.body.append(d);d.showModal();cerrar.onclick=()=>d.close();const clave=JSON.stringify([actorId,linea.id]),actual=()=>epoca===e&&vigente();let pendiente=null,ocupado=false,preparando=false;
 aviso.setAttribute('role','status');
 async function subir(id){
  const r=await api('/api/centro/evidencias/'+id+'/drive',{method:'POST',body:{}});
  if(r.id!==id||r.drive!=='SUBIDO')throw Error('Drive no confirmó el archivo.');
  return 'Foto guardada y confirmada en IMS y Drive.';
 }
 async function listar(){const r=await api('/api/centro/evidencias?linea='+linea.id);if(!actual())return;galeria.replaceChildren(...r.fotos.map(f=>{const card=nodo('figure'),img=nodo('img'),a=nodo('a','Abrir foto'),sync=nodo('button','Enviar a Drive');img.src='/api/centro/evidencias/'+f.id;img.alt=f.nota||'Evidencia física';img.loading='lazy';a.href=img.src;a.target='_blank';a.rel='noopener';sync.type='button';
 if(f.puedeEnviar===false){sync.disabled=true;sync.textContent='Guardada en IMS';}
 if(Number(f.subido)){sync.disabled=true;sync.textContent='En Drive ✓';}
 sync.onclick=async()=>{
  if(!actual()||sync.disabled)return;
  sync.disabled=true;aviso.textContent='Enviando a Drive…';
  try{const mensaje=await subir(f.id);if(actual()){aviso.textContent=mensaje;sync.textContent='En Drive ✓';}}
  catch(err){if(actual()){aviso.textContent=err.message+' La copia del servidor se conserva.';sync.disabled=false;}}
 };
 card.append(img,nodo('figcaption',f.nota||'Novedad física'),a,sync);return card;}));}
 async function enviar(){if(!pendiente||ocupado||!actual())return;ocupado=true;guardar.disabled=reintentar.disabled=true;let resguardada=false;try{await local('put',clave,pendiente);resguardada=true;const r=await api('/api/centro/evidencias',{method:'POST',body:pendiente.body});if(r.guardada!==true||r.id!==pendiente.body.operacionId)throw Error('La respuesta no confirma esta foto.');await local('delete',clave);pendiente=null;
 if(actual()){input.value='';nota.value='';reintentar.hidden=true;aviso.textContent='Foto guardada y confirmada en IMS. Enviando a Drive…';}
 if(!actual())return;
 let mensaje;
 try{mensaje=await subir(r.id);}
 catch(err){mensaje='Foto guardada y confirmada en IMS. Drive pendiente. '+err.message+' Usa Enviar a Drive para reintentar.';}
 if(actual()){
  try{await listar();}catch{mensaje+=' Actualiza la galería para ver la foto.';}
  aviso.textContent=mensaje;
 }
 }catch(err){if(actual())aviso.textContent=err.message+(resguardada?' El envío está resguardado en este dispositivo; usa Recuperar envío pendiente.':' No se confirmó el resguardo local. Conserva la foto original y reintenta.');}finally{ocupado=false;guardar.disabled=reintentar.disabled=false;}}
 form.onsubmit=async ev=>{ev.preventDefault();if(ocupado||preparando||!actual())return;preparando=true;guardar.disabled=reintentar.disabled=true;try{if(pendiente)throw Error('Recupera primero el envío pendiente.');const base64=await prepararFoto(input.files[0]);if(!actual())return;pendiente={clave,body:{operacionId:crypto.randomUUID(),lineaId:linea.id,base64,nota:nota.value}};reintentar.hidden=false;await enviar();}catch(err){if(actual())aviso.textContent=err.message;}finally{preparando=false;guardar.disabled=reintentar.disabled=false;}};reintentar.onclick=()=>void enviar();
 try{pendiente=await local('get',clave);if(!actual())return;reintentar.hidden=!pendiente;if(pendiente){form.hidden=false;guardar.hidden=!puedeGuardar;input.disabled=!puedeGuardar;}if(pendiente)aviso.textContent='Hay una foto pendiente de confirmación para esta línea.';}catch(err){if(actual())aviso.textContent=err.message;}
 try{await listar();}catch(err){if(actual())aviso.textContent=err.message;}
}
export function cerrarEvidencias(){epoca++;dialogo?.close();dialogo?.remove();dialogo=null;}
