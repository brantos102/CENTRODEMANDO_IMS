/* Fuente unica de las sedes habilitadas en esta instalacion.
   Por defecto UIO y GYE, que es la operacion de Ecuador y lo que asumen las
   pruebas. Una instalacion distinta las declara con IMS_SEDES, por ejemplo
   IMS_SEDES=MATRIZ para una casa matriz unica.
   El esquema impone la misma lista con CHECK(sede IN (...)), generado al
   instalar desde este mismo valor. */
const PREDETERMINADAS = 'UIO,GYE';
const FORMATO = /^[A-Z][A-Z0-9]{1,19}$/;

function leer(valor) {
  const lista = String(valor ?? PREDETERMINADAS)
    .split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  if (!lista.length || lista.length > 20) {
    throw Error('IMS_SEDES debe declarar entre 1 y 20 sedes.');
  }
  if (!lista.every(s => FORMATO.test(s))) {
    throw Error('Cada sede en IMS_SEDES usa de 2 a 20 caracteres A-Z y 0-9, empezando por letra.');
  }
  if (new Set(lista).size !== lista.length) {
    throw Error('IMS_SEDES tiene sedes repetidas.');
  }
  return Object.freeze(lista);
}

export const SEDES = leer(process.env.IMS_SEDES);
export const esSede = s => SEDES.includes(s);
export const sedesDesde = leer;           /* para las pruebas */
export const sedesSQL = (lista = SEDES) => lista.map(s => `'${s}'`).join(',');

/* Ajusta el DDL a las sedes declaradas. El esquema del repositorio trae
   CHECK(sede IN ('UIO','GYE')); una instalacion con otra lista lo recibe
   reescrito, para que codigo y base no puedan discrepar. */
const CHECK_SEDE = /sede IN \('UIO','GYE'\)/g;
export function aplicarSedesDDL(ddl, lista = SEDES) {
  const esperado = (String(ddl).match(CHECK_SEDE) || []).length;
  const salida = String(ddl).replace(CHECK_SEDE, `sede IN (${sedesSQL(lista)})`);
  return {ddl: salida, sustituciones: esperado};
}
