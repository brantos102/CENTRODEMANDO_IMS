import test from 'node:test';
import assert from 'node:assert/strict';
import {planConteosGoogle} from '../src/centro/conteos-google.mjs';
import {compartirEquipoInventario} from '../src/centro/equipo-google.mjs';
const l={id:'linea',cliente:'HYCITE2',sku:'0001',posicion:'BM-A-1-1',depot:'10.000000000',conteo_1:null,conteo_2:null,conteo_final:null,ajuste:null,version:'0'};
test('sincronización conserva cero, etapas y alias comercial en ambas direcciones',()=>{
 const g={...l,cliente:'HYCITE',fila:2,conteo_1:'0.000000000'},a=planConteosGoogle([l],[g]);assert.equal(a.entradas.length,1);assert.equal(a.entradas[0].cantidad,'0.000000000');assert.equal(a.salidas.length,0);
 const b=planConteosGoogle([{...l,conteo_1:'0.000000000',conteo_2:'2.000000000'}],[g]);assert.equal(b.salidas.length,1);assert.equal(b.salidas[0].etapa,2);assert.equal(b.incidencias.length,0);
});
test('no publica ni importa sobre cantidades distintas, stock cambiado, identidades repetidas o reinicios',()=>{
 for(const [locales,remotas,op,motivo]of [
 [[{...l,conteo_1:'1.000000000'}],[{...l,conteo_1:'2.000000000'}],{},'CAPTURAS_DISTINTAS'],
 [[l],[{...l,depot:'9.000000000',conteo_1:'1.000000000'}],{},'EXISTENCIA_NO_UNIVOCA'],
 [[l,l],[{...l,conteo_1:'1.000000000'}],{},'EXISTENCIA_NO_UNIVOCA'],
 [[l],[{...l,conteo_1:'1.000000000'}],{reiniciadas:new Set([l.id])},'CONTEO_REINICIADO_EN_IMS'],
 [[l],[{...l,conteo_final:'1.000000000'}],{},'SECUENCIA_REQUIERE_REVISION']]){const p=planConteosGoogle(locales,remotas,op);assert.equal(p.entradas.length+p.salidas.length,0);assert.equal(p.incidencias[0].motivo,motivo);}
});
test('mismo SKU en estados de mercancía distintos se trata como existencias separadas',()=>{const a={...l,estado_mercancia:'NUV'},b={...l,id:'otra',estado_mercancia:'AVERIADO'};const p=planConteosGoogle([a,b],[{...a,conteo_1:'2.000000000'},{...b,conteo_1:'0.000000000'}]);assert.equal(p.entradas.length,2);assert.deepEqual(p.entradas.map(x=>x.cantidad),['2.000000000','0.000000000']);});
test('permisos Drive preservan propietarios, promueven lectores y no envían correos',async()=>{
 const pool={execute:async sql=>sql.includes('ims_cm_politica_ui')?[[{datos:'{}',version:0}]]:[[{rol:'ADMIN',correo:'owner@example.test'},{rol:'OPERARIO',correo:'reader@example.test'},{rol:'OPERARIO',correo:'new@example.test'}]]},calls=[];
 const json=async(url,o)=>{calls.push({url,...o});if(o.method==='GET')return {permissions:[{id:'1',role:'owner',type:'user',emailAddress:'owner@example.test'},{id:'2',role:'reader',type:'user',emailAddress:'reader@example.test'}]};return {};};
 const r=await compartirEquipoInventario(pool,'inv','archivo_sintetico_google_12345',json,{});assert.equal(r.editoresConservados,1);assert.equal(r.editoresConcedidos,2);assert.ok(calls.slice(1).every(c=>c.url.includes('sendNotificationEmail=false')));assert.equal(calls[1].method,'PATCH');assert.equal(JSON.parse(calls[2].body).role,'writer');
});
test('anulación parcial no recupera C2 anterior y permite publicar el nuevo en celda vacía',()=>{
 const a={...l,conteo_1:'318.000000000'},b={...a,conteo_2:'324.000000000'},op={reiniciadas:new Map([[l.id,2]])};
 const bloqueado=planConteosGoogle([a],[b],op);
 assert.equal(bloqueado.entradas.length,0);assert.equal(bloqueado.incidencias.length,1);
 assert.equal(planConteosGoogle([b],[a],op).salidas[0].etapa,2);
});

import {cantidadCaptura} from '../public/modelo.mjs';
test('SG: el EAN solo o tras el 1 no es cantidad, tampoco desde Sheets',()=>{
 for(const v of ['17891345785362','17891792031104','7891792031104','7891345535776']){
  assert.throws(()=>cantidadCaptura(v),/código de barras/);
  const mala={...l,conteo_1:v+'.000000000'};
  for(const [a,b] of [[l,mala],[mala,l]]){
   const r=planConteosGoogle([a],[b]);
   assert.equal(r.incidencias[0].motivo,'POSIBLE_EAN_EN_CANTIDAD');
   assert.equal(r.salidas.length+r.entradas.length,0);
  }
 }
 for(const v of ['0','1','44','318','324','390','1.5'])assert.equal(cantidadCaptura(v),v);
});
test('tras anular C1 jamás recupera el valor anterior y publica el nuevo en hoja limpia',()=>{
 const op={reiniciadas:new Map([[l.id,1]])},a={...l,conteo_1:'324.000000000'};
 assert.equal(planConteosGoogle([l],[a],op).entradas.length,0);
 assert.equal(planConteosGoogle([a],[l],op).salidas[0].cantidad,a.conteo_1);
});

