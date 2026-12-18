/** El manual por rango tiene que decir la verdad: los codigos de aviso que
    documenta son los que la API devuelve, y el reparto de permisos que publica
    es el que aplica el servidor. Si alguno cambia sin tocar el manual, aqui se
    nota. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';

const MANUAL = await readFile(new URL('../public/manual.html', import.meta.url), 'utf8');
const API = await readFile(new URL('../src/http/api.mjs', import.meta.url), 'utf8');
/** Todo el codigo del servidor, para comprobar que un codigo documentado se
    lanza de verdad en alguna parte. */
const FUENTE = await (async function leer(dir) {
  let texto = '';
  for (const e of await readdir(new URL(dir, import.meta.url), {withFileTypes: true})) {
    if (e.isDirectory()) texto += await leer(dir + e.name + '/');
    else if (e.name.endsWith('.mjs')) texto += await readFile(new URL(dir + e.name, import.meta.url), 'utf8');
  }
  return texto;
})('../src/');

const atributo = (texto, nombre) => [...texto.matchAll(new RegExp('data-' + nombre + '="([^"]+)"', 'g'))].map(m => m[1]);
/** Los codigos que la API traduce a un estado HTTP: son los que ve el usuario. */
const codigosDeLaApi = () => {
  const bloque = /const STATUS=\{([\s\S]*?)\};/.exec(API);
  assert.ok(bloque, 'no se encontro el mapa STATUS en api.mjs');
  return [...bloque[1].matchAll(/([A-Z][A-Z0-9_]+)\s*:/g)].map(m => m[1]);
};

test('el manual documenta todos los avisos que la API puede devolver', () => {
  const documentados = new Set(atributo(MANUAL, 'error'));
  const faltan = codigosDeLaApi().filter(c => !documentados.has(c));
  assert.deepEqual(faltan, [], 'avisos sin explicar en el manual');
});

test('el manual no inventa avisos que el sistema nunca devuelve', () => {
  const inventados = atributo(MANUAL, 'error').filter(c => !new RegExp("'" + c + "'").test(FUENTE));
  assert.deepEqual(inventados, [], 'codigos documentados que no existen en el codigo');
});

test('cada aviso trae que significa y que hacer', () => {
  const bloques = [...MANUAL.matchAll(/<div class="fallo"[^>]*>([\s\S]*?)<\/div>/g)].map(m => m[1]);
  assert.ok(bloques.length >= codigosDeLaApi().length, 'hay menos bloques que codigos');
  for (const b of bloques) {
    const codigo = /<code>([A-Z_]+)<\/code>/.exec(b)?.[1] || '(sin codigo)';
    assert.match(b, /<h4>/, codigo + ' sin titulo');
    assert.match(b, /class="quehacer"/, codigo + ' no dice que hacer');
  }
});

const RASGOS = ['solicitar', 'soloConsulta'];

test('la tabla de permisos nombra todos los permisos del servidor y ninguno mas', async () => {
  const {permisos} = await import('../src/centro/dominio.mjs');
  const delServidor = Object.keys(permisos('ADMIN')).filter(k => !RASGOS.includes(k)).sort();
  const tabla = /<table id="tabla-permisos">([\s\S]*?)<\/table>/.exec(MANUAL);
  assert.ok(tabla, 'falta la tabla de permisos');
  assert.deepEqual(atributo(tabla[1], 'permiso').sort(), delServidor);
  // Los dos rasgos que el servidor calcula del rol se explican en el glosario.
  const glosario = new Set(atributo(MANUAL, 'glosario'));
  for (const r of RASGOS) assert.ok(glosario.has(r), 'el glosario no explica ' + r);
});

test('la tabla de permisos coincide con el reparto que aplica el servidor', async () => {
  // Se recalcula con la declaracion de esta operacion, que es la que el
  // servicio recibe por su EnvironmentFile.
  const previo = process.env.IMS_PERMISOS_ROL;
  process.env.IMS_PERMISOS_ROL = 'conexionesErp=LIDER';
  try {
    const {permisosDesde} = await import('../src/centro/dominio.mjs');
    const mapa = permisosDesde(process.env.IMS_PERMISOS_ROL);
    const tabla = /<table id="tabla-permisos">([\s\S]*?)<\/table>/.exec(MANUAL)[1];
    const columnas = [...(/<thead>([\s\S]*?)<\/thead>/.exec(tabla)[1]).matchAll(/data-rango="([A-Z]+)"/g)].map(m => m[1]);
    assert.deepEqual(columnas, ['ADMIN', 'COORDINADOR', 'LIDER', 'OPERARIO']);
    for (const fila of [...tabla.matchAll(/<tr data-permiso="([a-zA-Z]+)">([\s\S]*?)<\/tr>/g)]) {
      const [, permiso, cuerpo] = fila;
      const celdas = [...cuerpo.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1].replace(/<[^>]*>/g, '').trim());
      // La primera celda es el nombre y la segunda la explicacion.
      const dice = celdas.slice(2);
      assert.equal(dice.length, columnas.length, permiso + ': faltan columnas');
      columnas.forEach((rango, i) => {
        const esperado = mapa[permiso].includes(rango);
        assert.equal(/^S[ií]$/i.test(dice[i]), esperado,
          permiso + ' para ' + rango + ': el manual dice «' + dice[i] + '» y el servidor ' + (esperado ? 'si' : 'no'));
      });
    }
  } finally {
    if (previo === undefined) delete process.env.IMS_PERMISOS_ROL; else process.env.IMS_PERMISOS_ROL = previo;
  }
});

