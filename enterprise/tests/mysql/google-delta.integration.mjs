import mysql from 'mysql2/promise';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {crearPoolConteos,guardarConteo} from '../../src/mysql/conteos.mjs';
import {fixtureCentro,esquemaCentro} from '../fixtures/centro.mjs';
import {crearDesdeCentro} from '../../src/centro/crear.mjs';
import {prepararDeltaGoogle,aplicarDeltaGoogle} from '../../src/centro/google-delta.mjs';
import {interpretarPlanillaGoogle} from '../../src/centro/google-hojas.mjs';
import {cifrar,descifrar} from '../../src/centro/conectores.mjs';
import {solicitarTrabajo,consultarTrabajo,iniciarTrabajadorCentro} from '../../src/centro/trabajos.mjs';
import {INV} from '../../src/migracion/modelo.mjs';
if(process.env.IMS_MYSQL_PRUEBAS!=='1'||!/^centromando_ims_pruebas(?:_[a-z0-9]+)?$/.test(process.env.MYSQL_DATABASE||''))throw Error('Solo base sintética propia.');
let pool,runtime;const clave='c'.repeat(64);
before(async()=>{pool=await crearPoolConteos(process.env);await esquemaCentro(pool);const root=await mysql.createConnection({host:'127.0.0.1',port:Number(process.env.MYSQL_PORT),database:process.env.MYSQL_DATABASE,user:'root',password:process.env.IMS_TEST_ROOT_PASSWORD});try{ const grants={ims_auth_google:'SELECT,INSERT',ims_auth_google_sesion:'SELECT,INSERT',ims_cm_politica_ui:'SELECT,UPDATE',ims_cm_orden:'SELECT,INSERT',ims_cm_presencia_linea:'SELECT,INSERT,UPDATE,DELETE',ims_cm_panel_google:'SELECT,INSERT,UPDATE',ims_cm_origen_google:'SELECT,INSERT,UPDATE',ims_cm_evidencia:'SELECT,INSERT',ims_cm_drive_objeto:'SELECT,INSERT,UPDATE',ims_cm_codigo_origen:'SELECT,INSERT',ims_cm_layout:'SELECT,INSERT',ims_cm_layout_actual:'SELECT,INSERT,UPDATE',ims_cm_ocupacion_corte:'SELECT,INSERT',ims_cm_ocupacion_fila:'SELECT,INSERT',ims_cm_ocupacion_actual:'SELECT,INSERT,UPDATE',ims_cm_presencia:'SELECT,INSERT,UPDATE,DELETE',ims_cm_catalogo_archivo:'SELECT,INSERT',ims_cm_catalogo:'SELECT,INSERT',ims_cm_catalogo_fila:'SELECT,INSERT',ims_cm_catalogo_actual:'SELECT,INSERT,UPDATE',ims_cm_conector:'SELECT,INSERT,UPDATE',ims_cm_archivo:'SELECT,INSERT,DELETE',ims_op_actor:'SELECT,INSERT',ims_op_cliente:'SELECT,INSERT',ims_op_inventario:'SELECT,INSERT',ims_op_inventario_cliente:'SELECT,INSERT',ims_op_permiso:'SELECT,INSERT,UPDATE,DELETE',ims_op_linea:'SELECT,INSERT',ims_op_detalle_linea:'SELECT,INSERT',ims_op_operacion:'SELECT,INSERT',ims_op_auditoria:'SELECT,INSERT',ims_auth_usuario:'SELECT,INSERT',ims_auth_sesion:'SELECT,INSERT,UPDATE',ims_auth_limite:'SELECT,INSERT,UPDATE,DELETE',ims_nat_ambito:'SELECT,INSERT,DELETE',ims_nat_inventario:'SELECT,INSERT',ims_nat_perfil:'SELECT,INSERT,UPDATE,DELETE',ims_nat_linea:'SELECT,INSERT',ims_nat_evento:'SELECT,INSERT',ims_erp_inventario:'SELECT,INSERT',ims_erp_linea:'SELECT,INSERT',ims_nat_serie:'SELECT,INSERT',ims_nat_hallazgo:'SELECT,INSERT',ims_cm_perfil:'SELECT,INSERT,UPDATE',ims_cm_acceso:'SELECT,INSERT,DELETE',ims_cm_evento:'SELECT,INSERT,UPDATE',ims_cm_equipo:'SELECT,INSERT,UPDATE',ims_cm_vinculo:'SELECT,INSERT',ims_cm_carpeta:'SELECT,INSERT',ims_cm_documento:'SELECT,INSERT,UPDATE',ims_cm_panel:'SELECT',ims_cm_codigo:'SELECT,INSERT,UPDATE',ims_cm_fuente:'SELECT',ims_cm_legado:'SELECT',ims_cm_auditoria:'SELECT,INSERT',ims_cm_trabajo:'SELECT,INSERT,UPDATE',ims_cm_publicacion:'SELECT,INSERT,UPDATE',ims_cm_linea_historica:'SELECT',ims_cm_archivo_legado:'SELECT'};
 for(const[t,g]of Object.entries(grants))await root.query(`GRANT ${g} ON \`${process.env.MYSQL_DATABASE}\`.\`${t}\` TO 'ims_cm_operacion'@'%'`);
 for(const[t,cs]of Object.entries({ims_op_actor:'activo',ims_auth_usuario:'nombre,password_hash',ims_op_inventario:'estado',ims_nat_inventario:'version,borrador,fecha_entrega,mostrar_depot',ims_nat_linea:'ajuste,motivo,justificacion',ims_op_linea:'version,conteo_1,conteo_2,conteo_final,observacion,nueva_posicion'}))await root.query(`GRANT UPDATE (${cs}) ON \`${process.env.MYSQL_DATABASE}\`.\`${t}\` TO 'ims_cm_operacion'@'%'`);
}finally{await root.end();}runtime=await crearPoolConteos({...process.env,MYSQL_USER:'ims_cm_operacion',MYSQL_PASSWORD:process.env.IMS_RUNTIME_PASSWORD});});after(async()=>{await runtime?.end();await pool?.end();});
const cell=x=>x===null?{}:{effectiveValue:typeof x==='number'?{numberValue:x}:{stringValue:String(x)},formattedValue:String(x)};
function grupo(archivo,codigo,filas){return interpretarPlanillaGoogle([INV.map(cell),...filas.map((l,i)=>{const r=Array(30).fill(null);for(const [n,x]of [[0,'18/11/2026'],[2,codigo],[4,'BELIA'],[6,l.sku||'SKU'+i],[10,l.despacho||null],[11,l.partida||null],[12,l.categoria||null],[13,l.estado_mercancia||null],[14,l.posicion||'BM-A-01-'+i],[15,'UN'],[16,l.depot||'10'],[21,l.c1??null],[22,l.c2??null],[23,l.c3??null],[27,'Nota Google']])r[n]=x;return r.map(cell);})],{archivo,nombre:codigo,estadoOrigen:'EN PROCESO'}).grupos[0];}
async function conector(f){const config={clienteId:'123.apps.googleusercontent.com',clienteSecreto:'SECRETO_SINTETICO',refreshToken:'REFRESH_SINTETICO',calendario:'primary',cuenta:'sintetico@example.invalid',hojasLectura:true,correo:true};await pool.execute("INSERT INTO ims_cm_conector(tipo,cifrado,actor_id) VALUES ('GOOGLE_CALENDAR',?,?) ON DUPLICATE KEY UPDATE cifrado=VALUES(cifrado),actor_id=VALUES(actor_id)",[cifrar(config,clave),f.actor]);return config;}
async function plan(f,g){const id=randomUUID();await pool.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,estado,parametros,resultado) VALUES (?,?,'GOOGLE_DELTA','EJECUTANDO','{}','{}')",[id,f.actor]);const r=await prepararDeltaGoogle(runtime,{actorId:f.actor},clave,id,{cliente:async()=>({panel:async()=>[{archivo:g.archivo,sede:'UIO',estadoOrigen:'EN PROCESO'}],inventario:async()=>({grupos:[g]})})});await pool.execute("UPDATE ims_cm_trabajo SET estado='COMPLETO',resultado=? WHERE id=?",[JSON.stringify(r),id]);return r;}
async function base(t,filas){const f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);const archivo='google_sintetico_'+randomUUID().replaceAll('-',''),codigo='261118_'+randomUUID(),g=grupo(archivo,codigo,filas),s={...f.solicitud,codigo,fechaInicio:'2026-11-18',vinculacion:'NINGUNO',filas:g.lineas.map((l,i)=>({numero:i+1,clienteId:f.cli.id,sku:l.sku,depot:l.depot,posicion:l.posicion,unidad:l.unidad,despacho:l.despacho,partida:l.partida,categoria:l.categoria,estadoMercancia:l.estado_mercancia}))},r=await crearDesdeCentro({pool:runtime,principal:{actorId:f.actor},solicitud:s});const [ls]=await pool.execute('SELECT l.id,l.sku,l.version FROM ims_op_linea l WHERE inventario_id=? ORDER BY sku',[r.inventarioId]);for(let i=0;i<ls.length;i++)await pool.execute('UPDATE ims_op_linea SET origen_drive=?,fila_origen=?,observacion=? WHERE id=?',[archivo,i+2,'Nota MySQL',ls[i].id]);return {...f,g,id:r.inventarioId,lineas:ls};}
test('revisión no cambia datos; completar ceros y C2 conserva capturas MySQL, stock, notas, conflictos y auditoría por etapa',async t=>{
 const f=await base(t,[{c1:'2',c2:'0'},{c1:'8'},{c1:'0'}]);for(const [i,cantidad]of [[0,'2'],[1,'9']])await guardarConteo({pool:runtime,principal:{actorId:f.actor},soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[i].id,versionEsperada:'0',etapa:1,cantidad}});
 const [antes]=await pool.execute('SELECT * FROM ims_op_linea WHERE inventario_id=? ORDER BY id',[f.id]),p=await plan(f,f.g);assert.equal(p.grupos[0].capturasNuevas,2);assert.equal(p.grupos[0].conflictos,1);const [sinCambios]=await pool.execute('SELECT * FROM ims_op_linea WHERE inventario_id=? ORDER BY id',[f.id]);assert.deepEqual(sinCambios,antes);
 const req={planId:p.planId,grupos:[f.g.id],operacionId:randomUUID()},r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,req);assert.equal(r.capturasAgregadas,2);assert.equal(r.inventariosNuevos,0);assert.equal((await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,req)).repetida,true);const [despues]=await pool.execute('SELECT l.*,x.depot FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id WHERE l.inventario_id=? ORDER BY sku',[f.id]);assert.deepEqual(despues.map(l=>[l.conteo_1,l.conteo_2,l.depot,l.observacion]),[['2.000000000','0.000000000','10.000000000','Nota MySQL'],['9.000000000',null,'10.000000000','Nota MySQL'],['0.000000000',null,'10.000000000','Nota MySQL']]);const [[a]]=await pool.execute("SELECT COUNT(*) n FROM ims_op_operacion WHERE inventario_id=? AND JSON_EXTRACT(resultado,'$.origen')='GOOGLE'",[f.id]);assert.equal(Number(a.n),2);
});
test('un cambio MySQL tras revisar, una cuenta Google reemplazada y una sesión sin administración impiden aplicar el plan',async t=>{
 const f=await base(t,[{c1:'0'}]),p=await plan(f,f.g);await guardarConteo({pool:runtime,principal:{actorId:f.actor},soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[0].id,versionEsperada:'0',etapa:1,cantidad:'3'}});const r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[f.g.id],operacionId:randomUUID()});assert.equal(r.capturasAgregadas,0);assert.equal(r.incidencias[0].motivo,'MYSQL_CAMBIO_DESDE_REVISION');
 const config=await conector(f);await pool.execute("UPDATE ims_cm_conector SET cifrado=? WHERE tipo='GOOGLE_CALENDAR'",[cifrar({...config,cuenta:'otra@example.invalid'},clave)]);await assert.rejects(()=>aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[f.g.id],operacionId:randomUUID()}),e=>e.codigo==='VERSION_DESACTUALIZADA');await pool.execute("UPDATE ims_cm_perfil SET rol='OPERARIO' WHERE actor_id=?",[f.actor]);await assert.rejects(()=>consultarTrabajo(runtime,{actorId:f.actor},p.planId),e=>e.codigo==='SIN_PERMISO');await assert.rejects(()=>solicitarTrabajo(runtime,{actorId:f.actor},{operacionId:randomUUID(),tipo:'GOOGLE_DELTA'}),e=>e.codigo==='SIN_PERMISO');
});
test('un inventario nuevo conserva origen, ceros, carpeta organizada, permisos y vínculo; reintentar no lo duplica',async t=>{
 const f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);const g=grupo('google_nuevo_'+randomUUID().replaceAll('-',''),'261118_NUEVO_'+randomUUID(),[{c1:'0',c2:'0'},{c1:1.125}]),p=await plan(f,g);assert.equal(p.grupos[0].accion,'CREAR');const r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[g.id],operacionId:randomUUID()});assert.equal(r.inventariosNuevos,1);assert.equal(r.capturasAgregadas,3);const id=r.gruposAplicados[0].inventarioId,[ls]=await pool.execute('SELECT origen_drive,fila_origen,conteo_1,conteo_2 FROM ims_op_linea WHERE inventario_id=? ORDER BY fila_origen',[id]);assert.deepEqual(ls.map(l=>[l.origen_drive,l.fila_origen,l.conteo_1,l.conteo_2]),[[g.archivo,2,'0.000000000','0.000000000'],[g.archivo,3,'1.125000000',null]]);const [[d]]=await pool.execute('SELECT d.carpeta_id,v.evento_id FROM ims_cm_documento d JOIN ims_cm_vinculo v ON v.inventario_id=d.inventario_id WHERE d.inventario_id=?',[id]);assert.ok(d.carpeta_id&&d.evento_id);const dos=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[g.id],operacionId:randomUUID()});assert.equal(dos.inventariosNuevos,0);assert.equal(dos.gruposAplicados[0].yaAplicado,true);
});
test('el trabajador prepara y aplica la selección en segundo plano y conserva el plan cifrado sin credenciales en resultados',async t=>{
 const f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);const g=grupo('google_worker_'+randomUUID().replaceAll('-',''),'261118_WORKER_'+randomUUID(),[{c1:'0'}]),j=await solicitarTrabajo(runtime,{actorId:f.actor},{operacionId:randomUUID(),tipo:'GOOGLE_DELTA'}),worker=iniciarTrabajadorCentro({pool:runtime,clave,intervalo:600000,clienteHojas:async()=>({panel:async()=>[{archivo:g.archivo,sede:'UIO',estadoOrigen:'EN PROCESO'}],inventario:async()=>({grupos:[g]})})});t.after(()=>worker.cerrar());let job;for(let i=0;i<100;i++){job=await consultarTrabajo(runtime,{actorId:f.actor},j.trabajoId);if(job.estado==='COMPLETO'||job.estado==='ERROR')break;await new Promise(r=>setTimeout(r,20));}assert.equal(job.estado,'COMPLETO',JSON.stringify(job.resultado));const r=await solicitarTrabajo(runtime,{actorId:f.actor},{operacionId:randomUUID(),tipo:'GOOGLE_APLICAR',planId:j.trabajoId,grupos:[g.id]});await worker.ejecutar();const fin=await consultarTrabajo(runtime,{actorId:f.actor},r.trabajoId);assert.equal(fin.estado,'COMPLETO',JSON.stringify(fin.resultado));assert.equal(fin.resultado.inventariosNuevos,1);assert.ok(!JSON.stringify(fin).includes('SECRETO_SINTETICO'));const [partes]=await pool.execute('SELECT contenido FROM ims_cm_archivo WHERE trabajo_id=? ORDER BY parte',[j.trabajoId]);const raw=Buffer.concat(partes.map(x=>x.contenido)).toString();assert.ok(!raw.includes(g.codigo));assert.equal(descifrar(raw,clave).grupos[0].codigo,g.codigo);
});

