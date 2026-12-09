import {leerPoliticaUI,modulosEfectivos} from './politica-ui.mjs';
import {exigir} from './dominio.mjs';
// Solo cuentas activas con permiso operativo para TODOS los clientes de esta planilla.
// Un permiso parcial nunca habilita la lectura del resto del documento en Drive.
export async function editoresInventario(pool,id){
 const [rs]=await pool.execute(`SELECT DISTINCT u.actor_id,u.correo,cp.rol FROM ims_auth_usuario u JOIN ims_op_actor a ON a.id=u.actor_id AND a.activo=1
 JOIN ims_cm_perfil cp ON cp.actor_id=u.actor_id AND cp.rol IN ('ADMIN','COORDINADOR','LIDER','OPERARIO')
 JOIN ims_nat_inventario n ON n.inventario_id=? JOIN ims_op_inventario i ON i.id=n.inventario_id
 WHERE EXISTS(SELECT 1 FROM ims_cm_acceso ac WHERE ac.actor_id=u.actor_id AND ac.sede=i.sede)
 AND (n.creador_id=u.actor_id OR EXISTS(SELECT 1 FROM ims_cm_equipo eq JOIN ims_cm_vinculo v ON v.evento_id=eq.evento_id WHERE v.inventario_id=i.id AND eq.actor_id=u.actor_id AND eq.estado='ACTIVO'))
 AND EXISTS(SELECT 1 FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=i.id)
 AND NOT EXISTS(SELECT 1 FROM ims_op_inventario_cliente ic WHERE ic.inventario_id=i.id AND NOT EXISTS(SELECT 1 FROM ims_nat_perfil p JOIN ims_op_permiso pe ON pe.actor_id=p.actor_id AND pe.inventario_id=p.inventario_id AND pe.cliente_id=p.cliente_id WHERE p.inventario_id=i.id AND p.actor_id=u.actor_id AND p.cliente_id=ic.cliente_id AND p.rol IN ('SUPERVISOR','OPERADOR') AND pe.puede_contar=1))`,[id]);
 const {politica}=await leerPoliticaUI(pool);return rs.filter(u=>modulosEfectivos(politica,u.rol,u.actor_id).conteo!==false);
}
export async function compartirEquipoInventario(pool,id,archivo,json,headers){
 return compartirEditoresGoogle(archivo,await editoresInventario(pool,id),json,headers);
}
export async function compartirEditoresGoogle(archivo,usuarios,json,headers){
 exigir(/^[A-Za-z0-9_-]{20,120}$/.test(archivo),'SOLICITUD_INVALIDA','Archivo Google inválido.');
 const base='https://www.googleapis.com/drive/v3/files/'+archivo+'/permissions',existentes=[];let pagina;
 do{const r=await json(base+'?'+new URLSearchParams({fields:'permissions(id,type,role,emailAddress,deleted),nextPageToken',supportsAllDrives:'true',pageSize:'100',...(pagina?{pageToken:pagina}:{})}),{method:'GET',headers});existentes.push(...(r.permissions||[]));pagina=r.nextPageToken;exigir(existentes.length<=10000,'GOOGLE_PERMISOS_LIMITE','Revisa los permisos de esta planilla.');}while(pagina);
 let concedidos=0,conservados=0;
 for(const u of usuarios){const email=u.correo.trim().toLowerCase(),prev=existentes.find(p=>!p.deleted&&p.type==='user'&&p.emailAddress?.toLowerCase()===email);if(prev&&['writer','owner','organizer','fileOrganizer'].includes(prev.role)){conservados++;continue;}
  await json(base+(prev?'/'+encodeURIComponent(prev.id):'')+'?supportsAllDrives=true&sendNotificationEmail=false',{method:prev?'PATCH':'POST',headers,body:JSON.stringify(prev?{role:'writer'}:{type:'user',role:'writer',emailAddress:email})});concedidos++;
 }
 return {editoresConcedidos:concedidos,editoresConservados:conservados,proteccionesConservadas:true,notificacionesEnviadas:false};
}
