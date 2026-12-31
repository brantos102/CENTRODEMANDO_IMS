import {exigirOperacion as exigir,texto,uuid} from '../dominio/operacion.mjs';
import {decimal,textoDecimal} from '../dominio/analisis-wms.mjs';

export async function autorizarAlcance(c,p,n){
 exigir(p.centroHabilitado && n.perfiles.length && n.perfiles.every(r=>r.rol==='SUPERVISOR'),'SIN_PERMISO','Se requiere supervisión de todos los clientes.');
 const [[admin]]=await c.execute("SELECT 1 ok FROM ims_cm_perfil p JOIN ims_cm_acceso a ON a.actor_id=p.actor_id WHERE p.actor_id=? AND a.sede=? AND p.rol='ADMIN' FOR SHARE",[p.actorId,n.sede]);
 exigir(admin?.ok,'SIN_PERMISO','Solo administración de esta sede puede cambiar el alcance.');
}

export async function leerAlcance(c,id,bloquear=false){
 const [filas]=await c.execute(`SELECT l.id,x.numero,l.sku,d.posicion,cl.nombre cliente,x.depot,l.conteo_1,l.conteo_2,l.conteo_final,x.ajuste,CAST(l.version AS CHAR) version
 FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id
 JOIN ims_op_cliente cl ON cl.id=l.cliente_id LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id
 WHERE l.inventario_id=? AND TRIM(l.sku)<>'' AND TRIM(UPPER(COALESCE(x.categoria,'')))<>'DIF_INV'
 ORDER BY x.numero,l.id`+(bloquear?' FOR UPDATE OF l,x FOR SHARE OF cl,d':''),[id]);
 return calcularAlcance(filas,await exclusionesVigentes(c,id,bloquear));
}
async function exclusionesVigentes(c,id,bloquear){
 const [[evento]]=await c.execute(`SELECT resultado FROM ims_nat_evento WHERE inventario_id=? AND tipo='alcance'
 ORDER BY CAST(JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.version')) AS UNSIGNED) DESC LIMIT 1`+(bloquear?' FOR SHARE':''),[id]);
 const datos=evento?JSON.parse(evento.resultado):{};
 return datos.excluidas||[];
}

// El llamador aporta solo las líneas visibles para la sede y el cliente autorizados.
export async function resumenVisible(c,id,filas,ciego){
 if(ciego)return {};
 const previas=await exclusionesVigentes(c,id,false);
 if(!previas.length)return {};
 const visibles=filas.filter(f=>f.sku?.trim()&&String(f.categoria??'').trim().toUpperCase()!=='DIF_INV');
 const {resumen}=calcularAlcance(visibles,previas);
 return resumen.excluidas?{alcance:resumen}:{};
}

export function calcularAlcance(filas,previas){
 const anterior=new Map(previas.map(e=>[e.id,e]));
 const pendientes=[],excluidas=[];
 let stock=0n,fuera=0n,contadas=0;
 for(const f of filas){
  const cantidad=decimal(f.depot);
  exigir(cantidad!==null&&cantidad>=0n,'SOLICITUD_INVALIDA','Stock sin validar. Revisa las líneas de Depot.');
  stock+=cantidad;
  if(f.conteo_1!=null){contadas++;continue;}
  const e=anterior.get(f.id);
  const elegible=f.conteo_2==null&&f.conteo_final==null&&(decimal(f.ajuste??'0')===0n);
  const activa=elegible&&e?.version===f.version&&e.depot===f.depot;
  if(activa){excluidas.push(e);fuera+=cantidad;}
  pendientes.push({id:f.id,numero:f.numero,sku:f.sku,cliente:f.cliente,posicion:f.posicion,depot:f.depot,version:f.version,elegible,excluida:!!activa,motivo:activa?e.motivo:''});
 }
 return {pendientes,excluidas,resumen:{original:filas.length,contadas,excluidas:excluidas.length,pendientes:pendientes.length-excluidas.length,stock:textoDecimal(stock),fuera:textoDecimal(fuera),vigente:textoDecimal(stock-fuera)}};
}

export function cambiarAlcance(a,s,p){
 const motivo=texto(s.motivo,500,false);
 exigir(motivo.length>=10&&['excluir','reintegrar'].includes(s.accion)&&Array.isArray(s.lineas)&&s.lineas.length>0&&s.lineas.length<=1000,'SOLICITUD_INVALIDA','Selecciona de 1 a 1000 líneas e indica el motivo en al menos 10 caracteres.');
 const mapa=new Map(a.pendientes.map(f=>[f.id,f])),vistas=new Set(),activas=new Map(a.excluidas.map(e=>[e.id,e]));
 for(const item of s.lineas){
  const id=uuid(item?.id),f=mapa.get(id);
  exigir(!vistas.has(id)&&f?.elegible&&item.version===f.version&&f.excluida===(s.accion==='reintegrar'),'VERSION_DESACTUALIZADA','La selección cambió o tiene capturas. Vuelve a revisar el alcance.');
  vistas.add(id);
  if(s.accion==='excluir')activas.set(id,{id,numero:f.numero,version:f.version,depot:f.depot,motivo,actor:p.actorId,operacion:s.operacionId});
  else activas.delete(id);
 }
 exigir(activas.size<a.resumen.original,'SOLICITUD_INVALIDA','No se puede excluir todo el inventario.');
 return {accion:s.accion,motivo,seleccion:[...vistas],excluidas:[...activas.values()]};
}
