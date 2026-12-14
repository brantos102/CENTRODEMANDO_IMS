import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leerConsolidado,columnasConsolidado} from '../src/centro/consolidado-visor.mjs';
import {verificarEventoGoogle} from '../src/centro/conectores.mjs';
const pf={rol:'COORDINADOR',permisos:{analitica:true},sedes:['UIO']},id='00000000-0000-4000-8000-000000000001';
test('consolidado aplica sede y filtro en SQL antes de paginar sin interpolar valores',async()=>{
 const calls=[],c={execute:async(sql,args)=>{calls.push({sql,args:[...args]});return sql.includes('COUNT(*)')?[[{total:105,corte:'2026-12-11 00:00:00'}]]:[Array.from({length:101},()=>({linea_id_ims:id}))];}};
 const r=await leerConsolidado(c,pf,{columna:'POSICIÓN',buscar:"BM-E-42-5' OR 1=1"});
 assert.equal(r.filas.length,100);assert.equal(r.total,105);assert.equal(r.cursor,id);assert.equal(r.columnas.length,30);
 for(const x of calls){assert.match(x.sql,/sede IN \(\?\)/);assert.match(x.sql,/LOCATE\(\?,`POSICIÓN`\)>0/);assert.doesNotMatch(x.sql,/OR 1=1/);assert.deepEqual(x.args,['UIO',"BM-E-42-5' OR 1=1"]);assert.match(x.sql,/^SELECT /);}
 assert.match(calls[1].sql,/ORDER BY linea_id_ims LIMIT 101 OFFSET 0$/);
});
test('consolidado rechaza operarios, columnas arbitrarias y cambio de corte',async()=>{
 const c={execute:async()=>[[{total:1,corte:'nuevo'}]]};
 await assert.rejects(leerConsolidado(c,{...pf,rol:'OPERARIO'}));
 await assert.rejects(leerConsolidado(c,pf,{buscar:'x',columna:'ID` OR 1=1'}));
 await assert.rejects(leerConsolidado(c,pf,{corte:'anterior',cursor:id}));
 assert.equal(columnasConsolidado[0],'FECHA INICIO');assert.equal(columnasConsolidado.at(-1),'ACTUALIZACION DEPOT');
});
test('Calendar lee asistentes sin crear invitaciones',async()=>{
 const cfg={calendario:'primary'},calls=[];
 const fetch=async(url,opts)=>{calls.push({url,opts});return {ok:true,status:200,json:async()=>url.includes('oauth2')?{access_token:'synthetic',expires_in:3600}:{extendedProperties:{private:{imsEvento:id}},attendees:[{email:'lider@example.invalid',responseStatus:'accepted'}]}};};
 const r=await verificarEventoGoogle(cfg,id,['lider@example.invalid','apoyo@example.invalid'],fetch);
 assert.equal(r.encontrado,true);assert.deepEqual(r.faltantes,['apoyo@example.invalid']);assert.equal(r.invitados[0].respuesta,'accepted');assert.equal(calls.length,2);assert.equal(calls[1].opts.method,undefined);assert.ok(!calls[1].url.includes('sendUpdates'));
});
test('Calendar distingue ausente y origen incompatible',async()=>{
 const fetch=async url=>url.includes('oauth2')?{ok:true,json:async()=>({access_token:'test'})}:{status:404};
 assert.equal((await verificarEventoGoogle({calendario:'primary'},id,[],fetch)).encontrado,false);
 await assert.rejects(verificarEventoGoogle({calendario:'primary'},id,[],async url=>url.includes('oauth2')?{ok:true,json:async()=>({access_token:'test'})}:{ok:true,status:200,json:async()=>({})}));
});

test('consolidado combina filtros de encabezado y excluye correctos en el servidor',async()=>{
 const calls=[],c={execute:async(sql,args)=>{calls.push({sql,args});return sql.includes('COUNT(*)')?[[{total:0,corte:null}]]:[[]];}};
 await leerConsolidado(c,pf,{columnas:JSON.stringify({'PRODUCTO':'000123','POSICIÓN':'BM-E-42-5'}),novedades:'1'});
 for(const x of calls){assert.match(x.sql,/LOCATE\(\?,`PRODUCTO`\)>0/);assert.match(x.sql,/LOCATE\(\?,`POSICIÓN`\)>0/);assert.match(x.sql,/RESULTADO UNIDADES/);assert.deepEqual(x.args,['UIO','000123','BM-E-42-5']);}
 await assert.rejects(leerConsolidado(c,pf,{columnas:'{"PRODUCTO` OR 1=1":"x"}'}));
});

test('orden del consolidado solo admite columnas conocidas y cursores de página válidos',async()=>{
 const calls=[],c={execute:async(sql,args)=>{calls.push(sql);return sql.includes('COUNT(*)')?[[{total:1,corte:'c'}]]:[[]];}};
 await leerConsolidado(c,pf,{ordenar:'DEPOT',direccion:'DESC',cursor:'p:100'});assert.match(calls.at(-1),/DECIMAL\(65,9\)/);assert.match(calls.at(-1),/DESC,linea_id_ims LIMIT 101 OFFSET 100/);
 await assert.rejects(leerConsolidado(c,pf,{ordenar:'ID; DROP TABLE x'}));await assert.rejects(leerConsolidado(c,pf,{ordenar:'ID',direccion:'DESC; DROP'}));await assert.rejects(leerConsolidado(c,pf,{ordenar:'ID',cursor:'p:-1'}));
});

test('consolidado aplica varias opciones en resultados y total sin interpolar códigos',async()=>{
 const calls=[],c={execute:async(sql,args)=>{calls.push({sql,args});return sql.includes('COUNT(*)')?[[{total:0,corte:null}]]:[[]];}};
 await leerConsolidado(c,pf,{columnas:JSON.stringify({PRODUCTO:['001','002'],CLIENTE:['SG','FLUKE']})});
 for(const x of calls){
  assert.match(x.sql,/`PRODUCTO` IN \(\?,\?\)/);
  assert.match(x.sql,/`CLIENTE` IN \(\?,\?\)/);
  assert.deepEqual(x.args,['UIO','001','002','SG','FLUKE']);
 }
});
