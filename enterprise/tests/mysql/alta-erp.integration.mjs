import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import mysql from 'mysql2/promise';
import {crearAltaAdminERP,validarAltaERP,comprobarCodigoAlta} from '../../src/conexiones/alta-admin.mjs';
import {crearGestorVistasERP} from '../../src/conexiones/vistas-erp.mjs';
import {descifrar} from '../../src/centro/conectores.mjs';
const datos={sede:'UIO',clienteNombre:'MIRGOR PRUEBA',codigo:'MIRGOR',userid:'usuario-sintetico',password:'secreto-sintetico'};
const respuesta={autenticacion_verificada:true,consulta_stock_verificada:true,filas_sin_codigo:0,codigos_observados:[{codigo:'MIRGOR',filas:2}],filas_observadas:2,previsualizacion:{totales_calculados:true}};
test('valida campos y no admite cuenta de otro cliente, sede o stock inválido',()=>{
 assert.equal(validarAltaERP({...datos,clienteNombre:' mirgor prueba '}).clienteNombre,'MIRGOR PRUEBA');
 for(const s of [{...datos,sede:'BOG'},{...datos,password:''},{...datos,url:'https://ejemplo.invalid'}])assert.throws(()=>validarAltaERP(s));
 assert.throws(()=>comprobarCodigoAlta({...respuesta,codigos_observados:[{codigo:'OTRO',filas:2}]},'MIRGOR'));
 assert.throws(()=>comprobarCodigoAlta({...respuesta,filas_sin_codigo:1},'MIRGOR'));
 assert.throws(()=>comprobarCodigoAlta({...respuesta,previsualizacion:{totales_calculados:false}},'MIRGOR'));
});
test('alta cifrada por sede, permisos, duplicados, reintentos y recuperación tras reinicio',async()=>{
 assert.equal(process.env.IMS_MYSQL_PRUEBAS,'1');assert.match(process.env.MYSQL_DATABASE,/^centromando_ims_pruebas(?:_[a-z0-9]+)?$/);
 const pool=mysql.createPool({host:process.env.MYSQL_HOST,port:Number(process.env.MYSQL_PORT),database:process.env.MYSQL_DATABASE,user:process.env.MYSQL_USER,password:process.env.MYSQL_PASSWORD,connectionLimit:4});
 const actor=randomUUID(),otro=randomUUID(),clave='a'.repeat(64),clientes=[];
 const base=[{referencia:createHash('sha256').update(JSON.stringify(['UIO','BASE'])).digest('hex').slice(0,24),sede:'UIO',etiqueta:'BASE',userid:'base',password:'base-secret',clienteId:null,clienteNombre:'BASE',codigosCliente:['BASE']}];
 const gestor=crearGestorVistasERP({conexiones:base});let reloj=Date.now();
 const nuevo=()=>crearAltaAdminERP({pool,clave,base,gestor,inspeccionar:async()=>respuesta,ahora:()=>reloj});const admin=nuevo(),p={actorId:actor};
 let iniciado=false;
 try{
  const [[prev]]=await pool.execute("SELECT tipo FROM ims_cm_conector WHERE tipo='ERP_REGISTRO_V1'");assert.equal(prev,undefined,'La prueba requiere un registro ERP vacío en la base sintética');iniciado=true;
  for(const [id,rol] of [[actor,'ADMIN'],[otro,'LIDER']]){await pool.execute('INSERT INTO ims_op_actor(id,activo) VALUES (?,1)',[id]);await pool.execute('INSERT INTO ims_cm_perfil(actor_id,rol) VALUES (?,?)',[id,rol]);await pool.execute("INSERT INTO ims_cm_acceso(actor_id,sede) VALUES (?,'UIO')",[id]);}
  await assert.rejects(admin.probar({actorId:otro},datos),/administrador/);
  await assert.rejects(admin.probar(p,{...datos,sede:'GYE'}),/administrador/);
  const fallido=crearAltaAdminERP({pool,clave,base,gestor,inspeccionar:async()=>{throw Object.assign(Error('TOKEN_PRIVADO'),{etapaERP:'AUTENTICACION',httpERP:401});}});
  const fallo=await fallido.probar(p,datos);await new Promise(r=>setImmediate(r));const detalle=await fallido.consultar(p,fallo.pruebaId);assert.equal(detalle.diagnostico.http,401);assert.match(detalle.mensaje,/rechazó/);assert.ok(!JSON.stringify(detalle).includes('TOKEN_PRIVADO'));await assert.rejects(fallido.guardar(p,fallo.pruebaId));
  const j=await admin.probar(p,datos);await new Promise(r=>setImmediate(r));assert.equal((await admin.consultar(p,j.pruebaId)).estado,'VALIDADA');
  await assert.rejects(admin.consultar({actorId:otro},j.pruebaId));
  const a=await admin.guardar(p,j.pruebaId);clientes.push(a.clienteId);assert.equal(a.existenciasModificadas,false);assert.equal(gestor.listar(['UIO']).length,2);
  assert.deepEqual(await admin.guardar(p,j.pruebaId),a);
  await assert.rejects(admin.probar(p,datos),/Ya hay/);
  const [[r]]=await pool.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='ERP_REGISTRO_V1'");assert.ok(!r.cifrado.includes(datos.password));assert.equal(descifrar(r.cifrado,clave)[0].password,datos.password);
  assert.ok(!JSON.stringify(await admin.contexto(p)).includes(datos.password));
  await pool.execute("INSERT INTO ims_cm_acceso(actor_id,sede) VALUES (?,'GYE')",[actor]);const g=await admin.probar(p,{...datos,sede:'GYE'});await new Promise(r=>setImmediate(r));const b=await admin.guardar(p,g.pruebaId);assert.equal(b.clienteId,a.clienteId);assert.equal(gestor.listar(['GYE']).length,1);
  await nuevo().recargar();assert.equal(gestor.listar(['UIO','GYE']).length,3);assert.deepEqual(gestor.listar(['UIO'])[0].codigosCliente,['BASE']);
  reloj+=600001;await assert.rejects(admin.consultar(p,j.pruebaId),/venció/);
 }finally{
  if(iniciado){await pool.execute("DELETE FROM ims_cm_conector WHERE tipo='ERP_REGISTRO_V1'");await pool.execute('DELETE FROM ims_cm_auditoria WHERE actor_id IN (?,?)',[actor,otro]);for(const id of clientes)await pool.execute('DELETE FROM ims_op_cliente WHERE id=?',[id]);for(const tabla of ['ims_cm_acceso','ims_cm_perfil'])await pool.execute(`DELETE FROM ${tabla} WHERE actor_id IN (?,?)`,[actor,otro]);await pool.execute('DELETE FROM ims_op_actor WHERE id IN (?,?)',[actor,otro]);}await pool.end();
 }
});
