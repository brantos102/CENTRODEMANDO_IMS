import {normalizar} from '../migracion/modelo.mjs';
import {entregarCronograma} from './legado.mjs';

export function evaluarEstadoGoogle(grupo, actual = 'EN_PROCESO', conflictos=0) {
 const origen = normalizar(grupo.estadoOrigen || '');
 if (actual === 'ENTREGADO') return {estadoDestino: actual, cambioEstado: false, entregaPendiente: null};
 if (origen !== 'ENTREGADO') {
  const destino = origen === 'ENVALIDACION' ? 'EN_VALIDACION' : ['ENPROCESO','ENCURSO','PENDIENTE','PROGRAMADO'].includes(origen) ? 'EN_PROCESO' : actual;
  return {estadoDestino: destino, cambioEstado: destino !== actual, entregaPendiente: null};
 }
 if(conflictos)return {estadoDestino:actual,cambioEstado:false,entregaPendiente:'CONFLICTOS_GOOGLE_PENDIENTES'};
 if (grupo.fechaFin && grupo.fechaFin < grupo.fechaInicio) {
  return {estadoDestino: actual, cambioEstado: false, entregaPendiente: 'FECHA_ENTREGA_PENDIENTE'};
 }
 return {estadoDestino: 'ENTREGADO', cambioEstado: true, entregaPendiente: null, fechaEntregaPendiente: !grupo.fechaFin};
}

export async function guardarEstadoGoogle(c, p, grupo, revision, inventarioId, operacionId, {panelProduccion=false}={}) {
 // Una cancelación o cierre explícito nunca se reactiva desde una fuente externa.
 if(['CANCELADO','CERRADO_SIN_CONSOLIDAR'].includes(revision.estadoActual))return {estadoDestino:revision.estadoActual,cambioEstado:false,entregaPendiente:null};
 const [[anterior]]=await c.execute('SELECT fecha_fin,asunto,estado FROM ims_cm_origen_google WHERE inventario_id=?',[inventarioId]);
 await c.execute(`INSERT INTO ims_cm_origen_google(inventario_id,archivo,estado,fecha_fin,asunto,conflictos)
  VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE archivo=VALUES(archivo),estado=VALUES(estado),fecha_fin=VALUES(fecha_fin),asunto=VALUES(asunto),conflictos=VALUES(conflictos)`,
 [inventarioId, grupo.archivo, grupo.estadoOrigen || '', grupo.fechaFin || null, grupo.ordenAsunto || '', revision.conflictos?.length || 0]);
 const [vinculos]=await c.execute('SELECT evento_id FROM ims_cm_vinculo WHERE inventario_id=?',[inventarioId]);
 if(!vinculos.length){
  const [eventos]=await c.execute('SELECT id FROM ims_cm_evento WHERE archivo_drive=? AND sede=? AND eliminado=0 LIMIT 2',[grupo.archivo,grupo.sede]);
  if(eventos.length===1)await c.execute('INSERT INTO ims_cm_vinculo(evento_id,inventario_id) VALUES (?,?)',[eventos[0].id,inventarioId]);
 }
 const [[decision]]=await c.execute("SELECT operacion_id FROM ims_nat_evento WHERE inventario_id=? AND tipo='estado' LIMIT 1",[inventarioId]);
 if(decision&&!panelProduccion)return {estadoDestino:revision.estadoActual||'EN_PROCESO',cambioEstado:false,entregaPendiente:null,decisionOperativaConservada:true};
 const cambio = evaluarEstadoGoogle(grupo, revision.estadoActual || 'EN_PROCESO', revision.conflictos?.length || 0);
 if(cambio.cambioEstado&&cambio.estadoDestino==='ENTREGADO'){
  const pendiente=entregaPendiente=>({estadoDestino:revision.estadoActual||'EN_PROCESO',cambioEstado:false,entregaPendiente});
  // El panel no incluye el detalle de líneas. Esperar a la conciliación de la hoja.
  if(panelProduccion)return pendiente('CONCILIACION_GOOGLE_PENDIENTE');
  const [[base]]=await c.execute("SELECT COUNT(*) total,COUNT(l.conteo_1) contadas FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id WHERE l.inventario_id=? AND TRIM(l.sku)<>'' AND TRIM(UPPER(COALESCE(x.categoria,'')))<>'DIF_INV'",[inventarioId]);
  if(!Number(base.total)||Number(base.total)!==Number(base.contadas))return pendiente('ENTREGA_REQUIERE_REVISION_IMS');
 }
 const fechaAnterior=anterior?.fecha_fin instanceof Date?anterior.fecha_fin.toISOString().slice(0,10):anterior?.fecha_fin;
 if (cambio.cambioEstado || (revision.estadoActual === 'ENTREGADO' && grupo.fechaFin && grupo.fechaFin >= grupo.fechaInicio && fechaAnterior!==grupo.fechaFin)) {
  await c.execute('UPDATE ims_op_inventario SET estado=? WHERE id=?', [cambio.estadoDestino, inventarioId]);
  await c.execute('UPDATE ims_nat_inventario SET version=version+1,fecha_entrega=? WHERE inventario_id=?',
   [cambio.estadoDestino === 'ENTREGADO' ? grupo.fechaFin || null : null, inventarioId]);
  if (cambio.estadoDestino === 'ENTREGADO') await entregarCronograma(c, {inventarioId, actorId:p.actorId, operacionId, permitirSinFecha:true});
 }
 return cambio;
}