test('stock distinto y líneas nuevas no amplían un inventario activado; una fuente GYE mantiene su sede y respeta el ámbito del administrador',async t=>{
 const f=await base(t,[{c1:'0'}]);f.g.lineas[0].depot='99.000000000';const p=await plan(f,f.g);assert.equal(p.grupos[0].aplicable,false);assert.ok(p.grupos[0].detalleConflictos.some(x=>x.motivo==='LINEA_NUEVA_O_STOCK_DISTINTO'));const res=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[f.g.id],operacionId:randomUUID()});assert.equal(res.capturasAgregadas,0);const [[l]]=await pool.execute('SELECT l.conteo_1,x.depot FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id WHERE l.id=?',[f.lineas[0].id]);assert.equal(l.conteo_1,null);assert.equal(l.depot,'10.000000000');
 const g=grupo('google_gye_'+randomUUID().replaceAll('-',''),'261118_GYE_'+randomUUID(),[{c1:'0'}]);g.sede='GYE';g.id='e'.repeat(64);const id=randomUUID();await pool.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,estado,parametros,resultado) VALUES (?,?,'GOOGLE_DELTA','EJECUTANDO','{}','{}')",[id,f.actor]);const cliente=async()=>({panel:async()=>[{archivo:g.archivo,sede:'GYE',estadoOrigen:'EN PROCESO'}],inventario:async()=>({grupos:[g]})});const q=await prepararDeltaGoogle(runtime,{actorId:f.actor},clave,id,{cliente});assert.equal(q.grupos[0].sede,'GYE');await pool.execute("UPDATE ims_cm_trabajo SET estado='COMPLETO',resultado=? WHERE id=?",[JSON.stringify(q),id]);const nuevo=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:id,grupos:[g.id],operacionId:randomUUID()}),[[i]]=await pool.execute('SELECT sede FROM ims_op_inventario WHERE id=?',[nuevo.gruposAplicados[0].inventarioId]);assert.equal(i.sede,'GYE');
 await pool.execute("DELETE FROM ims_cm_acceso WHERE actor_id=? AND sede='GYE'",[f.actor]);await assert.rejects(()=>aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:id,grupos:[g.id],operacionId:randomUUID()}),e=>e.codigo==='SIN_PERMISO');
});

