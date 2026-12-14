/* La lista de sedes llega como argumento: este modulo lo usan el navegador y
   tambien el servidor (src/centro/carpetas.mjs), y cada uno conoce las suyas.
   Un global mutable aqui dejaba al servidor validando contra las de Ecuador. */
export function rutaDestino(sede,fecha,cliente,sedes){
 if(!Array.isArray(sedes)||!sedes.length)throw Error('Sedes no declaradas para resolver el destino.');
 if(!sedes.includes(sede)||!/^\d{4}-\d{2}-\d{2}$/.test(fecha)||new Date(fecha+'T12:00:00Z').toISOString().slice(0,10)!==fecha||!String(cliente||'').trim())throw Error('Selecciona sede, fecha válida y cliente.');
 return [sede,fecha.slice(0,4),fecha.slice(5,7),String(cliente).trim()];
}
