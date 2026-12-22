import {test} from 'node:test';
import assert from 'node:assert/strict';
import {filtrarRuta} from '../src/mysql/operacion-nativa.mjs';
import {coincideRuta} from '../public/presentacion-conteo.mjs';
test('ruta y resultados se filtran por componente completo antes de paginar',()=>{
 const f={nave:'BM',literal:'I',columna:'53',nivel:'1',estados:['PENDIENTE','SOBRANTE']};
 const acepta=filtrarRuta(JSON.stringify(f));
 for(const pos of ['BM-I-53-1','BM-I-530-1','BM-I-53-10','bm-i-53-1','OTRA']){
  assert.equal(acepta(pos,'PENDIENTE'),coincideRuta(pos,f));
 }
 assert.ok(acepta('BM-I-53-1','SOBRANTE'));
 assert.ok(!acepta('BM-I-53-1','CORRECTO'));
 assert.ok(!acepta('BM-I-530-1','PENDIENTE'));
 assert.throws(()=>filtrarRuta('{"estados":["INVALIDO"]}'));
});
import {ejecutarOperacion} from '../src/mysql/operacion-nativa.mjs';
test('solo supervisores con rol líder o administrador pueden fijar atributos autorizados',async()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const escrituras=[];
 const guardar=(rol,campos)=>ejecutarOperacion({tipo:'campos_fila',principal:{actorId:id,centroHabilitado:true},
  solicitud:{inventarioId:id,operacionId:id,versionEsperada:'1',campos},
  conexion:{async execute(sql,args){
   if(sql.includes('SELECT i.*'))return [[{id,version:'1',estado:'EN_PROCESO'}]];
   if(sql.includes('SELECT p.cliente_id'))return [[{rol:'SUPERVISOR'}]];
   if(sql.includes('SELECT COUNT(*) AS n'))return [[{n:1}]];
   if(sql.includes('SELECT rol FROM ims_cm_perfil'))return [[{rol}]];
   if(sql.startsWith('INSERT'))escrituras.push(args);
   return [[]];
  }}});
 await assert.rejects(guardar('OPERARIO',['lote']));
 await assert.rejects(guardar('LIDER',['depot']));
 assert.equal(escrituras.length,0);
 assert.deepEqual((await guardar('LIDER',['lote','serie'])).campos,['lote','serie']);
 assert.deepEqual((await guardar('ADMIN',[])).campos,[]);
 assert.equal(escrituras.length,2);
});
