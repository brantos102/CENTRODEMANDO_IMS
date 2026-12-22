import test from 'node:test';
import assert from 'node:assert/strict';
import {resumenSku} from '../src/mysql/consultas.mjs';
import {saldosSku} from '../src/conexiones/vistas-erp.mjs';
import {crucesSku,distanciaSku} from '../public/presentacion-conteo.mjs';

test('Cruces de un cliente con saldos opuestos y unidades iguales, sin asumir cero en pendientes',()=>{
 const fila=(sku,fisico,unidad='UN',cliente_id='c')=>({vista:{sku,cliente_id,unidad,depot:'5',fisico}});
 const filas=resumenSku([fila('AB001','3'),fila('AB002','7'),fila('AB003',null),fila('AB004','7','KG'),fila('AB005','7','UN','otro'),fila('AB006','4')],'c');
 assert.equal(filas.length,5);
 assert.equal(filas[2].diferencia,null);
 assert.deepEqual(crucesSku(filas[0],filas).map(x=>[x.sku,x.compensa]),[['AB002',true]]);
 assert.equal(distanciaSku('ABCDE','12345'),5);
 assert.ok(distanciaSku('ABCDEF','123456')>5);
});
test('Saldos ERP conservan ceros iniciales y separan unidades',()=>{
 const filas=['0.1','0.2','1'].map((depot,i)=>({sku:'001',unidad:i===2?'KG':'UN',depot}));
 assert.deepEqual(saldosSku(filas).map(x=>[x.sku,Number(x.total)]),[['001',0.3],['001',1]]);
});

import {permiteEscritura} from '../src/centro/dominio.mjs';
test('la excepción del operario se limita al envío individual de evidencia',()=>{
 const ruta='/api/centro/evidencias/11111111-1111-4111-8111-111111111111/drive';
 assert.ok(permiteEscritura('OPERARIO',ruta));
 assert.ok(!permiteEscritura('COORDINADOR',ruta));
 assert.ok(!permiteEscritura('OPERARIO','/api/centro/drive/carpetas'));
});

test('detalle de saldos agrupa partidas solo dentro de la misma posición, SKU y unidad',()=>{
 const filas=['A','B','A'].map((posicion,i)=>({sku:'001',unidad:'UN',posicion,depot:String(i+1)}));
 assert.deepEqual(saldosSku(filas,true).map(x=>[x.posicion,Number(x.total)]),[['A',4],['B',2]]);
});

import {monitorEnConexion} from '../src/centro/monitor.mjs';
test('administración ve el monitor de sus sedes sin permiso individual de captura',async()=>{
 for(const rol of ['ADMIN','LIDER']){
  let n=0;
  const c={execute(sql,args){
   n++;
   assert.equal(sql.includes('JOIN ims_op_permiso'),rol!=='ADMIN');
   assert.equal((sql.match(/\?/g)||[]).length,args.length);
   assert.match(sql,/i.sede IN/);assert.equal(args.at(-1),'UIO');
   return [[]];
  }};
  await monitorEnConexion(c,{actorId:'usuario'},{rol,sedes:['UIO']},'2026-12-21');
  assert.equal(n,2);
 }
});
