import {cantidadNormalizada,mostrarCantidad} from './modelo.mjs';
let base;
const abrir=()=>base??=new Promise((resolve,reject)=>{const r=indexedDB.open('ims_borradores_wms_v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('filas',{keyPath:'clave'});r.onsuccess=()=>resolve(r.result);r.onerror=r.onblocked=()=>reject(Error('No se pudo abrir el resguardo de borradores.'));});
export function sumarLectura(actual,entrada='1'){const normal=cantidadNormalizada(entrada||'1'),entero=s=>{const [a,b='']=s.split('.');return BigInt(a)*1000000000n+BigInt(b.padEnd(9,'0'));};if(entero(normal)!==1000000000n)return normal;const n=entero(cantidadNormalizada(actual||'0'))+1000000000n;return mostrarCantidad(cantidadNormalizada(String(n/1000000000n)+'.'+String(n%1000000000n).padStart(9,'0')));}
export async function guardarBorrador(r){const db=await abrir(),dato={...r,clave:[r.actorId,r.inventarioId,r.lineaId].join(':')};return new Promise((resolve,reject)=>{const t=db.transaction('filas','readwrite');t.objectStore('filas').put(dato);t.oncomplete=()=>resolve(dato);t.onerror=()=>reject(Error('No se pudo resguardar el borrador.'));});}
export async function leerBorradores(actorId,inventarioId){const db=await abrir();return new Promise((resolve,reject)=>{const t=db.transaction('filas','readonly'),r=t.objectStore('filas').getAll();r.onsuccess=()=>resolve(r.result.filter(x=>x.actorId===actorId&&x.inventarioId===inventarioId));r.onerror=()=>reject(Error('No se pudieron consultar los borradores.'));});}
export async function retirarBorrador(actorId,inventarioId,lineaId){const db=await abrir();return new Promise((resolve,reject)=>{const t=db.transaction('filas','readwrite');t.objectStore('filas').delete([actorId,inventarioId,lineaId].join(':'));t.oncomplete=resolve;t.onerror=()=>reject(Error('La captura está confirmada; no se pudo retirar el borrador local.'));});}

// Cada lectura conserva sus datos al pulsar Registrar; una petición en curso no la descarta.
export function crearColaLecturas(){let cola=Promise.resolve();return {agregar(fn){const p=cola.catch(()=>{}).then(fn);cola=p;return p;},terminar(){return cola.catch(()=>{});}};}

// Una serie leída confirma una unidad; un SKU con cantidad 1 acumula sin avanzar de etapa.
export function politicaLectura({serie='',cantidadEntrada='1',anterior='0'}){
 const serial=String(serie||'').trim();
 if(serial&&!['0','N/A'].includes(serial.toUpperCase()))return {cantidad:'1',guardar:true,serie:true};
 const normal=cantidadNormalizada(cantidadEntrada),esUnidad=mostrarCantidad(normal)==='1';
 return {cantidad:esUnidad?sumarLectura(anterior,'1'):normal,guardar:!esUnidad,serie:false};
}
