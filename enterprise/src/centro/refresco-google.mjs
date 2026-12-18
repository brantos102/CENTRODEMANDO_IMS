import {clienteHojasGoogle} from './google-hojas.mjs';
import {SEDES} from '../dominio/sedes.mjs';
import {interpretarCentroGoogle} from './migracion-centro.mjs';
import {obtenerConector} from './conectores.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir,hash,normal,sumarDias} from './dominio.mjs';
import {guardarEstadoGoogle} from './estado-inventario-google.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
import {diaOperativo} from '../dominio/zona.mjs';
// Consulta ligera. Las capturas se incorporan después mediante planes auditados.
export async function refrescarGoogle(pool,p,clave,jobId,{anio,cliente=clienteHojasGoogle,hoy=diaOperativo()}={}){
 const cfg=await obtenerConector(pool,'GOOGLE_CALENDAR',clave),api=await cliente(cfg);
 const pf=await transaccionOperativa(pool,p,c=>perfilCentro(c,p));exigir(pf.rol==='ADMIN','SIN_PERMISO');
 const panel=await api.panel(),src=pf.sedes.includes(SEDES[0])?interpretarCentroGoogle(await api.centro(anio),anio):{eventos:[],incidencias:[]};
 src.eventos=src.eventos.filter(e=>pf.sedes.includes(e.sede));
 exigir(hash(panel)===hash(await api.panel()),'GOOGLE_FUENTE_CAMBIO','El panel cambió durante la consulta.');
 return transaccionOperativa(pool,p,async c=>{
  const actual=await perfilCentro(c,p);exigir(actual.rol==='ADMIN'&&pf.sedes.every(s=>actual.sedes.includes(s)),'SIN_PERMISO');
  const out={sedesConsultadas:pf.sedes,agenda:src.eventos,incidencias:[...src.incidencias],requiereInventarios:false,archivosPrioritarios:[],capturasModificadas:false,estadosActualizados:0};
  const activosRecientes=[];
  for(const sede of pf.sedes)await c.execute('UPDATE ims_cm_panel_google SET vigente=0 WHERE sede=?',[sede]);
  for(const f of panel.filter(f=>pf.sedes.includes(f.sede))){
   await c.execute('INSERT INTO ims_cm_panel_google(archivo,sede,datos,vigente) VALUES (?,?,?,1) ON DUPLICATE KEY UPDATE sede=VALUES(sede),datos=VALUES(datos),vigente=1,actualizado_en=CURRENT_TIMESTAMP(6)',[f.archivo,f.sede,JSON.stringify(f)]);
   const [invs]=await c.execute(`SELECT DISTINCT i.id,i.estado,n.fecha_inicio,o.fecha_fin,o.asunto,o.conflictos FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id JOIN ims_op_linea l ON l.inventario_id=i.id LEFT JOIN ims_cm_origen_google o ON o.inventario_id=i.id WHERE i.sede=? AND (l.origen_drive=? OR o.archivo=?) AND n.borrador=0 AND i.estado IN ('EN_PROCESO','EN_VALIDACION','ENTREGADO')`,[f.sede,f.archivo,f.archivo]);
   // Un archivo nuevo debe iniciar su incorporación, no esperar al barrido completo.
   if(!invs.length){const [[conservado]]=await c.execute('SELECT i.id FROM ims_op_inventario i LEFT JOIN ims_op_linea l ON l.inventario_id=i.id LEFT JOIN ims_cm_origen_google o ON o.inventario_id=i.id WHERE i.sede=? AND (l.origen_drive=? OR o.archivo=?) LIMIT 1',[f.sede,f.archivo,f.archivo]);if(!conservado){out.requiereInventarios=true;out.archivosPrioritarios.push(f.archivo);}}
   if(invs.some(i=>normal(f.estadoOrigen)==='ENTREGADO'&&(i.estado!=='ENTREGADO'||(i.fecha_fin||null)!==(f.fechaFin||null)||(i.asunto||'')!==(f.ordenAsunto||'')))){out.requiereInventarios=true;out.archivosPrioritarios.push(f.archivo);}
   if(invs.length===1&&['EN PROCESO','EN_PROCESO'].includes(normal(f.estadoOrigen))&&invs[0].estado==='EN_PROCESO'&&f.fechaInicio>=sumarDias(hoy,-29)&&f.fechaInicio<=hoy)activosRecientes.push(f.archivo);
   if(invs.length>1){out.incidencias.push({archivo:f.archivo,codigo:'ORIGEN_CON_VARIOS_DESTINOS'});continue;}
   if(invs.length===1){
    const i=invs[0],[[actual]]=await c.execute('SELECT estado FROM ims_op_inventario WHERE id=? FOR UPDATE',[i.id]);
    const grupo={...f,fechaInicio:i.fecha_inicio instanceof Date?i.fecha_inicio.toISOString().slice(0,10):i.fecha_inicio};
    // Conserva el número de diferencias; el panel no verifica cantidades.
    const op=uuidEstable('google-estado-panel',[jobId,i.id]),r=await guardarEstadoGoogle(c,p,grupo,{estadoActual:actual.estado,conflictos:{length:Number(i.conflictos||0)}},i.id,op,{panelProduccion:true});
    if(r.cambioEstado){out.estadosActualizados++;await c.execute("INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,'google-estado-panel',?,?,?,?)",[p.actorId,op,hash(grupo),JSON.stringify(r),JSON.stringify({estado:actual.estado}),JSON.stringify({estado:r.estadoDestino,archivo:f.archivo,fuente:'PANEL_DE_CONTROL'})]);}
    if(r.entregaPendiente)out.incidencias.push({archivo:f.archivo,codigo:r.entregaPendiente});
   }
  }
  out.archivosPrioritarios=[...new Set([...out.archivosPrioritarios,...activosRecientes])];out.requiereInventarios=out.archivosPrioritarios.length>0;
  return out;
 });
}
