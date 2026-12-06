import {CARPETAS_INVENTARIOS} from './origen-drive.mjs';
import {obtenerConector,cifrar,descifrar} from './conectores.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir} from './dominio.mjs';
const ID=/^[A-Za-z0-9_-]{20,120}$/,FOLDER='application/vnd.google-apps.folder';
const fields='id,name,mimeType,parents,trashed,capabilities(canAddChildren)';
export async function clienteCarpetasDrive(config,{fetchImpl=fetch}={}){
 exigir(config?.plantillasInventario===true,'GOOGLE_CARPETAS_SIN_CONEXION','Administración debe autorizar Copiar plantilla operativa en la conexión Google para consultar el árbol de Drive.');
 async function json(url,opciones){const r=await fetchImpl(url,{...opciones,redirect:'error',signal:AbortSignal.timeout(20000)});exigir(r.ok,'GOOGLE_CARPETA_NO_DISPONIBLE','No se pudo consultar Drive. Revisa el permiso de la cuenta conectada sobre la carpeta.');const text=await r.text();exigir(Buffer.byteLength(text)<=2*1024*1024,'GOOGLE_RESPUESTA_GRANDE');return JSON.parse(text);}
 const t=await json('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:config.clienteId,client_secret:config.clienteSecreto,refresh_token:config.refreshToken})});exigir(typeof t.access_token==='string','CONEXION_RECHAZADA');
 const headers={Authorization:'Bearer '+t.access_token};
 return {carpeta:async id=>{exigir(ID.test(id),'SOLICITUD_INVALIDA');return json('https://www.googleapis.com/drive/v3/files/'+id+'?'+new URLSearchParams({fields,supportsAllDrives:'true'}),{method:'GET',headers});},hijas:async(id,pagina)=>json('https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({q:"'"+id+"' in parents and trashed = false and mimeType = '"+FOLDER+"'",fields:'nextPageToken,incompleteSearch,files('+fields+')',pageSize:'100',orderBy:'name',supportsAllDrives:'true',includeItemsFromAllDrives:'true',...(pagina?{pageToken:pagina}:{})}),{method:'GET',headers})};
}
export async function comprobarCarpetaDrive(api,sede,id){
 exigir(CARPETAS_INVENTARIOS[sede]&&ID.test(id),'SOLICITUD_INVALIDA','Selecciona una carpeta de la sede.');
 let actual=id;const vistos=new Set(),ruta=[];let destino;
 for(let n=0;n<12;n++){
  exigir(!vistos.has(actual),'GOOGLE_CARPETA_NO_AUTORIZADA','No se confirmó la ruta de la carpeta.');vistos.add(actual);
  const f=await api.carpeta(actual);exigir(f.id===actual&&f.mimeType===FOLDER&&!f.trashed,'GOOGLE_CARPETA_NO_AUTORIZADA','La carpeta ya no está disponible.');if(!destino)destino=f;
  ruta.unshift(String(f.name||'Carpeta').slice(0,255));
  if(actual===CARPETAS_INVENTARIOS[sede])return {id,sede,ruta,puedeCrear:destino.capabilities?.canAddChildren===true};
  exigir(f.parents?.length===1,'GOOGLE_CARPETA_NO_AUTORIZADA','La carpeta no pertenece a la raíz autorizada de esta sede.');actual=f.parents[0];
 }
 exigir(false,'GOOGLE_CARPETA_NO_AUTORIZADA','La ruta de la carpeta es demasiado profunda.');
}
export function validarSeleccionDrive(token,clave,{actorId,sede,ahora=Date.now()}){
 exigir(typeof token==='string'&&token.length<16000,'SOLICITUD_INVALIDA','Selecciona de nuevo el destino en Drive.');let d;try{d=descifrar(token,clave);}catch{exigir(false,'GOOGLE_CARPETA_NO_AUTORIZADA','Selecciona de nuevo el destino en Drive.');}
 exigir(d.formato==='ims-destino-drive-v1'&&d.actorId===actorId&&d.sede===sede&&d.expira>ahora&&ID.test(d.id)&&d.puedeCrear===true,'GOOGLE_CARPETA_NO_AUTORIZADA','El destino cambió o expiró. Actualiza las carpetas y selecciona de nuevo.');
 return {id:d.id,sede:d.sede,ruta:d.ruta,cuenta:d.cuenta};
}
export async function consultarCarpetasDrive(pool,p,clave,{sede,padre,pagina},{cliente=clienteCarpetasDrive}={}){
 const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(pf.permisos.crear&&pf.sedes.includes(sede),'SIN_PERMISO','No tienes permiso para crear inventarios en esa sede.');
 exigir(!pagina||typeof pagina==='string'&&pagina.length<=2048,'SOLICITUD_INVALIDA');
 const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave),api=await cliente(cfg),actual=await comprobarCarpetaDrive(api,sede,padre||CARPETAS_INVENTARIOS[sede]),r=await api.hijas(actual.id,pagina);
 exigir(!r.incompleteSearch&&Array.isArray(r.files)&&r.files.length<=100,'GOOGLE_LECTURA_INCOMPLETA','No se confirmó la lista de carpetas. Actualiza y vuelve a intentar.');
 const sellar=f=>({...f,seleccion:f.puedeCrear?cifrar({...f,formato:'ims-destino-drive-v1',actorId:p.actorId,cuenta:cfg.cuenta,expira:Date.now()+60*60*1000},clave):null});
 const carpetas=r.files.map(f=>{exigir(ID.test(f.id)&&f.mimeType===FOLDER&&!f.trashed&&f.parents?.includes(actual.id),'GOOGLE_CARPETA_NO_AUTORIZADA');return sellar({id:f.id,sede,ruta:[...actual.ruta,String(f.name||'Carpeta').slice(0,255)],nombre:String(f.name||'Carpeta').slice(0,255),puedeCrear:f.capabilities?.canAddChildren===true});});
 return {actual:sellar(actual),carpetas,siguiente:r.nextPageToken||null,consultadoEn:new Date().toISOString()};
}
