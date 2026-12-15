import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identificadorIMS,correoCanonico,crearHashPassword} from '../src/auth/credenciales.mjs';
import {iniciarSesion} from '../src/auth/sesiones.mjs';

test('identificador de operario es único sin distinguir mayúsculas y no es correo',()=>{
 assert.equal(identificadorIMS(' GYE.Ana01 ','OPERARIO'),'gye.ana01');
 assert.equal(identificadorIMS(' 00123 '),'00123');
 for(const rol of ['ADMIN','LIDER','AUDITOR','COORDINADOR']){
  assert.throws(()=>identificadorIMS('gye.ana01',rol));
  assert.equal(identificadorIMS('Ana@Example.org',rol),'ana@example.org');
 }
 for(const valor of ['','a b','-op','ana@','a'.repeat(41),null])assert.throws(()=>identificadorIMS(valor));
 assert.throws(()=>correoCanonico('gye.ana01'));
});
test('acceso local verifica la contraseña y la cuenta activa antes de crear sesión',async()=>{
 const clave='Prueba_local_0001',usuario={actor_id:'op',nombre:'Ana',correo:'gye.ana01',version:1,password_hash:await crearHashPassword(clave)};
 let activo=1,sesiones=0;
 const c={beginTransaction(){},commit(){},rollback(){},release(){},async execute(sql,params){
  if(sql.startsWith('SELECT intentos'))return [[{intentos:1}]];
  if(sql.includes('FROM ims_auth_usuario WHERE correo')){assert.deepEqual(params,[usuario.correo]);return [[usuario]];}
  if(sql.includes('FROM ims_auth_usuario WHERE actor_id'))return [[usuario]];
  if(sql.includes('FROM ims_op_actor'))return [[{activo}]];
  if(sql.includes('INSERT INTO ims_auth_sesion'))sesiones++;
  return [[]];
 }};
 const pool={execute:c.execute,getConnection:async()=>c};
 const login=contrasena=>iniciarSesion(pool,{correo:' GYE.ANA01 ',contrasena});
 assert.equal((await login(clave)).usuario.actorId,'op');
 await assert.rejects(login('incorrecta'),{codigo:'CREDENCIALES_INVALIDAS'});
 activo=0;await assert.rejects(login(clave),{codigo:'CREDENCIALES_INVALIDAS'});
 assert.equal(sesiones,1);
});
test('un líder da de alta un operario local, el equipo le permite contar sin supervisión',async()=>{
 const {mutarCentro,permisosEquipo}=await import('../src/centro/servicio.mjs');
 const writes=new Map();
 const conexion={execute:async(sql,a)=>{
  if(sql.startsWith('SELECT p.rol,'))return [[{rol:'LIDER'}]];
  if(sql.startsWith('SELECT sede FROM ims_cm_acceso'))return [[{sede:'GYE'}]];
  if(sql.startsWith('SELECT q.actor_id'))return [[{actor_id:writes.get('ims_cm_perfil')[0],papel:'APOYO',inventario_id:'inv',cliente_id:'cli'}]];
  if(sql.startsWith('SELECT rol,rol_wms'))return [[{rol:'OPERARIO',rol_wms:'OPERADOR'}]];
  if(sql.startsWith('INSERT INTO'))writes.set(sql.match(/^INSERT INTO (\w+)/)[1],a);
  return [[]];
 }};
 const solicitud={operacionId:crypto.randomUUID(),rol:'OPERARIO',correo:'GYE.ana01',nombre:'Ana',contrasena:'Prueba_sintetica_01',sedes:['GYE']};
 const alta=s=>mutarCentro({conexion,principal:{actorId:'lider'},tipo:'usuario',solicitud:s});
 await assert.rejects(alta({...solicitud,sedes:['UIO']}),{codigo:'SIN_PERMISO'});
 const {actorId}=await alta(solicitud);
 assert.deepEqual(writes.get('ims_cm_perfil'),[actorId,'OPERARIO','OPERADOR','',1]);
 assert.equal(writes.get('ims_auth_usuario')[1],'gye.ana01');
 assert.ok(!writes.has('ims_op_permiso'));
 await permisosEquipo(conexion,'tarea');
 assert.deepEqual(writes.get('ims_op_permiso'),[actorId,'inv','cli',1]);
 assert.equal(writes.get('ims_nat_perfil')[3],'OPERADOR');
});
