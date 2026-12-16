// Raíces operativas confirmadas por sede; nunca se deduce la sede por el cliente.
import {raicesGoogle,RAICES_ECUADOR} from './identificadores-google.mjs';
export const CARPETAS_INVENTARIOS=raicesGoogle(process.env.IMS_DRIVE_RAICES,RAICES_ECUADOR);
export function crearResolverSedeDrive(leer){
 const cache=new Map(),raices=new Map(Object.entries(CARPETAS_INVENTARIOS).map(([s,id])=>[id,s]));
 return async archivo=>{
  const pendientes=[{id:archivo,nivel:0}],vistos=new Set(),sedes=new Set();
  while(pendientes.length){
   const {id,nivel}=pendientes.shift();if(vistos.has(id))continue;vistos.add(id);
   if(raices.has(id)){sedes.add(raices.get(id));continue;}
   if(nivel>=10||vistos.size>40)return null;
   if(!cache.has(id))cache.set(id,Promise.resolve().then(()=>leer(id)).catch(()=>null));
   const f=await cache.get(id);if(!f||f.trashed||!Array.isArray(f.parents))return null;
   for(const padre of f.parents)pendientes.push({id:padre,nivel:nivel+1});
  }
  return sedes.size===1?[...sedes][0]:null;
 };
}
