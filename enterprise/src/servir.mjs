import {crearAltaAdminERP} from './conexiones/alta-admin.mjs';
import {iniciarOcupacionAutomatica} from './centro/ocupacion.mjs';
import {iniciarTrabajadorCentro} from './centro/trabajos.mjs';
import {pathToFileURL} from 'node:url';
import {crearPoolConteos} from './mysql/conteos.mjs';
import {crearApi,origenPublico} from './http/api.mjs';
import {registroERPDesdeEntorno,origenRegistroERP} from './conexiones/registro-runtime.mjs';
import {crearGestorVistasERP} from './conexiones/vistas-erp.mjs';
import {registroERPDesdeBase} from './centro/conectores.mjs';
import {validarEsquemaCreacionERP} from './mysql/esquema-erp.mjs';

export function configuracionApi(env){
  if(env.IMS_API_HABILITADA!=='1')throw new Error('API candidata deshabilitada; habilitar solo en un entorno preparado.');
  if((env.IMS_HOST||'127.0.0.1')!=='127.0.0.1')throw new Error('La API requiere escuchar solo en 127.0.0.1.');
  const port=Number(env.IMS_PORT||3003);
  if(!Number.isInteger(port)||port<1024||port>65535||[3000,3001,3002,8000,8010,8080,8443,8444].includes(port))
    throw new Error('Puerto inválido o reservado para otro aplicativo.');
  if(env.IMS_SOLO_LECTURA!==undefined&&!['0','1'].includes(env.IMS_SOLO_LECTURA))throw Error('Modo de acceso inválido.');
  if(env.IMS_RELEASE!==undefined&&!/^[a-f0-9]{40}$/.test(env.IMS_RELEASE))throw Error('Revisión inválida.');
  if(env.IMS_OPERACION_NATIVA!==undefined&&!['0','1'].includes(env.IMS_OPERACION_NATIVA))throw Error('Modo operativo inválido.');
  if(env.IMS_OPERACION_NATIVA==='1'&&env.IMS_SOLO_LECTURA!=='0')throw Error('Operación nativa requiere perfil explícito.');
  if(env.IMS_ERP_HABILITADO!==undefined&&!['0','1'].includes(env.IMS_ERP_HABILITADO))throw Error('Modo ERP inválido.');
  if(env.IMS_ERP_HABILITADO==='1'&&env.IMS_OPERACION_NATIVA!=='1')throw Error('ERP requiere el perfil nativo propio.');
  if(env.IMS_ERP_CREACION!==undefined&&!['0','1'].includes(env.IMS_ERP_CREACION))throw Error('Modo de creación ERP inválido.');
  if(env.IMS_ERP_CREACION==='1'&&env.IMS_ERP_HABILITADO!=='1')throw Error('Creación ERP requiere consultas habilitadas.');
  if(env.IMS_CENTRO_HABILITADO!==undefined&&!['0','1'].includes(env.IMS_CENTRO_HABILITADO))throw Error('Modo de Centro inválido.');
  if(env.IMS_CENTRO_HABILITADO==='1'&&env.IMS_OPERACION_NATIVA!=='1')throw Error('Centro requiere operación nativa.');
  if(env.IMS_CENTRO_HABILITADO==='1'&&(!/^[a-f0-9]{64}$/.test(env.IMS_CENTRO_CLAVE||'')||!/^[a-f0-9-]{36}$/.test(env.IMS_CENTRO_ADMIN_ID||'')))throw Error('Centro requiere configuración privada completa.');
  const erpCredencialesEnBase=origenRegistroERP(env)==='BASE';
  if(erpCredencialesEnBase&&env.IMS_CENTRO_HABILITADO!=='1')throw Error('Las credenciales ERP en base requieren el Centro de Mando.');
  return {centroHabilitado:env.IMS_CENTRO_HABILITADO==='1',erpCreacion:env.IMS_ERP_CREACION==='1',erpCredencialesEnBase,erpHabilitado:env.IMS_ERP_HABILITADO==='1',operacionNativa:env.IMS_OPERACION_NATIVA==='1',host:'127.0.0.1',port,publicUrl:origenPublico(env.IMS_PUBLIC_URL),soloLectura:env.IMS_SOLO_LECTURA==='1',revision:env.IMS_RELEASE};
}
async function main(){
  const config=configuracionApi(process.env),pool=await crearPoolConteos(process.env);
  let server,trabajador,cerrarOcupacion;
  try{
    const [[db]]=await pool.query('SELECT DATABASE() AS nombre,CURRENT_USER() AS usuario');
    if(!/^centromando_ims(?:_[a-z0-9_]+)?$/.test(db.nombre||'')||/^root@/i.test(db.usuario||''))throw Error('Base no permitida');
    await pool.query('SELECT sesion_hash FROM ims_auth_sesion LIMIT 0');
    await pool.query('SELECT actor_id FROM ims_auth_usuario LIMIT 0');
    await pool.query('SELECT clave FROM ims_auth_limite LIMIT 0');
    await pool.query('SELECT id FROM ims_op_linea LIMIT 0');
    await pool.query('SELECT linea_id FROM ims_op_detalle_linea LIMIT 0');
    if(config.operacionNativa){await pool.query('SELECT inventario_id FROM ims_nat_inventario LIMIT 0');await pool.query('SELECT id FROM ims_nat_serie LIMIT 0');await pool.query('SELECT id FROM ims_nat_hallazgo LIMIT 0');}
    // El registro base de cuentas ERP llega por el entorno privado del servicio
    // o, si la instalacion declara IMS_ERP_CREDENCIALES=BASE, de la propia
    // base cifrada. Sobre ese registro, el alta administrativa añade las
    // cuentas que se dan de alta desde la interfaz y valida cada una contra
    // Depot antes de guardarla.
    const registroBase=async()=>registroERPDesdeBase(pool,process.env.IMS_CENTRO_CLAVE);
    const baseERP=config.erpHabilitado?(config.erpCredencialesEnBase?await registroBase():registroERPDesdeEntorno(process.env)):[];
    const gestorERP=config.erpHabilitado?crearGestorVistasERP({conexiones:baseERP}):null;
    const altaERP=config.erpHabilitado&&config.centroHabilitado?crearAltaAdminERP({pool,clave:process.env.IMS_CENTRO_CLAVE,base:baseERP,gestor:gestorERP}):null;
    if(altaERP)await altaERP.recargar();
    const recargarRegistroERP=gestorERP&&config.erpCredencialesEnBase?async()=>{
      const base=await registroBase();
      if(altaERP)await altaERP.recargarDesde(base);else gestorERP.actualizarConexiones(base);
    }:null;
    if(config.erpCreacion)await validarEsquemaCreacionERP(pool);
    if(config.centroHabilitado)await pool.query('SELECT actor_id FROM ims_cm_perfil LIMIT 0');
    server=crearApi({altaERP,pool,publicUrl:config.publicUrl,soloLectura:config.soloLectura,revision:config.revision,operacionNativa:config.operacionNativa,gestorERP,erpCreacion:config.erpCreacion,erpCredencialesEnBase:config.erpCredencialesEnBase,recargarRegistroERP,centroHabilitado:config.centroHabilitado,claveCentro:process.env.IMS_CENTRO_CLAVE});
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(config.port,config.host,resolve);});
    console.log(`Centro de Mando candidato disponible en ${config.host}:${config.port}; modo ${config.soloLectura?'solo lectura':'operativo de ensayo'}.`);
    if(config.centroHabilitado)cerrarOcupacion=iniciarOcupacionAutomatica({pool,clave:process.env.IMS_CENTRO_CLAVE,actorId:process.env.IMS_CENTRO_ADMIN_ID});
    if(config.centroHabilitado)trabajador=iniciarTrabajadorCentro({pool,publicUrl:config.publicUrl,separarPlanillas:true,clave:process.env.IMS_CENTRO_CLAVE,actorAutomatico:process.env.IMS_CENTRO_ADMIN_ID});
    let cerrando=false;
    const cerrar=()=>{if(cerrando)return;cerrando=true;cerrarOcupacion?.();server.close(async()=>{await trabajador?.cerrar();await pool.end();process.exitCode=0;});};
    process.once('SIGTERM',cerrar);process.once('SIGINT',cerrar);
  }catch{if(server)server.close();await pool.end();console.error('No se inició la API candidata. Revisa configuración y esquema de su base exclusiva.');process.exitCode=1;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{
  console.error('API candidata deshabilitada o configuración incompleta. Revisa su entorno privado.');process.exitCode=1;
});
