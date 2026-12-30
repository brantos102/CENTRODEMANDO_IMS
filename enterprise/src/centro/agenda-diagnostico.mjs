import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {requiereInicio,equipoRecordatorio} from './recordatorios.mjs';
import {obtenerConector,calendarioEvento,verificarEventoGoogle} from './conectores.mjs';
import {cuentaCorreo} from './google-oauth.mjs';
import {leerPoliticaUI} from './politica-ui.mjs';
import {exigir,uuid,diaEcuador,sumarDias} from './dominio.mjs';
const parse=x=>typeof x==='string'?JSON.parse(x):x;
export async function diagnosticarAgenda(pool,p,id,clave,{fetchImpl=fetch}={}){
 uuid(id);
 const cfgAgenda=await obtenerConector(pool,'GOOGLE_CALENDAR',clave).catch(()=>null);
 const local=await transaccionOperativa(pool,p,async c=>{
  const pf=await perfilCentro(c,p),[[e]]=await c.execute('SELECT sede,titulo,estado,fecha_inicio FROM ims_cm_evento WHERE id=? AND eliminado=0',[id]);
  exigir(pf.permisos.recordatorios&&e&&pf.sedes.includes(e.sede),'SIN_PERMISO','Evento no autorizado.');
  const equipo=await equipoRecordatorio(c,id,{invitarMandos:cfgAgenda?.invitarMandos===true});
  const [jobs]=await c.execute("SELECT id,tipo,estado,actualizado_en,resultado FROM ims_cm_trabajo WHERE tipo IN ('RECORDATORIO','PLAZO','CALENDARIO','CALENDARIO_CAMBIO') AND JSON_UNQUOTE(JSON_EXTRACT(parametros,'$.eventoId'))=? ORDER BY creado_en DESC LIMIT 20",[id]);
  return {sede:e.sede,equipo,requiereInicio:await requiereInicio(c,id),estado:e.estado,inicio:String(e.fecha_inicio instanceof Date?e.fecha_inicio.toISOString():e.fecha_inicio).slice(0,10),
   asignados:(await equipoRecordatorio(c,id)).map(x=>x.correo),trabajos:jobs.map(j=>{const r=parse(j.resultado)||{};return {id:j.id,tipo:j.tipo,estado:j.estado,fecha:j.actualizado_en,enviado:r.enviado===true,sincronizado:r.sincronizado===true,omitido:r.omitido===true,destinatarios:Array.isArray(r.destinatariosConfirmados)?r.destinatariosConfirmados.filter(x=>typeof x==='string'):null};})};
 });
 let calendar,correo;
 try{const cfg=await calendarioEvento(cfgAgenda,{id,sede:local.sede},fetchImpl);calendar={invitarMandos:cfg.invitarMandos===true,automatico:cfg.sincronizarAgenda===true,notificarEquipo:cfg.notificarEquipo===true,...await verificarEventoGoogle(cfg,id,local.equipo.map(x=>x.correo),fetchImpl)};}catch{calendar={error:'No se pudo verificar Calendar. Revisa la autorización en Conexiones.'};}
 try{const cfg=await cuentaCorreo(pool,clave);correo={configurado:true,canal:cfg.tipo,automaticos:cfg.config.automaticos===true};}catch{correo={configurado:false,automaticos:false};}
 const hoy=diaEcuador(),dias=(await leerPoliticaUI(pool)).politica.correo.dias;
 correo.desde=sumarDias(local.inicio,-Number(dias));
 correo.hasta=sumarDias(local.inicio,30);
 correo.enPeriodo=hoy>=correo.desde&&hoy<=correo.hasta;
 return {...local,calendar,correo,consultadoEn:new Date().toISOString(),nota:'La consulta no envía avisos. Invitación no equivale a aceptación. Un envío confirmado por el proveedor no demuestra recepción en bandeja. Inicio sin asignar de 08:00 a 17:30 Ecuador. Vencimientos durante todo el día con correo automático activo.'};
}
