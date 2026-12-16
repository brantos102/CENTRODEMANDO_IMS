/* El maestro de posiciones de Depot trae la ciudad, no la sede. Ecuador
   mapeaba QUITO y GUAYAQUIL escritos a mano, asi que el maestro de Argentina
   se rechazaba entero con "Ciudad no reconocida". */
import {test} from 'node:test';
import assert from 'node:assert/strict';
const {ciudadesSede, analizarCatalogo, CIUDADES_ECUADOR} = await import('../public/catalogos-csv.mjs');

const CAB = ['posicion_id','posicion_cod','bodega','calle','columna','nivel','profundidad','cod_cliente',
 'status_ocupacion','tipo_pos','almacen','ciudad','pos_lockeada','orden_picking','orden_locator',
 'largo','ancho','alto','volumen','peso','picking','abastecible','bestfit','bestfit_permite_abast',
 'pcj_ocupacion','categoria'];
const fila = ciudad => ['1','AV-I-22-4','DEPOSITO DEFAULT','I','22','4','1','BGH','OCUPADA','RACK','AV',
 ciudad,'NO','1','1','120','100','150','1.8','0','SI','SI','SI','SI','50','VARIOS'];
const csv = ciudad => [CAB.join(';'), fila(ciudad).join(';')].join('\n');

test('sin declarar nada, la equivalencia es la de Ecuador', () => {
  assert.deepEqual(ciudadesSede(undefined), CIUDADES_ECUADOR);
  assert.deepEqual(ciudadesSede(''), {QUITO: 'UIO', GUAYAQUIL: 'GYE'});
  const r = analizarCatalogo(csv('QUITO'), 'WTW');
  assert.equal(r.formato, 'DEPOT_POS_V1');
  assert.equal(r.filas[0].sede, 'UIO');
  assert.equal(analizarCatalogo(csv('GUAYAQUIL'), 'WTW').filas[0].sede, 'GYE');
});

test('una ciudad no declarada se rechaza, nunca se adivina la sede', () => {
  assert.throws(() => analizarCatalogo(csv('BUENOS AIRES'), 'WTW'), /Ciudad no reconocida/);
  // y el mensaje dice cual es, para poder declararla
  try { analizarCatalogo(csv('BUENOS AIRES'), 'WTW'); } catch (e) { assert.match(e.message, /BUENOS AIRES/); }
});

test('declarada, el maestro de otra operacion se lee entero', () => {
  const ciudades = ciudadesSede('BUENOS AIRES=MATRIZ');
  assert.deepEqual(ciudades, {'BUENOS AIRES': 'MATRIZ'});
  const r = analizarCatalogo(csv('BUENOS AIRES'), 'WTW', {ciudades});
  assert.equal(r.filas[0].sede, 'MATRIZ');
  assert.equal(r.filas[0].posicion, 'AV-I-22-4');
  assert.equal(r.filas[0].calle, 'I');
  assert.equal(r.filas[0].nivel, '4');
  // declarar reemplaza: Ecuador deja de valer en esa instalacion
  assert.throws(() => analizarCatalogo(csv('QUITO'), 'WTW', {ciudades}), /Ciudad no reconocida/);
  // y es indiferente a mayusculas y espacios
  assert.deepEqual(ciudadesSede(' buenos aires = matriz '), {'BUENOS AIRES': 'MATRIZ'});
});

test('una equivalencia mal escrita se detiene al declararla', () => {
  for (const malo of ['BUENOS AIRES', 'BUENOS AIRES=', '=MATRIZ', ','])
    assert.throws(() => ciudadesSede(malo), undefined, 'debe rechazar ' + malo);
  assert.throws(() => ciudadesSede('QUITO=UIO,QUITO=GYE'), /repite/);
  assert.deepEqual(ciudadesSede('QUITO=UIO,GUAYAQUIL=GYE,BUENOS AIRES=MATRIZ'),
                   {QUITO: 'UIO', GUAYAQUIL: 'GYE', 'BUENOS AIRES': 'MATRIZ'});
});

test('el servidor pasa su propia equivalencia al leer el maestro', async () => {
  const {readFile} = await import('node:fs/promises');
  const fuente = await readFile(new URL('../src/centro/catalogos.mjs', import.meta.url), 'utf8');
  // si no la pasa, el maestro de otra operacion se rechaza aunque este declarada
  assert.match(fuente, /analizarCatalogo\(d\.texto,\s*s\.tipo,\s*\{ciudades:\s*CIUDADES_SEDE\}\)/);
  assert.match(fuente, /CIUDADES_SEDE\s*=\s*ciudadesSede\(process\.env\.IMS_CIUDAD_SEDE\)/);
  const {CIUDADES_SEDE} = await import('../src/centro/catalogos.mjs');
  assert.deepEqual(CIUDADES_SEDE, CIUDADES_ECUADOR);
});
