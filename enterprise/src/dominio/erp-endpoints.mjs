import {SEDES} from './sedes.mjs';

/* Direcciones del ERP por sede. Cada operacion tiene su propio Depot: Ecuador
   publica en ec.itsanet.com y Argentina en ar1.itsanet.com, con rutas
   distintas. Se declaran con IMS_ERP_BASE en la forma SEDE=url, separadas por
   coma; sin declararlas quedan las de Ecuador, que es la operacion existente.

   Solo HTTPS, sin credenciales, sin consulta y sin barra final: el codigo
   concatena '/gettoken' y '/getstock'. */
const PREDETERMINADAS = 'UIO=https://ec.itsanet.com/q_apidepot,GYE=https://ec.itsanet.com/g_apidepot';

function validarUrl(url, sede) {
  let u;
  try { u = new URL(url); } catch { throw Error('IMS_ERP_BASE: ' + sede + ' no tiene una direccion valida.'); }
  if (u.protocol !== 'https:') throw Error('IMS_ERP_BASE: ' + sede + ' debe usar HTTPS.');
  if (u.username || u.password) throw Error('IMS_ERP_BASE: ' + sede + ' no admite credenciales en la direccion.');
  if (u.search || u.hash) throw Error('IMS_ERP_BASE: ' + sede + ' no admite consulta ni fragmento.');
  if (u.pathname.endsWith('/')) throw Error('IMS_ERP_BASE: ' + sede + ' no debe terminar en barra.');
  return u.origin + u.pathname;
}

export function basesDesde(valor, sedes = SEDES) {
  const mapa = {};
  for (const par of String(valor ?? PREDETERMINADAS).split(',')) {
    const texto = par.trim();
    if (!texto) continue;
    const corte = texto.indexOf('=');
    if (corte < 1) throw Error('IMS_ERP_BASE usa la forma SEDE=url, separadas por coma.');
    const sede = texto.slice(0, corte).trim().toUpperCase();
    if (Object.hasOwn(mapa, sede)) throw Error('IMS_ERP_BASE repite la sede ' + sede + '.');
    mapa[sede] = validarUrl(texto.slice(corte + 1).trim(), sede);
  }
  const ajenas = Object.keys(mapa).filter(s => !sedes.includes(s));
  if (ajenas.length) throw Error('IMS_ERP_BASE declara sedes que no existen en esta instalacion: ' + ajenas.join(', '));
  return Object.freeze(mapa);
}

/* Sin IMS_ERP_BASE y con sedes propias, el mapa queda vacio en vez de apuntar
   a Ecuador: es preferible que el ERP se niegue a que consulte otro pais. */
function inicial() {
  const declarado = process.env.IMS_ERP_BASE;
  if (declarado) return basesDesde(declarado);
  const ecuador = basesDesde(PREDETERMINADAS, ['UIO', 'GYE']);
  return Object.freeze(Object.fromEntries(
    Object.entries(ecuador).filter(([sede]) => SEDES.includes(sede))));
}

export const BASES_ERP = inicial();
