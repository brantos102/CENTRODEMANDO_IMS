import test from 'node:test';
import assert from 'node:assert/strict';
import {geometriaCarga} from '../public/geometria-carga.mjs';
const p={x:5,y:9,z:2,dx:1.2,dy:1,dz:1.4};
test('mobiliario distingue pallets con entrada de horquillas, estantes y gavetas abiertas sin alterar medidas',()=>{
 for(const tipoVisual of ['RACK','GAVETA','ESTANTERIA','SIN_ASIGNAR_TIPO']){
  const posicion={...p,tipoVisual},antes=JSON.stringify(posicion),partes=geometriaCarga(posicion,{ocupada:true});assert.equal(JSON.stringify(posicion),antes);
  for(const pieza of Object.values(partes).flat())for(const [v,d] of [['x','dx'],['y','dy'],['z','dz']]){assert.ok(pieza[d]>0);assert.ok(pieza[v]>=p[v]);assert.ok(pieza[v]+pieza[d]<=p[v]+p[d]+1e-9);}
  assert.equal(partes.estado.length,1);if(tipoVisual==='GAVETA'){assert.equal(partes.gaveta.length,5);assert.equal(partes.madera.length,0);}if(tipoVisual==='RACK'){assert.equal(partes.madera.length,8);assert.equal(partes.carton.length,8);}if(tipoVisual==='ESTANTERIA')assert.equal(partes.metal.length,1);
 }
});
test('sin ocupación confirmada no inventa mercancía; detalle reducido limita instancias',()=>{
 for(const tipoVisual of ['RACK','GAVETA','ESTANTERIA'])assert.equal(geometriaCarga({...p,tipoVisual}).carton.length,0);
 assert.equal(geometriaCarga({...p,tipoVisual:'RACK'},{ocupada:true,detalle:false}).carton.length,2);
 assert.equal(geometriaCarga({...p,areaPiso:true},{ocupada:true}).carton.length,0);
});
test('GYE muestra posiciones del conteo sin atribuir ocupación al corte SQL ausente',()=>{
 const rack={...p,tipoVisual:'RACK',posicion:'B2G6-G-56-2'};
 for(const ocupada of [true,false]){
  const g=geometriaCarga(rack,{aContar:true,ocupada});
  assert.equal(g.carton.length,0);
  assert.equal(g.estado.filter(m=>m.dz>p.dz/2).length,2);
 }
 assert.equal(geometriaCarga(rack).estado.length,1);
});
