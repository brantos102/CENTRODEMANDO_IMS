import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compararCelda} from '../public/tablas.mjs';
import {evidenciaEntrega} from '../src/centro/dominio.mjs';
import {validarConector,cifrar} from '../src/centro/conectores.mjs';
import {cuentaCorreo} from '../src/centro/google-oauth.mjs';
test('SMTP corporativo tiene prioridad sin consultar Gmail y admite STARTTLS 2525',async()=>{
 const k='a'.repeat(64),config=validarConector('SMTP',{host:'smtp.sintetico.invalid',puerto:2525,usuario:'demo',password:'SINTETICO',remitente:'avisos@sintetico.invalid'}),queries=[];
 const result=await cuentaCorreo({execute:async sql=>{queries.push(sql);return [[{cifrado:cifrar(config,k)}]];}},k);
 assert.equal(result.tipo,'SMTP');assert.equal(result.config.puerto,2525);assert.equal(queries.length,1);assert.match(queries[0],/tipo='SMTP'/);
});
test('Gmail permanece disponible cuando no hay SMTP configurado',async()=>{
 const k='a'.repeat(64),config={correo:true,cuenta:'test@sintetico.invalid'};
 const result=await cuentaCorreo({execute:async sql=>sql.includes("tipo='SMTP'")?[[]]:[[{cifrado:cifrar(config,k)}]]},k);assert.equal(result.tipo,'GOOGLE');
});
test('entrega manual admite evidencia opcional y conserva asunto o justificación sin crear categorías',()=>{
 for(const s of [{},{asuntoEntrega:' '},{justificacionEntrega:'breve'}])assert.doesNotThrow(()=>evidenciaEntrega(s));
 assert.equal(evidenciaEntrega({asuntoEntrega:'  Entrega diciembre  '}).asuntoEntrega,'Entrega diciembre');
 assert.equal(evidenciaEntrega({justificacionEntrega:'Entrega presencial, revisión administrativa pendiente.'}).asuntoEntrega,'');
});
test('orden numérico conserva precisión, decimales y negativos; códigos siguen textuales',()=>{
 assert.ok(compararCelda('81','165',true)<0);assert.ok(compararCelda('1.000,125','999,99',true)>0);
 assert.ok(compararCelda('9.007.199.254.740.992,000000001','9.007.199.254.740.992,000000002',true)<0);
 assert.ok(compararCelda('-10,5','-2',true)<0);assert.ok(compararCelda('261201_DEGSO','261202_SG')<0);
});
