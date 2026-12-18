import {test} from 'node:test';
import assert from 'node:assert/strict';
import {agruparConteo,distribuirConteo} from '../src/dominio/grupos-conteo.mjs';
import {crearColaLecturas,sumarLectura} from '../public/borradores-wms.mjs';
const fila=(id,depot,extra={})=>({id,cliente_id:'cliente',sku:'0001',posicion:'BM-D-72-3',descripcion:'Botín',serie:'',lote:'',unidad:'UN',depot,ajuste:'0',version:'0',conteo_1:null,conteo_2:null,conteo_final:null,puede_contar:1,observacion:'',nueva_posicion:'',...extra});
test('equivalentes suman stock sin perder originales; cada atributo de negocio separa existencias',()=>{
 const a=fila('a','1'),b=fila('b','2');const [g]=agruparConteo([b,a],{visible:true});assert.equal(g.vista.depot,'3.000000000');assert.equal(g.vista.filasOrigen,2);assert.equal(g.miembros.length,2);assert.equal(a.depot,'1');
 for(const k of ['cliente_id','codigo_cliente_erp','sku','posicion','descripcion','serie','lote','unidad','abc','despacho','partida','categoria','estado_mercancia'])assert.equal(agruparConteo([a,{...b,[k]:'OTRO'}]).length,2,k);
});
test('grupo ciego no contiene stock ni un hash de cantidades; el sello cambia con la versión',()=>{
 const g=agruparConteo([fila('a','1'),fila('b','2')])[0].vista,h=agruparConteo([fila('a','999'),fila('b','123')])[0].vista;
 for(const k of ['depot','ajuste','fisico','desfase','resultado'])assert.ok(!Object.hasOwn(g,k));assert.equal(g.firmaGrupo,h.firmaGrupo);assert.notEqual(g.firmaGrupo,agruparConteo([fila('a','1',{version:'1'}),fila('b','2')])[0].vista.firmaGrupo);
});
test('total tres registra 1+2, conserva capturas parciales y exige revisión para reducirlas',()=>{
 const miembros=[fila('a','1'),fila('b','2')];assert.deepEqual(distribuirConteo(miembros,1,'3').map(r=>r.cantidad),['1.000000000','2.000000000']);
 miembros[0].conteo_1='1.000000000';const g=agruparConteo(miembros)[0];assert.equal(g.vista.conteo_1,null);assert.equal(g.vista.registrado_conteo_1,'1.000000000');assert.deepEqual(distribuirConteo(miembros,1,'3').map(r=>[r.linea.id,r.cantidad]),[['b','2.000000000']]);assert.throws(()=>distribuirConteo(miembros,1,'0'),e=>e.codigo==='CANTIDAD_INVALIDA');
});
test('distribución conserva cero, decimales y precisión superior a IEEE754 sin completar etapas heredadas',()=>{
 const miembros=[fila('a','0.000000001'),fila('b','9007199254740993.000000002')];assert.deepEqual(distribuirConteo(miembros,1,'9007199254740993.000000003').map(r=>r.cantidad),['0.000000001','9007199254740993.000000002']);assert.ok(distribuirConteo(miembros,1,'0').every(r=>r.cantidad==='0.000000000'));assert.throws(()=>distribuirConteo([fila('a','1',{conteo_final:'1'})],1,'1'),e=>e.codigo==='ETAPA_INVALIDA');
});
test('cola conserva tres lecturas durante una petición pendiente y continúa tras un error',async()=>{
 const cola=crearColaLecturas();let liberar;const espera=new Promise(r=>liberar=r);let total='0';const ps=Array.from({length:3},(_,i)=>cola.agregar(async()=>{if(!i)await espera;total=sumarLectura(total,'1');}));liberar();await Promise.all(ps);assert.equal(total,'3');await assert.rejects(cola.agregar(()=>{throw Error('fallo');}));await cola.agregar(()=>{total=sumarLectura(total,'1');});await cola.terminar();assert.equal(total,'4');
});
test('C2 y C3 completan las filas pendientes aunque otra fila equivalente ya tenga sus tres conteos',()=>{
 const completo=fila('a','1',{conteo_1:'1.000000000',conteo_2:'2.000000000',conteo_final:'1.000000000'}),parcial=fila('b','2',{conteo_1:'2.000000000'});
 const rs=distribuirConteo([completo,parcial],2,'5');assert.deepEqual(rs.map(r=>[r.linea.id,r.cantidad]),[['b','3.000000000']]);parcial.conteo_2=rs[0].cantidad;
 assert.deepEqual(distribuirConteo([completo,parcial],3,'3').map(r=>[r.linea.id,r.cantidad]),[['b','2.000000000']]);assert.equal(completo.conteo_final,'1.000000000');
});
test('C1 de una fila pendiente no queda bloqueado por otra equivalente ya completa; un historial con huecos sí requiere revisión',()=>{
 const completo=fila('a','1',{conteo_1:'1.000000000',conteo_2:'2.000000000',conteo_final:'1.000000000'});
 assert.deepEqual(distribuirConteo([completo,fila('b','2')],1,'3').map(r=>[r.linea.id,r.cantidad]),[['b','2.000000000']]);
 assert.throws(()=>distribuirConteo([fila('a','1',{conteo_1:'1',conteo_final:'1'}),fila('b','2',{conteo_1:'2'})],2,'3'),e=>e.codigo==='ETAPA_INVALIDA');
});
test('el numero de linea de la planilla no se inventa para un grupo de varias filas',()=>{
 const a=fila('a','1',{numero:7}),b=fila('b','2',{numero:8});
 const [g]=agruparConteo([a,b],{visible:true});
 assert.equal(g.vista.numero,null,'dos filas de origen no comparten un numero de planilla');
 assert.deepEqual(g.vista.numeros,[7,8],'los numeros de origen se conservan para la revision');
 const [solo]=agruparConteo([a],{visible:true});
 assert.equal(solo.vista.numero,7);assert.deepEqual(solo.vista.numeros,[7]);
});
test('motivo y justificacion del ajuste solo se muestran si todas las filas coinciden',()=>{
 const base={motivo:'OMISION DE CONTEO',justificacion:'PENDIENTE GESTION ADM'};
 const iguales=agruparConteo([fila('a','1',{...base,numero:1}),fila('b','2',{...base,numero:2})],{visible:true})[0].vista;
 assert.equal(iguales.motivo,'OMISION DE CONTEO');assert.equal(iguales.justificacion,'PENDIENTE GESTION ADM');
 const distintos=agruparConteo([fila('a','1',{...base,numero:1}),fila('b','2',{...base,motivo:'CODIGO CRUZADO',numero:2})],{visible:true})[0].vista;
 assert.equal(distintos.motivo,'','no se atribuye a todo el grupo el motivo de una sola fila');
 assert.equal(distintos.justificacion,'PENDIENTE GESTION ADM','la justificacion sigue coincidiendo');
});
test('el conteo a ciegas no filtra el motivo ni la justificacion del ajuste',()=>{
 const g=agruparConteo([fila('a','1',{motivo:'DESFACE REPORTADO',justificacion:'RESUELTO GESTION ADM'})])[0].vista;
 for(const k of ['motivo','justificacion'])assert.ok(!Object.hasOwn(g,k),k+' delata que hubo una diferencia contra el stock');
});

