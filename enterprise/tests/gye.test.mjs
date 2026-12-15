import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leerOcupacionSQL,normalizarOcupacion} from '../src/centro/ocupacion.mjs';
import {validarConector} from '../src/centro/conectores.mjs';
import {identificarEstructura} from '../public/layout-fisico.mjs';
import {analizarCatalogo} from '../public/catalogos-csv.mjs';
const campos='POSICION_ID POSICION_COD BODEGA CALLE COLUMNA NIVEL PROFUNDIDAD COD_CLIENTE STATUS_OCUPACION TIPO_POS ALMACEN CIUDAD POS_LOCKEADA ORDEN_PICKING ORDEN_LOCATOR LARGO ANCHO ALTO VOLUMEN PESO PICKING ABASTECIBLE BESTFIT BESTFIT_PERMITE_ABAST PCJ_OCUPACION'.split(' ');
const row={...Object.fromEntries(campos.map(k=>[k,'0'])),POSICION_COD:'BG10-PISO-01-1',COLUMNA:'01',TIPO_POS:'PISO',CIUDAD:'GUAYAQUIL',ALMACEN:'CD_GUAYAQUIL3',STATUS_OCUPACION:'OCUPADA'};
const datos={host:'192.0.2.1\\DEPOTWMSGGTWV400',usuario:'lector',password:'sintetica'};
test('GYE conserva ceros y distingue almacenes sin aplicar reglas de BM en UIO',()=>{
 const csv=[campos.join(';'),campos.map(k=>row[k]).join(';')].join('\n');
 const {filas}=analizarCatalogo(csv,'WTW');
 assert.equal(filas[0].sede,'GYE');assert.equal(filas[0].columna,'01');
 assert.equal(identificarEstructura({sede:'GYE',posicion:'BM-A1-01-1',tipo:'PERFIL'}).tipoVisual,'PERFIL');
 assert.throws(()=>normalizarOcupacion([row]));
 assert.throws(()=>normalizarOcupacion([{...row,ALMACEN:'CD_QUITO1'}],'GYE'));
 assert.throws(()=>validarConector('OCUPACION_SQL_UIO',datos));
});
test('lectura GYE verifica instancia y base antes de consultar y conserva la regla PERFIL',async()=>{
 const cfg=validarConector('OCUPACION_SQL_GYE',datos);
 let base='GGTWV400',lecturas=0;
 const driver={ConnectionPool:class{
  constructor(opts){assert.equal(opts.options.instanceName,'DEPOTWMSGGTWV400');assert.equal(opts.database,base==='OTRA'?'GGTWV400':base);}
  async connect(){}
  async close(){}
  request(){return {query:async sql=>{
   if(sql.includes('SERVERPROPERTY'))return {recordset:[{instancia:'DEPOTWMSGGTWV400',base_actual:base,admin:0,propietario:0,puede_leer:1,puede_vista:1,puede_modificar:0,puede_insertar:0,puede_borrar:0}]};
   lecturas++;assert.match(sql,/PERFIL/);assert.match(sql,/B2G6%/);assert.match(sql,/BG10%/);assert.doesNotMatch(sql,/QUITO/);return {recordset:[row]};
  }};}
 }};
 assert.equal((await leerOcupacionSQL(cfg,{sede:'GYE',driver})).length,1);
 base='OTRA';await assert.rejects(leerOcupacionSQL(cfg,{sede:'GYE',driver}));assert.equal(lecturas,1);
});