test('OAuth exige el permiso nuevo de Sheets y conserva la conexión previa si falta; autorizarlo habilita la lectura sin exponer secretos',async t=>{
 const {guardarConector,consultarConectores}=await import('../../src/centro/conectores.mjs'),{iniciarGoogleOAuth,completarGoogleOAuth,SCOPES_GOOGLE}=await import('../../src/centro/google-oauth.mjs'),{SCOPE_HOJAS}=await import('../../src/centro/google-hojas.mjs'),f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);await f.login();const [[sesion]]=await pool.execute('SELECT sesion_hash FROM ims_auth_sesion WHERE actor_id=? ORDER BY creado_en DESC LIMIT 1',[f.actor]),p={actorId:f.actor,sesionHash:sesion.sesion_hash};await guardarConector(runtime,p,{operacionId:randomUUID(),tipo:'GOOGLE_APP',config:{clienteId:'123.apps.googleusercontent.com',clienteSecreto:'SECRETO_OAUTH_SINTETICO',correo:f.correo,calendario:'primary',permitirHojas:true}},clave);const [[anterior]]=await pool.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='GOOGLE_CALENDAR'");
 const iniciar=async()=>new URL((await iniciarGoogleOAuth(runtime,p,clave,'https://ims-erp.invalid')).url).searchParams.get('state'),fetchImpl=completo=>async url=>new Response(JSON.stringify(url.includes('oauth2.googleapis.com')?{access_token:'TOKEN_SINTETICO',refresh_token:'REFRESH_SINTETICO',scope:[...SCOPES_GOOGLE,...(completo?[SCOPE_HOJAS]:[])].join(' ')}:url.includes('openidconnect')?{email:f.correo,email_verified:true}:{kind:'calendar#events'}));await assert.rejects(()=>iniciar().then(estado=>completarGoogleOAuth(runtime,{estado,codigo:'CODIGO_SINTETICO'},clave,fetchImpl(false))),e=>e.codigo==='CONEXION_RECHAZADA');const [[conservada]]=await pool.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='GOOGLE_CALENDAR'");assert.equal(conservada.cifrado,anterior.cifrado);await completarGoogleOAuth(runtime,{estado:await iniciar(),codigo:'CODIGO_SINTETICO'},clave,fetchImpl(true));const r=await consultarConectores(runtime,p,clave);assert.equal(r.conexiones.find(c=>c.tipo==='GOOGLE_CALENDAR').hojasLectura,true);assert.ok(!JSON.stringify(r).includes('SECRETO_OAUTH_SINTETICO'));assert.ok(!JSON.stringify(r).includes('REFRESH_SINTETICO'));
});
test('una secuencia heredada C3 sin C2 se conserva para revisión y no se reinterpreta al completar desde Google',async t=>{
 const f=await base(t,[{c1:'1',c2:'2',c3:'3'}]);await pool.execute('UPDATE ims_op_linea SET conteo_1=1,conteo_final=3 WHERE id=?',[f.lineas[0].id]);const p=await plan(f,f.g);assert.equal(p.grupos[0].aplicable,false);assert.ok(p.grupos[0].detalleConflictos.some(x=>x.motivo==='ETAPAS_HEREDADAS_REQUIEREN_REVISION'));const [[l]]=await pool.execute('SELECT conteo_1,conteo_2,conteo_final FROM ims_op_linea WHERE id=?',[f.lineas[0].id]);assert.deepEqual([l.conteo_1,l.conteo_2,l.conteo_final],['1.000000000',null,'3.000000000']);
});
test('filas repetidas se distinguen por partida y estado solo cuando la identidad completa es unívoca',async t=>{
 const f=await base(t,[{sku:'MISMO',posicion:'BM-A-01-1',partida:'PARTIDA_A',c1:'3'},{sku:'MISMO',posicion:'BM-A-01-1',partida:'PARTIDA_B',c1:'4'}]),r=await plan(f,f.g);assert.equal(r.grupos[0].conflictos,0);assert.equal(r.grupos[0].capturasNuevas,2);const result=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:r.planId,grupos:[f.g.id],operacionId:randomUUID()});assert.equal(result.capturasAgregadas,2);const [ls]=await pool.execute('SELECT x.partida,l.conteo_1 FROM ims_op_linea l JOIN ims_nat_linea x ON x.linea_id=l.id WHERE l.inventario_id=? ORDER BY x.partida',[f.id]);assert.deepEqual(ls.map(l=>[l.partida,l.conteo_1]),[['PARTIDA_A','3.000000000'],['PARTIDA_B','4.000000000']]);f.g.lineas[1].partida='PARTIDA_A';const ambigua=await plan(f,f.g);assert.ok(ambigua.grupos[0].detalleConflictos.some(x=>x.motivo==='IDENTIDAD_REPETIDA'));assert.equal(ambigua.grupos[0].aplicable,false);
});
test('una lectura parcial se informa y solo administración puede asignar en IMS la sede de un archivo observado',async t=>{
 const {definirSedeArchivoGoogle}=await import('../../src/centro/google-delta.mjs'),f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);const id=randomUUID(),archivo='sin_sede_'+randomUUID().replaceAll('-',''),sinAcceso='no_acceso_'+randomUUID().replaceAll('-','');await pool.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,estado,parametros,resultado) VALUES (?,?,'GOOGLE_DELTA','EJECUTANDO','{}','{}')",[id,f.actor]);const r=await prepararDeltaGoogle(runtime,{actorId:f.actor},clave,id,{cliente:async()=>({panel:async()=>[{archivo,sede:null,filaPanel:2},{archivo:sinAcceso,sede:'UIO',filaPanel:3}],inventario:async()=>{const e=Object.assign(Error('Sin acceso al archivo'),{codigo:'GOOGLE_LECTURA_RECHAZADA',httpGoogle:403});throw e;}})});assert.equal(r.lecturaCompleta,false);assert.equal(r.archivosIntentados,1);assert.equal(r.archivosConfirmados,0);assert.equal(r.incidencias.length,2);assert.equal(r.incidencias[1].http,403);await pool.execute("UPDATE ims_cm_trabajo SET estado='COMPLETO',resultado=? WHERE id=?",[JSON.stringify(r),id]);const s={operacionId:randomUUID(),planId:id,archivo,sede:'UIO'};await assert.rejects(definirSedeArchivoGoogle(runtime,{actorId:f.actor},clave,{...s,archivo:'ajeno_'+randomUUID().replaceAll('-','')}));const antes=(await pool.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='GOOGLE_CALENDAR'"))[0][0].cifrado;await definirSedeArchivoGoogle(runtime,{actorId:f.actor},clave,s);assert.equal((await definirSedeArchivoGoogle(runtime,{actorId:f.actor},clave,s)).repetida,true);const config=descifrar((await pool.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='GOOGLE_CALENDAR'"))[0][0].cifrado,clave);assert.equal(config.sedesArchivos[archivo],'UIO');assert.equal(config.refreshToken,descifrar(antes,clave).refreshToken);await pool.execute("UPDATE ims_cm_perfil SET rol='OPERARIO' WHERE actor_id=?",[f.actor]);await assert.rejects(definirSedeArchivoGoogle(runtime,{actorId:f.actor},clave,{...s,operacionId:randomUUID()}),e=>e.codigo==='SIN_PERMISO');
});

