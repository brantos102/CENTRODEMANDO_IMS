import test from 'node:test';
import assert from 'node:assert/strict';
import {auditoriaInventarios} from '../src/centro/auditoria-inventarios.mjs';
test('una entrega posterior no reutiliza la confirmación Sheets anterior y reabrir excluye del consolidado',async()=>{
 const row={id:'demo',codigo:'261204_HYCITE',sede:'UIO',estado:'ENTREGADO',cliente:'HYCITE2',resultado:{kpis:{}},publicado_en:'2026-12-04T10:00:00Z',ultimo_estado:'2026-12-04T11:00:00Z',conflictos:2};
 const job={estado:'COMPLETO',actualizado_en:'2026-12-04T10:05:00Z',resultado:{reportes:[{hoja:'REPORTE',inventarios:[{id:'demo'}],url:'https://example.invalid/reporte'}]}};
 const c={async execute(sql){return [sql.includes('FROM ims_op_inventario i')?[row]:sql.includes('FROM ims_cm_trabajo')?[job]:[]];}};
 const consultar=async()=> (await auditoriaInventarios(c,{actorId:'admin'},{permisos:{exportar:true},sedes:['UIO']})).inventarios[0];
 let r=await consultar();assert.equal(r.consolidacion,'PENDIENTE');assert.equal(r.sheets,'SIN_CONFIRMAR');assert.match(r.explicacion,/precede al último cambio/);assert.equal(r.incidencias,2);
 row.publicado_en='2026-12-04T11:01:00Z';job.actualizado_en='2026-12-04T11:02:00Z';r=await consultar();assert.equal(r.consolidacion,'CONSOLIDADO');assert.equal(r.sheets,'CONFIRMADO');
 row.estado='EN_PROCESO';r=await consultar();assert.equal(r.consolidacion,'FUERA_POR_ESTADO');assert.equal(r.sheets,'FUERA_POR_ESTADO');
});
