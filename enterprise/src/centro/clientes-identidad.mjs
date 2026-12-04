import {normalizar} from '../migracion/modelo.mjs';
export const nombreCliente = nombre => normalizar(nombre)==='HYCITE2' ? 'HYCITE' : String(nombre??'').trim();
export const claveCliente = nombre => normalizar(nombreCliente(nombre));
export const mismosClientes = (a,b) => claveCliente(a)===claveCliente(b);
export function candidatosCliente(clientes,nombre){
 const equivalentes=clientes.filter(c=>mismosClientes(c.nombre,nombre));
 if(claveCliente(nombre)!=='HYCITE')return equivalentes;
 const canonicos=equivalentes.filter(c=>normalizar(c.nombre)==='HYCITE');
 return canonicos.length?canonicos:equivalentes;
}
