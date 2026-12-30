import {test} from 'node:test';
import assert from 'node:assert/strict';
import {avanceDetalle} from '../src/dominio/avance-detalle.mjs';
import {registrarPanelOperativo} from '../src/centro/plantilla-operativa.mjs';
test('avance C1 sin compensar diferencias ni duplicar códigos parciales',()=>{
 const f={sku:'001',posicion:'B',depot:'2.5',conteo_1:'0'};
 const filas=[f,{...f,posicion:'C',conteo_1:null},{...f,sku:'002',conteo_1:'9'},{...f,sku:'x',categoria:'DIF_INV'}];
 assert.deepEqual(avanceDetalle(filas),{capturadas:'9.000000000',unidades:{completas:'5.000000000',total:'7.500000000'},referencias:{completas:1,total:2,contadas:2},posiciones:{completas:1,total:2}});
 assert.equal(avanceDetalle(filas,true).unidades,null);
 assert.equal(avanceDetalle([{...f,depot:null}]).unidades,null);
});
test('cancelación por vínculo y sede solo modifica Avance, confirma e impide duplicados',async()=>{
 const archivo='prueba_sintetica_1234567890',n={estado:'CANCELADO',sede:'UIO'};
 const fila=vs=>({values:vs.map(formattedValue=>({formattedValue}))});
 const row=fila(['Prueba','url',archivo,'','','UIO','En Proceso','conservar']);
 const rows=[fila(['CLIENTE','LINK','ID','','','SEDE','AVANCE']),row];
 let escritos=0;
 const json=async(url,o)=>{
 if(o.method==='POST'){
  const {requests}=JSON.parse(o.body);assert.equal(requests.length,1);
  const {start,rows,fields}=requests[0].updateCells;
  assert.deepEqual(start,{sheetId:2,rowIndex:1,columnIndex:6});
  assert.equal(fields,'userEnteredValue');
  row.values[6]=rows[0].values[0];escritos++;return {};
 }
 const rango=new URL(url).searchParams.get('ranges');
 return {sheets:[{properties:{title:'PANEL DE CONTROL',sheetId:2},tables:[{name:'INVENTARIOS',range:{startRowIndex:0,startColumnIndex:0,endColumnIndex:16,endRowIndex:3}}],data:[rango?.endsWith('A2:P2')?{startRow:1,rowData:[row]}:{rowData:rows}]}]};
 };
 for(let i=0;i<2;i++)assert.equal((await registrarPanelOperativo(json,{},{n,archivo})).estado,'Cancelado');
 await assert.rejects(registrarPanelOperativo(json,{},{n:{...n,sede:'GYE'},archivo}));
 rows.push(row);
 await assert.rejects(registrarPanelOperativo(json,{},{n,archivo}));
 assert.equal(escritos,1);
});
test('388 códigos, 224 con C1, de ellos 48 completos y 176 parciales',()=>{
 const filas=Array.from({length:388},(_,i)=>[i<224?'0':null,i<48?'1':null].map(conteo_1=>({sku:String(i),conteo_1,depot:'1'}))).flat();
 for(const f of [filas,filas.slice().reverse()]){
  const r=avanceDetalle(f,true).referencias;
  assert.deepEqual(r,{total:388,contadas:224,completas:48});
  assert.equal((100*r.contadas/r.total).toFixed(2),'57.73');
 }
});
