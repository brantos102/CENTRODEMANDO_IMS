import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {limiteEcuador,vencido,programarPlazos,avisarPlazo} from '../src/centro/plazos.mjs';
import {requiereInicio,puedeAvisar,tareaAbierta} from '../src/centro/recordatorios.mjs';

test('plazo opcional solo de gestión, precisión de segundos en Ecuador',()=>{
 const fecha='2026-12-15';
 assert.equal(limiteEcuador('',fecha,'OPERARIO'),null);
 for(const rol of ['ADMIN','LIDER'])assert.equal(limiteEcuador(fecha+'T10:30',fecha,rol),fecha+'T10:30:00');
 for(const x of ['2026-12-14T11:00','2027-02-29T11:30',fecha+'T24:00',fecha+'T12:01:60'])assert.throws(()=>limiteEcuador(x,fecha,'LIDER'));
 for(const rol of ['COORDINADOR','OPERARIO'])assert.throws(()=>limiteEcuador(fecha+'T10:30',fecha,rol));
 const x={limite:fecha+'T10:30:05'};
 assert.equal(vencido(x,Date.parse(fecha+'T15:30:05Z')),false);
 assert.equal(vencido(x,Date.parse(fecha+'T15:30:06Z')),true);
});
test('inicio deja de aplicar al asignar, vincular, avanzar o cerrar',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE ims_cm_evento(id,eliminado,estado,avance,responsable_id,responsable_nombre);CREATE TABLE ims_cm_equipo(evento_id,estado);CREATE TABLE ims_cm_vinculo(evento_id);INSERT INTO ims_cm_evento VALUES(1,0,'Pendiente',0,NULL,'')");
 const c={execute:(s,a)=>[db.prepare(s).all(...a)]};
 assert.ok(await requiereInicio(c,1));
 for(const sql of ["UPDATE ims_cm_evento SET estado='En curso'","UPDATE ims_cm_evento SET responsable_id=2","UPDATE ims_cm_evento SET avance=1","INSERT INTO ims_cm_equipo VALUES(1,'ACTIVO')","INSERT INTO ims_cm_vinculo VALUES(1)","UPDATE ims_cm_evento SET estado='Entregado'"]){
 db.exec('BEGIN;'+sql);assert.equal(await requiereInicio(c,1),false);db.exec('ROLLBACK');
 }
 db.close();
});
test('solo el operario responsable en su sede puede avisar, con permiso vigente',()=>{
 const e={sede:'GYE',responsable_id:'a',estado:'En curso'},p={rol:'OPERARIO',permisos:{},sedes:['GYE']};
 assert.ok(puedeAvisar(p,'a',e));assert.ok(!puedeAvisar(p,'b',e));assert.ok(!puedeAvisar({...p,sedes:['UIO']},'a',e));
 assert.ok(!puedeAvisar({...p,modulos:{notificaciones:false}},'a',e));assert.ok(!tareaAbierta({...e,estado:'Entregado'}));
});
test('dos sondeos generan un solo trabajo, se vuelve a comprobar el cierre antes de enviar',async()=>{
 let jobs=[],abierto=true,enviados=0;
 const x={id:'a',limite:'2020-12-01T08:00:01',sede:'UIO',titulo:'Test',eventoId:'e'};
 const c={execute:(sql,args)=>{
 if(sql.includes('FROM ims_cm_auditoria'))return [abierto?[x]:[]];
 if(sql.startsWith('SELECT id FROM'))return [jobs];
 if(sql.startsWith('INSERT')){jobs.push({id:args[0],parametros:args[2]});return [];}
 if(sql.includes('SELECT DISTINCT u.correo'))return [[{correo:'prueba@example.org'}]];
 throw Error(sql);
 }};
 for(let i=0;i<2;i++)await programarPlazos(c,{actorId:1},['UIO']);
 assert.equal(jobs.length,1);
 const correo=async()=>{enviados++;return {enviado:true}};
 abierto=false;assert.ok((await avisarPlazo(c,jobs[0],['UIO'],correo)).omitido);assert.equal(enviados,0);
 abierto=true;await avisarPlazo(c,jobs[0],['UIO'],correo);assert.equal(enviados,1);
});
test('Calendar no reenvía invitación por pasar a En curso y retira los avisos del organizador',async()=>{
 const {sincronizarEventoGoogle}=await import('../src/centro/conectores.mjs');
 const e={id:'11111111-1111-4111-8111-111111111111',estado:'En curso',fecha_inicio:'2026-12-15',duracion:1,asistentes:['a@example.org']};
 let actualizacion;
 const mock=async(url,o)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'simulado'});
  if(o.method==='PUT'){actualizacion=JSON.parse(o.body);assert.match(url,/sendUpdates=none/);return Response.json({});}
  return Response.json({extendedProperties:{private:{imsEvento:e.id}},start:{date:e.fecha_inicio},end:{date:'2026-12-16'},attendees:[{email:e.asistentes[0],responseStatus:'accepted'}]});
 };
 await sincronizarEventoGoogle({calendario:'primary',notificarEquipo:true},e,mock);
 assert.deepEqual(actualizacion.reminders,{useDefault:false});assert.equal(actualizacion.attendees[0].responseStatus,'accepted');
});

