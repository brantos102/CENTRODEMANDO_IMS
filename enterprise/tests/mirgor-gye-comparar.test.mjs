import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validar} from '../tools/mirgor-gye-comparar.mjs';
const fila={'COD. CLIENTE':'MIRGOR','COD. PRODUCTO':'001',NAVE:'A',CANTIDAD:'2'};
for(const [b,esperado] of [
 ['<html>Internal server error privado</html>','HTML_O_XML'],
 ['[]','SIN_FILAS'],
 [JSON.stringify([fila,{...fila,'COD. CLIENTE':'MIRGOR_UIO'}]),'ERP_CUENTA_CAMBIO'],
 [JSON.stringify([fila,fila]),'MIRGOR_VALIDADO']]){
 test(esperado,async()=>{
  let n=0;
  const r=await validar('privado','privado',async(url,op)=>{
   assert.equal(url,'https://ec.itsanet.com/g_apidepot/'+(++n===1?'gettoken':'getstock'));
   assert.equal(op.method,'GET');
   return new Response(n===1?'{"token":"privado"}':b);
  });
  assert.equal(n,2);assert.equal(r.resultado,esperado);assert.ok(!JSON.stringify(r).includes('privado'));
  if(esperado==='MIRGOR_VALIDADO'){assert.equal(r.recibidas,2);assert.equal(r.lineas,1);assert.equal(Number(r.unidades),4);}
 });
}
