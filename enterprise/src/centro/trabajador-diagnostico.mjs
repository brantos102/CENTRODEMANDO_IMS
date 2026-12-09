// Solo metadatos operativos. Nunca SQL, parámetros, respuestas, mensajes ni pilas.
const CODIGOS=new Set(['NO_CONFIGURADO','SIN_PERMISO','NO_AUTENTICADO','GUARDADO_RECHAZADO','CONFIRMACION_PENDIENTE','SOLICITUD_INVALIDA','OPERACION_REUTILIZADA','VERSION_DESACTUALIZADA','GOOGLE_CREACION_PENDIENTE','ER_ACCESS_DENIED_ERROR','ER_TABLEACCESS_DENIED_ERROR','ER_COLUMNACCESS_DENIED_ERROR','ER_NO_SUCH_TABLE','ER_BAD_FIELD_ERROR','ER_PARSE_ERROR','ER_LOCK_DEADLOCK','ER_LOCK_WAIT_TIMEOUT','ER_INVALID_JSON_TEXT','ER_DISK_FULL','ER_DUP_ENTRY','ECONNREFUSED','ECONNRESET','ETIMEDOUT','PROTOCOL_CONNECTION_LOST']);
const codigo=e=>[e?.codigo,e?.code].find(x=>CODIGOS.has(x))||'ERROR_NO_CLASIFICADO';
export function diagnosticoTrabajador(registrar,{ahora=Date.now}={}){
 let etapa='INICIO',trabajo=null,desde=ahora(),ultimaDemora=desde;
 const errores=new Map();
 const emitir=(evento,extra={})=>{
  const datos={evento,etapa,...(trabajo?{trabajoId:trabajo.id,tipo:trabajo.tipo}:{}),milisegundos:Math.max(0,ahora()-desde),...extra};
  try{registrar(datos);}catch{/* El diagnóstico nunca detiene la cola. */}
 };
 return {
  emitir,
  etapa(nombre,job=null){etapa=nombre;trabajo=job?{id:job.id,tipo:job.tipo}:null;desde=ahora();ultimaDemora=desde;},
  error(e){
   const c=codigo(e),causa=e?.cause?codigo(e.cause):null,clave=etapa+':'+c+':'+causa+':'+(trabajo?.id||'');
   const ultimo=errores.get(clave);
   if(ultimo!==undefined&&ahora()-ultimo<60000)return;
   // Tamaño acotado incluso si una dependencia devuelve códigos distintos.
   if(errores.size>=100)errores.clear();errores.set(clave,ahora());
   emitir('ERROR',{codigo:c,...(causa?{causa}:{})});
  },
  comprobarDemora(){if(ahora()-ultimaDemora>=60000){ultimaDemora=ahora();emitir('ETAPA_DEMORADA');}}
 };
}