test('prórrogas sucesivas conservan autor, invalidan trabajos y rechazan cambios simultáneos',async()=>{
 const {cambiarPlazo,plazosAbiertos}=await import('../src/centro/plazos.mjs');
 const id=crypto.randomUUID(),plazo=crypto.randomUUID(),autor=crypto.randomUUID();
 const rows=[{tipo:'plazo',id:plazo,inventarioId:id,autor,limite:'2026-12-10T09:00:00'}];
 const c={execute:async sql=>sql.includes('FROM ims_cm_auditoria')?[rows]:[[{sede:'GYE'}]]};
 const pf={rol:'LIDER',permisos:{crear:true},modulos:{notificaciones:true},sedes:['GYE']};
 const s={id,plazo,clase:'INVENTARIO',accion:'EXTENDER',motivo:'Reconteo',limite:'2026-12-14T09:01'};
 const cambiar=(sol={},perfil={})=>cambiarPlazo(c,{...pf,...perfil},{...s,...sol},Date.parse('2026-12-14T14:00:00Z'));
 for(const perfil of [{rol:'OPERARIO'},{rol:'COORDINADOR'},{sedes:['UIO']}])await assert.rejects(cambiar({},perfil));
 for(const sol of [{motivo:' '},{limite:''},{limite:'2026-12-14T09:00:00'},{limite:'2026-12-10T09:00'}])await assert.rejects(cambiar(sol));
 const aplicar=({resultado})=>rows.unshift({...resultado,tipo:'cambiar-plazo',limite:resultado.limite??'null',id:crypto.randomUUID()});
 const r=await cambiar();assert.equal(r.antes.limite,rows[0].limite);aplicar(r);
 await assert.rejects(cambiar({accion:'CANCELAR'}));
 const [x]=await plazosAbiertos(c,pf.sedes);
 assert.equal(x.autor,autor);assert.notEqual(x.id,plazo);assert.equal(x.limite,'2026-12-14T09:01:00');
 assert.equal((await avisarPlazo(c,{parametros:JSON.stringify({plazo})},pf.sedes,assert.fail)).omitido,true);
 aplicar(await cambiar({plazo:x.id,limite:'2026-12-14T09:01:01'}));
 const [y]=await plazosAbiertos(c,pf.sedes);assert.notEqual(y.id,x.id);
 aplicar(await cambiar({plazo:y.id,accion:'CANCELAR'},{rol:'ADMIN'}));
 assert.deepEqual(await plazosAbiertos(c,pf.sedes),[]);
 await assert.rejects(cambiar({plazo:y.id,limite:'2027-01-02T11:00'}));
});

test('fin planificado calcula días inclusivos, también en febrero bisiesto, sin dar por entregado',async()=>{
 const {evento,finalEvento}=await import('../src/centro/dominio.mjs');
 const base={sede:'GYE',titulo:'Prueba',cliente:'Demo',fechaInicio:'2028-02-28',duracion:2};
 assert.equal(evento(base).fecha_fin,null);
 assert.equal(finalEvento(evento(base)),'2028-02-29');
 assert.equal(evento({...base,fechaFin:base.fechaInicio}).duracion,1);
 const e=evento({...base,fechaFin:'2028-03-01'});
 assert.equal(e.duracion,3);assert.equal(finalEvento(e),'2028-03-01');assert.equal(e.estado,undefined);
 assert.throws(()=>evento({...base,fechaFin:'2028-02-27'}));
});
