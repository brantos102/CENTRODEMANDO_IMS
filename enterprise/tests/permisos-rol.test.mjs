/** El reparto de permisos entre roles es de cada operacion. Lo que trae el
    codigo es el de Ecuador; Argentina deja COORDINADOR como auditor y da al
    LIDER las funciones de jefe de conteo. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {permisos, permisosDesde, ambitosDesde, ambitoDe, AMBITO_ROL,
        rolesWmsDesde, rolWmsDe, ROL_WMS} from '../src/centro/dominio.mjs';

const ARG = 'conexionesErp=LIDER';

/* Con la convergencia, el reparto que trae el codigo ya es el que Argentina
   pedia: el coordinador solo mira y exporta, el lider lleva el conteo y el
   operario unicamente cuenta y pide tareas. Lo unico que Argentina declara es
   que el lider tambien da de alta credenciales ERP desde la interfaz. */
const GESTION = ['crear','usuarios','carpetas','planillas','exportar','analitica','recordatorios','consolidar','contar'];

test('sin declarar nada, el coordinador solo mira y exporta', () => {
  const c = permisos('COORDINADOR');
  assert.equal(c.administrar, false);
  assert.equal(c.soloConsulta, true, 'el coordinador es un perfil de consulta');
  for (const k of ['crear','usuarios','carpetas','planillas','recordatorios','consolidar','contar','conexionesErp','solicitar'])
    assert.equal(c[k], false, 'el coordinador no deberia poder ' + k);
  for (const k of ['exportar','analitica']) assert.equal(c[k], true, 'el coordinador si ' + k);
});

test('sin declarar nada, el lider lleva el conteo y el operario solo cuenta', () => {
  const l = permisos('LIDER');
  assert.equal(l.administrar, false, 'la administracion no se delega');
  assert.equal(l.soloConsulta, false);
  for (const k of GESTION) assert.equal(l[k], true, 'el lider si ' + k);
  const o = permisos('OPERARIO');
  assert.equal(o.contar, true);
  assert.equal(o.solicitar, true, 'el operario puede pedir que lo asignen');
  for (const k of GESTION.filter(k => k !== 'contar'))
    assert.equal(o[k], false, 'el operario no deberia poder ' + k);
  assert.equal(o.conexionesErp, false);
});

test('declarado, el lider tambien da de alta credenciales ERP', () => {
  const m = permisosDesde(ARG), tiene = (rol,k) => m[k].includes(rol);
  assert.equal(tiene('LIDER','conexionesErp'), true);
  assert.equal(tiene('COORDINADOR','conexionesErp'), false);
  assert.equal(tiene('OPERARIO','conexionesErp'), false);
  // declarar un permiso no mueve ninguno de los demas
  for (const k of GESTION) assert.deepEqual(m[k], permisosDesde('')[k], k);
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

/* El ambito nativo es lo que decide si un rol puede consultar stock ERP y crear
   inventarios desde el ERP. Sin declarar nada queda el de Ecuador. */
test('sin declarar nada, el ambito nativo es el de Ecuador', () => {
  assert.deepEqual(AMBITO_ROL,
    {ADMIN:'ADMIN', COORDINADOR:'SUPERVISOR', LIDER:'SUPERVISOR', OPERARIO:'NINGUNO', AUDITOR:'NINGUNO'});
  assert.equal(ambitoDe('ADMIN'), 'ADMIN');
  assert.equal(ambitoDe('COORDINADOR'), 'SUPERVISOR');
  assert.equal(ambitoDe('LIDER'), 'SUPERVISOR');
  // NINGUNO no crea fila de ambito: antes y ahora.
  assert.equal(ambitoDe('OPERARIO'), null);
  assert.equal(ambitoDe('AUDITOR'), null);
  assert.equal(ambitoDe('JEFE'), null);
});

test('declarado, el coordinador deja de administrar sedes y el lider sigue creando desde el ERP', () => {
  const m = ambitosDesde('COORDINADOR=NINGUNO');
  // sin fila de ambito no se consulta stock ERP ni se crea inventario desde el
  // ERP: esos dos extremos exigen ADMIN o SUPERVISOR en ims_nat_ambito
  assert.equal(m.COORDINADOR, 'NINGUNO');
  assert.equal(ambitosDesde('COORDINADOR=NINGUNO').LIDER, 'SUPERVISOR');
  assert.equal(m.ADMIN, 'ADMIN');
  // contar no pasa por el ambito, asi que el operario sigue sin fila
  assert.equal(m.OPERARIO, 'NINGUNO');
});

test('solo se declaran los ambitos que el esquema admite', () => {
  // ims_nat_ambito lleva CHECK (rol IN ('ADMIN','SUPERVISOR')): un ambito que
  // MySQL rechazaria debe detenerse al declararlo, no al dar de alta usuarios
  for (const malo of ['LIDER=OPERADOR', 'LIDER=AUDITOR', 'LIDER=LECTOR'])
    assert.throws(() => ambitosDesde(malo), undefined, 'debe rechazar ' + malo);
  assert.equal(ambitosDesde('LIDER=SUPERVISOR').LIDER, 'SUPERVISOR');
  assert.equal(ambitosDesde('LIDER=NINGUNO').LIDER, 'NINGUNO');
});

test('el ambito del administrador no se degrada ni se declara lo que no existe', () => {
  for (const malo of ['ADMIN=SUPERVISOR', 'ADMIN=NINGUNO', 'JEFE=SUPERVISOR',
                      'LIDER=JEFE', 'LIDER', 'LIDER=', '=SUPERVISOR'])
    assert.throws(() => ambitosDesde(malo), undefined, 'debe rechazar ' + malo);
  // y lo no declarado se conserva
  assert.equal(ambitosDesde('LIDER=NINGUNO').COORDINADOR, 'SUPERVISOR');
});

/* El rol WMS decide que recibe la persona al asignarla a un inventario:
   AUDITOR deja puede_contar en 0; ADMIN la asigna como SUPERVISOR. */
test('sin declarar nada, el rol WMS es el de Ecuador', () => {
  assert.deepEqual(ROL_WMS,
    {ADMIN:'ADMIN', COORDINADOR:'ADMIN', LIDER:'ADMIN', OPERARIO:'OPERADOR', AUDITOR:'AUDITOR'});
  assert.equal(rolWmsDe('COORDINADOR'), 'ADMIN');
  assert.equal(rolWmsDe('OPERARIO'), 'OPERADOR');
  // un rol desconocido nunca recibe mas de lo que cuenta un operario
  assert.equal(rolWmsDe('JEFE'), 'OPERADOR');
});

test('declarado, el coordinador se asigna como auditor y no cuenta', () => {
  const m = rolesWmsDesde('COORDINADOR=AUDITOR');
  assert.equal(m.COORDINADOR, 'AUDITOR');
  assert.equal(m.LIDER, 'ADMIN');
  assert.equal(m.OPERARIO, 'OPERADOR');
  assert.equal(m.ADMIN, 'ADMIN');
  for (const malo of ['ADMIN=AUDITOR', 'ADMIN=OPERADOR', 'LIDER=SUPERVISOR',
                      'LIDER=LECTOR', 'JEFE=AUDITOR', 'LIDER', 'LIDER='])
    assert.throws(() => rolesWmsDesde(malo), undefined, 'debe rechazar ' + malo);
});
