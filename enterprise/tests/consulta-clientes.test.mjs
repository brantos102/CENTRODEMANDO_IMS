import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID as id} from 'node:crypto';
import {guardarClientes,consultarClientes,rutaLectura} from '../src/centro/consulta-clientes.mjs';

test('lectores solo consultan datos propios y cambian su clave',()=>{
 for(const ruta of ['dashboard','contexto','trabajos','usuarios','evento','reportes','avisos']){
  for(const metodo of ['GET','POST'])assert.equal(rutaLectura(metodo,ruta),false);
 }
 assert.equal(rutaLectura('GET','consulta-clientes'),true);
 assert.equal(rutaLectura('POST','clave'),true);
});
test('consulta por cliente y sede, mixtos, primera captura cero, ampliación y revocación',async()=>{
 const db=new DatabaseSync(':memory:');
 db.function('CONCAT',(a,b)=>a+b);
 db.function('LOCATE',(a,b)=>b?.indexOf(a)+1||0);
 const c={execute:(sql,args)=>[db.prepare(sql.replace('LEFT(i.id,8)','substr(i.id,1,8)')).all(...args)]};
 const a=id(),b=id(),i=id(),j=id(),actorId=id();
 db.exec(`CREATE TABLE ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues,creado_en INTEGER PRIMARY KEY);
 CREATE TABLE ims_op_cliente(id,nombre);
 INSERT INTO ims_op_cliente VALUES('${a}','A'),('${b}','B');
 CREATE TABLE ims_op_inventario(id,sede,estado,codigo_operativo);
 INSERT INTO ims_op_inventario VALUES('${i}','GYE','EN_PROCESO','A+B'),('${j}','UIO','ENTREGADO','A');
 CREATE TABLE ims_op_inventario_cliente(inventario_id,cliente_id);
 INSERT INTO ims_op_inventario_cliente VALUES('${i}','${a}'),('${i}','${b}'),('${j}','${a}');
 CREATE TABLE ims_nat_inventario(inventario_id,fecha_inicio,fecha_entrega,borrador);
 CREATE TABLE ims_op_linea(id,inventario_id,cliente_id,sku,conteo_1,conteo_2,conteo_final);
 INSERT INTO ims_op_linea VALUES('${id()}','${i}','${a}','001',0,NULL,NULL),('${id()}','${i}','${b}','002',NULL,NULL,NULL),('${id()}','${j}','${a}','003',1,NULL,NULL);
 CREATE TABLE ims_op_detalle_linea(linea_id,descripcion,posicion,lote,serie);
 CREATE TABLE ims_nat_linea(linea_id,depot);`);
 const asignar=(clientesLectura,rol='ADMIN')=>guardarClientes(c,{actorId:id()},{rol},{clientesLectura,operacionId:id(),rol:'COORDINADOR'},actorId);
 const ver=(q={})=>consultarClientes(c,{actorId},{rol:'COORDINADOR',sedes:['GYE'],modulos:{}},q);
 assert.equal((await ver()).inventarios.length,0);
 await assert.rejects(asignar([a],'LIDER'));
 await asignar([a]);
 const {inventarios:[r,...otros]}=await ver();
 assert.equal(otros.length,0);assert.equal(r.total,1);assert.equal(r.contadas,1);assert.match(r.codigo,/Mixto/);
 await assert.rejects(ver({cliente:b,inventario:i}));
 assert.equal((await ver({cliente:a,inventario:j})).lineas.length,0);
 assert.deepEqual((await ver({cliente:a,inventario:i,buscar:'00'})).lineas.map(l=>l.sku),['001']);
 await asignar([a,b]);assert.equal((await ver()).inventarios.length,2);
 await asignar([]);await assert.rejects(ver({cliente:a,inventario:i}));
 db.close();
});
