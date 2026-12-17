/** Anular un conteo ya registrado. El servidor exige un motivo de al menos diez
    caracteres y solo admite la operacion de quien tiene permiso de reinicio;
    aqui se comprueba que el motivo se componga con las mismas listas que los
    ajustes y que no se ofrezca anular lo que no se puede. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {motivoAnulacion, puedeAnularse, MINIMO_MOTIVO} from '../public/anular-conteo.mjs';
import {MOTIVOS, JUSTIFICACIONES} from '../public/catalogo-ajustes.mjs';

test('el motivo se compone con el catalogo, igual que un ajuste', () => {
  assert.equal(motivoAnulacion({motivo:'OMISION DE CONTEO', justificacion:'PENDIENTE GESTION ADM'}),
    'OMISION DE CONTEO · PENDIENTE GESTION ADM');
  assert.equal(motivoAnulacion({motivo:'CODIGO CRUZADO', justificacion:'RESUELTO GESTION CLIENTE', nota:'Se conto el pallet vecino'}),
    'CODIGO CRUZADO · RESUELTO GESTION CLIENTE · Se conto el pallet vecino');
});

test('acepta el valor del catalogo aunque venga con tildes o en otra caja', () => {
  assert.equal(motivoAnulacion({motivo:'ubicación errónea', justificacion:'Pendiente Gestion Cliente'}),
    'UBICACION ERRONEA · PENDIENTE GESTION CLIENTE');
});

test('sin motivo o sin justificacion del catalogo no se compone nada', () => {
  for (const caso of [{}, {motivo:'OMISION DE CONTEO'}, {justificacion:'PENDIENTE GESTION ADM'},
                      {motivo:'LO QUE SEA', justificacion:'PENDIENTE GESTION ADM'},
                      {motivo:'OMISION DE CONTEO', justificacion:'PORQUE SI'}]) {
    assert.throws(() => motivoAnulacion(caso), /motivo|justificaci/i, JSON.stringify(caso));
  }
});

test('la nota se normaliza y no puede desbordar el campo del servidor', () => {
  assert.equal(motivoAnulacion({motivo:'OMISION DE CONTEO', justificacion:'PENDIENTE GESTION ADM', nota:'  dos   espacios\n y salto '}),
    'OMISION DE CONTEO · PENDIENTE GESTION ADM · dos espacios y salto');
  assert.throws(() => motivoAnulacion({motivo:'OMISION DE CONTEO', justificacion:'PENDIENTE GESTION ADM', nota:'x'.repeat(1501)}), /larga/);
  // 2000 es el limite del servidor; con la nota al maximo se queda por debajo
  const largo = motivoAnulacion({motivo:MOTIVOS[0], justificacion:JUSTIFICACIONES[0], nota:'x'.repeat(1500)});
  assert.ok(largo.length <= 2000, 'el motivo compuesto cabe en el campo del servidor: ' + largo.length);
});

test('cualquier par del catalogo supera el minimo que pide el servidor', () => {
  for (const m of MOTIVOS) for (const j of JUSTIFICACIONES)
    assert.ok(motivoAnulacion({motivo:m, justificacion:j}).length >= MINIMO_MOTIVO, m + ' / ' + j);
});

const linea = (extra = {}) => ({sku:'000123', posicion:'AV-01-01', conteo_1:null, conteo_2:null, conteo_final:null, ...extra});

test('solo se ofrece anular lo que de verdad se puede anular', () => {
  const permitido = {puedeReiniciar:true, estadoInventario:'EN_PROCESO'};
  assert.equal(puedeAnularse(linea({conteo_1:'5'}), permitido), true);
  assert.equal(puedeAnularse(linea({conteo_1:'0'}), permitido), true, 'un cero confirmado tambien es un conteo');
  assert.equal(puedeAnularse(linea({conteo_final:'5'}), permitido), true);
  assert.equal(puedeAnularse(linea(), permitido), false, 'sin conteos no hay nada que anular');
});

test('sin permiso de reinicio no aparece, aunque el inventario este en proceso', () => {
  assert.equal(puedeAnularse(linea({conteo_1:'5'}), {puedeReiniciar:false, estadoInventario:'EN_PROCESO'}), false);
  assert.equal(puedeAnularse(linea({conteo_1:'5'}), {estadoInventario:'EN_PROCESO'}), false);
});

test('fuera de EN_PROCESO no se anula: el servidor lo rechaza igual', () => {
  for (const estado of ['EN_VALIDACION', 'ENTREGADO', 'CANCELADO', ''])
    assert.equal(puedeAnularse(linea({conteo_1:'5'}), {puedeReiniciar:true, estadoInventario:estado}), false, estado);
});

test('una fila agrupada no se anula: el servidor borra una linea de la base, no un grupo', () => {
  assert.equal(puedeAnularse(linea({conteo_1:'5', agrupada:true, filasOrigen:3}),
    {puedeReiniciar:true, estadoInventario:'EN_PROCESO'}), false);
});
