// Solo lectura. No imprimir el cuerpo, las cabeceras, los errores de Depot ni valores del stock.
import {leerStockERP,soportaJSONExacto} from '../src/conexiones/itsanet.mjs';
import {pathToFileURL} from 'node:url';

export function clasificar(body){
 const b=body.trim();
 if(!b)return {motivo:'CUERPO_VACIO'};
 let datos;
 try{datos=JSON.parse(b);}catch{
  return {motivo:b.startsWith('<')?'HTML_O_XML':'JSON_INVALIDO',inicioJSON:/^[\[{]/.test(b),finalJSON:/[\]}]$/.test(b)};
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
   const resp=await solicitar(url,op);r.http=resp.status;
   if(!stock||!resp.ok)return resp;
   r.tipo=(resp.headers.get('content-type')||'').includes('json')?'JSON':'OTRO';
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
