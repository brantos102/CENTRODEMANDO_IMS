import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validarAltaERP,comprobarCodigoAlta} from '../src/conexiones/alta-admin.mjs';
const s={sede:'UIO',clienteNombre:'MIRGOR',codigo:'MIRGOR',userid:'usuario',password:'secreto'};
test('alta ERP separa sedes y rechaza destinos arbitrarios o secretos vacíos',()=>{
 assert.equal(validarAltaERP({...s,sede:'GYE'}).sede,'GYE');
 assert.equal(validarAltaERP({...s,codigo:' mirgor '}).codigo,'MIRGOR');
 for(const cambio of [{sede:'OTRA'},{password:''},{userid:'u\nx'},{host:'servidor'},{url:'https://otro.invalid'}])assert.throws(()=>validarAltaERP({...s,...cambio}));
});
test('alta ERP exige comprobación completa del cliente y formato de stock',()=>{
 const r={autenticacion_verificada:true,consulta_stock_verificada:true,filas_sin_codigo:0,codigos_observados:[{codigo:'MIRGOR',filas:1}],previsualizacion:{totales_calculados:true}};
 assert.doesNotThrow(()=>comprobarCodigoAlta(r,'MIRGOR'));
 for(const cambio of [{autenticacion_verificada:false},{consulta_stock_verificada:false},{filas_sin_codigo:1},{codigos_observados:[]},{codigos_observados:[{codigo:'OTRO',filas:1}]},{codigos_observados:[{codigo:'MIRGOR',filas:1},{codigo:'OTRO',filas:1}]},{previsualizacion:{totales_calculados:false}}])assert.throws(()=>comprobarCodigoAlta({...r,...cambio},'MIRGOR'));
});
