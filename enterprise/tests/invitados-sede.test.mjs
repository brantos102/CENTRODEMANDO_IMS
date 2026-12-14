import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {equipoRecordatorio} from '../src/centro/recordatorios.mjs';
test('Calendar amplía solo a líderes y admins activos de la sede sin duplicar asignados',async()=>{
 const db=new DatabaseSync(':memory:'),id='11111111-1111-4111-8111-111111111111';
 db.exec(`CREATE TABLE ims_cm_evento(id,sede,eliminado,responsable_id);
 CREATE TABLE ims_cm_acceso(actor_id,sede);
 CREATE TABLE ims_op_actor(id,activo);
 CREATE TABLE ims_cm_perfil(actor_id,rol);
 CREATE TABLE ims_auth_usuario(actor_id,nombre,correo);
 CREATE TABLE ims_cm_equipo(evento_id,actor_id,estado);
 INSERT INTO ims_cm_evento VALUES('${id}','GYE',0,1);
 INSERT INTO ims_cm_equipo VALUES('${id}',1,'ACTIVO'),('${id}',4,'ACTIVO');`);
 for(const [i,rol] of ['LIDER','ADMIN','LIDER','OPERARIO','OPERARIO','ADMIN','LIDER'].entries()){
 const n=i+1;db.exec(`INSERT INTO ims_cm_acceso VALUES(${n},'${n===6?'UIO':'GYE'}');
 INSERT INTO ims_op_actor VALUES(${n},${n===7?0:1});
 INSERT INTO ims_cm_perfil VALUES(${n},'${rol}');
 INSERT INTO ims_auth_usuario VALUES(${n},'Prueba','${n}@example.org');`);}
 const c={execute:(sql,args)=>[db.prepare(sql).all(...args)]};
 assert.deepEqual((await equipoRecordatorio(c,id)).map(x=>x.actor_id),[1,4]);
 assert.deepEqual((await equipoRecordatorio(c,id,{invitarMandos:true})).map(x=>x.actor_id),[1,2,3,4]);db.close();
});
