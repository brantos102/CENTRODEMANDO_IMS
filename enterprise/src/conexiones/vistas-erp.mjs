import {diagnosticarStock,opcionesAlcance,filtrarAlcance} from '../../public/stock-csv.mjs';
import {createHash} from 'node:crypto';
import {ErrorAuth} from '../auth/credenciales.mjs';
import {leerStockERP,normalizarStockERP} from './itsanet.mjs';
import {decimal,textoDecimal} from '../dominio/analisis-wms.mjs';
import {metadatosConexionesERP} from './registro-runtime.mjs';
const exigir=(v,codigo='SOLICITUD_INVALIDA',mensaje='Selección ERP inválida.',status=400)=>{if(!v)throw new ErrorAuth(codigo,mensaje,status);};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const canon=v=>String(v??'').trim().toUpperCase();
function lista(v){
 exigir(Array.isArray(v)&&v.length<=500);const r=v.map(s=>{exigir(typeof s==='string'&&s.trim()&&[...s].length<=255&&!/[\x00-\x1f\x7f]/.test(s));return canon(s);});
 return [...new Set(r)].sort();
}
export function seleccionERP(s,conexiones){
 exigir(s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).every(k=>['consultaId','sede','referencias','modo','skus','posiciones','incluirVariantes','alcance','categorias','estados'].includes(k))&&UUID.test(s.consultaId)&&['UIO','GYE'].includes(s.sede));
 exigir(['SKU','POSICIONES'].includes(s.modo)&&typeof s.incluirVariantes==='boolean'&&Array.isArray(s.referencias)&&s.referencias.length<=64);
 exigir(s.alcance===undefined||s.alcance==='CUENTAS');
 const skus=lista(s.skus),posiciones=lista(s.posiciones),categorias=s.categorias===undefined?[]:lista(s.categorias),estados=s.estados===undefined?[]:lista(s.estados);
 exigir(s.modo==='SKU'?posiciones.length===0:skus.length===0&&posiciones.length>0&&!s.incluirVariantes);
 const disponibles=conexiones.filter(c=>c.sede===s.sede),refs=s.referencias;
 exigir(refs.every(r=>typeof r==='string'&&/^[a-f0-9]{24}$/.test(r)&&disponibles.some(c=>c.referencia===r))&&new Set(refs).size===refs.length);
 // Por posiciones se recorren TODAS las cuentas habilitadas de la sede.
 const elegidas=s.modo==='POSICIONES'&&s.alcance!=='CUENTAS'?disponibles:disponibles.filter(c=>refs.includes(c.referencia));
 exigir(elegidas.length>0);
 return {consultaId:s.consultaId,sede:s.sede,...(s.alcance?{alcance:s.alcance}:{}),modo:s.modo,skus,posiciones,...(categorias.length?{categorias}:{}),...(estados.length?{estados}:{}),incluirVariantes:s.incluirVariantes,referencias:elegidas.map(c=>c.referencia).sort()};
}
export function filaSeleccionadaERP(r,s){
 if(s.categorias?.length&&!s.categorias.includes(canon(r['CAT. LOG.'])||'SIN DATO'))return false;if(s.estados?.length&&!s.estados.includes(canon(r['EST. MERC.'])||'SIN DATO'))return false;
 if(s.modo==='SKU'){const sku=canon(r['COD. PRODUCTO']);return !s.skus.length||s.skus.some(k=>sku===k||s.incluirVariantes&&sku.startsWith(k));}
 const pos=['NAVE','CALLE','COLUMNA','NIVEL'].map(k=>String(r[k]??'').trim()).filter(Boolean).join('-');
 return s.posiciones.includes(canon(pos));
}
/** Caché temporal de consultas de solo lectura, ligada al actor y a su sede.
 * Una extracción a la vez; sin conexiones SQL retenidas durante peticiones ERP. */
