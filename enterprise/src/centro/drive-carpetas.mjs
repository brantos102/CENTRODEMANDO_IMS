import {compartirEditoresGoogle} from './equipo-google.mjs';
import {CARPETAS_INVENTARIOS} from './origen-drive.mjs';
import {obtenerConector,cifrar,descifrar} from './conectores.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir,hash,uuid} from './dominio.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
import {replicarRutaDrive} from './carpetas.mjs';
const ID=/^[A-Za-z0-9_-]{20,120}$/,FOLDER='application/vnd.google-apps.folder';
const fields='id,name,mimeType,parents,trashed,capabilities(canAddChildren),appProperties';
export async function clienteCarpetasDrive(config,{fetchImpl=fetch}={}){
 exigir(config?.plantillasInventario===true,'GOOGLE_CARPETAS_SIN_CONEXION','Administración debe autorizar Copiar plantilla operativa en la conexión Google para consultar el árbol de Drive.');
 async function json(url,opciones){const r=await fetchImpl(url,{...opciones,redirect:'error',signal:AbortSignal.timeout(20000)});if(!r.ok){try{exigir(false,'GOOGLE_CARPETA_NO_DISPONIBLE','No se confirmó la operación en Drive. Revisa los permisos y recupera el guardado si estaba creando una carpeta.');}catch(e){e.httpGoogle=r.status;throw e;}}const text=await r.text();exigir(Buffer.byteLength(text)<=2*1024*1024,'GOOGLE_RESPUESTA_GRANDE');return JSON.parse(text);}
 const t=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clienteId,client_secret:config.clienteSecreto,refresh_token:config.refreshToken})});exigir(typeof t.access_token==='string','CONEXION_RECHAZADA');
 const headers={Authorization:'Bearer '+t.access_token};
 return {compartir:(id,usuarios)=>compartirEditoresGoogle(id,usuarios,json,{...headers,'Content-Type':'application/json'}),reservar:async()=>{const r=await json('https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive&type=files',{method:'GET',headers});exigir(ID.test(r.ids?.[0]),'GOOGLE_CARPETA_NO_DISPONIBLE');return r.ids[0];},crear:async datos=>json('https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({fields,supportsAllDrives:'true'}),{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(datos)}),carpeta:async id=>{exigir(ID.test(id),'SOLICITUD_INVALIDA');return json('https://www.googleapis.com/drive/v3/files/'+id+'?'+new URLSearchParams({fields,supportsAllDrives:'true'}),{method:'GET',headers});},hijas:async(id,pagina)=>json('https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({q:"'"+id+"' in parents and trashed = false and mimeType = '"+FOLDER+"'",fields:'nextPageToken,incompleteSearch,files('+fields+')',pageSize:'100',orderBy:'name',supportsAllDrives:'true',includeItemsFromAllDrives:'true',...(pagina?{pageToken:pagina}:{})}),{method:'GET',headers})};
}
export async function comprobarCarpetaDrive(api,sede,id){
 exigir(CARPETAS_INVENTARIOS[sede]&&ID.test(id),'SOLICITUD_INVALIDA','Selecciona una carpeta de la sede.');
 let actual=id;const vistos=new Set(),ruta=[],nodos=[];let destino;
 for(let n=0;n<12;n++){
  exigir(!vistos.has(actual),'GOOGLE_CARPETA_NO_AUTORIZADA','No se confirmó la ruta de la carpeta.');vistos.add(actual);
  const f=await api.carpeta(actual);exigir(f.id===actual&&f.mimeType===FOLDER&&!f.trashed,'GOOGLE_CARPETA_NO_AUTORIZADA','La carpeta ya no está disponible.');if(!destino)destino=f;
  ruta.unshift(String(f.name||'Carpeta').slice(0,255));nodos.unshift({id:f.id,nombre:ruta[0]});
  if(actual===CARPETAS_INVENTARIOS[sede])return {id,sede,ruta,nodos,puedeCrear:destino.capabilities?.canAddChildren===true};
  exigir(f.parents?.length===1,'GOOGLE_CARPETA_NO_AUTORIZADA','La carpeta no pertenece a la raíz autorizada de esta sede.');actual=f.parents[0];
 }
 exigir(false,'GOOGLE_CARPETA_NO_AUTORIZADA','La ruta de la carpeta es demasiado profunda.');
}
export function validarSeleccionDrive(token,clave,{actorId,sede,ahora=Date.now()}){
 exigir(typeof token==='string'&&token.length<16000,'SOLICITUD_INVALIDA','Selecciona de nuevo el destino en Drive.');let d;try{d=descifrar(token,clave);}catch{exigir(false,'GOOGLE_CARPETA_NO_AUTORIZADA','Selecciona de nuevo el destino en Drive.');}
 exigir(d.formato==='ims-destino-drive-v1'&&d.actorId===actorId&&d.sede===sede&&d.expira>ahora&&ID.test(d.id)&&d.puedeCrear===true,'GOOGLE_CARPETA_NO_AUTORIZADA','El destino cambió o expiró. Actualiza las carpetas y selecciona de nuevo.');
 return {id:d.id,sede:d.sede,ruta:d.ruta,nodos:d.nodos,cuenta:d.cuenta};
}
export async function consultarCarpetasDrive(pool,p,clave,{sede,padre,pagina},{cliente=clienteCarpetasDrive}={}){
 const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(pf.permisos.carpetas&&pf.sedes.includes(sede),'SIN_PERMISO','No tienes permiso para gestionar carpetas en esa sede.');
 exigir(!pagina||typeof pagina==='string'&&pagina.length<=2048,'SOLICITUD_INVALIDA');
 const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave),api=await cliente(cfg),actual=await comprobarCarpetaDrive(api,sede,padre||CARPETAS_INVENTARIOS[sede]),r=await api.hijas(actual.id,pagina);
 exigir(!r.incompleteSearch&&Array.isArray(r.files)&&r.files.length<=100,'GOOGLE_LECTURA_INCOMPLETA','No se confirmó la lista de carpetas. Actualiza y vuelve a intentar.');
 const sellar=f=>({...f,seleccion:f.puedeCrear?cifrar({...f,formato:'ims-destino-drive-v1',actorId:p.actorId,cuenta:cfg.cuenta,expira:Date.now()+60*60*1000},clave):null});
 const carpetas=r.files.map(f=>{exigir(ID.test(f.id)&&f.mimeType===FOLDER&&!f.trashed&&f.parents?.includes(actual.id),'GOOGLE_CARPETA_NO_AUTORIZADA');return sellar({id:f.id,sede,ruta:[...actual.ruta,String(f.name||'Carpeta').slice(0,255)],nombre:String(f.name||'Carpeta').slice(0,255),nodos:[...actual.nodos,{id:f.id,nombre:String(f.name||'Carpeta').slice(0,255)}],puedeCrear:f.capabilities?.canAddChildren===true});});
 await transaccionOperativa(pool,p,async c=>{const vigente=await perfilCentro(c,p);exigir(vigente.permisos.carpetas&&vigente.sedes.includes(sede),'SIN_PERMISO');await replicarRutaDrive(c,actual);for(const f of carpetas)await replicarRutaDrive(c,f);});
 return {actual:sellar(actual),carpetas,siguiente:r.nextPageToken||null,consultadoEn:new Date().toISOString()};
}

