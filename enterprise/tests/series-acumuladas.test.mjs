import test from 'node:test';
import assert from 'node:assert/strict';
import {loteSeries,permisoSeries} from '../src/mysql/series-acumuladas.mjs';
import {politicaConteo} from '../src/mysql/politica-conteo.mjs';
import {agruparConteo,distribuirConteo} from '../src/dominio/grupos-conteo.mjs';
import {marcarSeries} from '../src/centro/reportes.mjs';
const permiso={actor_id:'lider',operacion_id:'1'};
const filas=Array.from({length:500},(_,i)=>({id:String(i),cliente_id:'MIRGOR',inventario_id:'GYE1',sku:'ABC',posicion:'A',serie:'S'+i,version:'0',puede_contar:1,depot:'1',conteo_1:null,conteo_2:null,conteo_final:null}));
const grupo=(rs,p=permiso)=>loteSeries(agruparConteo(rs),rs[0],p);
test('500 series por posición, total físico independiente del teórico',()=>{
 const g=grupo([...filas,...['posicion','lote','cliente_id','inventario_id','estado_mercancia'].map(k=>({...filas[0],[k]:'otro',id:k,serie:k}))]);
 assert.equal(g.miembros.length,500);
 assert.equal(g.vista.depot,undefined);
 for(const n of [0,499,500,501])assert.equal(distribuirConteo(g.miembros,1,String(n)).reduce((a,b)=>a+Number(b.cantidad),0),n);
});
test('sin autorización, duplicados o etapas parciales impiden la excepción',()=>{
 assert.equal(grupo(filas,null),null);
 for(const cambio of [{serie:'s1'},{serie:''},{puede_contar:0},{conteo_1:'1'}])assert.equal(grupo([{...filas[0],...cambio},filas[1]]),null);
 const a=grupo(filas).vista.firmaGrupo;
 assert.notEqual(a,grupo(filas,{...permiso,operacion_id:'2'}).vista.firmaGrupo);
 assert.notEqual(a,grupo([{...filas[0],version:'1'},...filas.slice(1)]).vista.firmaGrupo);
});
test('solo líder supervisor, autorización aislada por inventario',async()=>{
 for(const rol of ['ADMIN','OPERARIO','COORDINADOR','LIDER']){
  const p=await politicaConteo({execute:async()=>[[{rol}]]},{centroHabilitado:true},{perfiles:[{rol:'SUPERVISOR'}]});
  assert.equal(!!p.puedeAutorizarSeries,rol==='LIDER');
 }
 const c={execute:async(sql,[id])=>[[{...permiso,resultado:JSON.stringify({activo:id==='GYE1'})}]]};
 assert.ok(await permisoSeries(c,'GYE1'));assert.equal(await permisoSeries(c,'UIO1'),null);
});
test('el reporte recupera la advertencia tras editar una nota',()=>{
 const rs=[{id:'1',observacion:'Revisar'},{id:'2'}];
 marcarSeries(rs,[{resultado:JSON.stringify({marca:'SERIES NO VALIDADAS · 500 unidades'}),despues:JSON.stringify({asignaciones:[{lineaId:'1'}]})}]);
 assert.match(rs[0].observacion,/Revisar.*500 unidades/);assert.equal(rs[1].resultado_series,undefined);
});
import {resolverCantidadSeries,resolverLectura} from '../src/mysql/consultas.mjs';
test('SKU sin filtro, se comprueba incluso la última serie fuera de la página',async()=>{
 async function leer(cambio={},activo=true){
  const grupos=agruparConteo([...filas.slice(0,-1),{...filas.at(-1),...cambio}]);
  const rs=resolverLectura(grupos,{lectura:'ABC',buscar:'ABC'});
  return resolverCantidadSeries({execute:async()=>[[{...permiso,resultado:JSON.stringify({activo})}]]},'GYE1',grupos,rs,'ABC');
 }
 assert.equal((await leer()).acumulado.posicion,'A');
 assert.match((await leer({posicion:'B'})).motivoLectura,/ubicaciones/);
 assert.match((await leer({},false)).motivoLectura,/autorizado/);
 assert.match((await leer({lote:'X'})).acumulado.aviso,/lote/);
 assert.match((await leer({conteo_1:'1'})).acumulado.aviso,/previas/);
 for(const cambio of [{unidad:'OTRA'},{cliente_id:'otro'},{codigo_cliente_erp:'otro'}])assert.equal((await leer(cambio)).acumulado,undefined);
});
import {totalAutorizado} from '../src/mysql/series-acumuladas.mjs';
test('103 unidades con distintos lotes y etapa parcial: solo asigna las pendientes',()=>{
 const datos=filas.slice(0,103).map((r,i)=>({...r,lote:i?'A':'B',estado_mercancia:i?'NUV':'DES',conteo_1:i===0?'1':null}));
 const armar=(rs,p=permiso)=>totalAutorizado(agruparConteo(rs),rs[0],p);
 const g=armar(datos);
 assert.equal(g.vista.etapa,1);
 assert.match(g.vista.aviso,/lote, estado/);
 const a=distribuirConteo(g.miembros,1,'103');
 assert.equal(a.length,102);
 assert.ok(a.every(x=>x.linea.id!=='0'&&Number(x.cantidad)===1));
 assert.throws(()=>distribuirConteo(g.miembros,1,'0'));
 assert.equal(armar(datos,null),null);
 assert.notEqual(armar(datos,{...permiso,operacion_id:'otra'}).vista.firmaGrupo,g.vista.firmaGrupo);
 for(const cambio of [{puede_contar:false},{unidad:'KG'},{conteo_final:'1'}])assert.equal(armar([datos[0],{...datos[1],...cambio}]),null);
});
import {planConteosGoogle} from '../src/centro/conteos-google.mjs';
test('58 confirmadas + 66 adicionales conserva C2 y final y solo envía las 66 C1 nuevas',()=>{
 const uno='1.000000000';
 const datos=filas.slice(0,124).map((r,i)=>({...r,cliente:'Prueba',partida:r.serie,conteo_1:i<58?uno:null,conteo_2:i<12?uno:null,conteo_final:i<4?uno:null}));
 const g=totalAutorizado(agruparConteo(datos),datos[0],permiso);
 assert.equal(g.vista.previas,'58');
 assert.equal(g.vista.pendientes,66);
 assert.equal(distribuirConteo(g.miembros,1,'66').filter(x=>Number(x.cantidad)===0).length,58);
 const cambios=new Map(distribuirConteo(g.miembros,1,'124').map(x=>[x.linea.id,x.cantidad]));
 const locales=datos.map(r=>({...r,conteo_1:cambios.get(r.id)??r.conteo_1}));
 const hoja=datos.map((r,i)=>({...r,fila:i+2}));
 const plan=planConteosGoogle(locales,hoja);
 assert.deepEqual(plan.incidencias,[]);
 assert.equal(plan.salidas.length,66);
 assert.ok(plan.salidas.every(s=>s.fila>=60&&s.etapa===1&&s.cantidad===uno));
 for(const s of plan.salidas)hoja[s.fila-2].conteo_1=s.cantidad;
 assert.deepEqual(planConteosGoogle(locales,hoja),{entradas:[],salidas:[],incidencias:[]});
});
