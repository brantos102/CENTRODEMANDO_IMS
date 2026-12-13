import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {BASES_ERP, basesDesde} from '../src/dominio/erp-endpoints.mjs';

const enSubproceso = (env, codigo) =>
  execFileSync(process.execPath, ['--input-type=module', '-e', codigo],
    {env: {...process.env, ...env}, encoding: 'utf8'}).trim();

test('sin configurar quedan las direcciones de Ecuador', () => {
 assert.deepEqual({...BASES_ERP}, {
  UIO: 'https://ec.itsanet.com/q_apidepot',
  GYE: 'https://ec.itsanet.com/g_apidepot'});
});

test('Argentina declara la suya, que es otro servidor y otra ruta', () => {
 const m = basesDesde('MATRIZ=https://ar1.itsanet.com/apidepot', ['MATRIZ']);
 assert.deepEqual({...m}, {MATRIZ: 'https://ar1.itsanet.com/apidepot'});
 /* el codigo concatena /gettoken y /getstock */
 assert.equal(m.MATRIZ + '/gettoken', 'https://ar1.itsanet.com/apidepot/gettoken');
});

test('una sede sin direccion declarada no hereda la de otro pais', () => {
 const salida = enSubproceso({IMS_SEDES: 'MATRIZ'},
  "const m=await import('./src/dominio/erp-endpoints.mjs');console.log(JSON.stringify(m.BASES_ERP));");
 assert.equal(salida, '{}', 'es preferible que el ERP se niegue a que consulte Ecuador');
});

test('rechaza direcciones que no sirven para un ERP', () => {
 for (const malo of [
   'MATRIZ=http://ar1.itsanet.com/apidepot',            // sin TLS
   'MATRIZ=https://u:p@ar1.itsanet.com/apidepot',       // con credenciales
   'MATRIZ=https://ar1.itsanet.com/apidepot/',          // barra final
   'MATRIZ=https://ar1.itsanet.com/apidepot?x=1',       // con consulta
   'MATRIZ=no-es-una-url',
   'MATRIZ',                                            // sin el igual
   '=https://ar1.itsanet.com/apidepot',                 // sin sede
   'MATRIZ=https://a/x,MATRIZ=https://b/y',             // sede repetida
 ]) {
  assert.throws(() => basesDesde(malo, ['MATRIZ']), undefined, 'debio rechazar ' + malo);
 }
});

test('no admite declarar una sede que esta instalacion no tiene', () => {
 assert.throws(() => basesDesde('UIO=https://ec.itsanet.com/q_apidepot', ['MATRIZ']),
   /no existen en esta instalacion/);
});

test('el conector consulta la direccion declarada, no una fija', async () => {
 const {readFile} = await import('node:fs/promises');
 const texto = await readFile(new URL('../src/conexiones/itsanet.mjs', import.meta.url), 'utf8');
 assert.equal(texto.includes('ec.itsanet.com'), false,
   'itsanet.mjs no debe fijar el servidor de Ecuador');
 assert.equal(texto.includes("from '../dominio/erp-endpoints.mjs'"), true);
});

test('los grupos de clientes de Ecuador no llegan a otra instalacion', () => {
 const lee = env => enSubproceso(env,
  "const m=await import('./src/conexiones/grupos-erp.mjs');console.log(m.GRUPOS_ERP_CONFIRMADOS.length);");
 assert.equal(lee({}), '8', 'Ecuador conserva sus equivalencias');
 assert.equal(lee({IMS_SEDES: 'MATRIZ'}), '0', 'Argentina no recibe clientes de Ecuador');
});