// La reserva se confirma en MySQL ANTES de escribir en Drive. Un reintento usa el mismo ID.
export async function crearCarpetaDrive(pool,p,clave,s,{cliente=clienteCarpetasDrive}={}){
 uuid(s.operacionId);const nombre=String(s.nombre||'').trim();
 exigir(nombre.length>0&&nombre.length<=120&&!/[\\/\x00-\x1f]/.test(nombre)&&!['.','..'].includes(nombre),'SOLICITUD_INVALIDA','Escribe un nombre de carpeta de 1 a 120 caracteres, sin barras.');
 const digest=hash({sede:s.sede,nombre,seleccionPadre:s.seleccionPadre});
 async function autorizar(c){const pf=await perfilCentro(c,p);exigir(pf.permisos.carpetas&&pf.sedes.includes(s.sede),'SIN_PERMISO','No tienes permiso para crear carpetas en esa sede.');}
 const prev=await transaccionOperativa(pool,p,async c=>{await autorizar(c);const [[r]]=await c.execute('SELECT tipo,hash,resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=?',[p.actorId,s.operacionId]);if(r)exigir(r.tipo==='drive-carpeta'&&r.hash===digest,'OPERACION_REUTILIZADA');return r?JSON.parse(r.resultado):null;});
 const destino=prev?.padre??validarSeleccionDrive(s.seleccionPadre,clave,{actorId:p.actorId,sede:s.sede});
 const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave);exigir(cfg.cuenta===destino.cuenta,'GOOGLE_CARPETA_NO_AUTORIZADA','La cuenta Google cambió. Revisa el guardado antes de crear otra carpeta.');
 const api=await cliente(cfg),padre=await comprobarCarpetaDrive(api,s.sede,destino.id);exigir(padre.puedeCrear,'GOOGLE_CARPETA_NO_AUTORIZADA','La cuenta no puede crear en esta carpeta.');
 exigir(padre.nodos.length<12,'SOLICITUD_INVALIDA','La ruta alcanzó la profundidad máxima. Selecciona una carpeta superior.');
 let reserva=prev;
 if(!reserva){const id=await api.reservar();exigir(ID.test(id),'GOOGLE_CARPETA_NO_DISPONIBLE');reserva=await transaccionOperativa(pool,p,async c=>{
  await autorizar(c);await c.execute("INSERT IGNORE INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,'drive-carpeta',?,?,'null','null')",[p.actorId,s.operacionId,digest,JSON.stringify({id,padre:destino,estado:'RESERVADO'})]);
  const [[r]]=await c.execute('SELECT tipo,hash,resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=? FOR SHARE',[p.actorId,s.operacionId]);exigir(r.tipo==='drive-carpeta'&&r.hash===digest,'OPERACION_REUTILIZADA');return JSON.parse(r.resultado);
 });}
 let f;try{f=await api.carpeta(reserva.id);}catch(e){if(e.httpGoogle!==404)throw e;}
 if(!f){try{f=await api.crear({id:reserva.id,name:nombre,mimeType:FOLDER,parents:[padre.id],appProperties:{imsOperacion:s.operacionId,imsActor:p.actorId}});}catch(e){try{f=await api.carpeta(reserva.id);}catch{throw e;}}}
 exigir(f.id===reserva.id&&f.name===nombre&&f.mimeType===FOLDER&&!f.trashed&&f.parents?.length===1&&f.parents[0]===padre.id&&f.appProperties?.imsOperacion===s.operacionId&&f.appProperties?.imsActor===p.actorId,'GOOGLE_CARPETA_NO_AUTORIZADA','La carpeta reservada cambió. Revisa el guardado antes de continuar.');
 const nueva={id:f.id,sede:s.sede,nombre,ruta:[...padre.ruta,nombre],nodos:[...padre.nodos,{id:f.id,nombre}],puedeCrear:f.capabilities?.canAddChildren===true};
 const espejo=await transaccionOperativa(pool,p,async c=>{await autorizar(c);const espejo=await replicarRutaDrive(c,nueva);await c.execute("INSERT IGNORE INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,'drive-carpeta-confirmada',?,?,'null',?)",[p.actorId,uuidEstable('cm-drive-confirmacion',[s.operacionId]),digest,JSON.stringify({...reserva,estado:'CONFIRMADO',...espejo}),JSON.stringify(nueva)]);return espejo;});
 let permisosGoogle;
 try{
  const [usuarios]=await pool.execute(`SELECT DISTINCT u.correo FROM ims_auth_usuario u JOIN ims_op_actor a ON a.id=u.actor_id AND a.activo=1 JOIN ims_cm_perfil cp ON cp.actor_id=u.actor_id JOIN ims_cm_acceso ac ON ac.actor_id=u.actor_id AND ac.sede=? WHERE cp.rol IN ('ADMIN','COORDINADOR','LIDER','OPERARIO')`,[s.sede]);
  exigir(typeof api.compartir==='function','GOOGLE_PERMISOS_PENDIENTES');permisosGoogle=await api.compartir(f.id,usuarios);
 }catch(e){permisosGoogle={pendiente:true,codigo:e.codigo||'GOOGLE_PERMISOS_PENDIENTES',mensaje:'Carpeta creada en Drive e IMS; faltan permisos de editor por confirmar. No crees otra carpeta.'};}
 return {permisosGoogle,carpeta:{...nueva,seleccion:nueva.puedeCrear?cifrar({...nueva,formato:'ims-destino-drive-v1',actorId:p.actorId,cuenta:cfg.cuenta,expira:Date.now()+3600000},clave):null},...espejo,estado:'CONFIRMADO',drive:true,servidor:true};
}
