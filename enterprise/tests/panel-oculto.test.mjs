import test from 'node:test';
import assert from 'node:assert/strict';
import {filasOcultasPanel,panelVisible,ocultarFilaPanel} from '../src/centro/panel-oculto.mjs';

const PANEL='11111111-1111-4111-8111-111111111111';
const coordinador={rol:'COORDINADOR',sedes:['UIO'],permisos:{crear:true,exportar:true}};
const operario={rol:'OPERARIO',sedes:['UIO'],permisos:{crear:false,exportar:false}};

/* Conexión sintética: responde segun el SQL recibido y registra las escrituras. */
function conexion({fila=null,vivo=null,ya=null,inventarios=[],marca=null,escrituras=[]}={}){
 return {escrituras,execute:async(sql,params)=>{
  if(sql.includes('FROM ims_cm_panel WHERE id=?'))return [[fila].filter(Boolean)];
  if(sql.includes('FROM ims_cm_panel_google'))return [[vivo].filter(Boolean)];
  if(sql.includes('SELECT panel_id,motivo FROM ims_cm_panel_oculto'))return [[marca].filter(Boolean)];
  if(sql.includes('SELECT panel_id FROM ims_cm_panel_oculto'))return [[ya].filter(Boolean)];
  if(sql.includes('FROM ims_op_inventario'))return [inventarios];
  if(sql.includes('SELECT panel_id,actor_id'))return [inventarios];
  escrituras.push({sql,params});return [{affectedRows:1}];
 }};
}
const codigo=fn=>fn().then(()=>null,e=>e.codigo);

test('panelVisible retira filas de las dos fuentes y no copia el arreglo si no hay ocultos',()=>{
 const panel=[{id:PANEL},{id:'1aBcDrIvEiD'},{id:'otra'}];
 assert.equal(panelVisible(panel,new Map()),panel);
 const visible=panelVisible(panel,new Map([[PANEL,{}],['1aBcDrIvEiD',{}]]));
 assert.deepEqual(visible.map(r=>r.id),['otra']);
});

test('filasOcultasPanel no consulta nada sin sedes autorizadas',async()=>{
 let consultas=0;
 const m=await filasOcultasPanel({execute:async()=>{consultas++;return [[]];}},[]);
 assert.equal(m.size,0);assert.equal(consultas,0);
});

test('sin la tabla o sin permiso concedido el panel sigue cargando completo',async()=>{
 for(const errno of [1146,1142]){
  const m=await filasOcultasPanel({execute:async()=>{throw Object.assign(Error('denegado'),{errno});}},['UIO']);
  assert.equal(m.size,0);
 }
});

test('un fallo real de base de datos no se silencia',async()=>{
 await assert.rejects(()=>filasOcultasPanel({execute:async()=>{throw Object.assign(Error('caida'),{errno:2013});}},['UIO']),/caida/);
});

test('solo la coordinación retira filas y el motivo debe explicar',async()=>{
 const fila={id:PANEL,cliente:'HYCITE',sede:'UIO',estado:'Pendiente',archivo_drive:'dr1'};
 assert.equal(await codigo(()=>ocultarFilaPanel(conexion({fila}),operario,'a',{panelId:PANEL,motivo:'x'.repeat(20)})),'SIN_PERMISO');
 assert.equal(await codigo(()=>ocultarFilaPanel(conexion({fila}),coordinador,'a',{panelId:PANEL,motivo:'corta'})),'SOLICITUD_INVALIDA');
});

test('una fila de otra sede o inexistente no se puede retirar',async()=>{
 const ajena={id:PANEL,cliente:'X',sede:'GYE',estado:'',archivo_drive:'dr1'};
 assert.equal(await codigo(()=>ocultarFilaPanel(conexion({fila:ajena}),coordinador,'a',{panelId:PANEL,motivo:'m'.repeat(20)})),'SIN_PERMISO');
 assert.equal(await codigo(()=>ocultarFilaPanel(conexion({}),coordinador,'a',{panelId:PANEL,motivo:'m'.repeat(20)})),'SOLICITUD_INVALIDA');
});

test('no retira una fila que respalda inventarios vivos, incluidos los nativos',async()=>{
 const fila={id:PANEL,cliente:'HYCITE',sede:'UIO',estado:'',archivo_drive:'dr1'};
 for(const estado of ['EN_PROCESO','EN_VALIDACION','ENTREGADO']){
  const c=conexion({fila,inventarios:[{id:'i1',codigo_operativo:'261208_HYCITE',estado,nativo:1}]});
  assert.equal(await codigo(()=>ocultarFilaPanel(c,coordinador,'act',{panelId:PANEL,motivo:'duplicada por error'})),'INVENTARIO_NO_EDITABLE');
  assert.equal(c.escrituras.length,0,'no debe escribir nada al rechazar');
 }
});

test('retira la fila cuando el inventario vinculado ya está cancelado y deja rastro',async()=>{
 const fila={id:PANEL,cliente:'HYCITE',sede:'UIO',estado:'',archivo_drive:'dr1'};
 const c=conexion({fila,inventarios:[{id:'i1',codigo_operativo:'261208_HYCITE',estado:'CANCELADO',nativo:1}]});
 const r=await ocultarFilaPanel(c,coordinador,'act',{panelId:PANEL,motivo:'fila duplicada creada por error'});
 assert.equal(r.resultado.oculto,true);
 assert.equal(r.despues.motivo,'fila duplicada creada por error');
 assert.equal(r.despues.cliente,'HYCITE');
 assert.equal(c.escrituras.length,1);
 assert.match(c.escrituras[0].sql,/INSERT INTO ims_cm_panel_oculto/);
 assert.deepEqual(c.escrituras[0].params,[PANEL,'act','HYCITE','UIO','fila duplicada creada por error']);
});

test('una fila ya retirada no se duplica y se puede restaurar',async()=>{
 const fila={id:PANEL,cliente:'HYCITE',sede:'UIO',estado:'',archivo_drive:'dr1'};
 const dup=conexion({fila,ya:{panel_id:PANEL}});
 assert.equal(await codigo(()=>ocultarFilaPanel(dup,coordinador,'act',{panelId:PANEL,motivo:'otra vez la misma'})),'SOLICITUD_INVALIDA');
 const sinMarca=conexion({fila});
 assert.equal(await codigo(()=>ocultarFilaPanel(sinMarca,coordinador,'act',{panelId:PANEL,restaurar:true})),'SOLICITUD_INVALIDA');
 const c=conexion({fila,marca:{panel_id:PANEL,motivo:'fila duplicada creada por error'}});
 const r=await ocultarFilaPanel(c,coordinador,'act',{panelId:PANEL,restaurar:true});
 assert.equal(r.resultado.restaurada,true);
 assert.equal(r.antes.motivo,'fila duplicada creada por error');
 assert.match(c.escrituras[0].sql,/DELETE FROM ims_cm_panel_oculto/);
});

test('el retiro de una fila del panel vivo de Google usa su id de Drive',async()=>{
 const c=conexion({vivo:{archivo:'1aBcDrIvEiD',sede:'UIO'}});
 const r=await ocultarFilaPanel(c,coordinador,'act',{panelId:'1aBcDrIvEiD',motivo:'archivo cargado por equivocacion'});
 assert.equal(r.resultado.panelId,'1aBcDrIvEiD');
 assert.deepEqual(c.escrituras[0].params,['1aBcDrIvEiD','act','','UIO','archivo cargado por equivocacion']);
});
