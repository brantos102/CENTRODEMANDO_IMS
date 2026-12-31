import {autorizarAlcance,leerAlcance,cambiarAlcance,resumenVisible} from './alcance-inventario.mjs';
import {avanceDetalle} from '../dominio/avance-detalle.mjs';
import {validarNombreSede} from './nombre-inventario.mjs';
import {completarABC} from '../mysql/abc.mjs';
import {permisoSeries} from './series-acumuladas.mjs';
import {encolarAsignaciones} from '../centro/asignaciones.mjs';
import {insertarFilas} from './lineas-legado.mjs';
import {evidenciaEntrega} from '../centro/dominio.mjs';
import {MOTIVOS,JUSTIFICACIONES,categoriaAjuste} from '../../public/catalogo-ajustes.mjs';
import {encolarCambioCalendario} from '../centro/agenda-automatica.mjs';
import {politicaConteo} from './politica-conteo.mjs';
import {serieYaCapturada,entregarCronograma} from '../centro/legado.mjs';
import {randomUUID,createHash} from 'node:crypto';
import {ErrorConteo} from '../dominio/conteo.mjs';
import {identificadorIMS,crearHashPassword,verificarPassword} from '../auth/credenciales.mjs';
import {exigirOperacion as exigir,uuid,texto,fecha,version,campos,filaStock,ajusteExacto} from '../dominio/operacion.mjs';
import {acumuladorWms,resultadoWms,decimal,textoDecimal} from '../dominio/analisis-wms.mjs';
import {prepararCaptura,consultarSerieInterna,exigirClienteCaptura} from './series.mjs';
const SUPER=['SUPERVISOR'];
const ROLES=['SUPERVISOR','OPERADOR','AUDITOR','LECTOR'];
function canon(v){return Array.isArray(v)?v.map(canon):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;}
function hash(v){return createHash('sha256').update(JSON.stringify(canon(v))).digest('hex');}
export async function autenticarTransaccion(c,p){
 exigir(p?.actorId,'NO_AUTENTICADO','Se requiere sesión.');uuid(p.actorId);
 const [[db]]=await c.query('SELECT DATABASE() AS nombre,CURRENT_USER() AS usuario');
 exigir(/^centromando_ims(?:_[a-z0-9_]+)?$/.test(db.nombre||'')&&!/^root@/i.test(db.usuario||''),'BASE_NO_PERMITIDA','Base no permitida.');
 const [[a]]=await c.execute('SELECT activo FROM ims_op_actor WHERE id=? FOR SHARE',[p.actorId]);
 exigir(a?.activo,'SIN_PERMISO','Acceso no autorizado.');
 if(p.sesionHash!==undefined){
  exigir(/^[a-f0-9]{64}$/.test(p.sesionHash),'NO_AUTENTICADO','Sesión inválida.');
  const [[s]]=await c.execute(`SELECT s.actor_id FROM ims_auth_sesion s JOIN ims_auth_usuario u
   ON u.actor_id=s.actor_id AND u.version=s.usuario_version WHERE s.sesion_hash=? AND s.actor_id=?
   AND s.revocada=0 AND s.expira_en>UTC_TIMESTAMP(6) FOR SHARE`,[p.sesionHash,p.actorId]);
  exigir(s,'NO_AUTENTICADO','La sesión ya no está vigente.');
 }
}
export async function exigirCapturaNativa(c,p,inventarioId,clienteId){
 const [[r]]=await c.execute(`SELECT n.borrador,p.rol FROM ims_nat_inventario n JOIN ims_nat_perfil p
  ON p.inventario_id=n.inventario_id WHERE n.inventario_id=? AND p.actor_id=? AND p.cliente_id=? FOR SHARE`,
 [inventarioId,p.actorId,clienteId]);
 exigir(r&&!r.borrador&&['OPERADOR','SUPERVISOR'].includes(r.rol),'SIN_PERMISO','Este inventario no está habilitado para captura nativa.');
}
async function ambito(c,p,sede,admin=false){
 exigir(['UIO','GYE'].includes(sede));
 const [[r]]=await c.execute('SELECT rol FROM ims_nat_ambito WHERE actor_id=? AND sede=? FOR SHARE',[p.actorId,sede]);
 exigir(r&&(!admin||r.rol==='ADMIN'),'SIN_PERMISO','No tienes ese permiso para la sede.');return r;
}
export {ambito as exigirAmbitoOperacion};
async function acceso(c,p,id,roles,completo=false,bloquear=false){
 uuid(id);
 const [[n]]=await c.execute(`SELECT i.*,n.version,n.borrador,n.fecha_inicio,n.fecha_entrega,n.mostrar_depot,
  n.fecha_programada,n.responsable FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id
  WHERE i.id=? ${bloquear?'FOR UPDATE':''}`,[id]);
 exigir(n,'SIN_PERMISO','Inventario nativo no autorizado.');
 const [perfiles]=await c.execute(`SELECT p.cliente_id,p.rol,cli.nombre,a.puede_contar FROM ims_nat_perfil p
  JOIN ims_op_permiso a ON a.actor_id=p.actor_id AND a.inventario_id=p.inventario_id AND a.cliente_id=p.cliente_id
  JOIN ims_op_cliente cli ON cli.id=p.cliente_id WHERE p.inventario_id=? AND p.actor_id=? FOR SHARE`,[id,p.actorId]);
 exigir(perfiles.length&&(!roles||perfiles.every(r=>roles.includes(r.rol))),'SIN_PERMISO','Acceso no autorizado.');
 if(completo){
  const [[t]]=await c.execute('SELECT COUNT(*) AS n FROM ims_op_inventario_cliente WHERE inventario_id=?',[id]);
  exigir(Number(t.n)===perfiles.length,'SIN_PERMISO','Esta acción requiere autorización sobre todos los clientes del inventario.');
 }
 return {...n,version:String(n.version),perfiles};
}
async function nuevaVersion(c,n){await c.execute('UPDATE ims_nat_inventario SET version=version+1 WHERE inventario_id=?',[n.id]);return String(BigInt(n.version)+1n);}
function mismaVersion(n,s){exigir(n.version===version(s.versionEsperada),'VERSION_DESACTUALIZADA','El inventario cambió. Actualiza antes de continuar.');}
async function transaccion(pool,p,fn){
 for(let intento=0;intento<3;intento++){
  const c=await pool.getConnection();let abierta=false,commit=false,destruir=false;
  try{
   await c.query("SET time_zone = '+00:00'");await c.beginTransaction();abierta=true;
   await autenticarTransaccion(c,p);const result=await fn(c);
   commit=true;await c.commit();commit=false;abierta=false;return result;
  }catch(e){
   if(abierta)try{await c.rollback();}catch{destruir=true;}
   if(commit){destruir=true;throw new ErrorConteo('CONFIRMACION_PENDIENTE','Reintenta la misma operación para recuperar la confirmación.');}
   if(e instanceof ErrorConteo||e.name==='ErrorAuth')throw e;
   if(['ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT'].includes(e.code)&&intento<2)continue;
   throw new ErrorConteo('GUARDADO_RECHAZADO','No se confirmó la operación. Conserva su identificador y reintenta.',{cause:e});
  }finally{if(destruir)c.destroy();else c.release();}
 }
}
export {transaccion as transaccionOperativa};
export async function consultarAlcance(pool,p,id){
 return transaccion(pool,p,async c=>{
  const n=await acceso(c,p,id,SUPER,true);
  await autorizarAlcance(c,p,n);
  const {pendientes,resumen}=await leerAlcance(c,id);
  return {codigo:n.codigo_operativo,estado:n.estado,version:n.version,pendientes,resumen};
 });
}
const CAMPOS={
 alcance:['inventarioId','versionEsperada','accion','motivo','lineas'],
 retirar:['inventarioId','versionEsperada','codigo','motivo'],
 nota:['inventarioId','clienteId','lineaId','versionLinea','observacion','nuevaPosicion'],
 reiniciar:['inventarioId','versionEsperada','lineaId','versionLinea','motivo','desdeEtapa'],
 crear:['sede','codigo','clientes','fechaInicio','fechaProgramada','responsable'],
 ampliar:['inventarioId','versionEsperada','motivo','consultaId','indices','filas','unidades'],
 lineas:['inventarioId','versionEsperada','filas'],activar:['inventarioId','versionEsperada','filasEsperadas','depotEsperado'],
 asignar:['inventarioId','versionEsperada','actorId','clienteId','rol'],
 estado:['inventarioId','versionEsperada','estado','confirmarIncompleto','confirmarDiferencias','fechaEntrega','motivo','asuntoEntrega','justificacionEntrega'],
 campos_fila:['inventarioId','versionEsperada','campos'],
 modo_series:['inventarioId','versionEsperada','activo'],
 depot:['inventarioId','versionEsperada','visible'],
 ajustar:['inventarioId','versionEsperada','lineaId','versionLinea','ajuste','motivo','justificacion'],
 usuario:['sede','correo','nombre','contrasena'],
 serie:['inventarioId','clienteId','serie','lineaId','versionLinea','etapa','posicion','nuevaPosicion','confirmarSimilar','hallazgo'],
 hallazgo:['inventarioId','clienteId','datos']
};
/** Todas las mutaciones se limitan a inventarios creados aquí, nunca al histórico migrado.
 * operacionId se conserva al reintentar, incluso si se pierde la respuesta de COMMIT.
 */
