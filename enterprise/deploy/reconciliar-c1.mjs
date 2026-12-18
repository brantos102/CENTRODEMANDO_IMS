// Ejecutar con el directorio de trabajo de la versión activa. Sin DDL ni cambios directos de SQL.
import {randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {parseEnv} from 'node:util';
import {pathToFileURL} from 'node:url';
function exigir(ok,codigo){
 if(!ok)throw Object.assign(new Error(codigo),{codigo,name:'ErrorConteo'});
}
export function plan(filas,evento){
 const a=evento.asignaciones;
 exigir(filas.length===124&&new Set(filas.map(l=>l.cliente_id)).size===1&&
  new Set(filas.map(l=>l.serie)).size===124&&filas.every(l=>l.serie?.trim()&&Number(l.depot)===1),'GRUPO_DISTINTO');
 exigir(a.length===66&&new Set(a.map(x=>x.lineaId)).size===66&&
  a.filter(x=>Number(x.cantidad)===1).length===8&&a.filter(x=>x.cantidad!=null&&Number(x.cantidad)===0).length===58,'LOTE_DISTINTO');
 const porId=new Map(filas.map(l=>[l.id,l]));
 const corregir=[];
 for(const x of a){
  const l=porId.get(x.lineaId);
  exigir(l&&String(l.version)===String(x.version)&&l.conteo_1!=null&&Number(l.conteo_1)===Number(x.cantidad)&&
   l.conteo_2===null&&l.conteo_final===null&&!Number(l.ajuste)&&!l.motivo&&!l.justificacion&&
   Number(l.escaneada)===0&&l.observacion.includes('SERIES NO VALIDADAS'),'LOTE_MODIFICADO');
  if(Number(x.cantidad)===0)corregir.push(l);
 }
 exigir(filas.filter(l=>Number(l.conteo_1)===1).length===66&&filas.filter(l=>l.conteo_2!=null).length===12&&
 filas.filter(l=>l.conteo_final!=null).length===4,'CAPTURAS_DISTINTAS');
 return corregir;
}
export async function reparar(c,p,datos,api){
 const {op,codigo,sku,pos,archivo}=datos;
 const [invs]=await c.execute("SELECT id FROM ims_op_inventario WHERE sede='GYE' AND codigo_operativo=? AND estado='EN_PROCESO' FOR UPDATE",[codigo]);
 exigir(invs.length===1,'INVENTARIO_NO_DISPONIBLE');
 const id=invs[0].id;
 const [[n]]=await c.execute('SELECT version FROM ims_nat_inventario WHERE inventario_id=? AND borrador=0 FOR UPDATE',[id]);
 const [[sede]]=await c.execute("SELECT sede FROM ims_cm_acceso WHERE actor_id=? AND sede='GYE' FOR SHARE",[p.actorId]);
 const [[google]]=await c.execute('SELECT archivo FROM ims_cm_origen_google WHERE inventario_id=?',[id]);
 exigir(n&&sede&&google?.archivo===archivo,'ORIGEN_O_SEDE_DISTINTOS');
 const [ev]=await c.execute("SELECT resultado,despues FROM ims_nat_evento WHERE inventario_id=? AND operacion_id=? AND tipo='conteo_grupo'",[id,op]);
 exigir(ev.length===1,'EVENTO_NO_UNICO');
 const r=JSON.parse(ev[0].resultado);
 exigir(r.sinSeries===true&&r.etapa===1&&r.sku===sku&&r.posicion===pos&&Number(r.cantidad)===66&&Number(r.filasOrigen)===124,'EVENTO_DISTINTO');
 const leer=async()=> (await c.execute(`SELECT l.*,d.serie,x.depot,x.ajuste,x.motivo,x.justificacion,
 EXISTS(SELECT 1 FROM ims_nat_serie s WHERE s.inventario_id=l.inventario_id AND s.cliente_id=l.cliente_id AND (s.linea_id=l.id OR BINARY s.serie=BINARY d.serie)) escaneada
 FROM ims_op_linea l JOIN ims_op_detalle_linea d ON d.linea_id=l.id JOIN ims_nat_linea x ON x.linea_id=l.id
 WHERE l.inventario_id=? AND l.sku=? AND d.posicion=? ORDER BY l.id FOR UPDATE OF l,x`,[id,sku,pos]))[0];
 const filas=await leer(),objetivos=plan(filas,JSON.parse(ev[0].despues));
 exigir(filas.every(l=>l.cliente_id===r.clienteId),'CLIENTE_DISTINTO');
 api.respaldo({id,op,filas,evento:ev[0]});
 let version=String(n.version);
 const motivo='Rectificación C1 de '+op+': 58 previas + 66 adicionales = 124. SERIES NO VALIDADAS.';
 for(const l of objetivos){
  const base={inventarioId:id,lineaId:l.id};
  const anulado=await api.ejecutarOperacion({conexion:c,principal:p,tipo:'reiniciar',solicitud:{...base,operacionId:randomUUID(),motivo,desdeEtapa:1,versionLinea:String(l.version),versionEsperada:version}});
  version=anulado.version;
  await api.guardarConteo({conexion:c,principal:p,soloNativos:true,solicitud:{...base,operacionId:randomUUID(),versionEsperada:anulado.versionLinea,etapa:1,cantidad:'1',observacion:l.observacion+' | '+motivo}});
 }
 const final=await leer();
 exigir(final.length===124&&final.every((l,i)=>l.id===filas[i].id&&Number(l.conteo_1)===1&&l.conteo_2===filas[i].conteo_2&&l.conteo_final===filas[i].conteo_final&&l.escaneada===filas[i].escaneada&&BigInt(l.version)===BigInt(filas[i].version)+(Number(filas[i].conteo_1)===0?2n:0n)),'CONTROL_FINAL_FALLIDO');
 return {corregidas:objetivos.length,c1:124,c2:12,final:4,series_creadas:0};
}
async function main(){
 const datos=JSON.parse(readFileSync(0,'utf8'));
 const cargar=rel=>import(pathToFileURL(resolve('src',rel)));
 const auth=await cargar('auth/sesiones.mjs'),op=await cargar('mysql/operacion-nativa.mjs'),cont=await cargar('mysql/conteos.mjs');
 const cfg=parseEnv(readFileSync(datos.env,'utf8'));
 exigir(cfg.MYSQL_USER==='ims_cm_operacion'&&cfg.MYSQL_DATABASE==='centromando_ims_ensayo','BASE_DISTINTA');
 const pool=await cont.crearPoolConteos(cfg);
 let p;
 try{
  const login=await auth.iniciarSesion(pool,{correo:datos.correo,contrasena:datos.contrasena});
  p=await auth.autenticar(pool,login.token,{centroHabilitado:true});
  p.centroHabilitado=true;
  const salida=await op.transaccionOperativa(pool,p,c=>reparar(c,p,datos,{...op,...cont,respaldo:obj=>{
   const ruta=resolve(datos.dir,'respaldo-c1-'+randomUUID()+'.json');
   writeFileSync(ruta,JSON.stringify(obj),{mode:0o600,flag:'wx'});
   console.log('Respaldo privado',ruta);
  }}));
  console.log('MYSQL CONFIRMADO',salida);
 }finally{
  try{if(p)await auth.cerrarSesion(pool,p);}finally{await pool.end();}
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)
 main().catch(e=>{console.error('Revisar auditoría antes de reintentar',e.codigo||e.code||e.name,e.cause?.codigo||e.cause?.code||'');process.exitCode=1;});
