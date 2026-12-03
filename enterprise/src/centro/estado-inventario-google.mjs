import {normalizar} from '../migracion/modelo.mjs';
import {entregarCronograma} from './legado.mjs';

export function evaluarEstadoGoogle(grupo, actual = 'EN_PROCESO') {
 const origen = normalizar(grupo.estadoOrigen || '');
 if (actual === 'ENTREGADO') return {estadoDestino: actual, cambioEstado: false, entregaPendiente: null};
 if (origen !== 'ENTREGADO') {
  const destino = origen === 'ENVALIDACION' ? 'EN_VALIDACION' : actual;
  return {estadoDestino: destino, cambioEstado: destino !== actual, entregaPendiente: null};
 }
 if (grupo.fechaFin && grupo.fechaFin < grupo.fechaInicio) {
  return {estadoDestino: actual, cambioEstado: false, entregaPendiente: 'FECHA_ENTREGA_PENDIENTE'};
 }
 return {estadoDestino: 'ENTREGADO', cambioEstado: true, entregaPendiente: null, fechaEntregaPendiente: !grupo.fechaFin};
}

export async function guardarEstadoGoogle(c, p, grupo, revision, inventarioId, operacionId) {
 await c.execute(`INSERT INTO ims_cm_origen_google(inventario_id,archivo,estado,fecha_fin,asunto,conflictos)
  VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE archivo=VALUES(archivo),estado=VALUES(estado),fecha_fin=VALUES(fecha_fin),asunto=VALUES(asunto),conflictos=VALUES(conflictos)`,
 [inventarioId, grupo.archivo, grupo.estadoOrigen || '', grupo.fechaFin || null, grupo.ordenAsunto || '', revision.conflictos?.length || 0]);
 const [vinculos]=await c.execute('SELECT evento_id FROM ims_cm_vinculo WHERE inventario_id=?',[inventarioId]);
 if(!vinculos.length){
  const [eventos]=await c.execute('SELECT id FROM ims_cm_evento WHERE archivo_drive=? AND sede=? AND eliminado=0 LIMIT 2',[grupo.archivo,grupo.sede]);
  if(eventos.length===1)await c.execute('INSERT INTO ims_cm_vinculo(evento_id,inventario_id) VALUES (?,?)',[eventos[0].id,inventarioId]);
 }
 const [[decision]]=await c.execute("SELECT operacion_id FROM ims_nat_evento WHERE inventario_id=? AND tipo='estado' LIMIT 1",[inventarioId]);
 if(decision)return {estadoDestino:revision.estadoActual||'EN_PROCESO',cambioEstado:false,entregaPendiente:null,decisionOperativaConservada:true};
 const cambio = evaluarEstadoGoogle(grupo, revision.estadoActual || 'EN_PROCESO', revision.conflictos?.length || 0);
 if (cambio.cambioEstado || (revision.estadoActual === 'ENTREGADO' && grupo.fechaFin && grupo.fechaFin >= grupo.fechaInicio)) {
  await c.execute('UPDATE ims_op_inventario SET estado=? WHERE id=?', [cambio.estadoDestino, inventarioId]);
  await c.execute('UPDATE ims_nat_inventario SET version=version+1,fecha_entrega=? WHERE inventario_id=?',
   [cambio.estadoDestino === 'ENTREGADO' ? grupo.fechaFin || null : null, inventarioId]);
  if (cambio.estadoDestino === 'ENTREGADO') await entregarCronograma(c, {inventarioId, actorId:p.actorId, operacionId, permitirSinFecha:true});
 }
 return cambio;
}