export async function ejecutarOperacion({pool,principal:p,tipo,solicitud:s,obtenerVista,conexion,legadoCentro=false,claveCentro}){
 exigir(Object.hasOwn(CAMPOS,tipo));campos(s,['operacionId',...CAMPOS[tipo]]);uuid(s.operacionId);
 const digest=hash({tipo,...s,...(tipo==='usuario'?{contrasena:undefined}:{})});

 if(tipo==='usuario'){
  identificadorIMS(s.correo,legadoCentro?'OPERARIO':'CORREO');texto(s.nombre,255,false);
  exigir(typeof s.contrasena==='string'&&s.contrasena.length>=12&&Buffer.byteLength(s.contrasena)<=1024);

 }
 const ejecutar=conexion?(_pool,_p,fn)=>fn(conexion):transaccion;
 return ejecutar(pool,p,async c=>{
  let n;
  if(['crear','usuario'].includes(tipo))await ambito(c,p,s.sede,tipo==='usuario');
  else n=await acceso(c,p,s.inventarioId,['serie','hallazgo','nota'].includes(tipo)?null:SUPER,!['serie','hallazgo','nota'].includes(tipo),true);
  if(['serie','hallazgo','nota'].includes(tipo))exigir(n.perfiles.some(r=>r.cliente_id===s.clienteId&&Number(r.puede_contar)===1&&['SUPERVISOR','OPERADOR'].includes(r.rol)),'SIN_PERMISO','Cliente no autorizado para captura.');
  if(tipo==='alcance')await autorizarAlcance(c,p,n);
  if(tipo==='ampliar'){
   exigir(legadoCentro&&p.centroHabilitado&&(await politicaConteo(c,p,n)).puedeAjustar,'SIN_PERMISO','Requiere líder o administrador asignado.');
   const [[accesoSede]]=await c.execute('SELECT sede FROM ims_cm_acceso WHERE actor_id=? AND sede=? FOR SHARE',[p.actorId,n.sede]);
   exigir(accesoSede,'SIN_PERMISO','No tienes acceso a esta sede.');
  }
  if(tipo==='estado'&&p.centroHabilitado){const politica=await politicaConteo(c,p,n);exigir(politica.puedeAjustar,'SIN_PERMISO','Solo líderes y administración autorizados deciden el estado del inventario.');}
  if(tipo==='estado'&&s.estado==='CANCELADO'&&p.centroHabilitado)exigir(false,'SOLICITUD_INVALIDA','Utiliza Anular inventario con el código exacto y el motivo.');
  if(['reiniciar','retirar'].includes(tipo)){const permisos=await politicaConteo(c,p,n);exigir(permisos.puedeReiniciar,'SIN_PERMISO','El reinicio requiere un administrador o líder asignado al inventario.');}
  if(tipo==='campos_fila')exigir((await politicaConteo(c,p,n)).puedeConfigurarCantidades,'SIN_PERMISO','Se requiere liderazgo o administración con supervisión.');
  if(tipo==='modo_series'){
   exigir((await politicaConteo(c,p,n)).puedeAutorizarSeries,'SIN_PERMISO','Solo el líder asignado puede autorizar esta excepción.');
   const [[sede]]=await c.execute('SELECT sede FROM ims_cm_acceso WHERE actor_id=? AND sede=? FOR SHARE',[p.actorId,n.sede]);
   exigir(sede,'SIN_PERMISO','Sede no autorizada.');
  }
  if(['depot','ajustar'].includes(tipo)){const permisos=await politicaConteo(c,p,n);exigir(tipo==='depot'?permisos.puedeConfigurarCantidades:permisos.puedeAjustar,'SIN_PERMISO',tipo==='depot'?'Solo administradores y líderes con supervisión del inventario pueden cambiar el conteo ciego.':'Se requiere autorización para ajustar.');}
  const [[prev]]=await c.execute('SELECT tipo,payload_sha256,resultado FROM ims_nat_evento WHERE actor_id=? AND operacion_id=? FOR SHARE',[p.actorId,s.operacionId]);
  if(prev){
   exigir(prev.tipo===tipo&&prev.payload_sha256===digest,'OPERACION_REUTILIZADA','El identificador ya pertenece a otra solicitud.');
   const resultado=JSON.parse(prev.resultado);
   if(tipo==='usuario'){
    const [[u]]=await c.execute('SELECT password_hash FROM ims_auth_usuario WHERE actor_id=?',[resultado.actorId]);
    exigir(u&&await verificarPassword(s.contrasena,u.password_hash),'OPERACION_REUTILIZADA','La cuenta ya fue creada con otra contraseña.');
   }
   return {...resultado,repetida:true};
  }
  const [[otro]]=await c.execute('SELECT operacion_id FROM ims_op_operacion WHERE actor_id=? AND operacion_id=? FOR SHARE',[p.actorId,s.operacionId]);
  exigir(!otro,'OPERACION_REUTILIZADA','El identificador ya pertenece a otra captura.');
  if(n&&!['serie','hallazgo','nota'].includes(tipo))mismaVersion(n,s);
  let antes=n?{estado:n.estado,version:n.version,borrador:!!n.borrador}:null;
  let result,persistir;
  if(tipo==='alcance'){
   exigir(!Number(n.borrador)&&['EN_PROCESO','EN_VALIDACION'].includes(n.estado),'INVENTARIO_NO_EDITABLE','Solo se modifica el alcance de inventarios abiertos.');
   const a=await leerAlcance(c,n.id,true).catch(e=>{
    if(e instanceof ErrorConteo)throw e;
    const codigo=Number.isInteger(e.errno)?e.errno:'INTERNO';
    console.error('IMS_ALCANCE_LECTURA',codigo);
    throw e;
   });
   antes.resumen=a.resumen;
   result={inventarioId:n.id,...cambiarAlcance(a,s,p),version:await nuevaVersion(c,n)};
  }else if(tipo==='crear'){
   const codigo=texto(s.codigo,255,false);exigir(/^\d{6}_.+/.test(codigo),'SOLICITUD_INVALIDA','Usa el código literal AAMMDD_CLIENTE; la fecha se registra por separado.');
   const inicio=fecha(s.fechaInicio),programada=s.fechaProgramada?fecha(s.fechaProgramada):null;
   const responsable=texto(s.responsable??'',255);
   exigir(Array.isArray(s.clientes)&&s.clientes.length>0&&s.clientes.length<=50&&new Set(s.clientes).size===s.clientes.length);
   for(const cli of s.clientes){uuid(cli);const [[r]]=await c.execute('SELECT id,nombre FROM ims_op_cliente WHERE id=? FOR SHARE',[cli]);exigir(r,'SOLICITUD_INVALIDA','Cliente no catalogado.');if(cli===s.clientes[0])await validarNombreSede(c,s.sede,r.nombre,codigo);}
   const id=randomUUID();
   await c.execute("INSERT INTO ims_op_inventario(id,sede,codigo_operativo,estado) VALUES (?,?,?,'EN_PROCESO')",[id,s.sede,codigo]);
   await c.execute('INSERT INTO ims_nat_inventario(inventario_id,creador_id,fecha_inicio,fecha_programada,responsable) VALUES (?,?,?,?,?)',[id,p.actorId,inicio,programada,responsable]);
   for(const cli of s.clientes){
    await c.execute('INSERT INTO ims_op_inventario_cliente VALUES (?,?)',[id,cli]);
    await c.execute('INSERT INTO ims_op_permiso VALUES (?,?,?,1)',[p.actorId,id,cli]);
    await c.execute("INSERT INTO ims_nat_perfil VALUES (?,?,?,'SUPERVISOR')",[p.actorId,id,cli]);
   }
   result={inventarioId:id,version:'0',borrador:true};
  }else if(tipo==='usuario'){
   const correo=identificadorIMS(s.correo,legadoCentro?'OPERARIO':'CORREO');
   const [[prevUser]]=await c.execute('SELECT actor_id FROM ims_auth_usuario WHERE correo=? FOR SHARE',[correo]);
   exigir(!prevUser,'SOLICITUD_INVALIDA','El usuario o correo ya tiene una cuenta propia. No se cambia su identidad ni su contraseña.');
   const actor=randomUUID();await c.execute('INSERT INTO ims_op_actor VALUES (?,1)',[actor]);
   await c.execute('INSERT INTO ims_auth_usuario(actor_id,correo,nombre,password_hash) VALUES (?,?,?,?)',[actor,correo,texto(s.nombre,255,false),await crearHashPassword(s.contrasena)]);
   if(legadoCentro){await c.execute("INSERT INTO ims_cm_perfil(actor_id,rol,rol_wms,cambiar_clave) VALUES (?,'OPERARIO',?,?)",[actor,correo.includes('@')?'AUDITOR':'OPERADOR',correo.includes('@')?0:1]);await c.execute('INSERT INTO ims_cm_acceso VALUES (?,?)',[actor,s.sede]);}
   result={actorId:actor,correo,sinPermisos:true};
  }else if(tipo==='lineas'){
   exigir(n.borrador&&n.estado==='EN_PROCESO','INVENTARIO_NO_EDITABLE','La carga de stock ya está cerrada.');
   exigir(Array.isArray(s.filas)&&s.filas.length>0&&s.filas.length<=10);
   const filas=s.filas.map(filaStock),ids=[];
   if(p.centroHabilitado)await completarABC(c,n.sede,filas);
   for(const f of filas){
    exigir(n.perfiles.some(r=>r.cliente_id===f.clienteId),'SIN_PERMISO','Cliente ajeno al inventario.');
    const [[existente]]=await c.execute(`SELECT l.id,l.sku,l.cliente_id,x.numero,x.depot,x.abc,x.despacho,x.partida,x.categoria,x.estado_mercancia,
     d.descripcion,d.posicion,d.serie,d.lote,d.unidad FROM ims_nat_linea x JOIN ims_op_linea l ON l.id=x.linea_id
     JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE x.inventario_id=? AND x.numero=? FOR SHARE`,[n.id,f.numero]);
    if(existente){
     const previa={numero:Number(existente.numero),clienteId:existente.cliente_id,sku:existente.sku,depot:existente.depot,
      ...Object.fromEntries(['descripcion','posicion','serie','lote','unidad','abc','despacho','partida','categoria'].map(k=>[k,existente[k]])),estadoMercancia:existente.estado_mercancia};
     exigir(hash(previa)===hash(f),'SOLICITUD_INVALIDA','La fila ya existe con otros datos; no se sobrescribe el stock.');ids.push(existente.id);continue;
    }
    const id=randomUUID();ids.push(id);
    await c.execute('INSERT INTO ims_op_linea(id,inventario_id,cliente_id,sku,observacion) VALUES (?,?,?,?,?)',[id,n.id,f.clienteId,f.sku,'']);
    await c.execute('INSERT INTO ims_op_detalle_linea(linea_id,posicion,descripcion,serie,lote,unidad) VALUES (?,?,?,?,?,?)',[id,f.posicion,f.descripcion,f.serie,f.lote,f.unidad]);
    await c.execute('INSERT INTO ims_nat_linea(linea_id,inventario_id,numero,depot,justificacion,abc,despacho,partida,categoria,estado_mercancia) VALUES (?,?,?,?,?,?,?,?,?,?)',
     [id,n.id,f.numero,f.depot,'',f.abc,f.despacho,f.partida,f.categoria,f.estadoMercancia]);
   }
   result={inventarioId:n.id,lineas:ids,version:await nuevaVersion(c,n)};
  }else if(tipo==='ampliar'){
   exigir(!n.borrador&&n.estado==='EN_PROCESO','INVENTARIO_NO_EDITABLE','Reabre el inventario en proceso antes de ampliar.');
   exigir(texto(s.motivo,500,true).trim().length>=10,'SOLICITUD_INVALIDA','Justifica la ampliación con al menos 10 caracteres.');
   let vista;
   if(s.consultaId){
    try{vista=obtenerVista(p.actorId,uuid(s.consultaId));}
    catch{exigir(false,'SOLICITUD_INVALIDA','La extracción ya no está disponible. Consulta el stock otra vez.');}
   }
   const [actuales]=await c.execute(`SELECT l.cliente_id clienteId,l.sku,x.numero,x.despacho,x.partida,x.categoria,x.estado_mercancia estadoMercancia,d.posicion,d.serie,d.lote,d.unidad
    FROM ims_nat_linea x JOIN ims_op_linea l ON l.id=x.linea_id JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE x.inventario_id=? FOR SHARE`,[n.id]);
   const filas=prepararAmpliacion(n,s,vista,actuales);
   await completarABC(c,n.sede,filas);
   const ids=filas.map(()=>randomUUID());
   result={inventarioId:n.id,lineas:ids,motivo:s.motivo.trim(),consultaId:s.consultaId??null,unidades:s.unidades,version:await nuevaVersion(c,n)};
   // El evento y sus UUID se insertan antes de las filas en la misma transacción.
   persistir=async()=>{
    await insertarFilas(c,'ims_op_linea',['id','inventario_id','cliente_id','sku','observacion'],filas.map((f,i)=>[ids[i],n.id,f.clienteId,f.sku,'']));
    await insertarFilas(c,'ims_op_detalle_linea',['linea_id','posicion','descripcion','serie','lote','unidad'],filas.map((f,i)=>[ids[i],f.posicion,f.descripcion,f.serie,f.lote,f.unidad]));
    await insertarFilas(c,'ims_nat_linea',['linea_id','inventario_id','numero','depot','justificacion','abc','despacho','partida','categoria','estado_mercancia'],filas.map((f,i)=>[ids[i],n.id,f.numero,f.depot,'',f.abc,f.despacho,f.partida,f.categoria,f.estadoMercancia]));
   };
  }else if(tipo==='activar'){
   exigir(n.borrador&&n.estado==='EN_PROCESO','INVENTARIO_NO_EDITABLE','El stock ya fue activado.');
   const [[pendientes]]=await c.execute('SELECT COUNT(*) n FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=? AND NOT EXISTS(SELECT 1 FROM ims_op_linea l WHERE l.inventario_id=ic.inventario_id AND l.cliente_id=ic.cliente_id)',[n.id]);
   exigir(Number(pendientes.n)===0,'SOLICITUD_INVALIDA','Falta cargar el stock de un cliente seleccionado. Adjunta su CSV o registra sus líneas antes de activar.');
   const [[v]]=await c.execute('SELECT COUNT(*) AS n,MAX(numero) AS maximo,SUM(depot) AS total FROM ims_nat_linea WHERE inventario_id=?',[n.id]);
   exigir(Number.isInteger(s.filasEsperadas)&&s.filasEsperadas>0&&Number(v.n)===s.filasEsperadas&&Number(v.maximo)===s.filasEsperadas&&decimal(v.total)===decimal(s.depotEsperado),
    'SOLICITUD_INVALIDA','La cantidad de filas o suma de stock no coincide. El borrador se conserva.');
   await c.execute('UPDATE ims_nat_inventario SET borrador=0 WHERE inventario_id=?',[n.id]);
   if(legadoCentro)await encolarAsignaciones(c,n.id);
   result={inventarioId:n.id,borrador:false,filas:Number(v.n),version:await nuevaVersion(c,n)};
  }else if(tipo==='asignar'){
   uuid(s.actorId);uuid(s.clienteId);exigir([...ROLES,'REVOCADO'].includes(s.rol));
   exigir(n.perfiles.some(r=>r.cliente_id===s.clienteId),'SIN_PERMISO','Cliente no autorizado.');
   exigir(s.actorId!==p.actorId,'SOLICITUD_INVALIDA','Conserva tu permiso de supervisión; otra persona debe revisar su cambio.');
   const [[u]]=await c.execute('SELECT a.id,u.correo FROM ims_op_actor a JOIN ims_auth_usuario u ON u.actor_id=a.id WHERE a.id=? AND a.activo=1 FOR SHARE',[s.actorId]);
   exigir(u,'SOLICITUD_INVALIDA','La cuenta no existe o está inactiva.');
   if(!u.correo.includes('@')&&s.rol!=='REVOCADO'){
    exigir(s.rol==='OPERADOR','SIN_PERMISO','Las cuentas sin correo solo pueden asignarse como operarios.');
    const [[sede]]=await c.execute('SELECT 1 FROM ims_cm_acceso WHERE actor_id=? AND sede=?',[s.actorId,n.sede]);
    exigir(sede,'SIN_PERMISO','El operario no pertenece a esta sede.');
   }
   const [[anterior]]=await c.execute('SELECT rol FROM ims_nat_perfil WHERE actor_id=? AND inventario_id=? AND cliente_id=? FOR UPDATE',[s.actorId,n.id,s.clienteId]);
   antes={...antes,actorId:s.actorId,clienteId:s.clienteId,rol:anterior?.rol??null};
   if(s.rol==='REVOCADO'){
    await c.execute('DELETE FROM ims_nat_perfil WHERE actor_id=? AND inventario_id=? AND cliente_id=?',[s.actorId,n.id,s.clienteId]);
    await c.execute('DELETE FROM ims_op_permiso WHERE actor_id=? AND inventario_id=? AND cliente_id=?',[s.actorId,n.id,s.clienteId]);
   }else{
   const contar=['SUPERVISOR','OPERADOR'].includes(s.rol)?1:0;
   await c.execute('INSERT INTO ims_op_permiso VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE puede_contar=?',[s.actorId,n.id,s.clienteId,contar,contar]);
   await c.execute('INSERT INTO ims_nat_perfil VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE rol=?',[s.actorId,n.id,s.clienteId,s.rol,s.rol]);
   }
   result={inventarioId:n.id,actorId:s.actorId,clienteId:s.clienteId,rol:s.rol,version:await nuevaVersion(c,n)};
  }else if(tipo==='modo_series'){
   exigir(typeof s.activo==='boolean'&&n.estado==='EN_PROCESO'&&!Number(n.borrador),'SOLICITUD_INVALIDA','Selecciona un inventario en proceso.');
   result={inventarioId:n.id,activo:s.activo,version:await nuevaVersion(c,n)};
  }else if(tipo==='campos_fila'){
   exigir(Array.isArray(s.campos)&&s.campos.length<=3&&s.campos.every(k=>['serie','lote','partida'].includes(k))&&new Set(s.campos).size===s.campos.length);
   exigir(n.estado==='EN_PROCESO','INVENTARIO_NO_EDITABLE','El inventario debe estar en proceso.');
   result={inventarioId:n.id,campos:s.campos,version:await nuevaVersion(c,n)};
  }else if(tipo==='depot'){
   exigir(typeof s.visible==='boolean');
   await c.execute('UPDATE ims_nat_inventario SET mostrar_depot=? WHERE inventario_id=?',[s.visible?1:0,n.id]);
   result={inventarioId:n.id,mostrarDepot:s.visible,version:await nuevaVersion(c,n)};
  }else if(tipo==='retirar'){
   exigir(['EN_PROCESO','EN_VALIDACION'].includes(n.estado),'INVENTARIO_NO_EDITABLE','Revisa el estado del inventario antes de anularlo.');
   const motivo=texto(s.motivo,2000,true);
   exigir(s.codigo===n.codigo_operativo&&motivo.trim().length>=10,'SOLICITUD_INVALIDA','Confirma el código exacto y un motivo de al menos diez caracteres.');
   await c.execute("UPDATE ims_op_inventario SET estado='CANCELADO' WHERE id=?",[n.id]);
   if(legadoCentro&&claveCentro)await c.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,parametros,resultado) VALUES (?,?,'PLANILLA_GOOGLE',?,'{}')",[randomUUID(),p.actorId,JSON.stringify({inventarioId:n.id,cancelacionPanel:true})]);
   result={inventarioId:n.id,estado:'CANCELADO',motivo:motivo.trim(),version:await nuevaVersion(c,n)};
  }else if(tipo==='nota'){
   exigir(!n.borrador&&n.estado==='EN_PROCESO','INVENTARIO_NO_EDITABLE','Inventario cerrado para edición.');
   const [[l]]=await c.execute('SELECT id,version,observacion,nueva_posicion FROM ims_op_linea WHERE id=? AND inventario_id=? AND cliente_id=? FOR UPDATE',[uuid(s.lineaId),n.id,uuid(s.clienteId)]);
   exigir(l&&String(l.version)===version(s.versionLinea),'VERSION_DESACTUALIZADA','La línea cambió. Revisa los datos antes de guardar.');
   const observacion=texto(s.observacion,2000,true).trim(),nueva_posicion=texto(s.nuevaPosicion,255,true).trim();
   antes={...antes,lineaId:l.id,observacion:l.observacion,nueva_posicion:l.nueva_posicion};
   result={inventarioId:n.id,lineaId:l.id,versionLinea:String(BigInt(l.version)+1n),observacion,nueva_posicion};
   await c.execute('UPDATE ims_op_linea SET observacion=?,nueva_posicion=?,version=version+1 WHERE id=?',[observacion,nueva_posicion,l.id]);
  }else if(tipo==='reiniciar'){
   exigir(!n.borrador&&n.estado==='EN_PROCESO','INVENTARIO_NO_EDITABLE','El reinicio requiere un inventario en proceso.');
   uuid(s.lineaId);version(s.versionLinea);const motivo=texto(s.motivo,2000,true);
   exigir(motivo.trim().length>=10,'SOLICITUD_INVALIDA','Describe el motivo del reinicio con al menos diez caracteres.');
   const [[l]]=await c.execute('SELECT l.*,x.ajuste,x.motivo,x.justificacion FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id WHERE l.id=? AND l.inventario_id=? FOR UPDATE',[s.lineaId,n.id]);
   exigir(l&&n.perfiles.some(r=>r.cliente_id===l.cliente_id),'SIN_PERMISO','Línea no autorizada.');
   exigir(String(l.version)===s.versionLinea,'VERSION_DESACTUALIZADA','La línea cambió. Actualiza antes de reiniciar.');
   exigir([l.conteo_1,l.conteo_2,l.conteo_final].some(v=>v!==null),'SOLICITUD_INVALIDA','La línea ya está pendiente de contar.');
   const desdeEtapa=s.desdeEtapa===undefined?1:s.desdeEtapa;
   exigir(desdeEtapa===1||desdeEtapa===2,'SOLICITUD_INVALIDA','Etapa de anulación inválida.');
   exigir(desdeEtapa!==2||(l.conteo_1!=null&&l.conteo_2!=null),'SOLICITUD_INVALIDA','No hay segundo conteo confirmado para anular.');
   antes={...antes,lineaId:l.id,versionLinea:String(l.version),conteo_1:l.conteo_1,conteo_2:l.conteo_2,conteo_final:l.conteo_final,ajuste:l.ajuste,motivo:l.motivo,justificacion:l.justificacion};
   result={inventarioId:n.id,lineaId:l.id,desdeEtapa,motivo:motivo.trim(),versionLinea:String(BigInt(l.version)+1n),version:await nuevaVersion(c,n)};
   persistir=async()=>{
    await c.execute("UPDATE ims_nat_linea SET ajuste=0,motivo='',justificacion='' WHERE linea_id=?",[l.id]);
    if(desdeEtapa===2)await c.execute('UPDATE ims_op_linea SET conteo_2=NULL,conteo_final=NULL,version=version+1 WHERE id=?',[l.id]);
    else await c.execute('UPDATE ims_op_linea SET conteo_1=NULL,conteo_2=NULL,conteo_final=NULL,version=version+1 WHERE id=?',[l.id]);
   };
  }else if(tipo==='ajustar'){
   exigir(!n.borrador&&['EN_PROCESO','EN_VALIDACION'].includes(n.estado),'INVENTARIO_NO_EDITABLE','El inventario no admite ajustes.');
   uuid(s.lineaId);version(s.versionLinea);const ajuste=ajusteExacto(s.ajuste),motivo=categoriaAjuste(texto(s.motivo,255),MOTIVOS),justificacion=categoriaAjuste(texto(s.justificacion,8000),JUSTIFICACIONES);
   exigir(motivo&&justificacion,'SOLICITUD_INVALIDA','Selecciona el motivo y la justificación del catálogo.');
   const [[l]]=await c.execute('SELECT l.*,x.ajuste,x.motivo,x.justificacion FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id WHERE l.id=? AND l.inventario_id=? FOR UPDATE',[s.lineaId,n.id]);
   exigir(l&&n.perfiles.some(r=>r.cliente_id===l.cliente_id),'SIN_PERMISO','Línea no autorizada.');
   exigir(String(l.version)===s.versionLinea,'VERSION_DESACTUALIZADA','La línea cambió.');
   exigir(l.conteo_1!=null,'CONTEOS_PENDIENTES','Registra C1 antes del ajuste.');
   antes={...antes,lineaId:l.id,ajuste:l.ajuste,motivo:l.motivo,justificacion:l.justificacion,versionLinea:String(l.version)};
   await c.execute('UPDATE ims_nat_linea SET ajuste=?,motivo=?,justificacion=? WHERE linea_id=?',[ajuste,motivo,justificacion,l.id]);
   await c.execute('UPDATE ims_op_linea SET version=version+1 WHERE id=?',[l.id]);
   result={inventarioId:n.id,lineaId:l.id,ajuste,motivo,justificacion,versionLinea:String(BigInt(l.version)+1n),version:await nuevaVersion(c,n)};
  }else if(['serie','hallazgo'].includes(tipo)){
   if(tipo==='serie'&&legadoCentro)exigir(!await serieYaCapturada(c,n.id,s.serie),'SERIE_DUPLICADA','La serie ya está registrada en la planilla física del corte migrado.');
   const captura=await prepararCaptura(c,n,p,s,tipo);result=captura.resultado;antes=captura.antes;persistir=captura.persistir;
  }else if(tipo==='estado'){
   exigir(!n.borrador,'INVENTARIO_NO_EDITABLE','Activa primero el stock.');
   exigir(['EN_PROCESO','EN_VALIDACION','ENTREGADO','CANCELADO','CERRADO_SIN_CONSOLIDAR'].includes(s.estado));
   const cierre=s.estado==='CERRADO_SIN_CONSOLIDAR'||n.estado==='CERRADO_SIN_CONSOLIDAR';if(cierre){await ambito(c,p,n.sede,true);texto(s.motivo,2000,true);exigir(s.motivo.trim().length>=10,'SOLICITUD_INVALIDA','Indica un motivo de al menos diez caracteres para cerrar sin consolidar o reabrir.');}
   const reapertura=n.estado==='ENTREGADO';if(reapertura){texto(s.motivo,2000,true);exigir(s.motivo.trim().length>=10,'SOLICITUD_INVALIDA','Justifica la reapertura del inventario entregado. Se conservan todas las capturas.');}
   const permitidos={EN_PROCESO:['EN_VALIDACION','ENTREGADO','CANCELADO','CERRADO_SIN_CONSOLIDAR'],EN_VALIDACION:['EN_PROCESO','ENTREGADO','CANCELADO','CERRADO_SIN_CONSOLIDAR'],CERRADO_SIN_CONSOLIDAR:['EN_PROCESO'],ENTREGADO:['EN_PROCESO','EN_VALIDACION'],CANCELADO:[]};
   exigir(permitidos[n.estado].includes(s.estado),'INVENTARIO_NO_EDITABLE','Transición no permitida. Los inventarios entregados quedan protegidos.');
   const [[av]]=await c.execute(`SELECT COUNT(*) AS total,COUNT(l.conteo_1) AS contadas,
    SUM(CASE WHEN l.conteo_1 IS NOT NULL AND (x.depot IS NULL OR
     (CASE WHEN l.conteo_2 IS NULL OR l.conteo_final IS NULL OR l.conteo_1=l.conteo_2 THEN l.conteo_1 ELSE l.conteo_final END + COALESCE(x.ajuste,0))<>x.depot)
     THEN 1 ELSE 0 END) diferencias
    FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id WHERE l.inventario_id=? AND TRIM(UPPER(COALESCE(x.categoria,'')))<>'DIF_INV' AND TRIM(l.sku)<>''`,[n.id]);
   const alcance=legadoCentro&&s.estado==='ENTREGADO'?await leerAlcance(c,n.id,true):null;
   if(alcance){
    exigir(alcance.resumen.original===Number(av.total)&&alcance.resumen.contadas===Number(av.contadas),'VERSION_DESACTUALIZADA','Revisa el alcance antes de entregar.');
    exigir(!alcance.resumen.pendientes&&alcance.resumen.contadas>0,'INVENTARIO_NO_EDITABLE','Quedan '+alcance.resumen.pendientes+' líneas sin C1 ni exclusión autorizada. Completa el conteo o solicita revisión a Administración. Se requiere al menos una captura.');
   }
   const incompleto=Number(av.contadas)+(alcance?.excluidas.length||0)<Number(av.total)||Number(av.total)===0;
   if(s.estado==='ENTREGADO'){
    exigir(typeof s.confirmarIncompleto==='boolean');fecha(s.fechaEntrega);
    if(alcance?.excluidas.length)exigir(s.confirmarIncompleto,'CONFIRMACION_REQUERIDA','Revisa y confirma las '+alcance.excluidas.length+' exclusiones autorizadas antes de entregar. Se conservará el total original.');
    exigir((!incompleto&&!Number(av.diferencias))||s.confirmarDiferencias===true,'PREENTREGA_REQUERIDA','Líneas con diferencias: '+Number(av.diferencias||0)+'. Contadas: '+Number(av.contadas)+' de '+Number(av.total)+'. Las pendientes no son auditables. Cancelar deja el inventario en pre-entrega, fuera del consolidado de entregados. ¿Deseas marcarlo como ENTREGADO e incluirlo en el próximo consolidado con los datos actuales?');
    exigir(!incompleto||s.confirmarIncompleto,'CONFIRMACION_REQUERIDA','Solo se contaron '+Number(av.contadas)+' de '+Number(av.total)+' líneas. Las pendientes no son auditables. Marca la confirmación para entregar de todos modos.');evidenciaEntrega(s);
   }else exigir(s.confirmarIncompleto===undefined&&s.fechaEntrega===undefined);
   await c.execute('UPDATE ims_op_inventario SET estado=? WHERE id=?',[s.estado,n.id]);
   if(s.estado==='ENTREGADO')await c.execute('UPDATE ims_nat_inventario SET fecha_entrega=? WHERE inventario_id=?',[s.fechaEntrega,n.id]);
   if(reapertura){await c.execute('UPDATE ims_nat_inventario SET fecha_entrega=NULL WHERE inventario_id=?',[n.id]);if(legadoCentro){await c.execute("UPDATE ims_cm_evento e JOIN ims_cm_vinculo v ON v.evento_id=e.id SET e.estado='En curso',e.fecha_fin=NULL,e.version=e.version+1 WHERE v.inventario_id=?",[n.id]);await c.execute("UPDATE ims_cm_equipo q JOIN ims_cm_vinculo v ON v.evento_id=q.evento_id SET q.estado='ACTIVO' WHERE v.inventario_id=? AND q.estado='FINALIZADO'",[n.id]);}}
   if(legadoCentro&&cierre&&claveCentro){const [vs]=await c.execute('SELECT evento_id FROM ims_cm_vinculo WHERE inventario_id=?',[n.id]);for(const v of vs)await encolarCambioCalendario(c,v.evento_id,claveCentro);}
   if(legadoCentro&&s.estado==='ENTREGADO'&&claveCentro){const [[propio]]=await c.execute("SELECT o.archivo FROM ims_cm_origen_google o WHERE o.inventario_id=? AND EXISTS(SELECT 1 FROM ims_cm_auditoria a WHERE a.tipo='crear-inventario' AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.inventarioId'))=o.inventario_id)",[n.id]);if(propio)await c.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,parametros,resultado) VALUES (?,?,'PLANILLA_GOOGLE',?,'{}')",[randomUUID(),p.actorId,JSON.stringify({inventarioId:n.id,actualizarPanelEntrega:true})]);}
   if(legadoCentro&&s.estado==='ENTREGADO')await entregarCronograma(c,{inventarioId:n.id,actorId:p.actorId,operacionId:s.operacionId});
   if(legadoCentro&&!cierre&&claveCentro){const [vs]=await c.execute('SELECT evento_id FROM ims_cm_vinculo WHERE inventario_id=?',[n.id]);for(const v of vs)await encolarCambioCalendario(c,v.evento_id,claveCentro);}
   result={inventarioId:n.id,estado:s.estado,...(s.estado==='ENTREGADO'?{...evidenciaEntrega(s),...(alcance?{alcance:alcance.resumen,excluidas:alcance.excluidas}:{}),confirmarDiferencias:s.confirmarDiferencias===true,diferencias:Number(av.diferencias||0)}:{}),...(cierre||reapertura?{motivo:s.motivo.trim()}:{}),fechaEntrega:s.fechaEntrega??null,incompleto,contadas:Number(av.contadas),total:Number(av.total),publicacionKpi:false,version:await nuevaVersion(c,n)};
  }
  const salida={ok:true,operacionId:s.operacionId,...result};
  await c.execute('INSERT INTO ims_nat_evento(actor_id,operacion_id,tipo,inventario_id,payload_sha256,resultado,antes,despues) VALUES (?,?,?,?,?,?,?,?)',
   [p.actorId,s.operacionId,tipo,result.inventarioId??null,digest,JSON.stringify(salida),JSON.stringify(antes),JSON.stringify(result)]);
  if(persistir)await persistir();
  return {...salida,repetida:false};
 });
}