test('el estado diferencia GOOGLE_DELTA de GOOGLE_APLICAR y entrega el evento para asignar el equipo del inventario nuevo',async t=>{
 const {consultarCentro}=await import('../../src/centro/servicio.mjs'),f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);const g=grupo('google_estado_'+randomUUID().replaceAll('-',''),'261118_ESTADO_'+randomUUID(),[{c1:'0',c2:'0',c3:'0'}]),p=await plan(f,g),actor={actorId:f.actor};
 let estado=await consultarCentro(runtime,actor,'sincronizacion');assert.equal(estado.incorporacionGoogle.revision.trabajoId,p.planId);assert.ok(estado.incorporacionGoogle.periodoReciente.novedadesPorAplicar.some(g=>g.codigo===p.grupos[0].codigo));
 const j=await solicitarTrabajo(runtime,actor,{operacionId:randomUUID(),tipo:'GOOGLE_APLICAR',planId:p.planId,grupos:[g.id]}),resultado=await aplicarDeltaGoogle(runtime,actor,clave,{planId:p.planId,grupos:[g.id],operacionId:randomUUID()});assert.ok(resultado.gruposAplicados[0].eventoId);await pool.execute("UPDATE ims_cm_trabajo SET estado='COMPLETO',resultado=? WHERE id=?",[JSON.stringify(resultado),j.trabajoId]);estado=await consultarCentro(runtime,actor,'sincronizacion');assert.equal(estado.incorporacionGoogle.aplicacion.correspondeARevision,true);assert.equal(estado.incorporacionGoogle.aplicacion.inventariosNuevos,1);assert.equal(estado.incorporacionGoogle.aplicacion.capturasAgregadas,3);assert.equal(estado.incorporacionGoogle.periodoReciente.novedadesPorAplicar.length,0);assert.ok(!JSON.stringify(estado).includes('SECRETO_SINTETICO'));
 const {mutarCentro}=await import('../../src/centro/servicio.mjs'),lider=await mutarCentro({pool:runtime,principal:actor,tipo:'usuario',solicitud:{operacionId:randomUUID(),correo:randomUUID()+'@sintetico.invalid',nombre:'Líder de producción sintética',rol:'LIDER',sedes:['UIO'],contrasena:'Clave_sintetica_produccion_2026!'}}),eventoId=resultado.gruposAplicados[0].eventoId,[[e]]=await pool.execute('SELECT version FROM ims_cm_evento WHERE id=?',[eventoId]);
 await mutarCentro({pool:runtime,principal:actor,tipo:'evento',solicitud:{operacionId:randomUUID(),eventoId,version:String(e.version),sede:'UIO',cliente:'BELIA',titulo:g.codigo,fechaInicio:g.fechaInicio,responsableId:lider.actorId,responsableNombre:'Líder de producción sintética'}});
 estado=await consultarCentro(runtime,actor,'sincronizacion');assert.ok(estado.incorporacionGoogle.cuentasOperacion.lideresActivos>=1);assert.ok(estado.incorporacionGoogle.cuentasOperacion.conAccesoDeCaptura>=1);const [[acceso]]=await pool.execute('SELECT puede_contar FROM ims_op_permiso WHERE actor_id=? AND inventario_id=?',[lider.actorId,resultado.gruposAplicados[0].inventarioId]);assert.equal(Number(acceso.puede_contar),1);
});

test('incorporación automática conserva conflictos completos y entrega solo una fuente confirmada sin diferencias locales',async t=>{
 const f=await base(t,[{c1:'2'},{c1:'7'}]);
 await guardarConteo({pool:runtime,principal:{actorId:f.actor},soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[0].id,versionEsperada:'0',etapa:1,cantidad:'3'}});
 const p=await plan(f,f.g),r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[f.g.id],operacionId:randomUUID(),automatico:true});
 assert.equal(r.capturasAgregadas,0);assert.equal(r.incidencias[0].motivo,'CONFLICTOS_POR_REVISAR');
 const g=grupo('google_entrega_'+randomUUID().replaceAll('-',''),'261201_ENTREGA_'+randomUUID(),[{c1:'9'}]);g.estadoOrigen='ENTREGADO';g.fechaFin='2026-12-01';
 const nuevo=await plan(f,g);assert.equal(nuevo.grupos[0].estadoDestino,'ENTREGADO');
 const fin=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:nuevo.planId,grupos:[g.id],operacionId:randomUUID(),automatico:true});
 assert.equal(fin.gruposAplicados[0].cambioEstado,true);
 const [[inv]]=await pool.execute('SELECT i.estado,n.fecha_entrega FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=?',[fin.gruposAplicados[0].inventarioId]);
 assert.equal(inv.estado,'ENTREGADO');assert.equal(inv.fecha_entrega,'2026-12-01');
});
test('programación de media hora encola una sola lectura por franja y aplica las novedades recientes sin interacción',async t=>{
 const {programarServiciosCentro}=await import('../../src/centro/trabajos.mjs'),{diaEcuador}=await import('../../src/centro/dominio.mjs'),f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);
 const {descifrar:cdesc,cifrar:ccif}=await import('../../src/centro/conectores.mjs');const [[config]]=await pool.execute("SELECT cifrado FROM ims_cm_conector WHERE tipo='GOOGLE_CALENDAR'");await pool.execute("UPDATE ims_cm_conector SET cifrado=? WHERE tipo='GOOGLE_CALENDAR'",[ccif({...cdesc(config.cifrado,clave),lecturaProgramada:true},clave)]);
 await pool.execute("UPDATE ims_cm_trabajo SET estado='CANCELADO' WHERE estado IN ('PENDIENTE','EJECUTANDO')");
 const g=grupo('google_auto_'+randomUUID().replaceAll('-',''),'261202_AUTO_'+randomUUID(),[{c1:'0'}]);g.fechaInicio=diaEcuador();
 for(const hora of ['12:00','12:10','12:29'])await programarServiciosCentro(runtime,{clave,actorId:f.actor,hora});
 const [[n]]=await pool.execute("SELECT COUNT(*) n FROM ims_cm_trabajo WHERE actor_id=? AND tipo='GOOGLE_DELTA'",[f.actor]);assert.equal(Number(n.n),1);
 const cronograma=Array.from({length:8},()=>[]);cronograma[7]=Array(20).fill({});for(const [i,v]of [[4,'CLIENTE'],[11,'FECHA'],[12,'ESTADO']])cronograma[7][i]=cell(v);
 const w=iniciarTrabajadorCentro({pool:runtime,clave,intervalo:99999999,clienteHojas:async()=>({panel:async()=>[{archivo:g.archivo,sede:'UIO'}],centro:async()=>({cronograma,usuarios:[]}),inventario:async()=>({grupos:[g]})})});t.after(()=>w.cerrar());
 for(let paso=0;paso<10;paso++){await w.ejecutar();const [[listo]]=await pool.execute("SELECT id FROM ims_cm_trabajo WHERE actor_id=? AND tipo='GOOGLE_APLICAR' AND estado='COMPLETO'",[f.actor]);if(listo)break;}
 const [rs]=await pool.execute("SELECT tipo,estado,resultado FROM ims_cm_trabajo WHERE actor_id=? AND tipo IN ('GOOGLE_DELTA','GOOGLE_APLICAR') ORDER BY creado_en",[f.actor]);
 assert.equal(rs.length,2);assert.ok(rs.every(r=>r.estado==='COMPLETO'),JSON.stringify(rs));assert.equal(JSON.parse(rs[1].resultado).inventariosNuevos,1);
 await pool.execute("UPDATE ims_cm_trabajo SET estado='CANCELADO' WHERE estado IN ('PENDIENTE','EJECUTANDO')");await pool.execute("UPDATE ims_cm_trabajo SET resultado=JSON_SET(resultado,'$.sincronizacionContinuada',true) WHERE actor_id=? AND estado='COMPLETO'",[f.actor]);
 await programarServiciosCentro(runtime,{clave,actorId:f.actor,hora:'12:29'});await programarServiciosCentro(runtime,{clave,actorId:f.actor,hora:'12:30'});
 const [[dos]]=await pool.execute("SELECT COUNT(*) n FROM ims_cm_trabajo WHERE actor_id=? AND tipo='GOOGLE_DELTA'",[f.actor]);assert.equal(Number(dos.n),2);
 await w.cerrar();await pool.execute("UPDATE ims_cm_trabajo SET estado='CANCELADO' WHERE actor_id=? AND estado IN ('PENDIENTE','EJECUTANDO')",[f.actor]);
});

