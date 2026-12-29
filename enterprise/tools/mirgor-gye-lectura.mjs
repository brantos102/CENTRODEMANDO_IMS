// Solo lectura. No imprimir el cuerpo, las cabeceras, los errores de Depot ni valores del stock.
import {leerStockERP,soportaJSONExacto} from '../src/conexiones/itsanet.mjs';
import {pathToFileURL} from 'node:url';

// Solo etiquetas de una lista cerrada, nunca datos del proveedor.
function indicios(b){
 const muestra=b.slice(0,8192);
 const html=/<(?:!doctype\s+html|html|head|body|title|br|h1|b|p)(?:[\s/>])/i.test(muestra);
 const xml=/^<\?xml\b|^<(?:string|Error|ArrayOf\w+|soap:Envelope|response|result)\b/i.test(muestra);
 const texto=muestra.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ');
 const patrones={
  ESPERA:/time[ -]?out|timed out|tiempo de espera|tiempo agotado|exceeded.{0,15}time/i,
  PASARELA:/gateway|proxy|upstream|nginx/i,
  AUTORIZACION:/unauthorized|forbidden|denegad|no autoriz|login|token|credencial/i,
  ERROR_SERVIDOR:/internal server error|exception|error interno|service unavailable|fatal error/i,
  SQL:/sqlserver|sqlstate|sql server|sqlclient|deadlock/i,
  BODEGA:/bodega|warehouse/i,
  SIN_STOCK:/sin (stock|existencias)|no hay stock/i,
  ERROR_XML:/<(?:error|fault|soap:fault)\b/i
 };
 return {formato:xml?'INDICIOS_XML':html?'INDICIOS_HTML':'MARCADO_DESCONOCIDO',
  indicios:Object.keys(patrones).filter(k=>patrones[k].test(muestra)||patrones[k].test(texto)),
  codigos:[401,403,404,408,429,500,502,503,504].filter(n=>new RegExp('\\b'+n+'\\b').test(texto))};
}
export function clasificar(body){
 const b=body.trim();
 if(!b)return {motivo:'CUERPO_VACIO'};
 let datos;
 try{datos=JSON.parse(b);}catch{
  return {...(b.startsWith('<')?indicios(b):{}),motivo:b.startsWith('<')?'HTML_O_XML':'JSON_INVALIDO',inicioJSON:/^[\[{]/.test(b),finalJSON:/[\]}]$/.test(b)};
 }
 const tipo=x=>x===null?'null':Array.isArray(x)?'lista':typeof x;
 const filas=Array.isArray(datos)?datos:datos?.Result??datos?.result??datos?.data;
 if(!Array.isArray(filas)){
  let anidada=false;
  if(typeof filas==='string'&&/^\s*\[/.test(filas)){
   try{anidada=Array.isArray(JSON.parse(filas));}catch{}
  }
  return {motivo:'ESTRUCTURA_INESPERADA',raiz:tipo(datos),valor:tipo(filas),anidada,
   campos:['Result','result','data','Data','Rows','rows','error','Error','message','Message'].filter(k=>Object.hasOwn(datos??{},k))};
 }
 const invalida=filas.findIndex(x=>!x||typeof x!=='object'||Array.isArray(x));
 return {motivo:filas.length>100000?'MAS_DE_100000':invalida>=0?'FILA_INVALIDA':'LISTA_JSON',filas:filas.length,
  primeraInvalida:invalida<0?null:invalida+1};
}

export async function probar(userid,password,solicitar=fetch){
 const inicio=Date.now(),r={sede:'GYE',motorExacto:soportaJSONExacto()};
 let cuerpo='';
 try{
  const filas=await leerStockERP({sede:'GYE',userid,password},{fetchImpl:async(url,op)=>{
   const stock=url.endsWith('/getstock');
   r.etapa=stock?'STOCK':'AUTENTICACION';
   delete r.http;
   if(stock){
    r.solicitud='JSON';
    op={...op,headers:{...op.headers,Accept:'application/json'}};
   }
   const resp=await solicitar(url,op);r.http=resp.status;
   if(!stock||!resp.ok)return resp;
   const mime=(resp.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
   r.tipo=['text/html','application/xml','text/xml','application/json','text/plain'].includes(mime)?mime:'OTRO';
   const bloques=[];
   let bytes=0;
   for await(const bloque of resp.body??[]){
    bytes+=bloque.length;r.bytes=bytes;
    if(bytes>24*1024*1024){r.motivo='MAS_DE_24_MIB';throw Error();}
    bloques.push(bloque);
   }
   const buffer=Buffer.concat(bloques);
   cuerpo=buffer.toString('utf8');
   return {ok:true,status:resp.status,headers:resp.headers,body:[buffer]};
  }});
  r.filas=filas.length;
  r.ajenasOSinCodigo=filas.filter(f=>String(f['COD. CLIENTE']??'').trim().toUpperCase()!=='MIRGOR').length;
  r.motivo=filas.length?'LECTURA_OK':'SIN_FILAS';
 }catch(e){
  if(cuerpo){
   Object.assign(r,clasificar(cuerpo));
   if(r.motivo==='LISTA_JSON')r.motivo=r.motorExacto?'FALLO_PARSER_IMS':'MOTOR_SIN_PRECISION';
  }else r.motivo??=e.tiempoAgotadoERP?'TIEMPO_AGOTADO':'FALLO_DE_LECTURA';
 }
 return {...r,segundos:(Date.now()-inicio)/1000};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  let entrada='';for await(const chunk of process.stdin)entrada+=chunk;
  const [u,p]=JSON.parse(entrada);
  console.log(JSON.stringify(await probar(u,p)));
 }catch{console.error('No se pudo ejecutar el diagnóstico.');process.exitCode=1;}
}
