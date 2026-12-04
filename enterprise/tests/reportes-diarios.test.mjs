import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interpretarReporteOriginal,combinarReporte} from '../src/centro/combinar-reportes.mjs';
import {DESTINOS_REPORTES} from '../src/centro/destinos-reportes.mjs';
import {interpretarReportesGoogle} from '../src/centro/reportes-google.mjs';
import {INV} from '../src/migracion/modelo.mjs';
const celda=v=>({effectiveValue:{stringValue:String(v)},formattedValue:String(v)});
const fila=(codigo,year='2026',sku='000123')=>[year+'-01-01','',codigo,'1','BELIA','A',sku,...Array(23).fill('')];
test('lectura original reconoce fechas de distintos formatos y cantidades exactas sin alterar SKU',()=>{
 const r=fila('250101_BELIA','2025');r[0]='1/29/2025';r[16]='165.000000000';r[21]='0';
 const out=interpretarReporteOriginal([INV.map(celda),r.map(celda)],'BELIA');assert.equal(out[0][16],'165');assert.equal(out[0][6],'000123');assert.equal(out[0][21],'0');
 assert.throws(()=>interpretarReporteOriginal([INV.map(celda),r.map(celda)],'OTRO'));
 const error=r.map(celda);error[16]={effectiveValue:{errorValue:{type:'REF'}}};assert.throws(()=>interpretarReporteOriginal([INV.map(celda),error],'BELIA'));
 const unsafe=r.map(celda);unsafe[16]={effectiveValue:{numberValue:9007199254740992}};assert.throws(()=>interpretarReporteOriginal([INV.map(celda),unsafe],'BELIA'));
});
test('consolidado combina histórico real y nativos actuales sin duplicar inventarios ni confundir filas del mismo SKU',()=>{
 const a=fila('250101_BELIA','2025'),b=fila('261201_BELIA'),n=fila('261202_BELIA'),abierto=fila('261203_BELIA');
 const ajustado=[...b];ajustado[24]='-1';
 const out=combinarReporte([a,a,b,abierto],[a,ajustado,n],[{codigo:b[2],nativo:true,estado:'ENTREGADO'},{codigo:n[2],nativo:true,estado:'ENTREGADO'},{codigo:abierto[2],nativo:true,estado:'EN_PROCESO'}]);
 assert.equal(out.filas.length,4);assert.equal(out.filas.filter(r=>r[2]===a[2]).length,2);assert.equal(out.filas.find(r=>r[2]===b[2])[24],'-1');assert.deepEqual(out.aniosDisponibles,['2026','2025']);
 assert.equal(combinarReporte([a],[],[],{anio:'2026'}).filas.length,0);
 assert.deepEqual(combinarReporte([a],[],[],{anio:'2026'}).aniosDisponibles,['2025']);
});
test('destinos de los ocho clientes son únicos y el historial acepta ID literal además de enlaces',()=>{
 assert.equal(DESTINOS_REPORTES.length,8);assert.equal(new Set(DESTINOS_REPORTES.map(r=>r.archivo)).size,8);
 for(const r of DESTINOS_REPORTES){assert.match(r.archivo,/^[\w-]{20,120}$/);assert.equal(interpretarReportesGoogle([[],[celda(r.cliente),{}, {},{},celda(r.archivo)]])[0].archivo,r.archivo);}
 const [a,b]=DESTINOS_REPORTES;assert.throws(()=>interpretarReportesGoogle([[],[celda(a.cliente),{},{hyperlink:'https://docs.google.com/spreadsheets/d/'+a.archivo},{},celda(b.archivo)]]));
});

test('campos vacíos se conservan: año de fecha final y cliente asociado al archivo, sin mezclar otro cliente',()=>{
 const r=fila('261028_BELIA_WTW');r[0]='';r[1]='29/10/2026';r[4]='';
 const [out]=interpretarReporteOriginal([INV.map(celda),r.map(celda)],'BELIA');assert.equal(out[0],'');assert.equal(out[4],'');assert.equal(combinarReporte([out],[],[],{anio:'2026'}).filas.length,1);
 r[4]='OTRO';assert.throws(()=>interpretarReporteOriginal([INV.map(celda),r.map(celda)],'BELIA'),e=>e.codigo==='GOOGLE_CLIENTE_DISTINTO'&&e.filaReporte===2);
});
