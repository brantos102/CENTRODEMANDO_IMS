import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {SEDES, esSede, sedesDesde, sedesSQL} from '../src/dominio/sedes.mjs';

const enSubproceso = (sedes, codigo) =>
  execFileSync(process.execPath, ['--input-type=module', '-e', codigo],
    {env: {...process.env, IMS_SEDES: sedes}, encoding: 'utf8'}).trim();

test('sin IMS_SEDES la instalación conserva la operación de Ecuador', () => {
 assert.deepEqual([...SEDES], ['UIO', 'GYE']);
 assert.ok(esSede('UIO') && esSede('GYE'));
 assert.equal(esSede('MATRIZ'), false);
});

test('una casa matriz única es una lista de una sola sede', () => {
 assert.deepEqual([...sedesDesde('MATRIZ')], ['MATRIZ']);
 assert.equal(sedesSQL(sedesDesde('MATRIZ')), "'MATRIZ'");
});

test('normaliza espacios y minúsculas, conserva el orden declarado', () => {
 assert.deepEqual([...sedesDesde(' matriz , Bue ')], ['MATRIZ', 'BUE']);
 assert.deepEqual([...sedesDesde('GYE,UIO')], ['GYE', 'UIO']);
});

test('rechaza listas que romperían el CHECK del esquema', () => {
 for (const malo of ['', '   ', ',', '1MATRIZ', 'M', 'CON ESPACIO', 'MATRIZ,MATRIZ', "MATRIZ'); DROP"]) {
  assert.throws(() => sedesDesde(malo), undefined, 'debió rechazar ' + JSON.stringify(malo));
 }
 assert.throws(() => sedesDesde(Array.from({length: 21}, (_, i) => 'S' + i).join(',')));
});

test('sedesSQL produce exactamente el literal del CHECK', () => {
 assert.equal(sedesSQL(), "'UIO','GYE'");
 assert.equal(sedesSQL(sedesDesde('MATRIZ,BUE')), "'MATRIZ','BUE'");
 /* ninguna sede valida puede introducir comillas en el DDL */
 for (const s of sedesDesde('MATRIZ,BUE')) assert.equal(s.includes("'"), false);
});

test('la lista declarada llega a los módulos que validan sede', () => {
 assert.equal(enSubproceso('MATRIZ',
  "const {SEDES}=await import('./src/dominio/sedes.mjs');console.log(SEDES.join(','));"), 'MATRIZ');
 /* con una sede única: UIO se rechaza y MATRIZ pasa la validación completa.
     La referencia se calcula como exige el validador, para que el rechazo de UIO
     sea por la sede y no por un checksum inventado. */
 assert.equal(enSubproceso('MATRIZ', `
  const {createHash}=await import('node:crypto');
  const {validarRegistroRuntimeERP}=await import('./src/conexiones/registro-runtime.mjs');
  const ref=(s,e)=>createHash('sha256').update(JSON.stringify([s,e])).digest('hex').slice(0,24);
  const reg=s=>({formato:'ims-erp-runtime-v1',modo:'solo_previsualizacion',conexiones:[
   {referencia:ref(s,'X'),sede:s,etiqueta:'X',userid:'u',password:'p',
    clienteId:null,clienteNombre:'X',codigosCliente:['X']}]});
  let r='';
  try{ validarRegistroRuntimeERP(reg('UIO')); r+='UIO:acepto '; }catch{ r+='UIO:rechaza '; }
  try{ const c=validarRegistroRuntimeERP(reg('MATRIZ')); r+='MATRIZ:'+c[0].sede; }
  catch(e){ r+='MATRIZ:rechaza'; }
  console.log(r.trim());`), 'UIO:rechaza MATRIZ:MATRIZ')
});

test('los módulos principales cargan con una sola sede', () => {
 assert.equal(enSubproceso('MATRIZ', `
  await Promise.all(['./src/centro/dominio.mjs','./src/mysql/operacion-nativa.mjs',
   './src/mysql/consultas.mjs','./src/conexiones/registro-runtime.mjs',
   './src/centro/carpetas.mjs','./src/http/api.mjs'].map(m=>import(m)));
  console.log('ok');`), 'ok');
});
