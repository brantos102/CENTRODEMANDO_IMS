import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {equipoRecordatorio} from '../src/centro/recordatorios.mjs';
test('Calendar incluye líderes activos de sede y amplía a otros mandos sin duplicar',async()=>{
 const db=new DatabaseSync(':memory:'),id='11111111-1111-4111-8111-111111111111';
 db.exec(`CREATE TABLE ims_cm_evento(id,sede,eliminado,responsable_id,cliente);
 CREATE TABLE ims_cm_auditoria(tipo,resultado,creado_en,operacion_id); CREATE TABLE ims_op_cliente(id,nombre); INSERT INTO ims_op_cliente VALUES('a','A');
 CREATE TABLE ims_cm_vinculo(evento_id,inventario_id); CREATE TABLE ims_op_inventario_cliente(inventario_id,cliente_id);
 CREATE TABLE ims_cm_acceso(actor_id,sede);
 CREATE TABLE ims_op_actor(id,activo);
 CREATE TABLE ims_cm_perfil(actor_id,rol);
 CREATE TABLE ims_auth_usuario(actor_id,nombre,correo);
 CREATE TABLE ims_cm_equipo(evento_id,actor_id,estado);
 INSERT INTO ims_cm_evento VALUES('${id}','GYE',0,1,'A');
 INSERT INTO ims_cm_equipo VALUES('${id}',1,'ACTIVO'),('${id}',4,'ACTIVO');`);
 for(const [i,rol] of ['LIDER','ADMIN','LIDER','OPERARIO','OPERARIO','ADMIN','LIDER','COORDINADOR'].entries()){
 const n=i+1;db.exec(`INSERT INTO ims_cm_acceso VALUES(${n},'${n===6?'UIO':'GYE'}');
 INSERT INTO ims_op_actor VALUES(${n},${n===7?0:1});
 INSERT INTO ims_cm_perfil VALUES(${n},'${rol}');
 INSERT INTO ims_auth_usuario VALUES(${n},'Prueba','${n}@example.org');`);}
 const c={execute:(sql,args)=>[db.prepare(sql).all(...args)]};
 assert.deepEqual((await equipoRecordatorio(c,id)).map(x=>x.actor_id),[1,3,4]);
 assert.deepEqual((await equipoRecordatorio(c,id,{invitarMandos:true})).map(x=>x.actor_id),[1,2,3,4]);
 db.prepare('INSERT INTO ims_cm_auditoria VALUES (?,?,1,1)').run('lectura:8',JSON.stringify({actorId:8,clientes:['a']}));
 db.exec("UPDATE ims_auth_usuario SET correo='gye.ana01' WHERE actor_id=4");
 assert.deepEqual((await equipoRecordatorio(c,id,{invitarMandos:true})).map(x=>x.actor_id),[1,2,3,8]);db.close();
});
import {sincronizarAgendaVerificada} from '../src/centro/conectores.mjs';
test('repara el mismo evento, exige confirmación de invitados y evita repetir avisos',async()=>{
 const id='11111111-1111-4111-8111-111111111111',cfg={notificarEquipo:true,calendario:'primary'},e={id,fecha_inicio:'2026-12-14',duracion:1,asistentes:['a@example.org','b@example.org']};
 let evento={extendedProperties:{private:{imsEvento:id}},attendees:[{email:e.asistentes[0],responseStatus:'accepted'}]},writes=0;
 const mock=async(url,o)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'fake'});
  if(o.method){assert.equal(o.method,'PUT');assert.match(url,/sendUpdates=all/);evento=JSON.parse(o.body);if(++writes===1)evento.attendees.pop();}
  return Response.json(evento);
 };
 await assert.rejects(sincronizarAgendaVerificada(cfg,e,mock),/no confirmó/);
 assert.equal((await sincronizarAgendaVerificada(cfg,e,mock)).invitadosConfirmados,2);
 assert.equal(evento.attendees[0].responseStatus,'accepted');
 assert.equal((await sincronizarAgendaVerificada(cfg,e,mock)).sinCambios,true);
 assert.equal(writes,2);
});