export async function contextoOperacion(pool,p){
 const [ambitos]=await pool.execute('SELECT s.sede,s.rol FROM ims_nat_ambito s JOIN ims_op_actor a ON a.id=s.actor_id AND a.activo=1 WHERE s.actor_id=?',[p.actorId]);
 const [inventarios]=await pool.execute(`SELECT DISTINCT i.id,i.sede,i.codigo_operativo,i.estado,n.borrador,n.creado_en,
  (SELECT COUNT(*) FROM ims_op_linea l JOIN ims_nat_perfil z ON z.inventario_id=l.inventario_id AND z.cliente_id=l.cliente_id AND z.actor_id=p.actor_id WHERE l.inventario_id=i.id) AS lineas FROM ims_nat_perfil p
  JOIN ims_op_permiso a ON a.actor_id=p.actor_id AND a.inventario_id=p.inventario_id AND a.cliente_id=p.cliente_id
  JOIN ims_op_inventario i ON i.id=p.inventario_id JOIN ims_nat_inventario n ON n.inventario_id=i.id
  WHERE p.actor_id=? ORDER BY n.creado_en DESC,i.id`,[p.actorId]);
 const [clientes]=ambitos.length?await pool.query('SELECT id,nombre FROM ims_op_cliente ORDER BY nombre,id'): [[]];
 return {ambitos,inventarios,clientes};
}
export function filtrarRuta(raw){
 if(!raw)return ()=>true;
 let f;try{f=JSON.parse(raw);}catch{exigir(false);}
 const keys=['nave','literal','columna','nivel'];
 exigir(f&&typeof f==='object'&&!Array.isArray(f)&&Object.entries(f).every(([k,v])=>k==='estados'?Array.isArray(v)&&v.length<=4&&v.every(x=>['CORRECTO','PENDIENTE','SOBRANTE','FALTANTE'].includes(x)):keys.includes(k)&&typeof v==='string'&&v.length<=24));
 return (pos,res)=>{
  const partes=String(pos||'').trim().toUpperCase().split('-');
  return (!f.estados?.length||f.estados.includes(res))&&keys.every((k,i)=>!f[k]||f[k]===partes[i]);
 };
}
export async function consultarOperacion(pool,p,id,{analisis=false,ruta='',cursor='',q='',resultado=''}={}){
 if(cursor)uuid(cursor);q=texto(q,120);exigir(['','NOVEDADES','FALTANTE','SOBRANTE','CORRECTO','PENDIENTE'].includes(resultado));
 return transaccion(pool,p,async c=>{
  const n=await acceso(c,p,id);
  const politica=await politicaConteo(c,p,n),ciego=politica.conteoCiego;
  const parametros=[p.actorId,id];
  const base=`FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id JOIN ims_op_detalle_linea d ON d.linea_id=l.id
   JOIN ims_nat_perfil p ON p.inventario_id=l.inventario_id AND p.cliente_id=l.cliente_id AND p.actor_id=?
   JOIN ims_op_cliente cli ON cli.id=l.cliente_id WHERE l.inventario_id=?`;
  if(analisis){
   exigir(!ciego,'SIN_PERMISO','El conteo ciego no revela existencias teóricas ni indicadores.');
   const coincide=filtrarRuta(ruta),a=acumuladorWms(),resultados=[],discrepancias=[],categorias={motivos:new Map(),justificaciones:new Map()},criticos=new Map(),referenciasError=new Set();let coincidencias=0,restantes=0,discrepanciasTotal=0,faltantes=0,sobrantes=0,ultimo='';
   do{
    const [rows]=await c.execute(`SELECT l.id,l.version,l.cliente_id,l.sku,l.conteo_1,l.conteo_2,l.conteo_final,l.observacion,l.nueva_posicion,d.posicion,d.descripcion,x.depot,x.ajuste,x.categoria,x.motivo,x.justificacion,cli.nombre cliente ${base} AND l.id>? ORDER BY l.id LIMIT 500`,[...parametros,ultimo]);
    for(const r of rows){a.agregar(r);for(const [campo,tipo,catalogo]of [['motivo','motivos',MOTIVOS],['justificacion','justificaciones',JUSTIFICACIONES]])if(r[campo]?.trim()){const nombre=categoriaAjuste(r[campo],catalogo)||'POR REVISAR';categorias[tipo].set(nombre,(categorias[tipo].get(nombre)||0)+1);}const out=resultadoWms(r);if(coincide(r.posicion,out.resultado)&&(!resultado||(resultado==='NOVEDADES'?out.resultado!=='CORRECTO':out.resultado===resultado))&&(!q||[r.sku,r.posicion,r.descripcion].some(v=>String(v||'').toLocaleUpperCase('es').includes(q.toLocaleUpperCase('es'))))){coincidencias++;if(r.id>cursor){restantes++;if(resultados.length<1000)resultados.push({...r,version:String(r.version),...out});}}if(String(r.categoria||'').toUpperCase()==='DIF_INV'||!['FALTANTE','SOBRANTE'].includes(out.resultado))continue;discrepanciasTotal++;referenciasError.add(r.sku);out.resultado==='FALTANTE'?faltantes++:sobrantes++;const d=decimal(out.desfase);criticos.set(r.sku,(criticos.get(r.sku)||0n)+(d<0n?-d:d));if(discrepancias.length<1000)discrepancias.push({...r,version:String(r.version),...out});}ultimo=rows.length===500?rows.at(-1).id:'';
   }while(ultimo);
   return {...a.terminar(),inventarioId:id,estado:n.estado,publicacionKpi:false,categorias:Object.fromEntries(Object.entries(categorias).map(([tipo,map])=>{const total=[...map.values()].reduce((a,b)=>a+b,0);return [tipo,[...map].map(([nombre,lineas])=>({nombre,lineas,porcentaje:total?Math.round(lineas*10000/total)/100:0}))];})),coincidencias,siguienteResultados:restantes>1000?resultados.at(-1).id:null,resultados,discrepancias,discrepanciasTotal,referenciasConDiferencia:referenciasError.size,faltantes,sobrantes,topCriticos:[...criticos].sort((a,b)=>a[1]===b[1]?a[0].localeCompare(b[0]):a[1]>b[1]?-1:1).slice(0,5).map(([sku,cantidad])=>({sku,unidades:textoDecimal(cantidad)}))};
  }
  const select=ciego?'':',x.depot,x.ajuste,x.motivo,x.justificacion';const busqueda=q?' AND (LOCATE(?,l.sku)>0 OR LOCATE(?,d.posicion)>0 OR LOCATE(?,d.descripcion)>0)':'';
  const [lineas]=await c.execute(`SELECT l.id,l.cliente_id,l.sku,l.version,l.conteo_1,l.conteo_2,l.conteo_final,l.observacion,l.nueva_posicion,
   d.posicion,d.descripcion,d.serie,d.lote,d.unidad,x.numero,x.categoria,cli.nombre AS cliente,p.rol ${select} ${base}${busqueda} AND l.id>? ORDER BY l.id LIMIT 51`,[...parametros,...(q?[q,q,q]:[]),cursor]);
  const siguiente=lineas.length===51?lineas[49].id:null;
  const [[adm]]=await c.execute('SELECT rol FROM ims_nat_ambito WHERE actor_id=? AND sede=?',[p.actorId,n.sede]);
  return {inventario:{puedeCerrarSinConsolidar:adm?.rol==='ADMIN',id,estado:n.estado,sede:n.sede,codigo:n.codigo_operativo,version:n.version,borrador:!!n.borrador,
   fechaInicio:n.fecha_inicio,fechaEntrega:n.fecha_entrega,fechaProgramada:n.fecha_programada,responsable:n.responsable,
   acumulado:politica.puedeAutorizarSeries?!!(await permisoSeries(c,id)):false,
   mostrarDepot:!!n.mostrar_depot,perfiles:n.perfiles,...politica},
   lineas:lineas.slice(0,50).map(r=>({...r,version:String(r.version),...(!ciego?resultadoWms(r):{})})),siguiente};
 });
}

