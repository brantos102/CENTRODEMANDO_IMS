import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {encolarCambioCalendario} from './agenda-automatica.mjs';
export async function actualizarAvanceAgenda(pool,p,clave){return transaccionOperativa(pool,p,async c=>{
 const pf=await perfilCentro(c,p);if(pf.rol!=='ADMIN'||!pf.sedes.length)return;
 const [eventos]=await c.execute(`SELECT e.id,e.estado,e.avance,COUNT(l.id) lineas,SUM(l.conteo_1 IS NOT NULL) contadas
 FROM ims_cm_evento e JOIN ims_cm_vinculo v ON v.evento_id=e.id
 JOIN ims_op_inventario i ON i.id=v.inventario_id JOIN ims_nat_inventario n ON n.inventario_id=i.id AND n.borrador=0
 JOIN ims_op_linea l ON l.inventario_id=i.id JOIN ims_nat_linea x ON x.linea_id=l.id
 WHERE e.eliminado=0 AND e.estado IN ('Pendiente','En curso') AND i.estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO')
 AND EXISTS(SELECT 1 FROM ims_cm_vinculo av JOIN ims_op_inventario ai ON ai.id=av.inventario_id WHERE av.evento_id=e.id AND ai.estado IN ('EN_PROCESO','EN_VALIDACION'))
 AND TRIM(UPPER(x.categoria))<>'DIF_INV' AND TRIM(l.sku)<>'' AND e.sede IN (${pf.sedes.map(()=>'?').join(',')})
 GROUP BY e.id,e.estado,e.avance`,pf.sedes);
 for(const e of eventos){if(!Number(e.contadas))continue;const avance=Math.round(Number(e.contadas)*100/Number(e.lineas));if(e.estado==='En curso'&&Number(e.avance)===avance)continue;
 const [r]=await c.execute("UPDATE ims_cm_evento SET estado='En curso',avance=?,version=version+1 WHERE id=? AND estado=? AND avance=? AND eliminado=0",[avance,e.id,e.estado,e.avance]);if(r.affectedRows)await encolarCambioCalendario(c,e.id,clave);
 }
});}
