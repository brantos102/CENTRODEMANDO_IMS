import {exigirOperacion as exigir} from '../dominio/operacion.mjs';
/** La visibilidad se resuelve en el servidor. Un rol del inventario no eleva el rol del Centro. */
export async function politicaConteo(c,p,{perfiles=[],mostrar_depot=false,esNativo=true}={}){
 const habilitado=mostrar_depot===true||mostrar_depot===1||mostrar_depot==='1';
 const supervisor=perfiles.length>0&&perfiles.every(r=>r.rol==='SUPERVISOR');let admin=false,lider=false,consulta=false,coordinador=supervisor, puedeAjustar=supervisor, puedeReiniciar=false;
 if(p.centroHabilitado){const [[cm]]=await c.execute('SELECT rol FROM ims_cm_perfil WHERE actor_id=? FOR SHARE',[p.actorId]);exigir(cm,'SIN_PERMISO','Perfil del Centro no autorizado.');admin=cm.rol==='ADMIN';lider=cm.rol==='LIDER';consulta=['ADMIN','LIDER','COORDINADOR'].includes(cm.rol);coordinador=supervisor&&['ADMIN','LIDER'].includes(cm.rol);puedeAjustar=coordinador;puedeReiniciar=supervisor&&['ADMIN','LIDER'].includes(cm.rol);}
 const puedeVerTeorico=esNativo&&(p.centroHabilitado?consulta||habilitado:perfiles.length>0&&!perfiles.some(r=>r.rol==='OPERADOR')||habilitado);
 return {...(admin&&supervisor&&esNativo?{puedeExcluir:true}:{}),...(lider&&supervisor&&esNativo?{puedeAutorizarSeries:true}:{}),conteoCiego:!puedeVerTeorico,puedeVerTeorico:!!puedeVerTeorico,puedeConfigurarCantidades:!!(esNativo&&p.centroHabilitado&&coordinador),puedeAjustar:!!puedeAjustar,puedeReiniciar:!!puedeReiniciar};
}