test('Google no repone capturas que un administrador anuló para reiniciar el conteo en IMS',async t=>{
 const f=await base(t,[{c1:'3'}]),{ejecutarOperacion,consultarOperacion}=await import('../../src/mysql/operacion-nativa.mjs'),p={actorId:f.actor,centroHabilitado:true};
 await guardarConteo({pool:runtime,principal:p,soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[0].id,versionEsperada:'0',etapa:1,cantidad:'3'}});
 const d=await consultarOperacion(runtime,p,f.id);await ejecutarOperacion({pool:runtime,principal:p,tipo:'reiniciar',solicitud:{operacionId:randomUUID(),inventarioId:f.id,versionEsperada:d.inventario.version,lineaId:f.lineas[0].id,versionLinea:'1',motivo:'Recontar físicamente por lectura equivocada'}});
 f.g.estadoOrigen='Entregado';f.g.fechaFin='2026-11-19';
 const pl=await plan(f,f.g);assert.equal(pl.grupos[0].conflictos,1);assert.equal(pl.grupos[0].detalleConflictos[0].motivo,'CONTEO_REINICIADO_EN_IMS');
 const res=await aplicarDeltaGoogle(runtime,p,clave,{planId:pl.planId,grupos:[f.g.id],operacionId:randomUUID(),automatico:true});assert.equal(res.capturasAgregadas,0);
 const [[l]]=await pool.execute('SELECT conteo_1 FROM ims_op_linea WHERE id=?',[f.lineas[0].id]);assert.equal(l.conteo_1,null);const [[inv]]=await pool.execute('SELECT estado FROM ims_op_inventario WHERE id=?',[f.id]);assert.equal(inv.estado,'EN_PROCESO');
});

test('entrega de Google actualiza estado y cronograma aunque las capturas ya coincidan, conserva orden y publica métricas',async t=>{
 const {consultarCentro}=await import('../../src/centro/servicio.mjs');
 const {consolidarCentro}=await import('../../src/centro/reportes.mjs');
 const f=await base(t,[{c1:'10'}]);
 const {mutarCentro}=await import('../../src/centro/servicio.mjs');
 const evento=await mutarCentro({pool:runtime,principal:{actorId:f.actor},tipo:'evento',solicitud:{operacionId:randomUUID(),sede:'UIO',cliente:'BELIA',titulo:'Entrega sintética',fechaInicio:f.g.fechaInicio}});
 await pool.execute('UPDATE ims_cm_evento SET archivo_drive=? WHERE id=?',[f.g.archivo,evento.eventoId]);
 const futuro=await mutarCentro({pool:runtime,principal:{actorId:f.actor},tipo:'evento',solicitud:{operacionId:randomUUID(),sede:'UIO',cliente:'BELIA',titulo:'Siguiente conteo del mismo cliente',fechaInicio:'2026-12-02'}});
 const [[antesFuturo]]=await pool.execute('SELECT estado,fecha_fin,version FROM ims_cm_evento WHERE id=?',[futuro.eventoId]);
 await guardarConteo({pool:runtime,principal:{actorId:f.actor},soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[0].id,versionEsperada:'0',etapa:1,cantidad:'10'}});
 f.g.estadoOrigen='Entregado';f.g.fechaFin='2026-11-19';f.g.ordenAsunto='Orden de entrega sintética';
 const p=await plan(f,f.g);assert.equal(p.grupos[0].capturasNuevas,0);assert.equal(p.grupos[0].accion,'ACTUALIZAR_ESTADO');
 const solicitud={planId:p.planId,grupos:[f.g.id],operacionId:randomUUID()};
 const result=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,solicitud);
 assert.equal(result.estadosActualizados,1);assert.equal(result.capturasAgregadas,0);
 const [[i]]=await pool.execute('SELECT i.estado,n.fecha_entrega FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=?',[f.id]);
 assert.deepEqual({...i},{estado:'ENTREGADO',fecha_entrega:'2026-11-19'});
 const [[e]]=await pool.execute('SELECT estado,fecha_fin FROM ims_cm_evento WHERE id=?',[result.gruposAplicados[0].eventoId]);assert.equal(e.estado,'Entregado');assert.equal(e.fecha_fin,'2026-11-19');
 const [[despuesFuturo]]=await pool.execute('SELECT estado,fecha_fin,version FROM ims_cm_evento WHERE id=?',[futuro.eventoId]);assert.deepEqual(despuesFuturo,antesFuturo);
 const [[o]]=await pool.execute('SELECT asunto FROM ims_cm_origen_google WHERE inventario_id=?',[f.id]);assert.equal(o.asunto,f.g.ordenAsunto);
 assert.equal((await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,solicitud)).repetida,true);
 await consolidarCentro(runtime,{actorId:f.actor},{operacionId:randomUUID(),publicar:true});
 const [[pub]]=await pool.execute('SELECT resultado FROM ims_cm_publicacion WHERE inventario_id=?',[f.id]);assert.ok(pub);
 const q=await plan(f,f.g);assert.equal(q.grupos[0].aplicable,false);assert.equal(q.grupos[0].estadoActual,'ENTREGADO');
});

test('entrega sin fecha conserva la ausencia y una lectura posterior completa la fecha sin duplicar el inventario',async t=>{
 const f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);
 const g=grupo('google_entrega_'+randomUUID().replaceAll('-',''),'261118_ENTREGA_'+randomUUID(),[{c1:'10'}]);g.estadoOrigen='Entregado';
 let p=await plan(f,g);assert.equal(p.grupos[0].fechaEntregaPendiente,true);
 let r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[g.id],operacionId:randomUUID()});const id=r.gruposAplicados[0].inventarioId;
 let [[i]]=await pool.execute('SELECT i.estado,n.fecha_entrega FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=?',[id]);assert.equal(i.estado,'ENTREGADO');assert.equal(i.fecha_entrega,null);
 g.fechaFin='2026-11-20';p=await plan(f,g);r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[g.id],operacionId:randomUUID()});assert.equal(r.inventariosNuevos,0);
 [[i]]=await pool.execute('SELECT fecha_entrega FROM ims_nat_inventario WHERE inventario_id=?',[id]);assert.equal(i.fecha_entrega,'2026-11-20');
 const [[e]]=await pool.execute('SELECT e.estado,e.fecha_fin FROM ims_cm_evento e JOIN ims_cm_vinculo v ON v.evento_id=e.id WHERE v.inventario_id=?',[id]);assert.equal(e.estado,'Entregado');assert.equal(e.fecha_fin,'2026-11-20');
});

