import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {filasInventario,tablaInventario,csv} from './reportes.mjs';
import {zip} from './archivos.mjs';
import {INV} from '../migracion/modelo.mjs';
import {exigir,uuid} from './dominio.mjs';
import {diaOperativo} from '../dominio/zona.mjs';

// Corte diario de todos los clientes autorizados, incluso sin reporte Google asignado.
// No publica KPI de entregados ni cambia el estado de ningún inventario.
export async function consolidadoEnProceso(pool,p,trabajoId){
 uuid(trabajoId);
 return transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p);exigir(pf.permisos.exportar&&pf.sedes.length,'SIN_PERMISO','La consolidación requiere permiso de reportes.');
  const [invs]=await c.execute(`SELECT i.id,i.sede,i.estado FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.estado IN ('EN_PROCESO','EN_VALIDACION') AND n.borrador=0 AND i.sede IN (${pf.sedes.map(()=>'?').join(',')}) AND NOT EXISTS(SELECT 1 FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=i.id AND NOT EXISTS(SELECT 1 FROM ims_op_permiso pe WHERE pe.inventario_id=i.id AND pe.cliente_id=ic.cliente_id AND pe.actor_id=?)) ORDER BY i.sede,i.id`,[...pf.sedes,p.actorId]);
  const tabla=[['SEDE','ESTADO',...INV]],ids=[];
  for(const i of invs){const {inventario,filas}=await filasInventario(c,p,i.id);tabla.push(...tablaInventario(inventario,filas).slice(1).map(r=>[i.sede,i.estado,...r]));ids.push(i.id);exigir(tabla.length<=200001,'SOLICITUD_INVALIDA','El consolidado supera 200.000 líneas.');}
  const b=zip([['IMS_EN_PROCESO_'+diaOperativo()+'.csv',Buffer.from(csv(tabla))]]);
  await c.execute('DELETE FROM ims_cm_archivo WHERE trabajo_id=?',[trabajoId]);
  for(let i=0;i<b.length;i+=262144)await c.execute('INSERT INTO ims_cm_archivo VALUES (?,?,?)',[trabajoId,i/262144,b.subarray(i,i+262144)]);
  return {descarga:'/api/centro/trabajos/'+trabajoId+'/archivo',inventarios:ids,filas:tabla.length-1,bytes:b.length,sedes:pf.sedes,corte:new Date().toISOString(),estados:['EN_PROCESO','EN_VALIDACION'],datosInventarioModificados:false};
 });
}
