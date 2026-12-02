import {clienteHojasGoogle} from './google-hojas.mjs';
import {interpretarCentroGoogle} from './migracion-centro.mjs';
import {obtenerConector} from './conectores.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir,hash,normal} from './dominio.mjs';
// Consulta ligera. Los conteos se incorporan mediante la revisión completa existente.
export async function refrescarGoogle(pool,p,clave,jobId,{anio,cliente=clienteHojasGoogle}={}){
 const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave),api=await cliente(cfg);
 const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(pf.rol==='ADMIN','SIN_PERMISO');
 const panel=await api.panel(),src=pf.sedes.includes('UIO')?interpretarCentroGoogle(await api.centro(anio),anio):{eventos:[],incidencias:[]};
 exigir(hash(panel)===hash(await api.panel()),'GOOGLE_FUENTE_CAMBIO','El panel cambió durante la consulta.');
 return transaccionOperativa(pool,p,async c=>{
  const actual=await perfilCentro(c,p);exigir(actual.rol==='ADMIN'&&pf.sedes.every(s=>actual.sedes.includes(s)),'SIN_PERMISO');
  const out={sedesConsultadas:pf.sedes,agenda:src.eventos,incidencias:src.incidencias,requiereInventarios:false,capturasModificadas:false};
  for(const sede of pf.sedes)await c.execute('UPDATE ims_cm_panel_google SET vigente=0 WHERE sede=?',[sede]);
  for(const f of panel.filter(f=>pf.sedes.includes(f.sede))){
   await c.execute('INSERT INTO ims_cm_panel_google(archivo,sede,datos,vigente) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE sede=VALUES(sede),datos=VALUES(datos),vigente=1,actualizado_en=CURRENT_TIMESTAMP(6)',[f.archivo,f.sede,JSON.stringify(f)]);
   const [invs]=await c.execute(`SELECT DISTINCT i.id,i.estado,o.fecha_fin,o.asunto FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id JOIN ims_op_linea l ON l.inventario_id=i.id LEFT JOIN ims_cm_origen_google o ON o.inventario_id=i.id WHERE i.sede=? AND l.origen_drive=? AND n.borrador=0 AND i.estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO')`,[f.sede,f.archivo]);
   if(invs.some(i=>normal(f.estadoOrigen)==='ENTREGADO'&&(i.estado!=='ENTREGADO'||(i.fecha_fin||null)!==(f.fechaFin||null)||(i.asunto||'')!==(f.ordenAsunto||''))))out.requiereInventarios=true;
  }
  return out;
 });
}
