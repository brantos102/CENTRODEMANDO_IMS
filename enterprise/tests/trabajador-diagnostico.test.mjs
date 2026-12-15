import {test} from 'node:test';
import assert from 'node:assert/strict';
import {diagnosticoTrabajador} from '../src/centro/trabajador-diagnostico.mjs';
import {iniciarTrabajadorCentro} from '../src/centro/trabajos.mjs';

test('diagnóstico de cola limita repetición y oculta SQL, credenciales y mensajes externos',()=>{
 let tiempo=0;const eventos=[],d=diagnosticoTrabajador(x=>eventos.push(x),{ahora:()=>tiempo});
 const e=Object.assign(new Error('SECRETO'),{codigo:'GUARDADO_RECHAZADO',sql:'SECRETO',cause:Object.assign(new Error('TOKEN'),{code:'ER_TABLEACCESS_DENIED_ERROR'})});
 d.etapa('PROGRAMAR_CONTEOS');d.error(e);tiempo=3000;d.error(e);assert.equal(eventos.length,1);
 tiempo=60000;d.error(e);assert.equal(eventos.length,2);assert.equal(eventos[0].causa,'ER_TABLEACCESS_DENIED_ERROR');
 d.etapa('EJECUTAR',{id:'id',tipo:'PLANILLA_GOOGLE',parametros:{password:'SECRETO'}});
 tiempo=119999;d.comprobarDemora();assert.equal(eventos.length,2);tiempo=120000;d.comprobarDemora();d.comprobarDemora();assert.equal(eventos.length,3);
 assert.equal(eventos[2].trabajoId,'id');assert.equal(eventos[2].evento,'ETAPA_DEMORADA');assert.ok(!/SECRETO|TOKEN|password|sql/.test(JSON.stringify(eventos)));
 assert.doesNotThrow(()=>diagnosticoTrabajador(()=>{throw Error('registro no disponible');}).emitir('INICIADO'));
});

test('fallar la continuación no deja planillas pendientes ni oculta el rechazo de su configuración',async()=>{
 let estado='PENDIENTE',resultado;const eventos=[];
 const pool={async execute(sql,args){
  if(sql.startsWith('SELECT id,actor_id,tipo,parametros,resultado'))throw Object.assign(Error('SQL privado'),{code:'ER_BAD_FIELD_ERROR'});
  if(sql.startsWith('SELECT * FROM ims_cm_trabajo'))return [[{id:'job',actor_id:'actor',tipo:'PLANILLA_GOOGLE',parametros:'{"inventarioId":"11111111-1111-4111-8111-111111111111"}'}]];
  if(sql.includes("WHERE id=? AND estado='PENDIENTE'")){estado='EJECUTANDO';return [{affectedRows:1}];}
  if(sql.startsWith('SELECT cifrado'))return [[]];
  if(sql.includes("SET estado='ERROR'")&&sql.includes('WHERE id=?')){estado='ERROR';resultado=JSON.parse(args[0]);}
  return [{affectedRows:0}];
 }};
 const w=iniciarTrabajadorCentro({pool,intervalo:999999,registrar:x=>eventos.push(x)});
 try{await w.ejecutar();assert.equal(estado,'ERROR');assert.match(resultado.mensaje,/Configura primero/);assert.ok(eventos.some(x=>x.etapa==='CONTINUAR_SINCRONIZACIONES'&&x.codigo==='ER_BAD_FIELD_ERROR'));assert.ok(eventos.some(x=>x.evento==='TRABAJO_INICIADO'));assert.ok(!JSON.stringify(eventos).includes('SQL privado'));}finally{await w.cerrar();}
});

test('fallo al seleccionar se registra y el siguiente ciclo reintenta sin ejecutores concurrentes',async()=>{
 let consultas=0,liberar;const eventos=[],espera=new Promise(r=>liberar=r);
 const pool={async execute(sql){
  if(sql.startsWith('SELECT id,actor_id,tipo,parametros,resultado'))return [[]];
  if(sql.startsWith('SELECT * FROM ims_cm_trabajo')){consultas++;if(consultas===1){await espera;throw Object.assign(Error('privado'),{code:'ER_LOCK_WAIT_TIMEOUT'});}return [[]];}
  return [{affectedRows:0}];
 }};
 const w=iniciarTrabajadorCentro({pool,intervalo:999999,registrar:x=>eventos.push(x)});
 try{const a=w.ejecutar(),b=w.ejecutar();assert.equal(a,b);liberar();await a;assert.equal(consultas,1);assert.ok(eventos.some(x=>x.etapa==='SELECCIONAR'&&x.codigo==='ER_LOCK_WAIT_TIMEOUT'));await w.ejecutar();assert.equal(consultas,2);}finally{await w.cerrar();}
});

test('Sheets procesa su turno aunque la sincronización general esté bloqueada',async()=>{
 let liberar,consultas=0;
 const espera=new Promise(r=>liberar=r);
 const pool={async execute(sql){
  if(sql.startsWith('SELECT id,actor_id,tipo,parametros,resultado'))await espera;
  if(sql.startsWith('SELECT * FROM ims_cm_trabajo')&&sql.includes("AND tipo='PLANILLA_GOOGLE'"))consultas++;
  return [[]];
 }};
 const w=iniciarTrabajadorCentro({pool,separarPlanillas:true,registrar:()=>{}});
 try{await new Promise(r=>setImmediate(r));assert.equal(consultas,1);}
 finally{liberar();await w.cerrar();}
});
