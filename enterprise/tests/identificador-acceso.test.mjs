/** Una operacion puede tener personal sin correo corporativo. El ingreso admite
    un usuario a secas; los envios de correo siguen exigiendo un buzon real. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {identificadorIMS, correoCanonico, esCorreo} from '../src/auth/credenciales.mjs';

test('admite usuario sin arroba y lo normaliza', () => {
  assert.equal(identificadorIMS('SGOMEZ'), 'sgomez');
  assert.equal(identificadorIMS('  MDURE  '), 'mdure');
  assert.equal(identificadorIMS('a_b.c-1'), 'a_b.c-1');
});

test('solo el operario entra con usuario; los demas perfiles exigen correo', () => {
  assert.equal(identificadorIMS('SGOMEZ', 'OPERARIO'), 'sgomez');
  for (const rol of ['ADMIN', 'LIDER', 'COORDINADOR', 'AUDITOR'])
    assert.throws(() => identificadorIMS('SGOMEZ', rol), undefined, rol);
});

test('sigue admitiendo correos y los normaliza igual que antes', () => {
  assert.equal(identificadorIMS('BEspinoza@ITSANET.com'), 'bespinoza@itsanet.com');
  assert.equal(identificadorIMS('x@y.z'), correoCanonico('x@y.z'));
});

test('rechaza lo que no es ni usuario ni correo', () => {
  for (const malo of ['ab', '', '   ', 'mal usuario', '@x', 'x@y', '.empieza', 'a'.repeat(41),
                      'con/barra', 'con\\\\barra', 'a@b@c.d']) {
    assert.throws(() => identificadorIMS(malo), undefined, JSON.stringify(malo));
  }
  for (const malo of [null, undefined, 42, {}, []]) {
    assert.throws(() => identificadorIMS(malo));
  }
});

test('esCorreo distingue quien tiene buzon', () => {
  assert.equal(esCorreo('sgomez'), false);
  assert.equal(esCorreo('bespinoza@itsanet.com'), true);
});

test('el ingreso y el alta usan el identificador; los envios exigen correo', async () => {
  const identidad = ['src/auth/sesiones.mjs', 'src/centro/servicio.mjs', 'src/mysql/operacion-nativa.mjs'];
  for (const f of identidad) {
    const texto = await readFile(new URL('../' + f, import.meta.url), 'utf8');
    assert.match(texto, /identificadorIMS\(/, f + ' debe identificar con usuario o correo');
  }
  // los destinatarios de recordatorios se filtran a quien tiene buzon
  const rec = await readFile(new URL('../src/centro/recordatorios.mjs', import.meta.url), 'utf8');
  assert.match(rec, /u\.correo LIKE '%@%'/);
  // y el campo de ingreso no puede ser type=email, que el navegador rechazaria
  const index = await readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(index, /id="correo" type="email"/);
});

test('los clientes iniciales se declaran; sin declarar quedan los de Ecuador', async () => {
  const texto = await readFile(new URL('../tools/preparar-creacion-erp.mjs', import.meta.url), 'utf8');
  assert.match(texto, /IMS_CLIENTES_INICIALES/);
  assert.match(texto, /'FOC 5G,MOD 2024,NOKIA'/, 'Ecuador sigue siendo el valor por defecto');
  assert.doesNotMatch(texto, /const ALTAS=\['/, 'la lista ya no esta escrita a mano');
});

test('las sedes llegan al navegador por la sesion, no escritas en la pantalla', async () => {
  const api = await readFile(new URL('../src/http/api.mjs', import.meta.url), 'utf8');
  assert.match(api, /sedes:SEDES/);
  for (const f of ['public/index.html', 'public/centro.html', 'public/interfaz.mjs', 'public/centro.mjs']) {
    const texto = await readFile(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(texto, /UIO \/ GYE/, f + ' no debe nombrar las sedes de Ecuador');
    assert.doesNotMatch(texto, /Quito · UIO|Guayaquil · GYE/, f);
  }
  const centro = await readFile(new URL('../public/centro.html', import.meta.url), 'utf8');
  assert.doesNotMatch(centro, /Hora Ecuador/);
});
