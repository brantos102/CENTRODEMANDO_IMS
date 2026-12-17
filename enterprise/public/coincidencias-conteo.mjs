/** Cuando un codigo esta en varias existencias hay que elegir cual se cuenta.
 *
 * Repetir en cada boton el SKU, el cliente, la categoria y el cliente ERP deja
 * una pared de botones identicos en la que la unica diferencia -la posicion-
 * queda al final de una linea larga. Aqui se separa lo que comparten todas las
 * candidatas, que se dice una sola vez, de lo que de verdad las distingue.
 */
const ATRIBUTOS = Object.freeze([
  ['posicion', 'Posición'], ['serie', 'Serie'], ['lote', 'Lote'],
  ['estado_mercancia', 'Estado'], ['categoria', 'Categoría'], ['partida', 'Partida'],
  ['despacho', 'Despacho'], ['abc', 'ABC'], ['codigo_cliente_erp', 'Cliente ERP'],
  ['cliente', 'Cliente'], ['descripcion', 'Descripción'],
]);
const valor = v => {
  const s = String(v ?? '').trim();
  return s;
};

/** Separa lo comun de lo distintivo.
 *  comunes: pares [etiqueta, valor] que comparten TODAS las candidatas.
 *  opciones: por candidata, su posicion y solo los atributos que la distinguen.
 */
export function resumirCoincidencias(filas) {
  const rs = Array.isArray(filas) ? filas : [];
  const comunes = [], variables = [];
  for (const [clave, etiqueta] of ATRIBUTOS) {
    const vistos = new Set(rs.map(l => valor(l[clave])));
    if (!rs.length) continue;
    // Un atributo que nadie trae no se nombra ni como comun ni como distintivo.
    if (vistos.size === 1) {
      const unico = [...vistos][0];
      if (unico && clave !== 'posicion') comunes.push([etiqueta, unico]);
    } else variables.push([clave, etiqueta]);
  }
  const opciones = rs.map(l => ({
    id: l.id,
    posicion: valor(l.posicion) || 'Sin posición',
    // La posicion ya encabeza cada opcion: no se repite entre los distintivos.
    distintivos: variables.filter(([k]) => k !== 'posicion' && valor(l[k]))
      .map(([k, etiqueta]) => etiqueta + ': ' + valor(l[k])),
  }));
  return {comunes, opciones};
}

/** Encabezado de una sola linea con lo que todas comparten. */
export function tituloCoincidencias(filas) {
  const rs = Array.isArray(filas) ? filas : [];
  const {comunes} = resumirCoincidencias(rs);
  const sku = rs.length && rs.every(l => valor(l.sku) === valor(rs[0].sku)) ? valor(rs[0].sku) : '';
  const partes = [sku, ...comunes.map(([, v]) => v)].filter(Boolean);
  return {
    cuantas: rs.length,
    comun: partes.join(' · '),
  };
}

/** Filtra las opciones por lo que se escriba, sobre la posicion y los distintivos. */
export function filtrarCoincidencias(opciones, texto) {
  const normalizar = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
  const q = normalizar(texto);
  if (!q) return opciones;
  return opciones.filter(o => normalizar([o.posicion, ...o.distintivos].join(' ')).includes(q));
}

/** Orden natural de posiciones: AV-I-2-5 antes que AV-I-10-1. */
export function ordenarCoincidencias(opciones) {
  const collator = new Intl.Collator('es', {numeric: true, sensitivity: 'base'});
  return [...opciones].sort((a, b) => collator.compare(a.posicion, b.posicion)
    || collator.compare(a.distintivos.join(' '), b.distintivos.join(' ')));
}
