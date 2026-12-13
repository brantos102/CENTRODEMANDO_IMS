import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {ZONA, LOCALE, zonaDesde, localeDesde, diaOperativo} from '../src/dominio/zona.mjs';

const enSubproceso = (env, codigo) =>
  execFileSync(process.execPath, ['--input-type=module', '-e', codigo],
    {env: {...process.env, ...env}, encoding: 'utf8'}).trim();

test('sin configuración la instalación conserva la zona de Ecuador', () => {
 assert.equal(ZONA, 'America/Guayaquil');
 assert.equal(LOCALE, 'es-EC');
});

test('el día operativo cambia con la zona en la franja de madrugada', () => {
 const t = new Date('2026-12-13T03:30:00Z');
 assert.equal(diaOperativo(t, 'America/Guayaquil'), '2026-12-12');
 assert.equal(diaOperativo(t, 'America/Argentina/Buenos_Aires'), '2026-12-13');
 /* fuera de esa franja coinciden */
 const u = new Date('2026-12-13T15:00:00Z');
 assert.equal(diaOperativo(u, 'America/Guayaquil'), diaOperativo(u, 'America/Argentina/Buenos_Aires'));
});

test('un conteo a las 00:30 de Buenos Aires pertenece a ese día, no al anterior', () => {
 /* 00:30 del 13 en Buenos Aires = 03:30 UTC */
 const t = new Date('2026-12-13T03:30:00Z');
 assert.equal(diaOperativo(t, 'America/Argentina/Buenos_Aires'), '2026-12-13');
});

test('rechaza zonas y locales que no existen', () => {
 for (const z of ['', '   ', 'No/Existe', '../etc/passwd', 'America', 'A/B/C/D']) {
  assert.throws(() => zonaDesde(z), undefined, 'debió rechazar ' + JSON.stringify(z));
 }
 for (const l of ['', 'español', '1x', 'e']) {
  assert.throws(() => localeDesde(l), undefined, 'debió rechazar ' + JSON.stringify(l));
 }
 assert.equal(zonaDesde('America/Argentina/Buenos_Aires'), 'America/Argentina/Buenos_Aires');
 assert.equal(localeDesde('es-AR'), 'es-AR');
});

test('la configuración argentina llega a la aplicación completa', () => {
 const salida = enSubproceso(
  {IMS_SEDES: 'MATRIZ', IMS_ZONA: 'America/Argentina/Buenos_Aires', IMS_LOCALE: 'es-AR'}, `
  const [s,z] = await Promise.all([import('./src/dominio/sedes.mjs'), import('./src/dominio/zona.mjs')]);
  await Promise.all(['./src/centro/dominio.mjs','./src/centro/trabajos.mjs',
    './src/centro/servicio.mjs','./src/http/api.mjs'].map(m=>import(m)));
  console.log([s.SEDES.join(','), z.ZONA, z.LOCALE].join(' | '));`);
 assert.equal(salida, 'MATRIZ | America/Argentina/Buenos_Aires | es-AR');
});

test('ningún módulo conserva la zona de Ecuador escrita a mano', async () => {
 const {readdir, readFile} = await import('node:fs/promises');
 const raiz = new URL('../src/', import.meta.url);
 const pendientes = ['.'], malos = [];
 while (pendientes.length) {
  const dir = pendientes.pop();
  for (const e of await readdir(new URL(dir + '/', raiz), {withFileTypes: true})) {
   if (e.isDirectory()) { pendientes.push(dir + '/' + e.name); continue; }
   if (!e.name.endsWith('.mjs') || e.name === 'zona.mjs') continue;
   const t = await readFile(new URL(dir + '/' + e.name, raiz), 'utf8');
   if (t.includes("'America/Guayaquil'") || t.includes("'es-EC'") || /\bdiaEcuador\b/.test(t)) {
    malos.push(dir + '/' + e.name);
   }
  }
 }
 assert.deepEqual(malos, [], 'estos módulos fijan la zona en vez de declararla');
});
