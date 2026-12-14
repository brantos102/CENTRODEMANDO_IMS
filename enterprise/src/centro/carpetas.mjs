import {rutaDestino} from '../../public/ruta-destino.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
import {exigir} from './dominio.mjs';
import {SEDES} from '../dominio/sedes.mjs';
export async function asegurarDestino(c,{sede,fechaInicio,clienteId}){
 const [[cli]]=await c.execute('SELECT nombre FROM ims_op_cliente WHERE id=?',[clienteId]);exigir(cli,'SOLICITUD_INVALIDA','Cliente principal no válido.');
 let ruta;try{ruta=rutaDestino(sede,fechaInicio,cli.nombre,SEDES);}catch{exigir(false,'SOLICITUD_INVALIDA','Fecha o destino no válidos.');}
 let padre=null;for(let i=0;i<ruta.length;i++){const id=uuidEstable('cm-destino-v1',[sede,...ruta.slice(1,i+1).map((v,j)=>j===2?clienteId:v)]);const [[prev]]=await c.execute('SELECT padre_id,sede FROM ims_cm_carpeta WHERE id=?',[id]);if(prev)exigir(prev.padre_id===padre&&prev.sede===sede,'SOLICITUD_INVALIDA','La carpeta destino requiere revisión.');else await c.execute('INSERT IGNORE INTO ims_cm_carpeta(id,padre_id,sede,nombre) VALUES (?,?,?,?)',[id,padre,sede,ruta[i]]);padre=id;}
 return {carpetaId:padre,ruta};
}

// Espejo lógico en MySQL: identidad estable por sede e ID Drive, nunca por nombre.
export async function replicarRutaDrive(c,{sede,id,nodos}){
 exigir(SEDES.includes(sede)&&Array.isArray(nodos)&&nodos.length>0&&nodos.length<=12&&nodos.at(-1).id===id,'GOOGLE_CARPETA_NO_AUTORIZADA','Actualiza el árbol para confirmar la ruta del servidor.');
 let padre=null;for(const n of nodos){exigir(/^[A-Za-z0-9_-]{20,120}$/.test(n.id)&&typeof n.nombre==='string'&&n.nombre.length>0&&n.nombre.length<=255,'GOOGLE_CARPETA_NO_AUTORIZADA');const local=uuidEstable('cm-drive-carpeta',[sede,n.id]);await c.execute('INSERT INTO ims_cm_carpeta(id,padre_id,sede,nombre) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE padre_id=VALUES(padre_id),nombre=VALUES(nombre)',[local,padre,sede,n.nombre]);padre=local;}
 return {carpetaId:padre,ruta:nodos.map(n=>n.nombre)};
}
