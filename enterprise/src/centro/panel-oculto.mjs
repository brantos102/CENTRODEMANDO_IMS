import {exigir,texto} from './dominio.mjs';

/* Retiro reversible de filas del panel de control.
   Nada se borra: la fila sigue en ims_cm_panel (o en el panel vivo de Google) y
   reaparece idéntica al quitar su marca. El filtro se aplica despues de unir las
   dos fuentes, porque las filas del panel vivo se agregan en memoria con el id de
   Drive y nunca llegan a tener fila propia en ims_cm_panel. */

export async function filasOcultasPanel(c,sedes){
 if(!sedes?.length)return new Map();
 try{
  const [rs]=await c.execute('SELECT panel_id,cliente,sede,motivo,ocultado_en,actor_id FROM ims_cm_panel_oculto');
  return new Map(rs.map(r=>[String(r.panel_id),r]));
 }catch(e){
  /* Si la tabla aun no existe (1146) o le falta el permiso concedido (1142), el
     panel sigue mostrando todas las filas en lugar de quedarse sin cargar. */
  if(e?.errno===1146||e?.errno===1142)return new Map();
  throw e;
 }
}

export function panelVisible(panel,ocultos){
 return ocultos.size?panel.filter(r=>!ocultos.has(String(r.id))):panel;
}

/* Inventarios vinculados a la fila por el archivo de Drive. Se consultan sin
   excluir los nativos, al contrario que la vista, para no retirar una fila que
   sí respalda trabajo real. */
async function vinculados(c,archivoDrive){
 if(!archivoDrive)return [];
 const [rs]=await c.execute(
  `SELECT DISTINCT i.id,i.codigo_operativo,i.estado,n.inventario_id IS NOT NULL AS nativo
     FROM ims_op_inventario i
     JOIN ims_op_linea l ON l.inventario_id=i.id
     LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id
    WHERE l.origen_drive=?`,[archivoDrive]);
 return rs;
}

export async function ocultarFilaPanel(c,pf,actorId,s){
 exigir(['ADMIN','COORDINADOR'].includes(pf.rol)&&pf.permisos.crear,
  'SIN_PERMISO','Solo la coordinación retira filas del panel.');
 const panelId=texto(s.panelId,120,true);
 const [[fila]]=await c.execute('SELECT id,cliente,sede,estado,archivo_drive FROM ims_cm_panel WHERE id=?',[panelId]);
 const [[vivo]]=await c.execute('SELECT archivo,sede FROM ims_cm_panel_google WHERE archivo=? AND vigente=1',[panelId]);
 exigir(fila||vivo,'SOLICITUD_INVALIDA','Esa fila del panel no existe. Actualiza la vista antes de retirarla.');
 const sede=fila?.sede||vivo?.sede||'';
 exigir(pf.sedes.includes(sede),'SIN_PERMISO','Fila fuera de tu sede.');

 if(s.restaurar){
  const [[marca]]=await c.execute('SELECT panel_id,motivo FROM ims_cm_panel_oculto WHERE panel_id=? FOR UPDATE',[panelId]);
  exigir(marca,'SOLICITUD_INVALIDA','Esa fila no está retirada.');
  await c.execute('DELETE FROM ims_cm_panel_oculto WHERE panel_id=?',[panelId]);
  return {antes:{panelId,oculto:true,motivo:marca.motivo},despues:{panelId,oculto:false},
          resultado:{panelId,oculto:false,restaurada:true}};
 }

 const motivo=texto(s.motivo,500,true);
 exigir(motivo.length>=10,'SOLICITUD_INVALIDA','Explica por qué se retira la fila del panel.');
 const [[ya]]=await c.execute('SELECT panel_id FROM ims_cm_panel_oculto WHERE panel_id=? FOR UPDATE',[panelId]);
 exigir(!ya,'SOLICITUD_INVALIDA','Esa fila ya está retirada del panel.');

 const invs=await vinculados(c,fila?.archivo_drive||vivo?.archivo||'');
 const activos=invs.filter(i=>i.estado!=='CANCELADO');
 exigir(!activos.length,'INVENTARIO_NO_EDITABLE',
  'La fila respalda '+activos.length+' inventario(s): '+
  activos.map(i=>i.codigo_operativo+' ('+i.estado+')').join(', ')+
  '. Cancela o entrega el inventario desde Estado antes de retirar la fila.');

 const cliente=String(fila?.cliente||'');
 await c.execute('INSERT INTO ims_cm_panel_oculto(panel_id,actor_id,cliente,sede,motivo) VALUES (?,?,?,?,?)',
  [panelId,actorId,cliente,sede,motivo]);
 return {antes:{panelId,oculto:false},
         despues:{panelId,oculto:true,motivo,cliente,sede,inventariosCancelados:invs.length},
         resultado:{panelId,oculto:true,motivo,cliente,sede}};
}
