import {permisoSeries,loteSeries,totalAutorizado} from './series-acumuladas.mjs';
import {pareceCodigoEnCantidad,avisoCodigoCantidad} from '../../public/modelo.mjs';
import {normalizarSolicitud,ErrorConteo} from '../dominio/conteo.mjs';
import {distribuirConteo} from '../dominio/grupos-conteo.mjs';
import {gruposAutorizados} from './consultas.mjs';
import {guardarConteo} from './conteos.mjs';
import {transaccionOperativa} from './operacion-nativa.mjs';
import {uuidEstable} from '../migracion/modelo.mjs';
import {createHash} from 'node:crypto';
const exigir=(v,c,m)=>{if(!v)throw new ErrorConteo(c,m);};
export async function guardarConteoGrupo({pool,principal:p,solicitud:s}){
 exigir(typeof s?.firmaGrupo==='string'&&/^[a-f0-9]{64}$/.test(s.firmaGrupo),'SOLICITUD_INVALIDA','Actualiza el grupo antes de contar.');
 const {firmaGrupo,sinSeries=false,entradaParcial,...simple}=s,{payload:n,hash}=normalizarSolicitud(p?.actorId,simple),digest=createHash('sha256').update(hash+firmaGrupo+(sinSeries?'|sinSeries':'')+(entradaParcial===undefined?'':'|'+JSON.stringify(entradaParcial))).digest('hex');
 return transaccionOperativa(pool,p,async c=>{
  const [[i]]=await c.execute('SELECT sede,estado FROM ims_op_inventario WHERE id=? FOR UPDATE',[n.inventarioId]);
  exigir(i&&(!p.sedes||p.sedes.includes(i.sede)),'SIN_PERMISO','Inventario no autorizado.');
  const grupos=await gruposAutorizados(c,p,n.inventarioId);let g=grupos.find(g=>g.vista.id===n.lineaId);
  exigir(g&&g.vista.puede_contar,'SIN_PERMISO','Grupo no autorizado para captura.');
  const [[prev]]=await c.execute('SELECT payload_sha256,resultado,tipo FROM ims_nat_evento WHERE actor_id=? AND operacion_id=?',[p.actorId,n.operacionId]);
  if(prev){exigir(prev.tipo==='conteo_grupo'&&prev.payload_sha256===digest,'OPERACION_REUTILIZADA','La operación pertenece a otra captura.');return {...JSON.parse(prev.resultado),repetida:true};}
  const [[otra]]=await c.execute('SELECT 1 n FROM ims_op_operacion WHERE actor_id=? AND operacion_id=?',[p.actorId,n.operacionId]);exigir(!otra,'OPERACION_REUTILIZADA','La operación pertenece a otra captura.');
  exigir(i.estado==='EN_PROCESO','INVENTARIO_NO_EDITABLE','El inventario no está abierto para conteo.');
  let permiso,marca;
  if(sinSeries){
   exigir(p.centroHabilitado&&sinSeries===true&&!n.serieEscaneada&&!n.observacion.cambiar&&!n.nuevaPosicion.cambiar&&/^\d+(?:\.0+)?$/.test(n.cantidad),'SOLICITUD_INVALIDA','Indica unidades enteras sin serie individual.');
   permiso=await permisoSeries(c,n.inventarioId);
   const base=g.vista;
   g=loteSeries(grupos,base,permiso);
   if(g?.vista.firmaGrupo!==firmaGrupo)g=totalAutorizado(grupos,base,permiso);
   exigir(g&&g.vista.etapa===n.etapa&&g.vista.id===n.lineaId,'VERSION_DESACTUALIZADA','El permiso o las series cambiaron. Repite la lectura.');
   marca='SERIES NO VALIDADAS · C'+n.etapa+' · total del grupo '+Number(n.cantidad)+' unidades · distribución administrativa, identidad física sin verificar';
   if(g.vista.previas!=null){
    exigir(typeof entradaParcial==='string'&&/^[+=]\d{1,30}$/.test(entradaParcial)&&!pareceCodigoEnCantidad(entradaParcial.slice(1)),'SOLICITUD_INVALIDA','Actualiza IMS y elige adicionales o total.');
    const previas=BigInt(g.vista.previas),total=BigInt(n.cantidad.split('.')[0]);
    exigir(total>=previas&&total===BigInt(entradaParcial.slice(1))+(entradaParcial[0]==='+'?previas:0n),'CANTIDAD_INVALIDA','Revisa las unidades anteriores y adicionales.');
    marca+=' · '+previas+' previas + '+(total-previas)+' adicionales';
   }
   if(g.vista.aviso)marca+=' · '+g.vista.aviso+' · autorización '+permiso.operacion_id;
  }
  exigir(entradaParcial===undefined||(sinSeries&&g.vista.previas!=null),'SOLICITUD_INVALIDA','No corresponde una captura parcial.');
  exigir(g.vista.version===n.versionEsperada&&g.vista.firmaGrupo===firmaGrupo,'VERSION_DESACTUALIZADA','El grupo cambió. Conserva el borrador y revisa sus capturas.');
  exigir(g.miembros.length<=1000,'SOLICITUD_INVALIDA','El grupo excede mil filas de origen; solicita revisión al administrador.');
  exigir(!n.serieEscaneada||g.miembros.length===1,'SERIE_AMBIGUA','La serie aparece en varias filas de origen. Revisa la existencia antes de registrarla.');
  exigir(!pareceCodigoEnCantidad(n.cantidad),'SOLICITUD_INVALIDA',avisoCodigoCantidad);
  const asignaciones=distribuirConteo(g.miembros,n.etapa,n.cantidad),guardadas=[];
  for(const {linea,cantidad} of asignaciones){
   const r=await guardarConteo({pool,conexion:c,principal:p,soloNativos:true,solicitud:{...simple,...(sinSeries?{observacion:[linea.observacion,marca].filter(Boolean).join(' | ')}:{}),operacionId:uuidEstable('captura-grupo',[n.operacionId,linea.id]),lineaId:linea.id,versionEsperada:String(linea.version),cantidad}});guardadas.push({lineaId:linea.id,cantidad,version:r.version});
  }
  const resultado={ok:true,...(sinSeries?{sinSeries:true,entradaParcial,autorizadoPor:permiso.actor_id,autorizacion:permiso.operacion_id,posicion:g.vista.posicion,marca}:{}),operacionId:n.operacionId,inventarioId:n.inventarioId,lineaId:n.lineaId,clienteId:g.vista.cliente_id,sku:g.vista.sku,etapa:n.etapa,cantidad:n.cantidad,version:(BigInt(n.versionEsperada)+BigInt(guardadas.length)).toString(),filasOrigen:g.miembros.length,filasRegistradas:guardadas.length};
  await c.execute('INSERT INTO ims_nat_evento(actor_id,operacion_id,tipo,inventario_id,payload_sha256,resultado,antes,despues) VALUES (?,?,?,?,?,?,?,?)',[p.actorId,n.operacionId,'conteo_grupo',n.inventarioId,digest,JSON.stringify(resultado),JSON.stringify({firmaGrupo,version:n.versionEsperada}),JSON.stringify({etapa:n.etapa,total:n.cantidad,asignaciones:guardadas})]);
  return {...resultado,repetida:false};
 });
}
