/** Instalacion limpia: el administrador se crea sin plan de migracion, y esa via
    no sirve de atajo sobre una base que ya tiene historia. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readdir, readFile} from 'node:fs/promises';
import mysql from 'mysql2/promise';
import {prepararLector} from '../../tools/preparar-piloto.mjs';

const BASE = 'centromando_ims_pruebas_limpia';
// prepararLector rechaza una conexion root: la base se crea con el administrador
// y se opera con una cuenta sintetica propia de la prueba.
const CUENTA = 'ims_pruebas_limpia';
const CLAVE_CUENTA = 'Clave_sintetica_de_la_prueba_2026';
const MIGRACIONES = ['001', '002', '003', '004', '005', '006'];
const CLAVE = 'Clave_de_prueba_sintetica_2026!';

async function baseVacia(t) {
  const abrir = () => mysql.createConnection({host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306), user: 'root',
    password: process.env.IMS_MYSQL_ADMIN_PASSWORD});
  const admin = await abrir();
  // Registrar la limpieza antes de tocar nada, para que un fallo al aplicar el
  // DDL no deje la conexion abierta: con una conexion sobre la base, el
  // DROP DATABASE espera el bloqueo de metadatos y no termina nunca.
  t.after(async () => {
    await admin.end();
    const limpieza = await abrir();
    try {
      await limpieza.query('DROP DATABASE IF EXISTS `' + BASE + '`');
      await limpieza.query("DROP USER IF EXISTS '" + CUENTA + "'@'127.0.0.1'");
    } finally { await limpieza.end(); }
  });
  await admin.query('DROP DATABASE IF EXISTS `' + BASE + '`');
  await admin.query('CREATE DATABASE `' + BASE + '` CHARACTER SET utf8mb4');
  await admin.query('USE `' + BASE + '`');
  const sqls = await readdir(new URL('../../sql/', import.meta.url));
  for (const n of MIGRACIONES) {
    const archivo = sqls.find(f => f.startsWith(n + '_'));
    assert.ok(archivo, 'falta la migracion ' + n);
    const sql = await readFile(new URL('../../sql/' + archivo, import.meta.url), 'utf8');
    for (const s of sql.replace(/^--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean)) {
      await admin.query(s);
    }
  }
  await admin.query("CREATE USER IF NOT EXISTS '" + CUENTA + "'@'127.0.0.1' IDENTIFIED BY '" + CLAVE_CUENTA + "'");
  await admin.query('GRANT ALL PRIVILEGES ON `' + BASE + '`.* TO \'' + CUENTA + "'@'127.0.0.1'");
  const propia = await mysql.createConnection({host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306), user: CUENTA, password: CLAVE_CUENTA, database: BASE});
  t.after(() => propia.end());
  return propia;
}


function identidad() {
  return {planId: randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', ''),
    actorId: randomUUID(), correo: randomUUID() + '@prueba.invalid',
    nombre: 'Administrador inicial', contrasena: CLAVE, database: BASE};
}

const omitir = {skip: !process.env.IMS_MYSQL_ADMIN_PASSWORD};

test('sin datos crea la identidad sin permisos y repetirlo la conserva', omitir, async t => {
  const c = await baseVacia(t);
  const id = identidad();
  const previo = await prepararLector({connection: c, ...id, sinDatos: true, aplicar: false});
  assert.deepEqual(previo, {inventarios: 0, conteos: 0, filas: 0, prevalidado: true, sin_datos: true});

  const a = await prepararLector({connection: c, ...id, sinDatos: true, aplicar: true});
  assert.equal(a.usuario_preparado, true);
  assert.equal(a.yaPreparado, false);
  assert.equal(a.sin_datos, true);
  assert.equal(a.permisos, 0);
  const b = await prepararLector({connection: c, ...id, sinDatos: true, aplicar: true});
  assert.equal(b.yaPreparado, true);

  const [[fila]] = await c.execute('SELECT COUNT(*) AS n FROM ims_auth_usuario WHERE actor_id=?', [id.actorId]);
  assert.equal(Number(fila.n), 1);
  const [[actor]] = await c.execute('SELECT activo FROM ims_op_actor WHERE id=?', [id.actorId]);
  assert.equal(Number(actor.activo), 1);
  const [[permisos]] = await c.execute('SELECT COUNT(*) AS n FROM ims_op_permiso WHERE actor_id=?', [id.actorId]);
  assert.equal(Number(permisos.n), 0);
});

test('con historia en la base la instalacion limpia se detiene', omitir, async t => {
  const c = await baseVacia(t);
  await c.execute("INSERT INTO ims_op_inventario (id,sede,codigo_operativo,estado) VALUES (?,?,?,?)",
    [randomUUID(), 'UIO', '280818_PRUEBA', 'ENTREGADO']);
  await assert.rejects(prepararLector({connection: c, ...identidad(), sinDatos: true, aplicar: false}),
    /ya tiene historia/);
});

test('sin la bandera sigue exigiendo un plan trasladado', omitir, async t => {
  const c = await baseVacia(t);
  await assert.rejects(prepararLector({connection: c, ...identidad(), aplicar: false}),
    /El plan no está trasladado/);
});
