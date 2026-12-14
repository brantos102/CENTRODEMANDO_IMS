/** El reparto de permisos entre roles es de cada operacion. Lo que trae el
    codigo es el de Ecuador; Argentina deja COORDINADOR como auditor y da al
    LIDER las funciones de jefe de conteo. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {permisos, permisosDesde} from '../src/centro/dominio.mjs';

const ARG = 'crear=LIDER;exportar=COORDINADOR,LIDER;usuarios=LIDER;analitica=COORDINADOR,LIDER;recordatorios=LIDER';

test('sin declarar nada queda el reparto de Ecuador', () => {
  assert.deepEqual(permisos('COORDINADOR'),
    {administrar:false,crear:true,exportar:true,usuarios:true,analitica:true,recordatorios:true});
  assert.deepEqual(permisos('LIDER'),
    {administrar:false,crear:true,exportar:false,usuarios:true,analitica:true,recordatorios:false});
  assert.deepEqual(permisos('OPERARIO'),
    {administrar:false,crear:false,exportar:false,usuarios:false,analitica:false,recordatorios:false});
});

test('declarado, COORDINADOR queda como auditor y LIDER como jefe de conteo', () => {
  const m = permisosDesde(ARG), tiene = (rol,k) => m[k].includes(rol);
  // el coordinador solo mira: revisa datos y los exporta, no crea nada
  assert.equal(tiene('COORDINADOR','crear'), false);
  assert.equal(tiene('COORDINADOR','usuarios'), false);
  assert.equal(tiene('COORDINADOR','recordatorios'), false);
  assert.equal(tiene('COORDINADOR','exportar'), true);
  assert.equal(tiene('COORDINADOR','analitica'), true);
  // el lider crea inventarios y eventos, da de alta usuarios y envia recordatorios
  for (const k of ['crear','usuarios','exportar','analitica','recordatorios']) {
    assert.equal(tiene('LIDER',k), true, 'LIDER debe tener ' + k);
  }
  // el operario no gana nada por esto
  for (const k of Object.keys(m)) assert.equal(tiene('OPERARIO',k), false);
});

test('ADMIN conserva todo aunque la declaracion lo omita', () => {
  const m = permisosDesde('crear=LIDER;usuarios=LIDER');
  for (const k of Object.keys(m)) assert.ok(m[k].includes('ADMIN'), k);
});

test('la administracion no se delega ni se declara lo que no existe', () => {
  for (const malo of ['administrar=LIDER', 'administrar=ADMIN,LIDER', 'crear=JEFE',
                      'inventar=ADMIN', 'crear', 'crear=', '=ADMIN']) {
    assert.throws(() => permisosDesde(malo), undefined, malo);
  }
});

test('la politica de interfaz solo puede restringir, nunca ampliar', async () => {
  const {readFile} = await import('node:fs/promises');
  const texto = await readFile(new URL('../src/centro/servicio.mjs', import.meta.url), 'utf8');
  // per[k]=per[k]&&modulos[m] : una Y logica nunca concede lo que la matriz niega
  assert.match(texto, /per\[k\]=per\[k\]&&modulos\[m\]/);
});
