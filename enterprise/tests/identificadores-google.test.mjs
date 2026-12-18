/* Los archivos de Google de cada operacion. Sin declarar nada quedan los de
   Ecuador, que es la instalacion existente; declarados, Argentina no puede
   tocar ni la carpeta, ni la plantilla, ni el maestro de Ecuador. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
process.env.IMS_SEDES ??= 'UIO,GYE';
const {idGoogle, raicesGoogle, sedesPlantilla, RAICES_ECUADOR, MAESTRO_ECUADOR, PLANTILLA_ECUADOR} = await import('../src/centro/identificadores-google.mjs');

const {UIO, GYE} = RAICES_ECUADOR;
const BASE = {UIO, GYE};

test('sin declarar nada quedan las carpetas y los archivos de Ecuador', () => {
  assert.deepEqual(raicesGoogle(undefined, BASE), BASE);
  assert.deepEqual(raicesGoogle('', BASE), BASE);
  assert.deepEqual(raicesGoogle('   ', BASE), BASE);
  assert.equal(idGoogle('X', undefined, UIO), UIO);
  assert.equal(idGoogle('X', '', UIO), UIO);
  assert.deepEqual(sedesPlantilla(undefined), ['UIO', 'GYE']);
});

test('declarado reemplaza el mapa entero: no se heredan carpetas ajenas', () => {
  const r = raicesGoogle('UIO=' + GYE, BASE);
  assert.deepEqual(r, {UIO: GYE}, 'declarar una sede no conserva las demas');
  assert.equal(Object.hasOwn(r, 'GYE'), false);
  assert.equal(Object.isFrozen(r), true);
});

test('solo se declaran sedes que existen en la instalacion', () => {
  assert.throws(() => raicesGoogle('MATRIZ=' + UIO, BASE), /no existe en esta instalacion/);
  assert.throws(() => sedesPlantilla('MATRIZ'), /no existe en esta instalacion/);
  assert.deepEqual(sedesPlantilla('UIO,GYE'), ['UIO', 'GYE']);
  assert.throws(() => sedesPlantilla('UIO,UIO'), /repite/);
  assert.throws(() => sedesPlantilla(','), /no declara ninguna sede/);
});

test('un identificador que no es de Google se detiene al arrancar', () => {
  for (const malo of ['corto', 'con espacio aqui dentro', 'a'.repeat(121), 'id/con/barras', 'id.con.puntos'])
    assert.throws(() => idGoogle('IMS_X', malo, UIO), /identificador de Google/, 'debe rechazar ' + malo);
  for (const malo of ['UIO=corto', 'UIO', 'UIO=', '=' + UIO, 'UIO=' + UIO + ',UIO=' + GYE])
    assert.throws(() => raicesGoogle(malo, BASE), undefined, 'debe rechazar ' + malo);
  // y uno valido pasa
  assert.equal(idGoogle('IMS_X', '1jsu2_sX6ZuvvVDCtKu3T-BSUohJz7-rRSuMXBVa-Wpg', UIO),
               '1jsu2_sX6ZuvvVDCtKu3T-BSUohJz7-rRSuMXBVa-Wpg');
});

test('los modulos exponen lo de Ecuador mientras no se declare otra cosa', async () => {
  const o = await import('../src/centro/origen-drive.mjs');
  const h = await import('../src/centro/google-hojas.mjs');
  const p = await import('../src/centro/plantilla-operativa.mjs');
  assert.deepEqual(o.CARPETAS_INVENTARIOS, BASE);
  assert.equal(h.MAESTRO_UIO, MAESTRO_ECUADOR);
  assert.equal(p.PLANTILLA_UIO, PLANTILLA_ECUADOR);
  assert.deepEqual(p.SEDES_PLANTILLA, ['UIO', 'GYE']);
  // y ningun modulo conserva esos identificadores escritos a mano en otro sitio
  const {readFile, readdir} = await import('node:fs/promises');
  const dir = new URL('../src/centro/', import.meta.url);
  const sueltos = [];
  for (const n of (await readdir(dir)).filter(x => x.endsWith('.mjs') && x !== 'identificadores-google.mjs')) {
    const t = await readFile(new URL(n, dir), 'utf8');
    for (const id of [UIO, GYE, MAESTRO_ECUADOR, PLANTILLA_ECUADOR]) if (t.includes(id)) sueltos.push(n + ' -> ' + id);
  }
  assert.deepEqual(sueltos, [], 'estas carpetas siguen escritas a mano fuera del modulo declarable');
});

test('los archivos reservados salen de lo declarado, no de una lista fija', async () => {
  const {reservadosGoogle, INTERFAZ_ECUADOR} = await import('../src/centro/identificadores-google.mjs');
  const {ARCHIVOS_RESERVADOS} = await import('../src/centro/google-hojas.mjs');
  // sin declarar nada: el maestro, la plantilla y la interfaz de Ecuador
  assert.deepEqual([...ARCHIVOS_RESERVADOS].sort(),
                   [MAESTRO_ECUADOR, PLANTILLA_ECUADOR, INTERFAZ_ECUADOR].sort());
  // declarados, se suman sin repetir
  const d = reservadosGoogle(UIO + ',' + GYE + ',' + UIO, [MAESTRO_ECUADOR]);
  assert.deepEqual([...d], [MAESTRO_ECUADOR, UIO, GYE]);
  assert.equal(Object.isFrozen(d), true);
  assert.deepEqual([...reservadosGoogle('', [MAESTRO_ECUADOR])], [MAESTRO_ECUADOR]);
  assert.throws(() => reservadosGoogle('corto', [MAESTRO_ECUADOR]), /no es un identificador de Google/);
});

test('el panel no puede referenciar el maestro, la plantilla ni la interfaz', async () => {
  const {interpretarPanelGoogle, ARCHIVOS_RESERVADOS} = await import('../src/centro/google-hojas.mjs');
  const fila = id => ['CLIENTE', {hyperlink: 'https://docs.google.com/spreadsheets/d/' + id + '/edit'},
                      id, '', '', 'UIO', 'EN PROCESO'];
  const cab = ['CLIENTE', 'LINK', 'ID', 'INICIO', 'FIN', 'SEDE', 'ESTADO'];
  // un archivo cualquiera se interpreta
  const ok = interpretarPanelGoogle([cab, fila(UIO)]);
  assert.equal(ok.length, 1);
  assert.equal(ok[0].archivo, UIO);
  // y uno reservado se rechaza, uno por uno
  for (const id of ARCHIVOS_RESERVADOS)
    assert.throws(() => interpretarPanelGoogle([cab, fila(id)]),
                  e => e.codigo === 'GOOGLE_REFERENCIA_INVALIDA',
                  'debe rechazar el archivo reservado ' + id);
});

test('abrir la plantilla a otra sede exige declarar su propia plantilla', async () => {
  const {execFileSync} = await import('node:child_process');
  const corre = env => {
    try {
      execFileSync(process.execPath, ['--input-type=module', '-e',
        "await import('./src/centro/plantilla-operativa.mjs')"],
        {env: {...process.env, ...env}, stdio: 'pipe'});
      return 'ARRANCA';
    } catch (e) { return String(e.stderr || '').includes('IMS_PLANTILLA_INVENTARIO') ? 'SE DETIENE' : 'OTRO ERROR'; }
  };
  // Ecuador, sin declarar nada: arranca igual que siempre
  assert.equal(corre({IMS_SEDES: 'UIO,GYE', IMS_PLANTILLA_SEDES: '', IMS_PLANTILLA_INVENTARIO: ''}), 'ARRANCA');
  // otra sede sin su plantilla: el servicio no arranca, para no clonar la de Ecuador
  assert.equal(corre({IMS_SEDES: 'MATRIZ', IMS_PLANTILLA_SEDES: 'MATRIZ', IMS_PLANTILLA_INVENTARIO: ''}), 'SE DETIENE');
  // y con las dos declaradas, arranca
  assert.equal(corre({IMS_SEDES: 'MATRIZ', IMS_PLANTILLA_SEDES: 'MATRIZ',
                      IMS_PLANTILLA_INVENTARIO: '1l5Lde23AAAAAAAAAAAAAAAAAAAAAAAA'}), 'ARRANCA');
});