export async function previsualizarSerie(pool,p,id,solicitud,{legadoCentro=false}={}){
 campos(solicitud,['clienteId','serie']);
 return transaccion(pool,p,async c=>{const n=await acceso(c,p,id);exigirClienteCaptura(n,solicitud);const r=await consultarSerieInterna(c,n,solicitud);if(legadoCentro&&await serieYaCapturada(c,n.id,solicitud.serie))r.duplicada=true;return r;});
}
export async function historialCapturas(pool,p,id,{clienteId,cursor='',tipo='series'}={}){
 uuid(clienteId);if(cursor)uuid(cursor);exigir(['series','hallazgos'].includes(tipo));
 return transaccion(pool,p,async c=>{
  const n=await acceso(c,p,id);exigir(n.perfiles.some(r=>r.cliente_id===clienteId),'SIN_PERMISO','Cliente no autorizado.');
  const tabla=tipo==='series'?'ims_nat_serie':'ims_nat_hallazgo';
  let filtro='',params=[id,clienteId];
  if(cursor){
   const [[anchor]]=await c.execute(`SELECT creado_en FROM ${tabla} WHERE id=? AND inventario_id=? AND cliente_id=?`,[cursor,id,clienteId]);
   exigir(anchor,'SOLICITUD_INVALIDA','Cursor inválido.');
   filtro=' AND (s.creado_en<? OR (s.creado_en=? AND s.id<?))';params.push(anchor.creado_en,anchor.creado_en,cursor);
  }
  const extra=tipo==='series'?',COALESCE(l.sku,h.sku) AS sku,COALESCE(d.descripcion,h.descripcion) AS descripcion':'';
  const joins=tipo==='series'?'LEFT JOIN ims_op_linea l ON l.id=s.linea_id LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id LEFT JOIN ims_nat_hallazgo h ON h.id=s.hallazgo_id':'';
  const [rows]=await c.execute(`SELECT s.*,u.nombre AS usuario ${extra} FROM ${tabla} s ${joins} LEFT JOIN ims_auth_usuario u ON u.actor_id=s.actor_id WHERE s.inventario_id=? AND s.cliente_id=? ${filtro} ORDER BY s.creado_en DESC,s.id DESC LIMIT 51`,params);
  return {datos:rows.slice(0,50),siguiente:rows.length===51?rows[49].id:null};
 });
}

