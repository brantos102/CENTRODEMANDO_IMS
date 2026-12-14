import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validarAltaERP,comprobarCodigoAlta,diagnosticoAltaERP} from '../src/conexiones/alta-admin.mjs';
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

test('diagnóstico distingue autenticación, lectura y datos sin exponer errores privados',()=>{
 const a=diagnosticoAltaERP(null,{etapaERP:'AUTENTICACION',httpERP:401,tipoContenidoERP:'JSON',message:'TOKEN_PRIVADO',password:'CLAVE_PRIVADA'});
 assert.match(a.mensaje,/rechazó/);assert.equal(a.http,401);assert.ok(!JSON.stringify(a).includes('PRIVAD'));
 assert.match(diagnosticoAltaERP(null,{etapaERP:'LECTURA_STOCK',httpERP:500}).mensaje,/autenticó/);
 assert.equal(diagnosticoAltaERP(null,{etapaERP:'TOKEN_PRIVADO',httpERP:999,tipoContenidoERP:'CLAVE_PRIVADA'}).etapa,'CONEXION');
 const d=diagnosticoAltaERP({autenticacion_verificada:true,consulta_stock_verificada:true,filas_sin_codigo:0,filas_observadas:2,codigos_observados:[{codigo:'MIRGOR',filas:2}],previsualizacion:{totales_calculados:false,por_codigo:[{validacion:{incidencias:[{campo:'CANTIDAD',motivo:'CANTIDAD_ERP_INVALIDA',filas:1,muestras_fila_respuesta:[2],valor:'VALOR_PRIVADO'}]}}]}});
 assert.equal(d.codigos[0].codigo,'MIRGOR');assert.deepEqual(d.incidencias[0].muestrasFila,[2]);assert.ok(!JSON.stringify(d).includes('VALOR_PRIVADO'));
});
