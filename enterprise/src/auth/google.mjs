import {createHash,createPublicKey,verify} from 'node:crypto';
import {ErrorAuth,correoCanonico,sha256,tokenOpaco} from './credenciales.mjs';
import {descifrar} from '../centro/conectores.mjs';
export const RETORNO_GOOGLE='/api/sesion/google/callback';
const rechazar=()=>new ErrorAuth('GOOGLE_ACCESO_RECHAZADO','No se pudo iniciar sesión con Google. Usa una cuenta registrada y activa en IMS o consulta con administración.',403);
const exigir=v=>{if(!v)throw rechazar();};
async function jsonGoogle(fetchImpl,url,options={}){
 const r=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
 exigir(r.ok);return r.json();
}
export function verificarIdentidadGoogle(token,{keys,clienteId,nonce,ahora=Date.now()}){
 exigir(typeof token==='string'&&token.length<16384);const parts=token.split('.');exigir(parts.length===3);
 let h,c;try{h=JSON.parse(Buffer.from(parts[0],'base64url'));c=JSON.parse(Buffer.from(parts[1],'base64url'));}catch{throw rechazar();}
 exigir(h.alg==='RS256'&&typeof h.kid==='string');const key=keys.find(k=>k.kid===h.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256'));exigir(key);
 exigir(verify('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),createPublicKey({key,format:'jwk'}),Buffer.from(parts[2],'base64url')));
 exigir(['accounts.google.com','https://accounts.google.com'].includes(c.iss)&&c.aud===clienteId&&(!c.azp||c.azp===clienteId));
 exigir(Number.isFinite(c.exp)&&c.exp>ahora/1000&&Number.isFinite(c.iat)&&c.iat<=ahora/1000+60&&c.iat>=ahora/1000-600);
 exigir(c.nonce===nonce&&c.email_verified===true&&typeof c.sub==='string'&&/^[A-Za-z0-9_-]{1,255}$/.test(c.sub));
 const correo=correoCanonico(c.email);
 // Google es autoridad del correo para Gmail y Workspace. Otras direcciones
 // necesitan vinculación explícita futura; no se unen solo por email_verified.
 exigir(correo.endsWith('@gmail.com')||correo.endsWith('@googlemail.com')||(typeof c.hd==='string'&&c.hd.toLowerCase()===correo.split('@')[1]));
 return {subject:c.sub,correo};
}
export async function sesionIdentidadGoogle(pool,identidad){
 const c=await pool.getConnection();let abierta=false;
 try{
  await c.beginTransaction();abierta=true;
  const [[u]]=await c.execute('SELECT u.actor_id,u.correo,u.nombre,u.version,a.activo FROM ims_auth_usuario u JOIN ims_op_actor a ON a.id=u.actor_id JOIN ims_cm_perfil p ON p.actor_id=u.actor_id WHERE u.correo=? FOR UPDATE',[identidad.correo]);
  exigir(u?.activo);
  const [links]=await c.execute('SELECT actor_id,subject,correo FROM ims_auth_google WHERE actor_id=? OR subject=?',[u.actor_id,identidad.subject]);
  exigir(!links.length||(links.length===1&&links[0].actor_id===u.actor_id&&links[0].subject===identidad.subject&&links[0].correo===identidad.correo));
  if(!links.length)await c.execute('INSERT INTO ims_auth_google(actor_id,subject,correo) VALUES (?,?,?)',[u.actor_id,identidad.subject,identidad.correo]);
  const token=tokenOpaco(),csrf=tokenOpaco(),sesionHash=sha256(token);
  await c.execute('INSERT INTO ims_auth_sesion(sesion_hash,actor_id,usuario_version,csrf_token,expira_en,creado_en) VALUES (?,?,?,?,DATE_ADD(UTC_TIMESTAMP(6),INTERVAL 8 HOUR),UTC_TIMESTAMP(6))',[sesionHash,u.actor_id,u.version,csrf]);
  await c.execute('INSERT INTO ims_auth_google_sesion(sesion_hash) VALUES (?)',[sesionHash]);
  await c.commit();abierta=false;return {token,csrf,usuario:{actorId:u.actor_id,correo:u.correo,nombre:u.nombre}};
 }finally{if(abierta)await c.rollback();c.release();}
}
export function crearIngresoGoogle({pool,clave,origin,fetchImpl=fetch,ahora=()=>Date.now()}){
 const pendientes=new Map();let llaves=null,llavesHasta=0;
 const config=async()=>{const [[r]]=await pool.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='GOOGLE_APP'");if(!r)return null;const app=descifrar(r.cifrado,clave);return app.ingresoUsuarios===true?app:null;};
 const limpiar=()=>{for(const [id,p]of pendientes)if(p.hasta<=ahora())pendientes.delete(id);};
 return {
  async disponible(){return !!await config();},
  async iniciar(destino='/centro'){
   limpiar();const app=await config();exigir(app);exigir(pendientes.size<500);
   // Solo destinos internos conocidos; conserva inventario/SKU/posición.
   let url;try{url=new URL(destino,origin);}catch{throw rechazar();}
   exigir(url.origin===origin&&['/centro','/ims','/inventarios','/operacion','/crear','/erp','/catalogos','/wms','/'].includes(url.pathname)&&url.href.length<=2048);
   const estado=tokenOpaco(),navegador=tokenOpaco(),verificador=tokenOpaco(),nonce=tokenOpaco(),redirectUri=origin+RETORNO_GOOGLE;
   pendientes.set(estado,{navegador:sha256(navegador),verificador,nonce,app,destino:url.pathname+url.search+url.hash,hasta:ahora()+600000});
   return {navegador,url:'https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:app.clienteId,redirect_uri:redirectUri,response_type:'code',scope:'openid email',state:estado,nonce,code_challenge:createHash('sha256').update(verificador).digest('base64url'),code_challenge_method:'S256',prompt:'select_account'})};
  },
  async completar({estado,codigo,navegador,error}){
   limpiar();const p=pendientes.get(estado);exigir(p&&typeof navegador==='string'&&p.navegador===sha256(navegador));pendientes.delete(estado);
   exigir(!error&&typeof codigo==='string'&&codigo.length>0&&codigo.length<=2048&&!/[\r\n\0]/.test(codigo));
   let app=await config();exigir(app&&app.clienteId===p.app.clienteId&&app.clienteSecreto===p.app.clienteSecreto);
   const tokens=await jsonGoogle(fetchImpl,'https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',client_id:app.clienteId,client_secret:app.clienteSecreto,code:codigo,code_verifier:p.verificador,redirect_uri:origin+RETORNO_GOOGLE})});
   if(!llaves||llavesHasta<=ahora()){const jwks=await jsonGoogle(fetchImpl,'https://www.googleapis.com/oauth2/v3/certs');exigir(Array.isArray(jwks.keys));llaves=jwks.keys;llavesHasta=ahora()+300000;}
   const identidad=verificarIdentidadGoogle(tokens.id_token,{keys:llaves,clienteId:app.clienteId,nonce:p.nonce,ahora:ahora()});
   app=await config();exigir(app&&app.clienteId===p.app.clienteId&&app.clienteSecreto===p.app.clienteSecreto);
   return {...await sesionIdentidadGoogle(pool,identidad),destino:p.destino};
  }
 };
}