test('el lector prioriza serie exacta aun en otra posición y respeta cliente y permiso',async()=>{
 const {resolverLectura}=await import('../src/mysql/consultas.mjs');
 const grupos=agruparConteo([fila('a','1',{sku:'SN88'}),fila('b','1',{serie:'SN88',posicion:'B'}),fila('c','1',{serie:'SN88',cliente_id:'otro'}),fila('d','1',{serie:'SN88',puede_contar:0})]);
 const q={lectura:'sn88',buscar:'SN88',posicion:'BM-D-72-3',cliente:'cliente'};
 assert.deepEqual(resolverLectura(grupos,q).map(x=>x.id),['b']);
 assert.deepEqual(resolverLectura(grupos,{...q,lectura:'ean'}).map(x=>x.id),['a']);
 assert.deepEqual(resolverLectura(grupos,{...q,lectura:'ean',posicion:'B'}),[]);
 assert.deepEqual(resolverLectura(grupos,{lineaConteo:'d'}),[]);
});
test('captura desde la segunda fila conserva grupo, versión de origen y conteo ciego',async()=>{
 const {resolverLectura}=await import('../src/mysql/consultas.mjs');
 const grupos=agruparConteo([fila('a','501',{version:'4'}),fila('b','402',{version:'2'})]);
 const [r]=resolverLectura(grupos,{lineaConteo:'b'});
 assert.equal(r.id,'a');assert.equal(r.version,'6');assert.equal(r.versionOrigen,'2');
 assert.equal(r.firmaGrupo,grupos[0].vista.firmaGrupo);
 assert.equal(r.filasOrigen,2);assert.ok(!Object.hasOwn(r,'depot'));
});