test('los rangos que el manual nombra existen', () => {
  const validos = new Set(['OPERARIO', 'LIDER', 'COORDINADOR', 'ADMIN']);
  for (const lista of atributo(MANUAL, 'roles'))
    for (const r of lista.split(/\s+/)) assert.ok(validos.has(r), 'rango desconocido en el manual: ' + r);
  const botones = [...MANUAL.matchAll(/class="rango" data-rango="([A-Z]+)"/g)].map(m => m[1]);
  assert.deepEqual(botones, ['TODOS', 'OPERARIO', 'LIDER', 'COORDINADOR', 'ADMIN']);
});

test('cada rango tiene su seccion y su glosario esta completo', () => {
  for (const rango of ['OPERARIO', 'LIDER', 'COORDINADOR', 'ADMIN'])
    assert.match(MANUAL, new RegExp('<section id="[a-z]+" data-roles="[^"]*' + rango), 'sin seccion para ' + rango);
  const glosario = atributo(MANUAL, 'glosario');
  for (const termino of ['linea', 'c1', 'ciego', 'teorico', 'fisico', 'desfase', 'ajuste', 'motivo', 'anular', 'borrador', 'posicion', 'sku', 'sede', 'erp', 'consolidado'])
    assert.ok(glosario.includes(termino), 'falta en el glosario: ' + termino);
});

test('las imagenes que el manual muestra estan publicadas', async () => {
  const estaticos = await readFile(new URL('../src/http/estaticos.mjs', import.meta.url), 'utf8');
  const usadas = [...MANUAL.matchAll(/<img[^>]+src="(\/manual\/[^"]+)"/g)].map(m => m[1]);
  assert.ok(usadas.length >= 8, 'el manual deberia ilustrar lo que explica: ' + usadas.length + ' imagenes');
  for (const ruta of usadas) assert.ok(estaticos.includes("'" + ruta + "'"), 'imagen no publicada: ' + ruta);
  for (const img of [...MANUAL.matchAll(/<img[^>]*>/g)].map(m => m[0]))
    assert.match(img, /alt="[^"]{10,}"/, 'imagen sin texto alternativo util: ' + img.slice(0, 80));
});

test('el manual se lee entero sin JavaScript', () => {
  // Nada se oculta desde el HTML: el filtrado por rango es una mejora, no un
  // requisito. Un manual que no se lee sin JavaScript no sirve de manual.
  assert.ok(!/<section[^>]*\shidden/.test(MANUAL), 'una seccion nace oculta');
  assert.ok(!/<div class="(fallo|funcion|termino)"[^>]*\shidden/.test(MANUAL), 'un bloque nace oculto');
  assert.match(MANUAL, /<script type="module" src="\/assets\/manual\.mjs">/, 'el guion va al final y como modulo');
});

test('el filtro por rango decide igual que el reparto publicado', async () => {
  const {correspondeAlRango} = await import('../public/manual.mjs');
  const permisos = {crear: ['ADMIN', 'LIDER'], exportar: ['ADMIN', 'COORDINADOR', 'LIDER']};
  const el = (roles, permiso) => ({dataset: {...(roles ? {roles} : {}), ...(permiso ? {permiso} : {})}});
  assert.equal(correspondeAlRango(el('OPERARIO'), 'TODOS', permisos), true, 'con TODOS se ve todo');
  assert.equal(correspondeAlRango(el('OPERARIO'), 'LIDER', permisos), false);
  assert.equal(correspondeAlRango(el('OPERARIO LIDER'), 'LIDER', permisos), true);
  assert.equal(correspondeAlRango(el(null, 'crear'), 'COORDINADOR', permisos), false, 'el coordinador no crea');
  assert.equal(correspondeAlRango(el(null, 'crear'), 'LIDER', permisos), true);
  // Un permiso que la tabla no nombra no restringe: lo acota su seccion.
  assert.equal(correspondeAlRango(el(null, 'contar'), 'COORDINADOR', permisos), true);
  assert.equal(correspondeAlRango(el(), 'OPERARIO', permisos), true);
});
