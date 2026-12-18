import {createHash,randomUUID} from 'node:crypto';
import {ErrorAuth} from '../auth/credenciales.mjs';
import {perfilCentro} from '../centro/servicio.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {cifrar,descifrar} from '../centro/conectores.mjs';
import {inspeccionarCodigosERP} from './itsanet.mjs';
import {validarRegistroRuntimeERP} from './registro-runtime.mjs';
import {SEDES} from '../dominio/sedes.mjs';
import {permisos} from '../centro/dominio.mjs';
const TIPO='ERP_REGISTRO_V1';
const exigir=(v,m,status=400)=>{if(!v)throw new ErrorAuth(status===403?'SIN_PERMISO':'ERP_ALTA_INVALIDA',m,status);};
const registro=conexiones=>({formato:'ims-erp-runtime-v1',modo:'solo_previsualizacion',conexiones});
export function validarAltaERP(s){
 exigir(s&&Object.keys(s).every(k=>['sede','clienteNombre','codigo','userid','password'].includes(k)),'Datos de conexión inválidos.');
 exigir(SEDES.includes(s.sede),'Selecciona una sede de esta instalación: '+SEDES.join(' o ')+'.');
 for(const k of ['clienteNombre','codigo','userid','password'])exigir(typeof s[k]==='string'&&s[k].trim()&&s[k].length<=(['userid','password'].includes(k)?8192:255)&&!/[\x00-\x1f\x7f]/.test(s[k]),'Completa los datos de conexión.');
 const clienteNombre=s.clienteNombre.trim().toUpperCase(),codigo=s.codigo.trim().toUpperCase();
 return {...s,clienteNombre,codigo,userid:s.userid.trim()};
}
export function comprobarCodigoAlta(resultado,codigo){
 exigir(resultado.autenticacion_verificada===true&&resultado.consulta_stock_verificada===true&&resultado.filas_sin_codigo===0&&resultado.codigos_observados?.length===1&&resultado.codigos_observados[0].codigo===codigo,'Depot debe devolver únicamente el código indicado y al menos una fila. Revisa la cuenta y la sede.');
 exigir(resultado.previsualizacion?.totales_calculados===true,'El stock contiene datos que requieren revisión antes del alta.');
}
// Solo metadatos controlados: nunca propagar mensajes originales, tokens o respuestas HTTP.
export function diagnosticoAltaERP(r,error){
 const numero=v=>Number.isSafeInteger(v)&&v>=0?v:null;
 if(!r){const etapa=['AUTENTICACION','LECTURA_STOCK','FORMATO_STOCK'].includes(error?.etapaERP)?error.etapaERP:'CONEXION';
  const http=Number.isInteger(error?.httpERP)&&error.httpERP>=100&&error.httpERP<=599?error.httpERP:null;
  const formato=['JSON','HTML','XML','TEXTO','OTRO','SIN_TIPO'].includes(error?.tipoContenidoERP)?error.tipoContenidoERP:null;
  const mensaje=etapa==='AUTENTICACION'?(http===401?'Depot rechazó las credenciales de esta sede.':'No se confirmó la autenticación de Depot en esta sede.'):etapa==='LECTURA_STOCK'?'Depot autenticó la cuenta, pero no se pudo obtener el stock.':etapa==='FORMATO_STOCK'?'Depot respondió al stock, pero su formato no pudo interpretarse.':'No se pudo completar la conexión con Depot.';
  return {etapa,http,formato,mensaje:error?.tiempoAgotadoERP?'Se agotó el tiempo de espera en '+etapa+'. No se registró la conexión.':mensaje};
 }
 const codigos=(r.codigos_observados||[]).slice(0,20).map(x=>({codigo:String(x.codigo??'').replace(/[\x00-\x1f\x7f]/g,'').slice(0,255),filas:numero(x.filas)}));
 const incidencias=(r.previsualizacion?.por_codigo||[]).slice(0,20).flatMap(x=>(x.validacion?.incidencias||[]).slice(0,10).map(i=>({campo:String(i.campo??'').slice(0,80),motivo:String(i.motivo??'').slice(0,100),filas:numero(i.filas),muestrasFila:(i.muestras_fila_respuesta||[]).filter(n=>Number.isSafeInteger(n)&&n>0).slice(0,12)})));
 return {etapa:'VALIDACION_STOCK',autenticacion:r.autenticacion_verificada===true,consulta:r.consulta_stock_verificada===true,filas:numero(r.filas_observadas),sinCodigo:numero(r.filas_sin_codigo),codigos,formatoStockValido:r.previsualizacion?.totales_calculados===true,incidencias};
}
export function crearAltaAdminERP({pool,clave,base,gestor,inspeccionar=inspeccionarCodigosERP,ahora=Date.now}){
 const pruebas=new Map();
 const puedeERP=pf=>permisos(pf.rol).conexionesErp===true;
 const autorizar=(p,sede)=>transaccionOperativa(pool,p,async c=>{const pf=await perfilCentro(c,p);exigir(puedeERP(pf)&&(!sede||pf.sedes.includes(sede)),'No tienes autorización para registrar conexiones ERP en esa sede.',403);return pf;});
 async function leer(c=pool){const [[r]]=await c.execute('SELECT cifrado FROM ims_cm_conector WHERE tipo=?',[TIPO]);return r?descifrar(r.cifrado,clave):[];}
 let registroBase=base;
 const combinar=extra=>validarRegistroRuntimeERP(registro([...registroBase,...extra]));
 async function recargar(){gestor.actualizarConexiones(combinar(await leer()));}
 /* El registro base vuelve a leerse cuando la instalacion lo guarda en la base
    (IMS_ERP_CREDENCIALES=BASE): las altas de la interfaz se conservan encima. */
 async function recargarDesde(nuevo){registroBase=nuevo;await recargar();}
 const limpiar=()=>{for(const [id,j] of pruebas)if(j.expira<=ahora())pruebas.delete(id);};
 const buscar=(p,id)=>{limpiar();const j=pruebas.get(id);exigir(j&&j.actor===p.actorId,'La validación venció; vuelve a probar la conexión.',410);return j;};
 const publico=j=>({pruebaId:j.id,estado:j.estado,etapa:j.etapa||'AUTENTICACION',segundos:Math.floor((ahora()-j.inicio)/1000),sede:j.datos.sede,cliente:j.datos.clienteNombre,codigo:j.datos.codigo,filas:j.filas??null,diagnostico:j.diagnostico??null,mensaje:j.mensaje??null});
 return {
  recargar,
  recargarDesde,
  async contexto(p){const pf=await autorizar(p);await recargar();return {sedes:pf.sedes,conexiones:gestor.listar(pf.sedes)};},
  async probar(p,s){const datos=validarAltaERP(s);await autorizar(p,datos.sede);limpiar();exigir(pruebas.size<32&&!Array.from(pruebas.values()).some(j=>j.actor===p.actorId&&j.estado==='VALIDANDO'),'Ya existe una validación en curso o se alcanzó el límite. Espera a que termine.',429);
   const existentes=combinar(await leer());exigir(!existentes.some(c=>c.sede===datos.sede&&(c.etiqueta===datos.clienteNombre||c.codigosCliente.includes(datos.codigo))),'Ya hay una conexión para esa cuenta en la sede. No se reemplazó.');
   const j={id:randomUUID(),actor:p.actorId,datos,inicio:ahora(),estado:'VALIDANDO',expira:ahora()+600000};pruebas.set(j.id,j);
   void Promise.resolve().then(async()=>{try{const r=await inspeccionar(datos,{onProgreso:etapa=>{j.etapa=etapa;}});j.diagnostico=diagnosticoAltaERP(r);comprobarCodigoAlta(r,datos.codigo);j.filas=r.filas_observadas;j.estado='VALIDADA';}catch(e){j.estado='ERROR';if(!j.diagnostico)j.diagnostico=diagnosticoAltaERP(null,e);const d=j.diagnostico;j.mensaje=d.etapa!=='VALIDACION_STOCK'?d.mensaje:d.sinCodigo!==0?'Depot devolvió filas sin código de cliente. Consulta el detalle.':d.codigos.length!==1||d.codigos[0]?.codigo!==datos.codigo?'El código recibido de Depot no coincide exclusivamente con el indicado. Consulta los códigos del detalle.':'La cuenta y el código fueron reconocidos, pero el stock contiene datos que no se pueden incorporar. Consulta el detalle de campos y filas.';delete j.datos.password;}});
   return publico(j);
  },
  async consultar(p,id){const j=buscar(p,id);await autorizar(p,j.datos.sede);return publico(j);},
  async guardar(p,id){const j=buscar(p,id);await autorizar(p,j.datos.sede);exigir(['VALIDADA','GUARDADA'].includes(j.estado),'Primero valida la conexión.');
   const result=await transaccionOperativa(pool,p,async c=>{
    const pf=await perfilCentro(c,p,true);exigir(puedeERP(pf)&&pf.sedes.includes(j.datos.sede),'No tienes autorización para registrar conexiones ERP en esa sede.',403);
    await c.execute('INSERT IGNORE INTO ims_cm_conector(tipo,cifrado,actor_id) VALUES (?,?,?)',[TIPO,cifrar([],clave),p.actorId]);
    const [[row]]=await c.execute('SELECT cifrado FROM ims_cm_conector WHERE tipo=? FOR UPDATE',[TIPO]);
    const extra=descifrar(row.cifrado,clave),todos=combinar(extra);
    const [[prev]]=await c.execute('SELECT resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=?',[p.actorId,j.id]);
    if(prev)return typeof prev.resultado==='string'?JSON.parse(prev.resultado):prev.resultado;
    exigir(!todos.some(x=>x.sede===j.datos.sede&&(x.etiqueta===j.datos.clienteNombre||x.codigosCliente.includes(j.datos.codigo))),'La cuenta ya fue registrada. No se reemplazó.');
    const [clientes]=await c.execute('SELECT id,nombre FROM ims_op_cliente WHERE UPPER(TRIM(nombre))=?',[j.datos.clienteNombre]);
    exigir(clientes.length<=1,'Hay clientes duplicados; resuelve la asociación antes del alta.');
    const clienteId=clientes[0]?.id??randomUUID();if(!clientes.length)await c.execute('INSERT INTO ims_op_cliente(id,nombre) VALUES (?,?)',[clienteId,j.datos.clienteNombre]);
    const datos={sede:j.datos.sede,etiqueta:j.datos.clienteNombre,userid:j.datos.userid,password:j.datos.password,clienteId,clienteNombre:clientes[0]?.nombre??j.datos.clienteNombre,codigosCliente:[j.datos.codigo]};
    datos.referencia=createHash('sha256').update(JSON.stringify([datos.sede,datos.etiqueta])).digest('hex').slice(0,24);
    combinar([...extra,datos]);
    await c.execute('UPDATE ims_cm_conector SET cifrado=?,actor_id=?,actualizado_en=CURRENT_TIMESTAMP(6) WHERE tipo=?',[cifrar([...extra,datos],clave),p.actorId,TIPO]);
    const r={guardado:true,sede:datos.sede,clienteId,clienteNombre:datos.clienteNombre,referencia:datos.referencia,codigo:j.datos.codigo,existenciasModificadas:false};
    await c.execute("INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?, 'erp-alta',?,?,'null',?)",[p.actorId,j.id,createHash('sha256').update(JSON.stringify(r)).digest('hex'),JSON.stringify(r),JSON.stringify(r)]);return r;
   });
   j.estado='GUARDADA';delete j.datos.password;await recargar();return result;
  }
 };
}
