import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RUTAS_IMS,GUIAS_IMS} from '../public/ayuda-ims.mjs';
import {identificadorIMS,crearHashPassword,verificarPassword} from '../src/auth/credenciales.mjs';
test('Flexnet usa identificador canónico y clave local para los perfiles con correo',async()=>{
 for(const rol of ['ADMIN','LIDER','COORDINADOR','OPERARIO','AUDITOR'])
  assert.equal(identificadorIMS(' Demo@FlexnetEcuador.com ',rol),'demo@flexnetecuador.com');
 const clave='ejemplo-ficticio-local';
 assert.ok(await verificarPassword(clave,await crearHashPassword(clave)));
});
test('todos los temas de las rutas de capacitación tienen pasos',()=>{
 for(const [, ...temas] of Object.values(RUTAS_IMS))
  for(const t of ['acceso',...temas])assert.ok(GUIAS_IMS[t]?.pasos.length,t);
});
import {administraCuenta,ambasSedes,recursoGlobal} from '../src/centro/dominio.mjs';
test('administrador local solo gestiona cuentas de su sede',()=>{
 const perfil={rol:'ADMIN',sedes:['GYE']};
 assert.equal(ambasSedes(perfil.sedes),false);
 assert.ok(administraCuenta(perfil,['GYE']));
 for(const sedes of [[],['UIO'],['GYE','UIO']])assert.equal(administraCuenta(perfil,sedes),false);
 assert.equal(administraCuenta({...perfil,rol:'LIDER'},['GYE']),false);
 for(const ruta of ['cierre','auditoria','conexiones','google/iniciar'])assert.ok(recursoGlobal(ruta));
 assert.equal(recursoGlobal('usuarios'),false);
});