test('una diferencia conserva el conteo local y bloquea la publicación automática',async t=>{
 const {consolidarCentro}=await import('../../src/centro/reportes.mjs');
 const f=await base(t,[{c1:'10'}]);await guardarConteo({pool:runtime,principal:{actorId:f.actor},soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[0].id,versionEsperada:'0',etapa:1,cantidad:'9'}});
 f.g.estadoOrigen='Entregado';f.g.fechaFin='2026-11-19';const p=await plan(f,f.g);assert.equal(p.grupos[0].conflictos,1);
 await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:p.planId,grupos:[f.g.id],operacionId:randomUUID()});
 const [[l]]=await pool.execute('SELECT conteo_1 FROM ims_op_linea WHERE id=?',[f.lineas[0].id]);assert.equal(l.conteo_1,'9.000000000');
 const [[i]]=await pool.execute('SELECT estado FROM ims_op_inventario WHERE id=?',[f.id]);
 assert.equal(i.estado,'EN_PROCESO');
 const [[o]]=await pool.execute('SELECT conflictos FROM ims_cm_origen_google WHERE inventario_id=?',[f.id]);
 assert.equal(Number(o.conflictos),1);
 await consolidarCentro(runtime,{actorId:f.actor},{operacionId:randomUUID(),publicar:true});
 const [pub]=await pool.execute('SELECT inventario_id FROM ims_cm_publicacion WHERE inventario_id=?',[f.id]);assert.equal(pub.length,0);
});

test('actualización completa se recupera tras reiniciar y sincroniza entrega, cronograma y métricas una sola vez',async t=>{
 const f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);
 const g=grupo('google_auto_'+randomUUID().replaceAll('-',''),'261118_AUTO_'+randomUUID(),[{c1:'10'}]);g.estadoOrigen='Entregado';g.fechaFin='2026-11-20';
 const panel=[{archivo:g.archivo,sede:'UIO',estadoOrigen:'Entregado',fechaInicio:g.fechaInicio,fechaFin:g.fechaFin,cliente:'BELIA',unidades:'10.000000000',referencias:'1.000000000',posiciones:'1.000000000'}];
 const cronograma=Array.from({length:8},()=>[]);cronograma[7]=Array(20).fill({});for(const [i,v]of [[4,'CLIENTE'],[11,'FECHA'],[12,'ESTADO']])cronograma[7][i]=cell(v);
 const opciones={pool:runtime,clave,intervalo:600000,clienteHojas:async()=>({panel:async()=>panel,inventario:async()=>({grupos:[g]}),centro:async()=>({cronograma,usuarios:[]})}),clienteCentro:async()=>({centro:async()=>({cronograma,usuarios:[]})})};
 const inicio=await solicitarTrabajo(runtime,{actorId:f.actor},{operacionId:randomUUID(),tipo:'GOOGLE_ESTADOS',sincronizar:true,urgente:true,anio:'2026'});
 let worker=iniciarTrabajadorCentro(opciones);await worker.ejecutar();await worker.cerrar();
 assert.equal((await consultarTrabajo(runtime,{actorId:f.actor},inicio.trabajoId)).estado,'COMPLETO');
 worker=iniciarTrabajadorCentro(opciones);t.after(()=>worker.cerrar());
 let id=inicio.trabajoId,tipos=[];
 for(let pasos=0;id&&pasos<30;pasos++){
  await worker.ejecutar();const job=await consultarTrabajo(runtime,{actorId:f.actor},id);
  assert.notEqual(job.estado,'ERROR',JSON.stringify(job.resultado));assert.ok(!job.resultado.errorSincronizacion,JSON.stringify(job.resultado));
  if(job.resultado.sincronizacionContinuada){tipos.push(job.tipo);id=job.resultado.siguienteTrabajo;}
 }
 assert.equal(id,null);assert.deepEqual(tipos,['GOOGLE_ESTADOS','GOOGLE_DELTA','GOOGLE_APLICAR','CENTRO_REVISION','CENTRO_APLICAR','PUBLICACION']);
 const [invs]=await pool.execute('SELECT id,estado FROM ims_op_inventario WHERE codigo_operativo=?',[g.codigo]);assert.equal(invs.length,1);assert.equal(invs[0].estado,'ENTREGADO');
 await worker.ejecutar();const [[jobs]]=await pool.execute("SELECT COUNT(*) n FROM ims_cm_trabajo WHERE actor_id=? AND JSON_EXTRACT(parametros,'$.sincronizar')=true",[f.actor]);assert.equal(Number(jobs.n),6);
 const [[pub]]=await pool.execute('SELECT inventario_id FROM ims_cm_publicacion WHERE inventario_id=?',[invs[0].id]);assert.ok(pub);
 const {consultarCentro}=await import('../../src/centro/servicio.mjs');
 const dashboard=await consultarCentro(runtime,{actorId:f.actor},'dashboard',{sede:'UIO'});assert.equal(dashboard.indicadores.unidades,'10.000000000');assert.equal(dashboard.indicadores.entregados,1);assert.equal(dashboard.indicadores.referencias,1);
 assert.equal(dashboard.panel.find(r=>r.archivo_drive===g.archivo).inventarios[0].id,invs[0].id);
 const [[anteriores]]=await pool.execute('SELECT COUNT(*) n FROM ims_cm_panel_google WHERE vigente=0');assert.ok(Number(anteriores.n)>0);
 const primerPaso=await consultarTrabajo(runtime,{actorId:f.actor},inicio.trabajoId);
 const manual=await solicitarTrabajo(runtime,{actorId:f.actor},{operacionId:randomUUID(),tipo:'GOOGLE_APLICAR',planId:primerPaso.resultado.siguienteTrabajo,grupos:[g.id],sincronizar:true,soloPublicar:true});
 let actual=manual.trabajoId;const pasosManual=[];
 for(let pasos=0;actual&&pasos<10;pasos++){await worker.ejecutar();const job=await consultarTrabajo(runtime,{actorId:f.actor},actual);assert.notEqual(job.estado,'ERROR');if(job.resultado.sincronizacionContinuada){pasosManual.push(job.tipo);actual=job.resultado.siguienteTrabajo;}}
 assert.equal(actual,null);assert.deepEqual(pasosManual,['GOOGLE_APLICAR','PUBLICACION']);
});

