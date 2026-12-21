import {completarABC} from '../mysql/abc.mjs';
import {construirPlanilla} from './planilla.mjs';
import {cantidadExportable} from '../../public/cantidades.mjs';
import {politicaConteo} from '../mysql/politica-conteo.mjs';
import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {exigir,uuid,hash,diaEcuador} from './dominio.mjs';
import {acumuladorWms,resultadoWms} from '../dominio/analisis-wms.mjs';
import {xlsxLibro,zip} from './archivos.mjs';
import {INV} from '../migracion/modelo.mjs';
const parse=x=>typeof x==='string'?JSON.parse(x):x;
export function csvCelda(x){const s=String(x??'');return '"'+(/^[\s]*[=+@\-]/.test(s)&&!/^[-+]?\d+(?:\.\d{1,9})?$/.test(s)?"'":'')+s.replaceAll('"','""')+'"';}
export function csv(filas){return '\ufeff'+filas.map(r=>r.map(csvCelda).join(';')).join('\r\n')+'\r\n';}
export function xml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));}
// Excel XML mantiene SKU, series y cantidades como cadenas exactas y no ejecuta fórmulas.
export function excel(filas,nombre='INVENTARIOS'){
 return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="'+xml(nombre)+'"><Table>'+filas.map(r=>'<Row>'+r.map(c=>'<Cell><Data ss:Type="String">'+xml(c)+'</Data></Cell>').join('')+'</Row>').join('')+'</Table></Worksheet></Workbook>';
}
export function ics(eventos){const safe=x=>String(x??'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//ITSANET//Centro de Mando//ES','CALSCALE:GREGORIAN',...eventos.flatMap(e=>['BEGIN:VEVENT','UID:'+e.id+'@centromando.itsanet','DTSTART;VALUE=DATE:'+e.fecha_inicio.replaceAll('-',''),'SUMMARY:'+safe(e.cliente+' · '+e.titulo),'DESCRIPTION:'+safe(e.observacion),'END:VEVENT']),'END:VCALENDAR',''].join('\r\n');}
export async function filasInventario(c,p,id,{administrativo=false,soloAcceso=false}={}){
 uuid(id);
 const [[n]]=await c.execute('SELECT i.*,n.fecha_inicio,n.fecha_entrega,n.borrador,n.mostrar_depot,n.version,n.responsable,n.creador_id FROM ims_op_inventario i LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=?',[id]);exigir(n,'SIN_PERMISO','Inventario no autorizado.');
 const [[faltas]]=await c.execute('SELECT COUNT(*) n FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=? AND NOT EXISTS(SELECT 1 FROM ims_op_permiso p WHERE p.inventario_id=ic.inventario_id AND p.cliente_id=ic.cliente_id AND p.actor_id=?)',[id,p.actorId]);exigir(administrativo||Number(faltas.n)===0,'SIN_PERMISO','El reporte requiere autorización para todos los clientes del inventario.');
 if(soloAcceso)return {inventario:n,filas:[]};
 const rows=[];let desde='';
 for(;;){const [r]=await c.execute(`SELECT l.*,cli.nombre cliente,d.posicion,d.descripcion,d.serie,d.lote,d.unidad,x.numero,x.depot,x.ajuste,x.motivo,x.justificacion,x.abc,x.despacho,x.partida,x.categoria,x.estado_mercancia,h.depot legado_depot,h.ajuste legado_ajuste,h.fecha_inicio legado_inicio,h.fecha_fin legado_fin,h.datos legado_datos FROM ims_op_linea l JOIN ims_op_cliente cli ON cli.id=l.cliente_id LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id LEFT JOIN ims_nat_linea x ON x.linea_id=l.id LEFT JOIN ims_cm_linea_historica h ON h.linea_id=l.id WHERE l.inventario_id=? AND l.id>? ORDER BY l.id LIMIT 500`,[id,desde]);if(!r.length)break;
  for(const f of r){if(f.numero===null){const h=f.legado_datos?parse(f.legado_datos):{};f.depot=f.legado_depot;f.ajuste=f.legado_ajuste;for(const k of ['motivo','justificacion','abc','despacho','partida','categoria','estado_mercancia','resultado_series'])f[k]=h[k]??'';f.numero=h.numero??f.fila_origen;}
   f.resultado=resultadoWms(f);rows.push(f);
  }desde=r.at(-1).id;exigir(rows.length<=200000,'SOLICITUD_INVALIDA','El inventario supera el límite del reporte.');
 }
 await completarABC(c,n.sede,rows);
 return {inventario:n,filas:rows};
}
export function tablaInventario(n,filas){return [INV,...filas.map(f=>[f.legado_inicio||n.fecha_inicio,f.legado_fin||n.fecha_entrega,n.codigo_operativo,f.numero,f.cliente,f.abc,f.sku,f.descripcion,f.serie,f.lote,f.despacho,f.partida,f.categoria,f.estado_mercancia,f.posicion,f.unidad,cantidadExportable(f.depot),cantidadExportable(f.resultado.fisico),cantidadExportable(f.resultado.desfase),f.resultado.resultado,f.resultado_series||'',cantidadExportable(f.conteo_1),cantidadExportable(f.conteo_2),cantidadExportable(f.conteo_final),cantidadExportable(f.ajuste),f.motivo,f.justificacion,f.observacion,f.nueva_posicion,''])];}
export async function hojasInventario(c,p,n,filas,t,{ciego=false}={}){
 const [series]=await c.execute('SELECT s.*,u.nombre FROM ims_nat_serie s JOIN ims_auth_usuario u ON u.actor_id=s.actor_id WHERE s.inventario_id=? ORDER BY s.creado_en,s.id LIMIT 100001',[n.id]);
 const [alterna]=await c.execute('SELECT h.* FROM ims_nat_hallazgo h WHERE h.inventario_id=? ORDER BY h.creado_en,h.id LIMIT 100001',[n.id]);
 exigir(series.length<=100000&&alterna.length<=100000,'SOLICITUD_INVALIDA','La planilla supera el límite de filas.');
 const hojas=construirPlanilla(n,filas,t,series,alterna,{ciego});
 if(!ciego){
  const {archivoLegado}=await import('./legado.mjs');let lista;
  try{lista=await archivoLegado(c,p,n.id);}catch(e){if(!['SIN_PERMISO','SOLICITUD_INVALIDA'].includes(e.codigo))throw e;}
  for(const nombre of lista?.hojas||[]){const index=/SERIE/i.test(nombre)?2:/ALTERNA/i.test(nombre)?3:null;if(index===null)continue;let desde=0,rows=[];do{const pagina=await archivoLegado(c,p,n.id,nombre,desde);rows.push(...pagina.filas.map(r=>r.celdas.reduce((a,c)=>{a[c.columna-1]=['n','number'].includes(c.tipo)?cantidadExportable(c.valor):c.valor??'';return a;},[])));desde=pagina.siguiente;exigir(rows.length<=100000,'SOLICITUD_INVALIDA','El auxiliar original supera el límite de exportación.');}while(desde!==null);
   const cabecera=rows.findIndex(r=>r.some(v=>/SERIE FISICA|CONTEO No|CÓDIGO DEL|CODIGO DEL/i.test(String(v))));if(cabecera>=0){const orig=rows.slice(cabecera+1).filter(r=>r.some(v=>v!==''&&v!=null));const ncols=hojas[index].filas[0].length;if(rows[cabecera].length===ncols){const seen=new Set(orig.map(r=>JSON.stringify(r)));hojas[index].filas=[hojas[index].filas[0],...orig,...hojas[index].filas.slice(1).filter(r=>!seen.has(JSON.stringify(r)))];}}
  }
 }
 return hojas;
}
export function marcarSeries(filas,eventos){
 const porId=new Map(filas.map(f=>[f.id,f]));
 for(const e of eventos){
  const {marca}=JSON.parse(e.resultado);
  for(const a of JSON.parse(e.despues).asignaciones){
   const f=porId.get(a.lineaId);
   if(!f)continue;
   f.resultado_series='SERIES NO VALIDADAS';
   if(!f.observacion?.includes(marca))f.observacion=[f.observacion,'Histórico · '+marca].filter(Boolean).join(' | ');
  }
 }
}
export async function datosReporteAutorizado(c,p,id,{soloAcceso=false}={}){
 const pf=await perfilCentro(c,p);exigir(pf.modulos.reportes!==false,'SIN_PERMISO','Reportes deshabilitados para tu cuenta.');const {inventario:n,filas}=await filasInventario(c,p,id,{soloAcceso});exigir(pf.sedes.includes(n.sede),'SIN_PERMISO','Sede no autorizada.');let ciego=false;
 if(n.version!==null&&n.version!==undefined){const [perfiles]=await c.execute('SELECT rol FROM ims_nat_perfil WHERE inventario_id=? AND actor_id=?',[id,p.actorId]);ciego=(await politicaConteo(c,{...p,centroHabilitado:true},{perfiles,mostrar_depot:n.mostrar_depot,esNativo:true})).conteoCiego;}
 else ciego=!pf.permisos.exportar;
 if(soloAcceso)return {inventario:n,ciego};
 if(ciego)for(const f of filas){f.depot=null;f.ajuste=null;f.motivo='';f.justificacion='';f.resultado={fisico:null,desfase:null,resultado:'CONTEO CIEGO'};}
 if(n.version!=null){
  const [eventos]=await c.execute("SELECT resultado,despues FROM ims_nat_evento WHERE inventario_id=? AND tipo='conteo_grupo' AND JSON_EXTRACT(resultado,'$.sinSeries')=true ORDER BY creado_en",[id]);
  marcarSeries(filas,eventos);
 }
 return {inventario:n,filas,tabla:tablaInventario(n,filas),ciego};
}
export async function reporteInventario(pool,p,id,formato='csv'){
 return transaccionOperativa(pool,p,async c=>{const {inventario:n,filas,tabla:t,ciego}=await datosReporteAutorizado(c,p,id);return {nombre:(n.codigo_operativo.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9_.-]/g,'_').slice(0,120)||'inventario')+'_'+id+(formato==='excel'?'.xlsx':'.csv'),tipo:formato==='excel'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv; charset=utf-8',contenido:formato==='excel'?await xlsxLibro(await hojasInventario(c,p,n,filas,t,{ciego})):csv(t)};});
}
export async function consolidarCentro(pool,p,s){
 uuid(s.operacionId);return transaccionOperativa(pool,p,async c=>{
 // La consolidación conserva la autorización con bloqueo compartido: las
 // consultas del administrador deben seguir disponibles durante el cálculo.
 const pf=await perfilCentro(c,p);exigir(pf.permisos.consolidar&&(!s.publicar||pf.rol==='ADMIN'),'SIN_PERMISO','Los líderes pueden consolidar. Solo administración publica los KPI.');const d=hash({tipo:'consolidar',publicar:s.publicar===true});
 const [[prev]]=await c.execute('SELECT hash,resultado FROM ims_cm_auditoria WHERE actor_id=? AND operacion_id=? FOR SHARE',[p.actorId,s.operacionId]);if(prev){exigir(prev.hash===d,'OPERACION_REUTILIZADA','La operación corresponde a otra solicitud.');return {...parse(prev.resultado),repetida:true};}
 const [invs]=pf.sedes.length?await c.execute('SELECT id,estado FROM ims_op_inventario WHERE sede IN ('+pf.sedes.map(()=>'?').join(',')+') ORDER BY id',pf.sedes):[[]],incidencias=[],resultados=[];
 for(const i of invs){if(i.estado!=='ENTREGADO')continue;
  // Bloquea la cabecera durante el cálculo para que una entrega revertida no se publique.
  const [[estado]]=await c.execute('SELECT estado FROM ims_op_inventario WHERE id=? FOR SHARE',[i.id]);if(estado.estado!=='ENTREGADO')continue;
  const [[origen]]=await c.execute('SELECT conflictos FROM ims_cm_origen_google WHERE inventario_id=?',[i.id]);
  if(origen?.conflictos)incidencias.push({inventarioId:i.id,motivo:'CONFLICTOS_GOOGLE_PENDIENTES',consolidado:true});
  const {inventario,filas}=await filasInventario(c,p,i.id,{administrativo:true}),a=acumuladorWms();let listo=true;
  for(const r of filas){if(r.depot===null)listo=false;a.agregar(r);}const out=a.terminar();
  if(!listo){delete out.detalleEfectividad;incidencias.push({inventarioId:i.id,motivo:'STOCK_HISTORICO_SIN_PROYECCION_EXACTA',consolidado:true});for(const k of ['efectividadUnidades','efectividadRef','efectividadPos','uniTotal','uniValidadas'])out.kpis[k]=null;out.stockPendiente=true;}
  out.auditoria={conflictosGoogle:Number(origen?.conflictos||0),lineasPendientes:filas.filter(f=>f.conteo_1===null).length};
  const firma=hash(filas.map(r=>[r.id,r.version,r.depot,r.ajuste,r.conteo_1,r.conteo_2,r.conteo_final,r.posicion,r.categoria]));resultados.push({inventarioId:i.id,codigo:inventario.codigo_operativo,resultado:out});
  if(s.publicar===true)await c.execute(`INSERT INTO ims_cm_publicacion(inventario_id,firma,resultado,publicado_por) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE firma=VALUES(firma),resultado=VALUES(resultado),publicado_por=VALUES(publicado_por),publicado_en=CURRENT_TIMESTAMP(6)`,[i.id,firma,JSON.stringify(out),p.actorId]);
 }
 const resultado={revisados:invs.length,entregadosVerificados:resultados.length,incidencias,publicados:s.publicar===true?resultados.length:0,referencia:'ITSANET_IMS_WMS_V124'};
 await c.execute('INSERT INTO ims_cm_auditoria(actor_id,operacion_id,tipo,hash,resultado,antes,despues) VALUES (?,?,?,?,?,\'null\',?)',[p.actorId,s.operacionId,'consolidar',d,JSON.stringify(resultado),JSON.stringify({inventarios:resultados.map(r=>r.inventarioId)})]);return resultado;
 });
}