export async function avanceOperacion(pool,p,id,detalle=false){return transaccion(pool,p,async c=>{const n=await acceso(c,p,id),politica=await politicaConteo(c,p,n);
 if(detalle){
  const [filas]=await c.execute(`SELECT l.id,CAST(l.version AS CHAR) version,l.cliente_id,l.sku,l.conteo_1,l.conteo_2,l.conteo_final,d.posicion,x.categoria,x.depot,x.ajuste FROM ims_op_linea l
   JOIN ims_nat_perfil z ON z.inventario_id=l.inventario_id AND z.cliente_id=l.cliente_id AND z.actor_id=?
   JOIN ims_nat_linea x ON x.linea_id=l.id LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id WHERE l.inventario_id=?`,[p.actorId,id]);
  const ciego=politica.conteoCiego!==false;
  return {...avanceDetalle(filas,ciego),...await resumenVisible(c,id,filas,ciego)};
 }
 const [[config]]=await c.execute("SELECT resultado FROM ims_nat_evento WHERE inventario_id=? AND tipo='campos_fila' ORDER BY CAST(JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.version')) AS UNSIGNED) DESC LIMIT 1",[id]);
 const [[a]]=await c.execute(`SELECT COUNT(*) lineas,SUM(l.conteo_1 IS NOT NULL) c1,SUM(l.conteo_2 IS NOT NULL) c2,SUM(l.conteo_final IS NOT NULL) c3,SUM(l.conteo_1 IS NULL) pendientesC1 FROM ims_op_linea l JOIN ims_nat_perfil p ON p.inventario_id=l.inventario_id AND p.cliente_id=l.cliente_id AND p.actor_id=? WHERE l.inventario_id=?`,[p.actorId,id]);return {inventarioId:id,estado:n.estado,borrador:!!n.borrador,versionCampos:String(n.version),camposFila:config?JSON.parse(config.resultado).campos:[],stockVisibleOperarios:[true,1,'1'].includes(n.mostrar_depot),puedeSupervisar:n.perfiles.every(x=>x.rol==='SUPERVISOR'),...politica,totales:Object.fromEntries(Object.entries(a).map(([k,v])=>[k,String(v||0)]))};});}

