import {test} from 'node:test';import assert from 'node:assert/strict';
import {prepararCsv,cantidadCsv,sumaStock,leerCsv} from '../public/stock-csv.mjs';
test('CSV conserva SKU con ceros, multiplicidad, descripción con salto/comas y cero exacto',()=>{
 const rows=prepararCsv('sku;depot;descripcion\r\n0001;0;"dos, partes\ny salto"\r\n0001;0;otra\r\n',{clienteId:'demo',formato:'punto_decimal'});
 assert.equal(rows.length,2);assert.equal(rows[0].sku,'0001');assert.equal(rows[0].descripcion,'dos, partes\ny salto');assert.equal(sumaStock(rows),'0.000000000');
});
test('el formato de cantidades es explícito: CIBERC miles no cambia decimales de otros archivos',()=>{
 assert.equal(cantidadCsv('2,954','coma_miles'),'2954.000000000');assert.equal(cantidadCsv('2,954','coma_decimal'),'2.954000000');
 for(const [v,f]of [['2,954','punto_decimal'],['2,95','coma_miles'],['1.234,5','coma_decimal'],['-1','punto_decimal'],['1e3','punto_decimal']])assert.throws(()=>cantidadCsv(v,f));
 assert.equal(sumaStock([{depot:'999999999999999999999.000000001'},{depot:'1.000000001'}]),'1000000000000000000000.000000002');
});
test('cabeceras duplicadas, desconocidas, filas anchas y comillas incompletas bloquean toda la lectura',()=>{
 for(const csv of ['sku,depot,depot\na,1,1','sku,depot,intruso\na,1,x','sku,depot\na,1,x','sku,depot\n"a,1'])assert.throws(()=>leerCsv(csv));
});

test('diagnóstico distingue ausentes, cero y variantes sin quitar filas ni ceros de SKU',async()=>{
 const {diagnosticarStock}=await import('../public/stock-csv.mjs');const filas=[{sku:'001',depot:'0',categoria:'DISPONIBLE',estadoMercancia:'NUV'},{sku:'001_U',depot:'2'},{sku:'ABC-X',depot:'1'}];const d=diagnosticarStock(filas,['001','002','ABC']);assert.deepEqual(d.noEncontrados,['002','ABC']);assert.deepEqual(d.sinStock,['001']);assert.deepEqual(d.variantes,['001_U','ABC-X']);assert.equal(filas.length,3);
});
test('columnas sin marcas conservan todo incluso valores vacíos',async()=>{
 const {camposAlcance,filtrarAlcance}=await import('../public/stock-csv.mjs');
 const filas=[{lote:''},{lote:'BTC'},{lote:'CLARO'}];
 for(const modo of ['incluir','excluir']){
  const filtros=Object.fromEntries(Object.keys(camposAlcance).map(k=>[k,{modo,valores:[]}]));
  assert.equal(filtrarAlcance(filas,filtros).length,3);
  filtros.lote={modo,valores:['']};
  assert.equal(filtrarAlcance(filas,filtros).length,modo==='incluir'?1:2);
 }
});

