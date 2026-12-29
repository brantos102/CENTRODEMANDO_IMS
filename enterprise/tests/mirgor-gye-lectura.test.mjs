import {test} from 'node:test';
import assert from 'node:assert/strict';
import {probar,clasificar} from '../tools/mirgor-gye-lectura.mjs';
test('diagnóstico GYE sin datos sensibles',async()=>{
 for(const [body,motivo] of [['<html>privado','HTML_O_XML'],['[{"privado":','JSON_INVALIDO'],['{"Result":"[]"}','ESTRUCTURA_INESPERADA'],['[null]','FILA_INVALIDA'],['[{"COD. CLIENTE":"MIRGOR"}]','LECTURA_OK']]){
  const r=await probar('privado','privado',async url=>new Response(url.endsWith('gettoken')?'{"token":"privado"}':body));
  assert.equal(r.motivo,motivo);assert.ok(!JSON.stringify(r).includes('privado'));
 }
 assert.equal(clasificar(JSON.stringify(Array(100001).fill({}))).motivo,'MAS_DE_100000');
});
