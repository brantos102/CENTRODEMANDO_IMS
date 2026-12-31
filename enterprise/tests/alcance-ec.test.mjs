import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {calcularAlcance,cambiarAlcance,autorizarAlcance} from '../src/mysql/alcance-inventario.mjs';
import {ejecutarOperacion} from '../src/mysql/operacion-nativa.mjs';
import {proteccionesConteo,limitarCopia} from '../src/centro/proteccion-conteo.mjs';
import {guardarEstadoGoogle} from '../src/centro/estado-inventario-google.mjs';
import {INV} from '../src/migracion/modelo.mjs';
const p={actorId:randomUUID(),centroHabilitado:true},id=randomUUID();
const f={id:randomUUID(),numero:1,version:'0',depot:'1.000000001',conteo_1:null},cero={...f,id:randomUUID(),numero:2,conteo_1:'0'};
const s={inventarioId:id,operacionId:randomUUID(),versionEsperada:'1',accion:'excluir',lineas:[{id:f.id,version:'0'}],motivo:'Pasillo cerrado por mantenimiento'};
test('alcance conserva original y cero, admite reversión y caduca con captura o versión',()=>{
 const a=calcularAlcance([f,cero],[]),e=cambiarAlcance(a,s,p);
 const b=calcularAlcance([f,cero],e.excluidas);
 assert.deepEqual(b.resumen,{original:2,contadas:1,excluidas:1,pendientes:0,stock:'2.000000002',fuera:'1.000000001',vigente:'1.000000001'});
 assert.equal(cambiarAlcance(b,{...s,accion:'reintegrar'},p).excluidas.length,0);
 for(const mod of [{version:'1'},{conteo_1:'0'},{ajuste:'1'},{depot:'2'}])assert.equal(calcularAlcance([{...f,...mod},cero],e.excluidas).excluidas.length,0);
 for(const mod of [{lineas:[cero]},{lineas:[f,f]},{motivo:'x'},{lineas:[{...f,version:'1'}]}])assert.throws(()=>cambiarAlcance(a,{...s,...mod},p));
 assert.throws(()=>cambiarAlcance(calcularAlcance([f],[]),s,p));
});
test('administración asignada, versión, auditoría e idempotencia',async()=>{
 let evento;
 const n={id,version:1,borrador:0,estado:'EN_PROCESO',sede:'UIO'};
 const c={execute:async(q,args)=>{
 if(q.includes('SELECT i.*'))return [[n]];
 if(q.includes('SELECT p.cliente_id'))return [[{rol:'SUPERVISOR'}]];
 if(q.includes('COUNT(*) AS n'))return [[{n:1}]];
 if(q.includes('SELECT 1 ok'))return [[{ok:1}]];
 if(q.includes('SELECT tipo,payload'))return [evento?[evento]:[]];
 if(q.includes('SELECT l.id,x.numero')){assert.match(q,/FOR UPDATE OF l,x FOR SHARE OF cl,d$/);return [[f,cero]];}
 if(q.includes('INSERT INTO ims_nat_evento'))evento={tipo:args[2],payload_sha256:args[4],resultado:args[5]};
 return [[]];
 }};
 const ejecutar=()=>ejecutarOperacion({principal:p,conexion:c,tipo:'alcance',solicitud:s,legadoCentro:true});
 assert.equal((await ejecutar()).version,'2');assert.equal((await ejecutar()).repetida,true);
 assert.equal(JSON.parse(evento.resultado).excluidas[0].actor,p.actorId);
 await assert.rejects(autorizarAlcance({execute:async()=>[[]]},p,{perfiles:[{rol:'SUPERVISOR'}]}),/administración/);
 await assert.rejects(autorizarAlcance(c,p,{perfiles:[{rol:'OPERADOR'}]}),/supervisión/);
});
test('protege estructura y Y, habilita V:X y Z:AD. Rechaza cabecera alterada y edición pública',async()=>{
 const [a,b]=proteccionesConteo(5,12,INV,[{rol:'LIDER',correo:'l@example.test'},{rol:'OPERARIO',correo:'o@example.test'}]).map(x=>x.addProtectedRange.protectedRange);
 assert.deepEqual(a.unprotectedRanges,[{sheetId:5,startRowIndex:1,endRowIndex:12,startColumnIndex:21,endColumnIndex:30}]);
 assert.deepEqual(b.editors.users,['l@example.test']);assert.equal(b.range.startColumnIndex,24);assert.equal(b.range.endColumnIndex,25);
 assert.throws(()=>proteccionesConteo(5,12,INV.slice(0,29),[]));
 await assert.rejects(limitarCopia(async()=>({permissions:[{type:'domain',role:'writer'}]}),{},'demo',{ownedByMe:true}),/edición colectiva/);
});
test('el panel y los conflictos no entregan. Tampoco se entrega con pendientes C1',async()=>{
 const c={execute:async q=>{
 assert.ok(!q.startsWith('UPDATE ims_op_inventario'));
 if(q.includes('SELECT evento_id'))return [[{}]];
 if(q.includes('COUNT(*) total'))return [[{total:2,contadas:1}]];
 return [[]];
 }};
 for(const [panelProduccion,n,motivo] of [[true,0,'CONCILIACION_GOOGLE_PENDIENTE'],[false,1,'CONFLICTOS_GOOGLE_PENDIENTES'],[false,0,'ENTREGA_REQUIERE_REVISION_IMS']]){
 const r=await guardarEstadoGoogle(c,p,{estadoOrigen:'Entregado'},{estadoActual:'EN_PROCESO',conflictos:{length:n}},id,s.operacionId,{panelProduccion});
 assert.equal(r.entregaPendiente,motivo);assert.equal(r.cambioEstado,false);
 }
});