test('consulta ligera mantiene el inventario abierto hasta conciliar el detalle',async t=>{
 const {refrescarGoogle}=await import('../../src/centro/refresco-google.mjs');
 const {consultarCentro}=await import('../../src/centro/servicio.mjs');
 const f=await base(t,[{c1:'10'}]);const cab=Array(20).fill({});for(const [i,v]of [[4,'CLIENTE'],[11,'FECHA'],[12,'ESTADO']])cab[i]=cell(v);
 const cronograma=Array.from({length:8},()=>[]);cronograma[7]=cab;
 const panel=[{archivo:f.g.archivo,sede:'UIO',estadoOrigen:'Entregado',nombre:f.g.codigo,cliente:'BELIA',fechaInicio:f.g.fechaInicio,fechaFin:'2026-11-19',unidades:'10.000000000',referencias:'1',posiciones:'1'}];
 await pool.execute("INSERT INTO ims_cm_origen_google(inventario_id,archivo,estado,asunto,conflictos) VALUES (?,?,'EN PROCESO','',4) ON DUPLICATE KEY UPDATE conflictos=4",[f.id,f.g.archivo]);
 // Copias creadas desde la app se vinculan por ims_cm_origen_google.
 await pool.execute('UPDATE ims_op_linea SET origen_drive=NULL WHERE inventario_id=?',[f.id]);
 const antes=(await pool.execute('SELECT id,conteo_1,conteo_2,conteo_final,version FROM ims_op_linea WHERE inventario_id=?',[f.id]))[0];
 const opciones={anio:'2026',cliente:async()=>({panel:async()=>panel,centro:async()=>({cronograma,usuarios:[]})})};
 const r=await refrescarGoogle(runtime,{actorId:f.actor},clave,randomUUID(),opciones);
 assert.equal(r.requiereInventarios,true);assert.equal(r.capturasModificadas,false);
 const [[i]]=await pool.execute('SELECT estado FROM ims_op_inventario WHERE id=?',[f.id]);assert.equal(i.estado,'EN_PROCESO');assert.equal(r.estadosActualizados,0);assert.ok(r.incidencias.some(x=>x.codigo==='CONFLICTOS_GOOGLE_PENDIENTES'));
 assert.deepEqual((await pool.execute('SELECT id,conteo_1,conteo_2,conteo_final,version FROM ims_op_linea WHERE inventario_id=?',[f.id]))[0],antes);
 assert.equal((await pool.execute('SELECT conflictos FROM ims_cm_origen_google WHERE inventario_id=?',[f.id]))[0][0].conflictos,4);
 const [[version]]=await pool.execute('SELECT version FROM ims_nat_inventario WHERE inventario_id=?',[f.id]);
 await refrescarGoogle(runtime,{actorId:f.actor},clave,randomUUID(),opciones);
 assert.equal(String((await pool.execute('SELECT version FROM ims_nat_inventario WHERE inventario_id=?',[f.id]))[0][0].version),String(version.version));
 const d=await consultarCentro(runtime,{actorId:f.actor},'dashboard',{sede:'UIO'});assert.equal(d.indicadores.unidades,'10.000000000');
 for(const k of ['vencidos','hoy','proximos'])assert.equal(d.indicadores[k],d.detalleIndicadores[k].length);
});

test('entrega automática con diferencias conserva las capturas locales y no rellena las pendientes del grupo',async t=>{
 const f=await base(t,[{c1:'10'},{c1:'7'}]),p={actorId:f.actor};
 await guardarConteo({pool:runtime,principal:p,soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[0].id,versionEsperada:'0',etapa:1,cantidad:'9'}});
 f.g.estadoOrigen='Entregado';f.g.fechaFin='2026-11-19';const pl=await plan(f,f.g);
 const r=await aplicarDeltaGoogle(runtime,p,clave,{planId:pl.planId,grupos:[f.g.id],operacionId:randomUUID(),automatico:true});
 assert.equal(r.estadosActualizados,0);assert.equal(r.capturasAgregadas,0);assert.ok(r.incidencias.some(i=>i.motivo==='CONFLICTOS_GOOGLE_PENDIENTES'));
 for(const [i,esperado]of [[0,'9.000000000'],[1,null]]){const [[l]]=await pool.execute('SELECT conteo_1 FROM ims_op_linea WHERE id=?',[f.lineas[i].id]);assert.equal(l.conteo_1,esperado);}
 const [[inv]]=await pool.execute('SELECT estado FROM ims_op_inventario WHERE id=?',[f.id]);assert.equal(inv.estado,'EN_PROCESO');
});

test('cliente nuevo no incluido en equivalencias conserva su nombre exacto',async t=>{
 const f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);const nombre='HYCITE2_'+randomUUID(),g=grupo('fuente_nueva_'+randomUUID().replaceAll('-',''),'261202_HYCITE_'+randomUUID(),[{c1:'0'},{c1:'81'}]);g.lineas.forEach(l=>l.cliente=nombre);
 const p=await plan(f,g);assert.equal(p.grupos[0].aplicable,true);assert.equal((await pool.execute('SELECT id FROM ims_op_cliente WHERE nombre=?',[nombre]))[0].length,0);
 const req={planId:p.planId,grupos:[g.id],operacionId:randomUUID(),automatico:true},r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,req);assert.equal(r.inventariosNuevos,1);
 const [clientes]=await pool.execute('SELECT c.nombre FROM ims_op_cliente c JOIN ims_op_inventario_cliente ic ON ic.cliente_id=c.id WHERE ic.inventario_id=?',[r.gruposAplicados[0].inventarioId]);assert.deepEqual(clientes.map(c=>c.nombre),[nombre]);assert.equal((await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,req)).repetida,true);
});

test('entrega con exclusión autorizada y reapertura motivada prevalecen sobre el estado posterior de Google',async t=>{
 const {ejecutarOperacion}=await import('../../src/mysql/operacion-nativa.mjs');const f=await base(t,[{c1:null},{c1:null}]),p={actorId:f.actor,centroHabilitado:true};let [[n]]=await pool.execute('SELECT version FROM ims_nat_inventario WHERE inventario_id=?',[f.id]);
 const entregar=versionEsperada=>ejecutarOperacion({pool:runtime,principal:p,tipo:'estado',legadoCentro:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,versionEsperada,estado:'ENTREGADO',fechaEntrega:'2026-12-03',confirmarIncompleto:true,confirmarDiferencias:true,justificacionEntrega:'Entrega operativa con revisión del alcance'}});
 await guardarConteo({pool:runtime,principal:p,soloNativos:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,lineaId:f.lineas[1].id,versionEsperada:'0',etapa:1,cantidad:'10'}});
 await assert.rejects(entregar(String(n.version)),e=>e.codigo==='INVENTARIO_NO_EDITABLE');
 const adm=await ejecutarOperacion({pool:runtime,principal:p,tipo:'alcance',legadoCentro:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,versionEsperada:String(n.version),accion:'excluir',motivo:'Pasillo cerrado por mantenimiento',lineas:[{id:f.lineas[0].id,version:'0'}]}});
 const r=await entregar(adm.version);assert.equal(r.estado,'ENTREGADO');assert.equal(r.alcance.excluidas,1);assert.equal(r.excluidas[0].id,f.lineas[0].id);
 await ejecutarOperacion({pool:runtime,principal:p,tipo:'estado',legadoCentro:true,solicitud:{operacionId:randomUUID(),inventarioId:f.id,versionEsperada:r.version,estado:'EN_PROCESO',motivo:'Revisión posterior decidida por el líder'}});
 f.g.estadoOrigen='Entregado';f.g.fechaFin='2026-12-03';const planificado=await plan(f,f.g);await aplicarDeltaGoogle(runtime,p,clave,{planId:planificado.planId,grupos:[f.g.id],operacionId:randomUUID()});const [[actual]]=await pool.execute('SELECT estado FROM ims_op_inventario WHERE id=?',[f.id]);assert.equal(actual.estado,'EN_PROCESO');const [[l]]=await pool.execute('SELECT conteo_1 FROM ims_op_linea WHERE id=?',[f.lineas[0].id]);assert.equal(l.conteo_1,null);
});

test('fuente HYCITE2 nueva usa HYCITE sin duplicar catálogo ni modificar clientes previos',async t=>{
 const f=await fixtureCentro(pool,t,{apiPool:runtime});await conector(f);let [[cli]]=await pool.execute("SELECT id FROM ims_op_cliente WHERE nombre='HYCITE'");if(!cli){cli={id:randomUUID()};await pool.execute('INSERT INTO ims_op_cliente VALUES (?,?)',[cli.id,'HYCITE']);}
 const g=grupo('google_alias_'+randomUUID().replaceAll('-',''),'261204_HYCITE_'+randomUUID(),[{c1:'0'}]);g.lineas.forEach(l=>l.cliente='HYCITE2');const pl=await plan(f,g);assert.equal(pl.grupos[0].aplicable,true);
 const r=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:pl.planId,grupos:[g.id],operacionId:randomUUID()});const [cs]=await pool.execute('SELECT cliente_id FROM ims_op_inventario_cliente WHERE inventario_id=?',[r.gruposAplicados[0].inventarioId]);assert.deepEqual(cs.map(c=>c.cliente_id),[cli.id]);
 const nuevoPlan=await plan(f,g);assert.equal(nuevoPlan.grupos[0].conflictos,0);
});

