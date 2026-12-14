/** El reparto de permisos entre roles es de cada operacion. Lo que trae el
    codigo es el de Ecuador; Argentina deja COORDINADOR como auditor y da al
    LIDER las funciones de jefe de conteo. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {permisos, permisosDesde, ambitosDesde, ambitoDe, AMBITO_ROL,
        rolesWmsDesde, rolWmsDe, ROL_WMS} from '../src/centro/dominio.mjs';

const ARG = 'crear=LIDER;exportar=COORDINADOR,LIDER;usuarios=LIDER;analitica=COORDINADOR,LIDER;recordatorios=LIDER;conexionesErp=LIDER';

test('sin declarar nada queda el reparto de Ecuador', () => {
  assert.deepEqual(permisos('COORDINADOR'),
    {administrar:false,crear:true,exportar:true,usuarios:true,analitica:true,recordatorios:true,conexionesErp:false});
  assert.deepEqual(permisos('LIDER'),
    {administrar:false,crear:true,exportar:false,usuarios:true,analitica:true,recordatorios:false,conexionesErp:false});
  assert.deepEqual(permisos('OPERARIO'),
    {administrar:false,crear:false,exportar:false,usuarios:false,analitica:false,recordatorios:false,conexionesErp:false});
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
  // y da de alta las credenciales API de clientes nuevos desde la interfaz
  assert.equal(tiene('COORDINADOR','conexionesErp'), false);
  for (const k of ['crear','usuarios','exportar','analitica','recordatorios','conexionesErp']) {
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
