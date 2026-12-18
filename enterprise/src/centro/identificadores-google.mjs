/* Identificadores de Google de la operacion: la carpeta raiz de inventarios por
   sede, la plantilla que se copia y el archivo maestro. Lo que trae el codigo
   es lo de Ecuador, que es la instalacion existente; cada operacion declara los
   suyos y asi ninguna escribe en los archivos de la otra. */
import {SEDES} from '../dominio/sedes.mjs';
const ID = /^[A-Za-z0-9_-]{20,120}$/;

/* Lo que trae el codigo: los archivos de Ecuador. Un solo sitio, para que
   ninguna otra parte del sistema los lleve escritos a mano. */
export const RAICES_ECUADOR = Object.freeze({
  UIO: '12QkkKJ61AisU7vsNDqSuw03LGd4MSZFY',
  GYE: '1vClQh7AOD1oeVaThMH-4H6eTROVv3HJr'
});
export const MAESTRO_ECUADOR = '1Cq2AqRVAZJYmj_zs_zg8C63FPrgRBtJHaNcHWXygaPk';
export const PLANTILLA_ECUADOR = '1Y2VZpr-fy6iuZyfX-96N1r9l3WdZOBfFnEV6Y2BHWog';
export const INTERFAZ_ECUADOR = '1DTNYkDGdkTbMsAyUa2xeaMeY3zgk77cgua0Gd7_rJSk';

export function idGoogle(nombre, valor, porOmision) {
  const v = String(valor ?? '').trim() || porOmision;
  if (!ID.test(v)) throw Error(nombre + ' debe ser un identificador de Google de 20 a 120 caracteres.');
  return v;
}

/** Carpetas raiz por sede. Declarado reemplaza el mapa entero: una operacion
    no hereda las carpetas de la otra. */
export function raicesGoogle(valor, porOmision) {
  const crudo = String(valor ?? '').trim();
  if (!crudo) return Object.freeze({...porOmision});
  const mapa = {};
  for (const par of crudo.split(',')) {
    const texto = par.trim();
    if (!texto) continue;
    const corte = texto.indexOf('=');
    if (corte < 1) throw Error('IMS_DRIVE_RAICES usa la forma SEDE=id, separadas por coma.');
    const sede = texto.slice(0, corte).trim(), id = texto.slice(corte + 1).trim();
    if (!SEDES.includes(sede)) throw Error('IMS_DRIVE_RAICES nombra una sede que no existe en esta instalacion: ' + sede + '.');
    if (Object.hasOwn(mapa, sede)) throw Error('IMS_DRIVE_RAICES repite la sede ' + sede + '.');
    if (!ID.test(id)) throw Error('IMS_DRIVE_RAICES: el identificador de ' + sede + ' no es una carpeta de Google.');
    mapa[sede] = id;
  }
  if (!Object.keys(mapa).length) throw Error('IMS_DRIVE_RAICES no declara ninguna sede.');
  return Object.freeze(mapa);
}

/** Sedes autorizadas a copiar la plantilla. Sin declarar, las de Ecuador que
    esta instalacion tenga: en Ecuador son las dos y en otra operacion ninguna,
    porque su plantilla todavia no esta verificada. */
export const SEDES_ECUADOR = Object.freeze(['UIO', 'GYE']);
export function sedesPlantilla(valor, porOmision = SEDES_ECUADOR.filter(s => SEDES.includes(s))) {
  const crudo = String(valor ?? '').trim();
  if (!crudo) return Object.freeze([...porOmision]);
  const lista = crudo.split(',').map(x => x.trim()).filter(Boolean);
  if (!lista.length) throw Error('IMS_PLANTILLA_SEDES no declara ninguna sede.');
  for (const s of lista) if (!SEDES.includes(s)) throw Error('IMS_PLANTILLA_SEDES nombra una sede que no existe en esta instalacion: ' + s + '.');
  if (new Set(lista).size !== lista.length) throw Error('IMS_PLANTILLA_SEDES repite una sede.');
  return Object.freeze(lista);
}

/* Archivos que nunca son un inventario: el maestro, la plantilla y la interfaz.
   El panel no puede referenciarlos. Cada operacion declara los suyos con
   IMS_ARCHIVOS_RESERVADOS, separados por coma; se suman a los que ya se
   deducen de la plantilla y el maestro declarados. */
export function reservadosGoogle(valor, derivados) {
  const extra = String(valor ?? '').split(',').map(x => x.trim()).filter(Boolean);
  for (const id of extra) if (!ID.test(id)) throw Error('IMS_ARCHIVOS_RESERVADOS: ' + id + ' no es un identificador de Google.');
  return Object.freeze([...new Set([...derivados, ...extra])]);
}
