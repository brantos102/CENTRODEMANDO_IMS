import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {setTimeout as esperar} from 'node:timers/promises';
import {crearGestorVistasERP} from '../src/conexiones/vistas-erp.mjs';
import {clasificar} from './mirgor-gye-lectura.mjs';

// Solo en memoria. La conexión corresponde a la cuenta GYE confirmada en IMS.
export async function validar(userid,password,solicitar=fetch){
 const c={userid,password,sede:'GYE',etiqueta:'MIRGOR',clienteNombre:'MIRGOR',
  clienteId:'328d8805-bd94-83e6-98b7-3257fc3982be',codigosCliente:['MIRGOR'],
  referencia:'29c05424421e718ca396441b'};
 const salida={utc:new Date().toISOString(),sede:c.sede};
 const fetchImpl=async(url,op)=>{
  const etapa=url.endsWith('/getstock')?'stock':'token';
  const d=salida[etapa]={},inicio=Date.now();
  try{
   const r=await solicitar(url,op);
   d.http=r.status;
   if(etapa==='token'||!r.ok)return r;
   const mime=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
   d.tipo=['application/json','text/html','text/xml','text/plain','application/xml'].includes(mime)?mime:'otro';
   const partes=[];d.bytes=0;
   for await(const chunk of r.body??[]){
    d.bytes+=chunk.length;
    if(d.bytes>24*1024*1024){d.exceso=true;throw Error();}
    partes.push(chunk);
   }
   if(d.bytes<8192){
    const b=Buffer.concat(partes).toString('utf8').trim();
    if(b.startsWith('<'))Object.assign(d,clasificar(b));
   }
   return {ok:true,status:r.status,headers:r.headers,body:partes};
  }finally{d.ms=Date.now()-inicio;}
 };
 const actor=randomUUID(),consultaId=randomUUID();
 const g=crearGestorVistasERP({conexiones:[c],fetchImpl});
 g.iniciar(actor,{consultaId,sede:c.sede,referencias:[c.referencia],modo:'SKU',skus:[],posiciones:[],incluirVariantes:true},async sede=>{if(sede!=='GYE')throw Error();});
 for(;;){
  const r=g.consultar(actor,consultaId);
  if(r.estado==='CONSULTANDO'){await esperar(100);continue;}
  if(r.estado==='LISTA'){
   salida.resultado=r.totales.lineas?'MIRGOR_VALIDADO':'SIN_FILAS';
   salida.recibidas=r.cuentas[0].filasRecibidas;
   salida.lineas=r.totales.lineas;
   salida.unidades=r.totales.unidades;
  }else{
   salida.resultado=salida.stock?.motivo||r.error.codigo;
   salida.etapa=r.error.mensaje;
   if(salida.stock?.motivo)delete salida.etapa;
  }
  return salida;
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  let entrada='';for await(const chunk of process.stdin)entrada+=chunk;
  const [u,p]=JSON.parse(entrada);
  console.log(JSON.stringify(await validar(u,p)));
 }catch{console.error('Prueba incompleta.');process.exitCode=1;}
}
