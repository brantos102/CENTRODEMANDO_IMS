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
 const c={execute:(sql,args)=>[db.prepare(sql.replace(' COLLATE utf8mb4_0900_bin','').replace('LEFT(t.inventario_id_ims,8)','substr(t.inventario_id_ims,1,8)').replace('LEFT(i.id,8)','substr(i.id,1,8)')).all(...args)]};
 const a=id(),b=id(),i=id(),j=id(),actorId=id();
 db.exec(`CREATE TABLE ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues,creado_en INTEGER PRIMARY KEY);
 CREATE TABLE ims_op_operacion(linea_id,inventario_id,actor_id,operacion_id,creado_en);
 CREATE TABLE ims_auth_usuario(actor_id,nombre);
 CREATE TABLE ims_cm_codigo(sku,meses,sede,cliente,abc);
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
 CREATE TABLE ims_nat_linea(linea_id,depot,abc);`);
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
 db.exec(`INSERT INTO ims_auth_usuario VALUES('op','Operario');
 INSERT INTO ims_op_operacion SELECT id,inventario_id,'op','1','2026-12-01' FROM ims_op_linea;`);
 assert.equal((await ver({cliente:a,inventario:i})).lineas[0].ultimaOperacion.usuario,'Operario');
 await assert.rejects(ver({cliente:b,entregados:'1'}));
 db.exec(`ATTACH ':memory:' AS ims_indicadores;
 CREATE TABLE ims_indicadores.inventarios_consolidado(linea_id_ims,sede,consolidado_en,"FECHA FINAL",inventario_id_ims,PRODUCTO,ABC,DEPOT,"CONTEO FISICO",DESFASE,"RESULTADO UNIDADES",estado_inventario,cliente_id_ims);
 INSERT INTO ims_indicadores.inventarios_consolidado(linea_id_ims,sede,inventario_id_ims,PRODUCTO,estado_inventario,cliente_id_ims)
 VALUES('1','GYE','${i}','001','ENTREGADO','${a}'),('2','GYE','${i}','002','ENTREGADO','${b}'),('3','UIO','${j}','003','ENTREGADO','${a}');
 INSERT INTO ims_cm_codigo VALUES('004','[12]','GYE','A','A');
 INSERT INTO ims_nat_inventario VALUES('${i}','2026-12-01',NULL,0);`);
 const filtro={cliente:a,entregados:'1'};
 assert.equal((await ver(filtro)).filas.length,0);
 db.prepare("UPDATE ims_op_inventario SET estado='ENTREGADO' WHERE id=?").run(i);
 assert.deepEqual((await ver(filtro)).filas.map(r=>r.sku),['001']);
 assert.deepEqual((await ver({cliente:a,inventario:i,resumenSKU:'1'})).fuera,['004']);
 await asignar([a,b]);assert.equal((await ver()).inventarios.length,2);
 await asignar([]);await assert.rejects(ver({cliente:a,inventario:i}));
 db.close();
});
