import {transaccionOperativa} from '../mysql/operacion-nativa.mjs';
import {perfilCentro} from './servicio.mjs';
import {filasInventario,tablaInventario,csv} from './reportes.mjs';
import {exigir,uuid} from './dominio.mjs';
import {mismosClientes} from './clientes-identidad.mjs';
import {INV} from '../migracion/modelo.mjs';
import {diaOperativo} from '../dominio/zona.mjs';
export async function datosReporteCliente(pool,p,clienteId,{anio=diaOperativo().slice(0,4),sede='',estado='ENTREGADO'}={}){uuid(clienteId);exigir(anio==='TODOS'||/^20\d\d$/.test(String(anio)),'SOLICITUD_INVALIDA','Revisa el año del reporte.');exigir(['ENTREGADO','EN_CURSO'].includes(estado),'SOLICITUD_INVALIDA','Revisa el estado del reporte.');return transaccionOperativa(pool,p,async c=>{
 const pf=await perfilCentro(c,p);exigir(pf.permisos.exportar&&(!sede||pf.sedes.includes(sede)),'SIN_PERMISO','El reporte requiere coordinación de la sede.');const [[cli]]=await c.execute('SELECT id,nombre FROM ims_op_cliente WHERE id=?',[clienteId]);exigir(cli,'SIN_PERMISO','Cliente no disponible.');const sedes=sede?[sede]:pf.sedes;if(!sedes.length)return {cliente:cli,anio:String(anio),cabecera:INV,filas:[],inventarios:[]};
 const [catalogo]=await c.execute('SELECT id,nombre FROM ims_op_cliente');const ids=catalogo.filter(x=>mismosClientes(x.nombre,cli.nombre)).map(x=>x.id);
 const [invs]=await c.execute(`SELECT DISTINCT i.id,i.codigo_operativo codigo,i.estado,(n.inventario_id IS NOT NULL) nativo FROM ims_op_inventario i JOIN ims_op_linea l ON l.inventario_id=i.id JOIN ims_op_permiso pe ON pe.inventario_id=i.id AND pe.cliente_id=l.cliente_id AND pe.actor_id=? LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE l.cliente_id IN (${ids.map(()=>'?').join(',')}) AND i.sede IN (${sedes.map(()=>'?').join(',')}) AND COALESCE(n.borrador,0)=0 ORDER BY i.id`,[p.actorId,...ids,...sedes]);const estados=invs.map(i=>({...i,nativo:!!i.nativo})),filas=[],inventarios=[];
 for(const i of invs){if(!(estado==='EN_CURSO'?['EN_PROCESO','EN_VALIDACION'].includes(i.estado):i.estado==='ENTREGADO'))continue;const {inventario:n,filas:fs}=await filasInventario(c,p,i.id,{administrativo:true}),propias=fs.filter(f=>ids.includes(f.cliente_id)&&(anio==='TODOS'||String(f.legado_inicio||n.fecha_inicio||'').slice(0,4)===String(anio)));if(!propias.length)continue;filas.push(...tablaInventario(n,propias).slice(1));inventarios.push({id:n.id,codigo:n.codigo_operativo,estado:n.estado,filas:propias.length});exigir(filas.length<=200000,'SOLICITUD_INVALIDA','Divide el reporte por año o sede.');}
 return {cliente:cli,anio:String(anio),cabecera:INV,filas,inventarios,estados,estado,actualizadoEn:new Date().toISOString()};
 });}
export async function reporteClienteCSV(pool,p,id,q){const r=await datosReporteCliente(pool,p,id,q);return {nombre:'ITSANET_'+r.cliente.nombre.replace(/[^A-Za-z0-9_-]/g,'_')+'_'+r.anio+'.csv',contenido:csv([r.cabecera,...r.filas])};}
