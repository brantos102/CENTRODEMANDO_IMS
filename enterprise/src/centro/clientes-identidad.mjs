import {normalizar} from '../migracion/modelo.mjs';
export const nombreCliente = nombre => normalizar(nombre)==='HYCITE2' ? 'HYCITE' : String(nombre??'').trim();
export const claveCliente = nombre => normalizar(nombreCliente(nombre));
export const mismosClientes = (a,b) => claveCliente(a)===claveCliente(b);
