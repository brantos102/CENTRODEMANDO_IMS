import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verificarUnidadesERP} from '../tools/verificar-unidades-erp.mjs';
function pool(rows,extras=[],eventos=[]){return {query:async sql=>sql.startsWith('SELECT DATABASE')?[[{nombre:'centromando_ims_pruebas_unidades',usuario:'ims_cm_operacion@%'}]] : sql.includes('FROM ims_nat_evento')?[eventos]:sql.includes('WHERE e.linea_id IS NULL')?[extras]:[rows]};}
test('conciliación de cortes ERP usa stock guardado y cantidades exactas, no el texto de la interfaz',async()=>{
 const r=await verificarUnidadesERP(pool([{filas:485,lineas_actuales:'485',origenes_actuales:'485',unidades:'66818.000000000',unidades_actuales:'66818.000000000'}]));assert.equal(r.unidades_de_cortes_erp,'66.818');assert.equal(r.cantidades_exactas_verificadas,true);assert.equal(r.base_de_datos_modificada,false);
});
test('una diferencia de una milmillonésima o una procedencia faltante detienen sin redondear',async()=>{
 const base={filas:1,lineas_actuales:1,origenes_actuales:1,unidades:'9007199254740993.123456789',unidades_actuales:'9007199254740993.123456789'};
 for(const cambio of [{unidades_actuales:'9007199254740993.123456788'},{lineas_actuales:0},{origenes_actuales:0}])await assert.rejects(verificarUnidadesERP(pool([{...base,...cambio}])));
});
import {diagnostico} from '../tools/verificar-unidades-erp.mjs';
test('diagnóstico separa causas y omite mensajes y datos de conexión',async()=>{
 const fila={filas:1,lineas_actuales:1,origenes_actuales:0,unidades:'1',unidades_actuales:'2'};
 await assert.rejects(verificarUnidadesERP(pool([fila,{...fila,unidades:'privado'}])),e=>{
  const d=diagnostico(e);
  assert.equal(d.total,2);
  assert.deepEqual(d.primeros[0].motivos,['ORIGENES','UNIDADES']);
  assert.ok(!JSON.stringify(d).includes('privado'));
  return true;
 });
 assert.deepEqual(diagnostico(Error('privado')),{motivo:'CONSULTA_O_CONEXION'});
});
test('ampliaciones justificadas por inventario, identificador y unidades exactas',async()=>{
 const inventario_id='demo',corte={inventario_id,filas:1,lineas_actuales:1,origenes_actuales:1,unidades:'2',unidades_actuales:'2'};
 const extra={inventario_id,linea_id:'adicional',depot:'1.000000001'};
 const ev={inventario_id,resultado:JSON.stringify({inventarioId:inventario_id,lineas:['adicional'],unidades:extra.depot})};
 const r=await verificarUnidadesERP(pool([corte],[extra],[ev]));
 assert.equal(r.filas_ampliadas,1);assert.equal(r.lineas_erp_verificadas,1);
 for(const [xs,es] of [[[extra],[]],[[],[ev]],[[extra],[ev,ev]],[[{...extra,depot:'1'}],[ev]],[[extra],[{...ev,resultado:'{}'}]]]){
  await assert.rejects(verificarUnidadesERP(pool([corte],xs,es)),{motivo:'CORTE_ERP'});
 }
 await assert.rejects(verificarUnidadesERP(pool([{...corte,unidades_actuales:'3'}],[extra],[ev])),{motivo:'CORTE_ERP'});
});
