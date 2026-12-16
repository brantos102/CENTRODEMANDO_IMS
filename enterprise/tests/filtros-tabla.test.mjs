/** Filtros de encabezado al estilo de una hoja de calculo. Lo que se prueba
    aqui es la decision de dejar pasar una fila; el panel que la dibuja se
    comprueba en el navegador. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pasaFiltro, compararCelda} from '../public/tablas.mjs';

test('sin filtro pasa todo', () => {
  for (const f of [undefined, null, {texto:'', seleccion:null}])
    assert.equal(pasaFiltro('AV-01-01', f), true);
});

test('seleccion en null es "todos"; la lista vacia es "ninguno"', () => {
  assert.equal(pasaFiltro('BGH', {texto:'', seleccion:null}), true);
  assert.equal(pasaFiltro('BGH', {texto:'', seleccion:[]}), false,
    'destildar todo no puede equivaler a no filtrar: ocultaria el filtro al usuario');
});

test('la seleccion compara el valor normalizado, sin tildes ni mayusculas', () => {
  const f = {texto:'', seleccion:['posicion av-1', 'bgh']};
  assert.equal(pasaFiltro('POSICIÓN AV-1', f), true);
  assert.equal(pasaFiltro('  Bgh ', f), true);
  assert.equal(pasaFiltro('IBM', f), false);
});

test('el texto libre busca dentro del valor y se suma a la seleccion', () => {
  assert.equal(pasaFiltro('AV-01-02-03', {texto:'01-02', seleccion:null}), true);
  assert.equal(pasaFiltro('AV-01-02-03', {texto:'JV2', seleccion:null}), false);
  // ambos a la vez: hay que cumplir los dos
  const f = {texto:'av', seleccion:['av-01']};
  assert.equal(pasaFiltro('AV-01', f), true);
  assert.equal(pasaFiltro('AV-02', f), false, 'el texto coincide pero el valor no esta seleccionado');
  assert.equal(pasaFiltro('JV2-01', {texto:'jv', seleccion:['av-01']}), false);
});

test('un valor vacio es filtrable como cualquier otro', () => {
  assert.equal(pasaFiltro('', {texto:'', seleccion:['']}), true);
  assert.equal(pasaFiltro('', {texto:'', seleccion:['bgh']}), false);
});

test('las cantidades ordenan por su valor, con el formato es-AR', () => {
  assert.equal(compararCelda('9', '10', true) < 0, true);
  // Lo que el orden alfabetico no acierta aunque compare numeros: el punto es
  // separador de miles y la coma es el decimal.
  assert.equal(compararCelda('1.234', '999', true) > 0, true, '1.234 es mil doscientos treinta y cuatro');
  assert.equal(compararCelda('1.234', '999', false) < 0, true, 'alfabeticamente queda al reves');
  assert.equal(compararCelda('1,5', '1,25', true) > 0, true, '1,5 es mayor que 1,25');
  assert.equal(compararCelda('1,5', '1,25', false) < 0, true, 'alfabeticamente queda al reves');
  assert.equal(compararCelda('—', '5', true), compararCelda('—', '5'), 'lo que no es cantidad cae al orden de texto');
});
