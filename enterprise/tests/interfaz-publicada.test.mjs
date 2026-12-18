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
  // Se comprueba la ruta real, sea cual sea su carpeta: el manual publica sus
  // imagenes desde public/manual/ y vendor/ no es la unica subcarpeta posible.
  const carpetas = new Map();
  const listar = async dir => {
    if (!carpetas.has(dir)) carpetas.set(dir, new Set(await readdir(new URL(dir, RAIZ)).catch(() => [])));
    return carpetas.get(dir);
  };
  const faltan = [];
  for (const a of publicados) {
    const corte = a.lastIndexOf('/');
    const dir = corte < 0 ? './' : a.slice(0, corte + 1), nombre = a.slice(corte + 1);
    if (!(await listar(dir)).has(nombre)) faltan.push(a);
  }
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

/* Un $('id') sin elemento devuelve null y la primera asignacion sobre el
   (.onclick, .hidden) rompe el modulo entero antes de pintar: la pantalla queda
   en blanco sin error visible. Esta prueba exige que cada id literal que la
   interfaz busca exista en algun HTML publicado o lo cree ella misma. */
test('cada $(\'id\') de la interfaz tiene su elemento', async () => {
  const nombres = await readdir(RAIZ);
  const ids = new Set();
  for (const h of nombres.filter(n => n.endsWith('.html')))
    for (const m of (await readFile(new URL(h, RAIZ), 'utf8')).matchAll(/id="([^"]+)"/g)) ids.add(m[1]);
  assert.ok(ids.size > 300, 'no se leyeron los identificadores de las paginas');
  const modulos = nombres.filter(n => n.endsWith('.mjs'));
  const fuentes = new Map();
  for (const f of modulos) {
    const t = await readFile(new URL(f, RAIZ), 'utf8');
    fuentes.set(f, t);
    // Elementos que la propia interfaz crea y nombra.
    for (const m of t.matchAll(/\.id\s*=\s*'([A-Za-z][A-Za-z0-9_-]*)'/g)) ids.add(m[1]);
    for (const m of t.matchAll(/setAttribute\('id',\s*'([A-Za-z][A-Za-z0-9_-]*)'\)/g)) ids.add(m[1]);
  }
  const huerfanos = [];
  for (const [f, t] of fuentes) {
    /* Un modulo puede declarar su propio $ con prefijo, por ejemplo
       const $=id=>document.getElementById('alta-'+id). Sin tenerlo en cuenta,
       cada $('form') se leeria como un elemento inexistente. */
    const prefijo = /const \$\s*=\s*id\s*=>\s*document\.getElementById\('([A-Za-z0-9_-]+)'\s*\+\s*id\)/.exec(t);
    const pre = prefijo ? prefijo[1] : '';
    for (const m of t.matchAll(/\$\('([A-Za-z][A-Za-z0-9_-]*)'\)/g))
      if (!ids.has(m[1]) && !ids.has(pre + m[1])) huerfanos.push(f + ' -> ' + m[1]);
  }
  assert.deepEqual(huerfanos, [], 'estos modulos buscan elementos que ninguna pagina publica');
});

/* En Argentina los operarios no tienen correo corporativo y entran con usuario.
   Un campo type="email" hace que el propio navegador no envie el formulario:
   no hay error del servidor que lo delate, el boton simplemente no hace nada. */
test('el acceso admite usuario, no solo correo', async () => {
  const nombres = (await readdir(RAIZ)).filter(n => n.endsWith('.html'));
  const malos = [];
  for (const nombre of nombres) {
    const texto = await readFile(new URL(nombre, RAIZ), 'utf8');
    for (const m of texto.matchAll(/<input[^>]*id="correo"[^>]*>/g))
      if (/type="email"/.test(m[0])) malos.push(nombre);
  }
  assert.deepEqual(malos, [], 'estas paginas exigen formato de correo para entrar');
  // y al menos una pagina publica el campo, para que la prueba no pase en vacio
  const conCampo = [];
  for (const nombre of nombres)
    if (/<input[^>]*id="correo"/.test(await readFile(new URL(nombre, RAIZ), 'utf8'))) conCampo.push(nombre);
  assert.ok(conCampo.length >= 2, 'no se encontraron los campos de acceso: ' + conCampo.join(', '));
});

/* La entrada de Conexiones la gobiernan DOS modulos: centro.mjs pone .hidden e
   interfaz.mjs marca data-admin-oculto, que una regla CSS convierte en
   display:none. Si solo uno de los dos contempla el permiso de credenciales
   ERP, el lider de conteo ve el boton pero el navegador lo oculta igual. */
test('la entrada de Conexiones mira el permiso de credenciales ERP en los dos modulos', async () => {
  const interfaz = await readFile(new URL('interfaz.mjs', RAIZ), 'utf8');
  const centro = await readFile(new URL('centro.mjs', RAIZ), 'utf8');
  const lista = /administrar:\[([^\]]*)\]/.exec(interfaz);
  assert.ok(lista, 'no se encontro la lista de elementos de administracion');
  assert.equal(lista[1].includes("'conexiones'"), false,
    'conexiones no puede depender solo de administrar en interfaz.mjs');
  for (const [nombre, texto] of [['interfaz.mjs', interfaz], ['centro.mjs', centro]]) {
    const linea = texto.split('\n').find(l => l.includes("conexiones") && l.includes('conexionesErp'));
    assert.ok(linea, nombre + ' no decide la entrada de Conexiones con conexionesErp');
    assert.ok(/administrar/.test(linea), nombre + ' debe seguir dejando entrar al administrador');
  }
});
