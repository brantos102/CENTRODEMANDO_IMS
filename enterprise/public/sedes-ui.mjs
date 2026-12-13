/* Sedes de esta instalacion para el navegador. El servidor las publica en
   /api/centro/contexto; hasta que responda se usa la lista del repositorio.
   Ninguna pantalla debe traer sedes escritas a mano. */
export let SEDES = ['UIO', 'GYE'];
export function fijarSedes(lista) {
  if (Array.isArray(lista) && lista.length && lista.every(s => typeof s === 'string' && s)) {
    SEDES = lista.map(s => s.trim().toUpperCase());
  }
  return SEDES;
}
