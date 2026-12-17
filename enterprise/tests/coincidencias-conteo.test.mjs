/** Un codigo que esta en diecisiete ubicaciones no puede presentarse como
    diecisiete botones identicos: lo que comparten se dice una vez y cada
    opcion se distingue por su ubicacion. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resumirCoincidencias,tituloCoincidencias,filtrarCoincidencias,ordenarCoincidencias} from '../public/coincidencias-conteo.mjs';

const fila=(id,posicion,extra={})=>({id,sku:'PIH048258',cliente:'BGH',posicion,
 categoria:'DISPONIBLE',codigo_cliente_erp:'BGH',serie:'',lote:'',estado_mercancia:'',
 partida:'',despacho:'',abc:'',descripcion:'DARK INOX',...extra});
const CASO=[fila('a','AV-I-24-5'),fila('b','AV-I-20-3'),fila('c','AV-I-29-2')];

test('lo que comparten todas sale del boton y va al encabezado', () => {
  const {comunes,opciones}=resumirCoincidencias(CASO);
  assert.deepEqual(comunes,[['Categoría','DISPONIBLE'],['Cliente ERP','BGH'],['Cliente','BGH'],['Descripción','DARK INOX']]);
  assert.deepEqual(opciones.map(o=>o.distintivos),[[],[],[]],'no queda nada repetido en cada opcion');
  assert.deepEqual(opciones.map(o=>o.posicion),['AV-I-24-5','AV-I-20-3','AV-I-29-2']);
});

test('lo que de verdad distingue si aparece en su opcion', () => {
  const {comunes,opciones}=resumirCoincidencias([
    fila('a','AV-I-24-5',{lote:'L-7'}),fila('b','AV-I-20-3',{lote:'L-8'})]);
  assert.ok(!comunes.some(([e])=>e==='Lote'),'el lote cambia, no es comun');
  assert.deepEqual(opciones.map(o=>o.distintivos),[['Lote: L-7'],['Lote: L-8']]);
});

test('un atributo que nadie trae no se nombra', () => {
  const {comunes,opciones}=resumirCoincidencias(CASO);
  for (const vacio of ['Serie','Lote','Estado','Partida','Despacho','ABC']) {
    assert.ok(!comunes.some(([e])=>e===vacio),vacio+' esta vacio y no se anuncia');
    assert.ok(!opciones.some(o=>o.distintivos.some(d=>d.startsWith(vacio))),vacio);
  }
});

test('la posicion encabeza y nunca se repite entre los distintivos', () => {
  const {opciones}=resumirCoincidencias([fila('a','AV-I-24-5',{lote:'L-7'}),fila('b','AV-I-20-3',{lote:'L-8'})]);
  for (const o of opciones) assert.ok(!o.distintivos.some(d=>d.startsWith('Posición')),o.posicion);
});

test('una linea sin posicion se dice, no se deja en blanco', () => {
  assert.equal(resumirCoincidencias([fila('a',''),fila('b','AV-I-20-3')]).opciones[0].posicion,'Sin posición');
});

test('el encabezado resume el SKU y lo comun, con cuantas hay', () => {
  const t=tituloCoincidencias(CASO);
  assert.equal(t.cuantas,3);
  assert.equal(t.comun,'PIH048258 · DISPONIBLE · BGH · BGH · DARK INOX');
  assert.equal(tituloCoincidencias([]).cuantas,0);
});

test('el filtro busca por ubicacion y por lo distintivo, sin tildes', () => {
  const {opciones}=resumirCoincidencias([fila('a','AV-I-24-5',{lote:'L-7'}),fila('b','JV2-03-01',{lote:'L-8'})]);
  assert.deepEqual(filtrarCoincidencias(opciones,'jv2').map(o=>o.posicion),['JV2-03-01']);
  assert.deepEqual(filtrarCoincidencias(opciones,'l-7').map(o=>o.posicion),['AV-I-24-5']);
  assert.deepEqual(filtrarCoincidencias(opciones,'').map(o=>o.posicion),['AV-I-24-5','JV2-03-01']);
  assert.deepEqual(filtrarCoincidencias(opciones,'nada').length,0);
});

test('las ubicaciones se ordenan por numero, no por texto', () => {
  const {opciones}=resumirCoincidencias([fila('a','AV-I-10-1'),fila('b','AV-I-2-5'),fila('c','AV-I-1-3')]);
  assert.deepEqual(ordenarCoincidencias(opciones).map(o=>o.posicion),['AV-I-1-3','AV-I-2-5','AV-I-10-1']);
});