import {decodificarStock,codigosStock,csvCodigos} from '../public/stock-csv.mjs';
const cabecera='CODIGO_CLIENTE DESCRIPCION_CLIENTE CODIGO_PRODUCTO DESCRIPCION_PRODUCTO FAMILIA FAMILIA_DESCIPCION DEPOSITO STORAGE CALLE COLUMNA NIVEL POSICION CANTIDAD UNIDAD_ID MONEDA_ORIGEN COSTO MONEDA_DESTINO TIPO_CAMBIO VALOR_TOTAL PESO_TOTAL_ACTUAL UNIDAD_PESO VOLUMEN_TOTAL_ACTUAL UNIDAD_VOLUMEN NRO_SERIE NRO_BULTO NRO_LOTE NRO_DESPACHO NRO_PARTIDA PROPERTY1 PROPERTY2 PROPERTY3 FECHA_CPTE FECHA_ALTA_GTW FECHA_FIN_GTW FECHA_CPTE_CORTA FECHA_ALTA_CORTA FECHA_FIN_CORTA FECHA_VENCIMIENTO DISP_EGR DISP_TRANSF ESTADO_MERCADERIA CATEGORIA_LOGICA DESCRIP_CAT_LOGICA NRO_DOCUMENTO_CLIENTE SUCURSAL_ORIGEN_ID SUCURSAL_ORIGEN_DESC TRANSPORTE_ID TRANSPORTE_DESC NRO_EMBARQUE'.split(' ');
const datos={CODIGO_CLIENTE:'MIRGOR',CODIGO_PRODUCTO:'000123',CANTIDAD:'1.125',COSTO:'999',POSICION:'01',DESCRIPCION_PRODUCTO:'Lápiz azul',NRO_LOTE:'001',CATEGORIA_LOGICA:'X',ESTADO_MERCADERIA:'Y'};
const cfg={clienteId:'demo',codigosCliente:['MIRGOR'],formato:'punto_decimal'};
for(const sep of ['\t',';',',','|','   '])test('Reporte Depot de 49 columnas con separador '+JSON.stringify(sep),()=>{
 const text=[cabecera,...[datos,{...datos,POSICION:'02'}].map(f=>cabecera.map(k=>f[k]??''))].map(r=>r.join(sep)).join('\r\n');
 const fs=prepararCsv(decodificarStock(Buffer.from('\uFEFF'+text,'utf16le')),cfg);
 assert.equal(fs.length,2);assert.equal(fs[1].posicion,'02');assert.equal(fs[0].lote,'001');
 assert.equal(fs[0].descripcion,'Lápiz azul');assert.equal(fs[0].categoria,'X');assert.equal(fs[0].estadoMercancia,'Y');
 assert.equal(sumaStock(fs),'2.250000000');assert.deepEqual(codigosStock(fs),['000123']);
 assert.ok(!JSON.stringify(fs).includes('999'));
 assert.throws(()=>prepararCsv(text,{...cfg,codigosCliente:['MIRGOR_UIO']}),/sede/);
});
test('Otro cliente, coma decimal y exportación segura con más de 15 códigos',()=>{
 const text='CODIGO_CLIENTE;CODIGO_PRODUCTO;CANTIDAD\n'+Array.from({length:22},(_,i)=>'OTRO;00'+i+';0,5').join('\n');
 const fs=prepararCsv(text,{...cfg,codigosCliente:['OTRO'],formato:'coma_decimal'});
 assert.equal(sumaStock(fs),'11.000000000');assert.match(csvCodigos(codigosStock(fs)),/"0021"/);
 assert.throws(()=>csvCodigos(['=1+1']));assert.throws(()=>prepararCsv(text+'\nMIRGOR;X;1',{...cfg,codigosCliente:['OTRO'],formato:'coma_decimal'}),/sede/);
});
test('Depot conserva pulgadas y comillas escapadas. La plantilla exportada sigue siendo CSV estricto',()=>{
 const txt='CODIGO_CLIENTE\tCODIGO_PRODUCTO\tDESCRIPCION_PRODUCTO\tCANTIDAD\nMIRGOR\t0001\tTV 55" UHD\t3\nMIRGOR\t0002\t"TV 42"" HD"\t1';
 const fs=prepararCsv(txt,cfg);
 assert.deepEqual(fs.map(f=>f.descripcion),['TV 55" UHD','TV 42" HD']);
 assert.equal(sumaStock(fs),'4.000000000');
 assert.throws(()=>leerCsv('sku;depot\n00"1;3'),/Registro 2, columna 1/);
 assert.throws(()=>prepararCsv(txt+'\nMIRGOR\t0003\t"sin cerrar\t3',cfg),/Registro 4, columna 3/);
});
test('Depot directo con pulgadas dentro de una descripción entrecomillada y formato automático',()=>{
 const texto='CODIGO_CLIENTE;CODIGO_PRODUCTO;DESCRIPCION_PRODUCTO;CANTIDAD\nMIRGOR;001;"TV 55" UHD";1,50';
 const [f]=prepararCsv(texto,{...cfg,formato:'auto'});
 assert.equal(f.descripcion,'TV 55" UHD');assert.equal(f.depot,'1.500000000');
 assert.throws(()=>prepararCsv(texto.replace('1,50','1,500'),{...cfg,formato:'auto'}),/interpretaciones/);
 assert.equal(prepararCsv(texto.replace('1,50','1.500'),{...cfg,formato:'auto'})[0].depot,'1.500000000');
});
