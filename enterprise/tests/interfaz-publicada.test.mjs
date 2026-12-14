/** Un modulo de la interfaz que importa a otro que el servidor no publica deja
    la pantalla en blanco: el navegador recibe 404, el grafo de modulos no carga
    y no hay excepcion que lo delate. Paso asi con sedes-ui.mjs en "Crear
    inventario". Esta prueba recorre los imports relativos de public/ y exige que
    cada destino este en la tabla de archivos publicados. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdir, readFile} from 'node:fs/promises';

const RAIZ = new URL('../public/', import.meta.url);
// La tabla no se exporta: se lee del propio modulo, que es la fuente de verdad
// de lo que el servidor entrega.
const tabla = await readFile(new URL('../src/http/estaticos.mjs', import.meta.url), 'utf8');
const publicados = new Set([...tabla.matchAll(/'\/[^']*':\s*\['([^']+)'/g)].map(m => m[1]));

test('cada import relativo de la interfaz apunta a un archivo publicado', async () => {
  const nombres = (await readdir(RAIZ)).filter(n => n.endsWith('.mjs'));
  assert.ok(nombres.length > 20, 'no se encontraron los modulos de la interfaz');
  const rotos = [];
  for (const nombre of nombres) {
    if (!publicados.has(nombre)) continue;   // modulo no servido: nadie lo carga
    const texto = await readFile(new URL(nombre, RAIZ), 'utf8');
    for (const m of texto.matchAll(/(?:^|[\s;])(?:import|export)[^'"]*?from\s*['"](\.\/[^'"]+)['"]/g)) {
      const destino = m[1].slice(2);
      if (!publicados.has(destino)) rotos.push(nombre + ' -> ' + destino);
    }
    for (const m of texto.matchAll(/import\(\s*['"](\.\/[^'"]+)['"]\s*\)/g)) {
      const destino = m[1].slice(2);
      if (!publicados.has(destino)) rotos.push(nombre + ' -> import() ' + destino);
    }
  }
  assert.deepEqual(rotos, [], 'estos modulos importan archivos que el servidor no sirve');
});

test('los archivos publicados existen en public/', async () => {
  const hay = new Set(await readdir(RAIZ));
  const sub = new Set(await readdir(new URL('vendor/', RAIZ)).catch(() => []));
  const faltan = [...publicados].filter(a =>
    a.startsWith('vendor/') ? !sub.has(a.slice('vendor/'.length)) : !hay.has(a));
  assert.deepEqual(faltan, []);
});

test('rutaDestino valida contra las sedes que recibe, no contra una lista fija', async () => {
  const {rutaDestino} = await import('../public/ruta-destino.mjs');
  assert.deepEqual(rutaDestino('MATRIZ', '2026-12-14', 'BGH', ['MATRIZ']),
                   ['MATRIZ', '2026', '12', 'BGH']);
  assert.deepEqual(rutaDestino('UIO', '2026-12-14', 'CORRCAL', ['UIO', 'GYE']),
                   ['UIO', '2026', '12', 'CORRCAL']);
  // una sede ajena a la lista recibida se rechaza
  assert.throws(() => rutaDestino('UIO', '2026-12-14', 'BGH', ['MATRIZ']));
  assert.throws(() => rutaDestino('MATRIZ', '2026-12-14', 'BGH', ['UIO', 'GYE']));
  // y sin lista no se adivina ninguna
  assert.throws(() => rutaDestino('MATRIZ', '2026-12-14', 'BGH'));
  assert.throws(() => rutaDestino('MATRIZ', '2026-12-14', 'BGH', []));
  // fecha y cliente siguen validandose
  assert.throws(() => rutaDestino('MATRIZ', '2026-02-31', 'BGH', ['MATRIZ']));
  assert.throws(() => rutaDestino('MATRIZ', '2026-12-14', '  ', ['MATRIZ']));
});