export function prepararAmpliacion(n,s,vista,actuales){
 let datos=s.filas;
 if(s.consultaId){
  exigir(!datos&&vista?.sede===n.sede&&vista.seleccion.modo==='SKU'&&vista.seleccion.skus.length>0,'SIN_PERMISO','Revisa la sede y los SKU consultados.');
  exigir(Array.isArray(s.indices)&&s.indices.length<=500);
  datos=s.indices.map(i=>{
   exigir(Number.isInteger(i)&&i>=0&&i<vista.filas.length);
   const r=vista.filas[i],clientes=n.perfiles.filter(p=>r.clienteId?p.cliente_id===r.clienteId:p.nombre.trim().toUpperCase()===r.clienteNombre.trim().toUpperCase());
   exigir(clientes.length===1,'SIN_PERMISO','El cliente no pertenece al inventario.');
   return {clienteId:clientes[0].cliente_id,...Object.fromEntries(['sku','descripcion','posicion','serie','lote','unidad','depot','abc','despacho','partida','categoria','estadoMercancia'].map(k=>[k,r[k]??'']))};
  });
 }
 exigir(Array.isArray(datos)&&datos.length>0&&datos.length<=500);
 const clave=f=>JSON.stringify((f.serie?.trim()?['clienteId','serie']:['clienteId','sku','posicion','lote','unidad','partida','despacho','categoria','estadoMercancia']).map(k=>String(f[k]??'').trim().toUpperCase()));
 const vistos=new Set(actuales.map(clave));
 let numero=actuales.reduce((m,r)=>Math.max(m,Number(r.numero)),0),total=0n;
 const filas=datos.map(d=>{
  const f=filaStock({...d,numero:++numero});
  exigir(n.perfiles.some(p=>p.cliente_id===f.clienteId),'SIN_PERMISO','Cliente fuera del inventario.');
  exigir(f.sku.trim()&&decimal(f.depot)>0n,'SOLICITUD_INVALIDA','Revisa el SKU y la cantidad positiva.');
  exigir(!vistos.has(clave(f)),'SOLICITUD_INVALIDA','Existencia ya incluida o repetida en la selección: '+f.sku+' · '+f.posicion+'. No se agregó ninguna línea.');
  vistos.add(clave(f));total+=decimal(f.depot);return f;
 });
 exigir(textoDecimal(total)===s.unidades,'SOLICITUD_INVALIDA','El total cambió. Revisa el stock.');
 return filas;
}
