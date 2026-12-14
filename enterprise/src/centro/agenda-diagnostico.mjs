import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {equipoRecordatorio} from './recordatorios.mjs';
import {obtenerConector,verificarEventoGoogle} from './conectores.mjs';
import {cuentaCorreo} from './google-oauth.mjs';
import {exigir,uuid} from './dominio.mjs';
const parse=x=>typeof x==='string'?JSON.parse(x):x;
export async function diagnosticarAgenda(pool,p,id,clave,{fetchImpl=fetch}={}){
 uuid(id);
 const cfgAgenda=await obtenerConector(pool,'GOOGLE_CALENDAR',clave).catch(()=>null);
 const local=await transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p),[[e]]=await c.execute('SELECT sede,titulo FROM ims_cm_evento WHERE id=? AND eliminado=0',[id]);
  exigir(pf.permisos.recordatorios&&e&&pf.sedes.includes(e.sede),'SIN_PERMISO','Evento no autorizado.');
  const equipo=await equipoRecordatorio(c,id,{invitarMandos:cfgAgenda?.invitarMandos===true});
  const [jobs]=await c.execute("SELECT id,tipo,estado,actualizado_en,resultado FROM ims_cm_trabajo WHERE tipo IN ('RECORDATORIO','CALENDARIO','CALENDARIO_CAMBIO') AND JSON_UNQUOTE(JSON_EXTRACT(parametros,'$.eventoId'))=? ORDER BY creado_en DESC LIMIT 20",[id]);
  return {equipo,trabajos:jobs.map(j=>{const r=parse(j.resultado)||{};return {id:j.id,tipo:j.tipo,estado:j.estado,fecha:j.actualizado_en,enviado:r.enviado===true,sincronizado:r.sincronizado===true,omitido:r.omitido===true,destinatarios:Array.isArray(r.destinatariosConfirmados)?r.destinatariosConfirmados.filter(x=>typeof x==='string'):null};})};
 });
 let calendar,correo;
 try{const cfg=cfgAgenda;calendar={invitarMandos:cfg.invitarMandos===true,automatico:cfg.sincronizarAgenda===true,notificarEquipo:cfg.notificarEquipo===true,...await verificarEventoGoogle(cfg,id,local.equipo.map(x=>x.correo),fetchImpl)};}catch{calendar={error:'No se pudo verificar Calendar. Revisa la autorización en Conexiones.'};}
 try{const cfg=await cuentaCorreo(pool,clave);correo={configurado:true,canal:cfg.tipo,automaticos:cfg.config.automaticos===true};}catch{correo={configurado:false,automaticos:false};}
 return {...local,calendar,correo,consultadoEn:new Date().toISOString(),nota:'La consulta no envía avisos. Invitación no equivale a aceptación. Un envío confirmado por el proveedor no demuestra recepción en bandeja. Recordatorios automáticos: 08:00–17:30 Ecuador.'};
}