test('consulta rápida detecta un archivo nuevo y su revisión prioritaria no lee el histórico',async t=>{
 const {refrescarGoogle}=await import('../../src/centro/refresco-google.mjs');
 const f=await base(t,[{c1:'0'}]),g=grupo('google_nuevo_'+randomUUID().replaceAll('-',''),'261204_NUEVO_'+randomUUID(),[{c1:'0'}]),panel=[{archivo:f.g.archivo,sede:'UIO',estadoOrigen:'En Proceso'}, {archivo:g.archivo,sede:'UIO',estadoOrigen:'En Proceso'}];
 const cab=Array(20).fill({});for(const [i,v]of [[4,'CLIENTE'],[11,'FECHA'],[12,'ESTADO']])cab[i]=cell(v);const cronograma=Array.from({length:8},()=>[]);cronograma[7]=cab;
 const leidos=[],cliente=async()=>({panel:async()=>panel,centro:async()=>({cronograma,usuarios:[]}),inventario:async f=>{leidos.push(f.archivo);return {grupos:[g]};}});
 const r=await refrescarGoogle(runtime,{actorId:f.actor},clave,randomUUID(),{anio:'2026',cliente});assert.equal(r.requiereInventarios,true);assert.deepEqual(r.archivosPrioritarios,[g.archivo]);
 const id=randomUUID();await pool.execute("INSERT INTO ims_cm_trabajo(id,actor_id,tipo,estado,parametros,resultado) VALUES (?,?,'GOOGLE_DELTA','EJECUTANDO','{}','{}')",[id,f.actor]);
 const plan=await prepararDeltaGoogle(runtime,{actorId:f.actor},clave,id,{cliente,archivos:r.archivosPrioritarios});assert.equal(plan.alcance,'ARCHIVOS_PRIORITARIOS');assert.deepEqual(leidos,[g.archivo]);assert.equal(plan.grupos[0].accion,'CREAR');
 await pool.execute("UPDATE ims_cm_trabajo SET estado='COMPLETO',resultado=? WHERE id=?",[JSON.stringify(plan),id]);
 const aplicado=await aplicarDeltaGoogle(runtime,{actorId:f.actor},clave,{planId:id,grupos:[g.id],operacionId:randomUUID()});assert.equal(aplicado.inventariosNuevos,1);assert.equal(aplicado.capturasAgregadas,1);
 await assert.rejects(prepararDeltaGoogle(runtime,{actorId:f.actor},clave,randomUUID(),{cliente,archivos:['fuera_del_panel_1234567890']}),e=>e.codigo==='SIN_PERMISO');
 const repetido=await refrescarGoogle(runtime,{actorId:f.actor},clave,randomUUID(),{anio:'2026',cliente});assert.equal(repetido.requiereInventarios,false);
 panel[0].fechaInicio='2026-11-18';const activo=await refrescarGoogle(runtime,{actorId:f.actor},clave,randomUUID(),{anio:'2026',hoy:'2026-11-19',cliente});assert.deepEqual(activo.archivosPrioritarios,[f.g.archivo]);const antiguo=await refrescarGoogle(runtime,{actorId:f.actor},clave,randomUUID(),{anio:'2027',hoy:'2027-01-19',cliente});assert.equal(antiguo.requiereInventarios,false);
});
test('una incorporación prioritaria finaliza sin lanzar reportes completos ni reescribir capturas',async t=>{
 const f=await base(t,[{c1:'0'}]),p={actorId:f.actor},clienteHojas=async()=>({panel:async()=>[{archivo:f.g.archivo,sede:'UIO',estadoOrigen:'En Proceso'}],inventario:async()=>({grupos:[f.g]}),centro:async()=>{throw Error('No debe releer el cronograma');}}),job=await solicitarTrabajo(runtime,p,{operacionId:randomUUID(),tipo:'GOOGLE_DELTA',archivos:[f.g.archivo],sincronizar:true,anio:'2026'}),worker=iniciarTrabajadorCentro({pool:runtime,clave,clienteHojas,intervalo:99999999});
 try{let actual=job.trabajoId,tipos=[];for(let n=0;n<6&&actual;n++){await worker.ejecutar();const j=await consultarTrabajo(runtime,p,actual);assert.notEqual(j.estado,'ERROR');if(j.resultado.sincronizacionContinuada){tipos.push(j.tipo);actual=j.resultado.siguienteTrabajo;}}assert.equal(actual,null);assert.deepEqual(tipos,['GOOGLE_DELTA','GOOGLE_APLICAR']);const [[l]]=await pool.execute('SELECT conteo_1 FROM ims_op_linea WHERE inventario_id=?',[f.id]);assert.equal(l.conteo_1,'0.000000000');}finally{await worker.cerrar();}
});
test('el programador consulta cada minuto sin acumular lecturas pendientes',async t=>{
 const {programarServiciosCentro}=await import('../../src/centro/trabajos.mjs');const f=await fixtureCentro(pool,t,{apiPool:runtime}),cfg=await conector(f);
 await pool.execute("UPDATE ims_cm_conector SET cifrado=? WHERE tipo='GOOGLE_CALENDAR'",[cifrar({...cfg,lecturaProgramada:true},clave)]);
 const args={clave,actorId:f.actor,hoy:'2026-12-05'},contar=async()=>Number((await pool.execute("SELECT COUNT(*) n FROM ims_cm_trabajo WHERE actor_id=? AND tipo='GOOGLE_ESTADOS'",[f.actor]))[0][0].n);
 await programarServiciosCentro(runtime,{...args,hora:'09:00'});assert.equal(await contar(),1);
 await programarServiciosCentro(runtime,{...args,hora:'09:01'});assert.equal(await contar(),1);
 await pool.execute("UPDATE ims_cm_trabajo SET estado='COMPLETO',resultado='{\"sincronizacionContinuada\":true}' WHERE actor_id=? AND tipo='GOOGLE_ESTADOS'",[f.actor]);
 await programarServiciosCentro(runtime,{...args,hora:'09:01'});assert.equal(await contar(),2);
 await programarServiciosCentro(runtime,{...args,hora:'09:01'});assert.equal(await contar(),2);
});

test('Power BI conserva 30 columnas, separa estados y distingue cero, pendiente y publicación vigente',async t=>{
 const {readFile}=await import('node:fs/promises'),{guardarCorteReporte}=await import('../../src/centro/reportes-almacen.mjs'),f=await fixtureCentro(pool,t,{apiPool:runtime}),row=Array(30).fill('');row[0]='2026-12-05';row[2]='261205_DEMO';row[4]='BELIA';row[6]='000123';row[14]='BM-A-01-1';row[16]='165';row[17]='0';row[21]='0';
 await guardarCorteReporte(pool,{actorId:f.actor},f.cli.id,'ENTREGADO',[row],{});await guardarCorteReporte(pool,{actorId:f.actor},f.cli.id,'EN_CURSO',[row].map(()=>{const x=[...row];x[2]='261205_EN_CURSO';x[16]='165.125';return x;}),{});
 const sql=await readFile(new URL('../../sql/consultas/powerbi_consolidado_clientes.sql',import.meta.url),'utf8'),[rows,fields]=await pool.query(sql),a=rows.find(r=>r.ID==='261205_DEMO'),b=rows.find(r=>r.ID==='261205_EN_CURSO');
 assert.deepEqual(fields.slice(-30).map(f=>f.name),INV);assert.equal(a.PRODUCTO,'000123');assert.equal(a.DEPOT,'165.000000000');assert.equal(a['CONTEO No. 1'],'0.000000000');assert.equal(a['CONTEO No. 2'],null);assert.equal(a.ESTADO_CONSOLIDADO,'ENTREGADO');assert.equal(b.DEPOT,'165.125000000');assert.equal(b.ESTADO_CONSOLIDADO,'EN_CURSO');assert.equal(a.PUBLICACION_SHEETS,'SIN_CONFIRMAR_PARA_ESTE_CORTE');assert.equal(a.CALIDAD_CANTIDADES,'VALIDA');
});