import {correccionesHoja} from '../src/centro/conteos-google.mjs';
import {filtrosPlanilla} from '../src/dominio/filtros-planilla.mjs';
test('anulación preserva fórmulas, capturas distintas y filas ambiguas',()=>{
 const e=new Map([[l.id,[{id:'op',tipo:'reiniciar',desde:1,antes:{conteo_1:'318.000000000'}}]]]);
 const g={...l,fila:35,conteo_1:'318.000000000'};
 assert.deepEqual(correccionesHoja([l],[g],e).cambios,[{fila:35,columna:21,nuevo:'',evento:'op'}]);
 for(const rs of [[g,g],[{...g,formulas:[21]}],[{...g,conteo_1:'324.000000000'}]]){
  const r=correccionesHoja([l],rs,e);assert.equal(r.cambios.length,0);assert.equal(r.incidencias.length,1);assert.equal(r.confirmadas.length,0);
 }
});
test('varios filtros exactos y texto libre se combinan sin recortar ceros del SKU',()=>{
 const pred=filtrosPlanilla(JSON.stringify({sku:['01','02'],conteo_1:['0','44'],posicion:'bm-'}),true);
 assert.ok(pred({sku:'02',conteo_1:'44.000000000',posicion:'BM-E-01-2'}));
 assert.ok(!pred({sku:'2',conteo_1:'44',posicion:'BM-E-01-2'}));
 assert.throws(()=>filtrosPlanilla('{"depot":["1"]}',false));
 assert.throws(()=>filtrosPlanilla('{"sku":[{}]}',true));
});

import {entradasManuales,candidatasSerie} from '../src/centro/conteos-google.mjs';
test('notas de Sheets completan vacíos sin reemplazar notas, fórmulas o correcciones',()=>{
 const g={...l,observacion:'Caja abierta',nueva_posicion:'P2'};
 assert.deepEqual(entradasManuales([l],[g]).notas[0].cambios,{observacion:'Caja abierta',nueva_posicion:'P2'});
 const r=entradasManuales([{...l,observacion:'Otra'}],[{...g,formulas:[28]}]);
 assert.equal(r.incidencias.length,2);assert.equal(r.notas.length,0);
 assert.equal(entradasManuales([l],[g],new Map(),new Set([l.id])).notas.length,0);
 assert.equal(entradasManuales([l],[g,g]).notas.length,0);
});
test('serie manual requiere texto único sin marca, C1 pendiente y línea inequívoca',()=>{
 const linea={...l,serie:'00123'},fila={values:[{userEnteredValue:{stringValue:'00123'}}]};
 const serie=(rs=[fila],marcas=[],registradas=[],ls=[linea])=>candidatasSerie(rs,new Set(marcas),new Set(registradas),entradasManuales(ls,[linea]).series).entradas;
 assert.equal(serie()[0].serie,'00123');
 assert.equal(serie([fila,fila]).length,0);
 assert.equal(serie([fila],[1]).length,0);
 assert.equal(serie([fila],[],['00123']).length,0);
 assert.equal(serie([fila],[],[],[linea,linea]).length,0);
 assert.equal(serie([fila],[],[],[{...linea,conteo_1:'1'}]).length,0);
 assert.equal(serie([{values:[{userEnteredValue:{formulaValue:'=A1'}}]}]).length,0);
});
test('una fórmula de Sheets no genera una captura manual',()=>{
 const plan=planConteosGoogle([l],[{...l,conteo_1:'1.000000000',formulas:[21]}]);
 assert.equal(plan.entradas.length,0);
 assert.equal(plan.incidencias[0].motivo,'FORMULA_EN_CAPTURA');
});

import {direccionAjuste} from '../src/centro/conteos-google.mjs';
test('ajustes con C1 sin C2 ni C3, solo completan un lado vacío y respetan fórmulas',()=>{
 const a={...l,conteo_1:'36.000000000',depot:'216.000000000'};
 const b={...a,ajuste:'180.000000000',motivo:'UBICACION ERRONEA',justificacion:'RESUELTO GESTION INVENTARIOS'};
 assert.equal(direccionAjuste(a,b),'entrada');
 assert.equal(direccionAjuste(b,a),'salida');
 assert.equal(direccionAjuste(a,{...b,formulas:[24]}),null);
 assert.equal(direccionAjuste(a,{...b,conteo_1:'35.000000000'}),null);
 assert.equal(direccionAjuste(b,{...b,ajuste:'181.000000000'}),null);
 assert.equal(direccionAjuste(a,{...b,motivo:''}),null);
 assert.equal(planConteosGoogle([{...a,conteo_1:null}],[b]).entradas.length,1);
});
