import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {crearPoolConteos} from '../../src/mysql/conteos.mjs';
import {leerConsolidado} from '../../src/centro/consolidado-visor.mjs';
if(process.env.IMS_MYSQL_PRUEBAS!=='1'||!/^centromando_ims_pruebas(?:_[a-z0-9]+)?$/.test(process.env.MYSQL_DATABASE||''))throw Error('Solo base sintética propia.');
test('MySQL: formato real del consolidado, sedes, cursor y filtro fuera de la primera página',async()=>{
 const pool=await crearPoolConteos(process.env),c=await pool.getConnection();
 try{
  const sql=await readFile(new URL('../../sql/consultas/consolidado_mysql_completo_v2.sql',import.meta.url),'utf8');
  const ddl=sql.slice(sql.indexOf('CREATE TABLE IF NOT EXISTS'),sql.indexOf('\n\nDELIMITER'));
  await c.query(ddl.replace('CREATE TABLE IF NOT EXISTS ims_indicadores.inventarios_consolidado','CREATE TEMPORARY TABLE prueba_modal_consolidado'));
  for(let i=1;i<=103;i++)await c.execute('INSERT INTO prueba_modal_consolidado (`ID`,`PRODUCTO`,`POSICIÓN`,`DEPOT`,linea_id_ims,inventario_id_ims,cliente_id_ims,sede,estado_inventario,origen,consolidado_en) VALUES (?,?,?,?,?,?,?,?,?,?,?)',['TEST','000123',i===102?'BM-E-42-5':'BM-A-01-1','2000.125','00000000-0000-4000-8000-'+String(i).padStart(12,'0'),'00000000-0000-4000-8000-000000000200','00000000-0000-4000-8000-000000000201',i===103?'GYE':'UIO','ENTREGADO','NATIVO','2026-12-11 05:04:08.881505']);
  const adapter={execute:(sql,args)=>c.execute(sql.replaceAll('ims_indicadores.inventarios_consolidado','prueba_modal_consolidado'),args)},pf={rol:'COORDINADOR',permisos:{analitica:true},sedes:['UIO']};
  const entrega=await leerConsolidado(adapter,pf,{sede:"UIO",estado_inventario:"ENTREGADO"});assert.equal(entrega.total,102);assert.equal(Number(entrega.resumenSede.inventarios),1);
  assert.equal((await leerConsolidado(adapter,pf,{sede:"GYE",estado_inventario:"ENTREGADO"})).total,0);
  const a=await leerConsolidado(adapter,pf);assert.equal(a.total,102);assert.equal(a.filas.length,100);assert.equal(a.filas[0].PRODUCTO,'000123');assert.equal(a.filas[0].DEPOT,'2000.125');
  const b=await leerConsolidado(adapter,pf,{cursor:a.cursor,corte:a.corte});assert.equal(b.filas.length,2);assert.equal(b.cursor,null);assert.equal(b.filas[1]['POSICIÓN'],'BM-E-42-5');
  const f=await leerConsolidado(adapter,pf,{buscar:'BM-E-42-5',columna:'POSICIÓN'});assert.equal(f.total,1);assert.equal(f.filas.length,1);
  await c.execute("UPDATE prueba_modal_consolidado SET `RESULTADO UNIDADES`='CORRECTO' WHERE `POSICIÓN`='BM-E-42-5'");const pendientes=await leerConsolidado(adapter,pf,{novedades:'1'});assert.equal(pendientes.total,101);const combinado=await leerConsolidado(adapter,pf,{columnas:JSON.stringify({'PRODUCTO':'000123','POSICIÓN':'BM-E-42-5'})});assert.equal(combinado.total,1);
  await c.execute("UPDATE prueba_modal_consolidado SET DEPOT='2' WHERE `POSICIÓN`='BM-E-42-5'");const orden=await leerConsolidado(adapter,pf,{ordenar:'DEPOT',direccion:'ASC'});assert.equal(orden.filas[0].DEPOT,'2');assert.equal(orden.cursor,'p:100');const segunda=await leerConsolidado(adapter,pf,{ordenar:'DEPOT',direccion:'ASC',cursor:orden.cursor,corte:orden.corte});assert.equal(segunda.filas.length,2);assert.ok(!segunda.filas.some(x=>x.linea_id_ims===orden.filas[0].linea_id_ims));

  const actor='00000000-0000-4000-8000-000000000400',actual='00000000-0000-4000-8000-000000000200',hist='00000000-0000-4000-8000-000000000300',cli='00000000-0000-4000-8000-000000000201';
  for(const [tabla,cols] of [['ims_op_inventario','id CHAR(36),sede VARCHAR(50)'],['ims_nat_inventario','inventario_id CHAR(36),mostrar_depot INT'],['ims_nat_perfil','inventario_id CHAR(36),actor_id CHAR(36),cliente_id CHAR(36),rol VARCHAR(30)'],['ims_op_permiso','inventario_id CHAR(36),actor_id CHAR(36),cliente_id CHAR(36)'],['ims_cm_perfil','actor_id CHAR(36),rol VARCHAR(30)']])await c.query('CREATE TEMPORARY TABLE '+tabla+' ('+cols+')');
  await c.execute('INSERT INTO ims_op_inventario VALUES (?,?)',[actual,'UIO']);await c.execute('INSERT INTO ims_nat_inventario VALUES (?,1)',[actual]);await c.execute("INSERT INTO ims_nat_perfil VALUES (?,?,?,'OPERADOR')",[actual,actor,cli]);await c.execute('INSERT INTO ims_op_permiso VALUES (?,?,?)',[actual,actor,cli]);await c.execute("INSERT INTO ims_cm_perfil VALUES (?,'OPERARIO')",[actor]);await c.execute('UPDATE prueba_modal_consolidado SET inventario_id_ims=?',[hist]);
  const operador={rol:'OPERARIO',permisos:{analitica:false},sedes:['UIO']},contexto={inventario:actual,actorId:actor};
  const historial=await leerConsolidado(adapter,operador,{columna:'PRODUCTO',buscar:'000123'},contexto);assert.equal(historial.total,102);assert.equal(historial.filas[0].inventario_id_ims,hist);
  const detalle=await leerConsolidado(adapter,operador,{historico:hist},contexto);assert.equal(detalle.total,102);
  await c.execute('UPDATE prueba_modal_consolidado SET cliente_id_ims=? WHERE `POSICIÓN`=?',[actor,'BM-E-42-5']);assert.equal((await leerConsolidado(adapter,operador,{historico:hist},contexto)).total,101);
  await assert.rejects(leerConsolidado(adapter,operador,{},contexto));await assert.rejects(leerConsolidado(adapter,operador,{columna:'PRODUCTO',buscar:'000123'},{...contexto,actorId:hist}));
  await c.execute('UPDATE ims_nat_inventario SET mostrar_depot=0');await assert.rejects(leerConsolidado(adapter,operador,{historico:hist},contexto));
  await c.execute('UPDATE ims_nat_inventario SET mostrar_depot=1');await c.execute("UPDATE prueba_modal_consolidado SET estado_inventario='EN_PROCESO'");assert.equal((await leerConsolidado(adapter,operador,{historico:hist},contexto)).total,0);
 }finally{await c.query('DROP TEMPORARY TABLE IF EXISTS prueba_modal_consolidado');c.release();await pool.end();}
});