export function motivoExtraccion(e){
 const etapa={AUTENTICACION:'autenticación',LECTURA_STOCK:'lectura del stock',FORMATO_STOCK:'validación del stock'}[e.etapaERP];
 if(!etapa)return 'No se pudo completar la extracción.';
 if(e.tiempoAgotadoERP)return 'Depot superó los '+(e.etapaERP==='AUTENTICACION'?20:90)+' segundos de espera durante la '+etapa+'.';
 if(Number.isInteger(e.httpERP)&&e.httpERP>=300&&e.httpERP<=599)return 'Depot respondió HTTP '+e.httpERP+' durante la '+etapa+'.';
 if(e.excesoERP)return 'La respuesta de Depot superó el tamaño permitido durante la '+etapa+'.';
 if(e.etapaERP==='FORMATO_STOCK')return 'Revisa el formato del stock y el límite de 100.000 filas de Depot.';
 return 'Falló la '+etapa+' de Depot.';
}
export function crearGestorVistasERP({conexiones,fetchImpl=fetch,ahora=Date.now,ttlMs=3600000,maxFilas=100000,maxBytes=16*1024*1024,presupuestoMs=240000}){
 const trabajos=new Map();let ejecutando=false;
 const limpiar=()=>{for(const [id,j] of trabajos)if(j.expira<=ahora())trabajos.delete(id);};
 const buscar=(actor,id)=>{exigir(UUID.test(id));limpiar();const j=trabajos.get(id);exigir(j&&j.actor===actor,'ERP_CONSULTA_VENCIDA','La consulta no está disponible. Extrae nuevamente el stock.',410);return j;};
 const estado=j=>({consultaId:j.id,sede:j.seleccion.sede,estado:j.estado,creadaEn:j.fecha,expiraEn:new Date(j.expira).toISOString(),progreso:{...j.progreso},...(j.error?{error:j.error}:{}),...(j.resultado?{totales:j.resultado.totales,cuentas:j.resultado.cuentas,diagnostico:j.resultado.diagnostico}:{}),soloPrevisualizacion:true});
 async function extraer(j,autorizar){
  const filas=[],cuentas=[],diagnostico=[];let unidades=0n,bytes=0;
  try{
   for(const ref of j.seleccion.referencias){
    exigir(ahora()-j.inicio<presupuestoMs,'ERP_NO_DISPONIBLE','La extracción excedió su presupuesto. Reduce las cuentas o los filtros.',503);
    await autorizar(j.seleccion.sede);
    const c=conexiones.find(c=>c.referencia===ref);j.progreso.cuentaActual=c.etiqueta;
    const raw=await leerStockERP(c,{fetchImpl});
    // Si la cuenta cambia de composición, no adivinar nuevos clientes.
    exigir(raw.every(r=>c.codigosCliente.includes(canon(r['COD. CLIENTE']))),'ERP_CUENTA_CAMBIO','Una cuenta devuelve códigos no asociados. Revisa la configuración de la cuenta.',409);
    const candidatas=raw.filter(r=>filaSeleccionadaERP(r,{...j.seleccion,incluirVariantes:true,categorias:[],estados:[]}));
    diagnostico.push({cuenta:c.etiqueta,cliente:c.clienteNombre,...diagnosticarStock(candidatas.map(r=>({sku:r['COD. PRODUCTO'],depot:r.CANTIDAD,categoria:r['CAT. LOG.'],estadoMercancia:r['EST. MERC.']})),j.seleccion.skus)});
    let n=0,total=0n,seleccionadas=0;
    for(const codigo of c.codigosCliente){
     const origen=raw.filter(r=>canon(r['COD. CLIENTE'])===codigo&&filaSeleccionadaERP(r,j.seleccion));seleccionadas+=origen.length;
     const normalizado=normalizarStockERP(origen,{clienteId:c.clienteId??'00000000-0000-0000-0000-000000000001',codigosCliente:[codigo]});
     for(const r of normalizado.filas){
      const fila={...r,numero:filas.length+1,clienteId:c.clienteId,clienteNombre:c.clienteNombre,cuenta:c.etiqueta,referencia:c.referencia,codigoClienteERP:codigo};
      bytes+=Buffer.byteLength(JSON.stringify(fila));exigir(filas.length<maxFilas&&bytes<=maxBytes,'ERP_LIMITE_EXCEDIDO','La selección es demasiado grande. Filtra por SKU o posiciones.',413);
      filas.push(fila);n++;total+=decimal(r.depot);
     }
    }
    unidades+=total;cuentas.push({referencia:ref,etiqueta:c.etiqueta,clienteNombre:c.clienteNombre,codigosCliente:[...c.codigosCliente],filasRecibidas:raw.length,filasSeleccionadas:seleccionadas,lineas:n,unidades:textoDecimal(total)});
    j.progreso.completadas++;
   }
   await autorizar(j.seleccion.sede);
   j.resultado={filas,cuentas,diagnostico,totales:{lineas:filas.length,unidades:textoDecimal(unidades),cuentas:cuentas.length}};j.estado='LISTA';j.expira=ahora()+ttlMs;j.bytes=bytes;
  }catch(e){
   j.resultado=null;j.estado='ERROR';
   j.error={codigo:['ERP_LIMITE_EXCEDIDO','ERP_CUENTA_CAMBIO','SIN_PERMISO','NO_AUTENTICADO'].includes(e.codigo)?e.codigo:'ERP_NO_DISPONIBLE',mensaje:motivoExtraccion(e)+' No se crearon inventarios ni se publicaron resultados parciales.'};
  }finally{ejecutando=false;}
 }
 function aplicar(j,filtros){
  exigir(j.estado==='LISTA','ERP_SIN_STOCK','Espera a que termine la extracción.',409);
  if(filtros===undefined)return j.resultado;
  let filas;
  try{filas=filtrarAlcance(j.resultado.filas,filtros);}catch{exigir(false,'SOLICITUD_INVALIDA','Revisa los filtros de stock. Máximo 500 valores por campo.');}
  const grupos=new Map(j.resultado.cuentas.map(c=>[c.referencia,[]]));
  for(const f of filas)grupos.get(f.referencia).push(f);
  let total=0n;
  const diagnostico=[],cuentas=j.resultado.cuentas.map(c=>{
   const fs=grupos.get(c.referencia),unidades=fs.reduce((s,f)=>s+decimal(f.depot),0n);
   total+=unidades;
   diagnostico.push({cuenta:c.etiqueta,cliente:c.clienteNombre,...diagnosticarStock(fs,j.seleccion.skus)});
   return {...c,lineas:fs.length,unidades:textoDecimal(unidades)};
  });
  return {filas,diagnostico,cuentas,totales:{lineas:filas.length,unidades:textoDecimal(total),cuentas:cuentas.length}};
 }
 return {
  actualizarConexiones(nuevas){conexiones=nuevas;},
  liberar(actor,id){const j=trabajos.get(id);if(j?.actor===actor&&j.estado==="LISTA")trabajos.delete(id);},
  listar(sedes){return metadatosConexionesERP(conexiones.filter(c=>sedes.includes(c.sede)));},
  iniciar(actor,solicitud,autorizar){
   const seleccion=seleccionERP(solicitud,conexiones),digest=createHash('sha256').update(JSON.stringify(seleccion)).digest('hex');limpiar();
   const previa=trabajos.get(seleccion.consultaId);
   if(previa){exigir(previa.actor===actor&&previa.digest===digest,'OPERACION_REUTILIZADA','La consulta ya pertenece a otra selección.',409);return estado(previa);}
   exigir(!ejecutando,'ERP_OCUPADO','Hay una extracción ERP en curso. Intenta de nuevo al terminar.',429);
   const reservados=[...trabajos.values()].reduce((s,j)=>s+(j.estado==='CONSULTANDO'?maxBytes:j.bytes||0),0);
   exigir(trabajos.size<32&&reservados<=maxBytes,'ERP_OCUPADO','Hay consultas de stock reservadas. Reintenta más tarde.',429);
   const j={id:seleccion.consultaId,actor,digest,seleccion,fecha:new Date(ahora()).toISOString(),inicio:ahora(),expira:ahora()+ttlMs,estado:'CONSULTANDO',progreso:{completadas:0,total:seleccion.referencias.length,cuentaActual:null},resultado:null,error:null};
   trabajos.set(j.id,j);ejecutando=true;
   void Promise.resolve().then(()=>extraer(j,autorizar));
   return estado(j);
  },
  sede(actor,id){return buscar(actor,id).seleccion.sede;},
  previsualizar(actor,id,filtros){
   const j=buscar(actor,id),r=aplicar(j,filtros);
   return {...estado(j),...r,filas:r.filas.slice(0,15)};
  },
  paraCrear(actor,id,filtros){const j=buscar(actor,id),r=aplicar(j,filtros);exigir(r.filas.length>0,'ERP_SIN_STOCK','Revisa una consulta completa con stock antes de crear el inventario.',409);return {consultaId:j.id,sede:j.seleccion.sede,creadaEn:j.fecha,seleccion:filtros?{...j.seleccion,filtros}:j.seleccion,...r};},
  consultar(actor,id,desde=0,conOpciones=false){const j=buscar(actor,id);exigir(Number.isInteger(desde)&&desde>=0&&desde<=maxFilas);const r=estado(j);if(j.resultado){if(conOpciones==='saldos')return {...r,saldos:saldosSku(j.resultado.filas),ubicaciones:saldosSku(j.resultado.filas,true)};if(conOpciones)r.opciones=opcionesAlcance(j.resultado.filas);r.filas=j.resultado.filas.slice(desde,desde+50);r.siguiente=desde+50<j.resultado.filas.length?desde+50:null;}return r;}
 };
}

export function saldosSku(filas,detalle=false){
 const mapa=new Map();
 for(const f of filas){
  const sku=canon(f.sku),posicion=detalle?String(f.posicion??"").trim():"",clave=JSON.stringify([sku,f.unidad,posicion]);
  const r=mapa.get(clave)??{sku,unidad:f.unidad,total:0n,...(detalle?{posicion}:{})};
  r.total+=decimal(f.depot);mapa.set(clave,r);
 }
 return [...mapa.values()].map(r=>({...r,total:textoDecimal(r.total)}));
}
