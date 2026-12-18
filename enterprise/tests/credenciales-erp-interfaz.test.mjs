/* Alta de credenciales API del ERP desde la interfaz. Las contraseñas no deben
   salir en los metadatos ni reemplazarse por accidente al editar una cuenta. */
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.IMS_SEDES??='UIO,GYE';
const {origenRegistroERP,referenciaERP,metadatosConexionesERP,validarRegistroRuntimeERP}=await import('../src/conexiones/registro-runtime.mjs');
const {credencialERP}=await import('../src/centro/conectores.mjs');
const {crearGestorVistasERP}=await import('../src/conexiones/vistas-erp.mjs');
const {permisosDesde,ambitosDesde,rolesWmsDesde,sinComillas}=await import('../src/centro/dominio.mjs');
const SEDE='UIO',USER='api.bgh',PASS='Clave-Depot-2026';
const base=()=>({sede:SEDE,etiqueta:'bgh',clienteId:null,clienteNombre:'BGH S.A.',codigosCliente:[' bgh ','bgh2'],userid:USER,password:PASS});
const codigo=fn=>{try{fn();return 'SIN_ERROR';}catch(e){return e.codigo||e.message;}};

test('la referencia de la cuenta se deriva de sede y etiqueta, no la elige el navegador',()=>{
 const c=credencialERP(base(),null);
 assert.equal(c.referencia,referenciaERP('UIO','BGH'));
 assert.equal(c.etiqueta,'BGH');
 assert.deepEqual(c.codigosCliente,['BGH','BGH2']);
 // Una referencia enviada por el cliente se ignora.
 assert.equal(credencialERP({...base(),referencia:'0'.repeat(24)},null).referencia,c.referencia);
});

test('el usuario y la contraseña se cambian juntos o se conservan los guardados',()=>{
 const previa=credencialERP(base(),null);
 const sinClave={...base(),userid:'',password:''};
 assert.equal(codigo(()=>credencialERP(sinClave,null)),'SOLICITUD_INVALIDA');
 const conservada=credencialERP({...sinClave,clienteNombre:'BGH ARGENTINA'},previa);
 assert.equal(conservada.userid,USER);
 assert.equal(conservada.password,PASS);
 assert.equal(conservada.clienteNombre,'BGH ARGENTINA');
 assert.equal(codigo(()=>credencialERP({...base(),password:''},previa)),'SOLICITUD_INVALIDA');
 assert.equal(codigo(()=>credencialERP({...base(),userid:''},previa)),'SOLICITUD_INVALIDA');
});

test('rechaza sedes ajenas, cuentas sin códigos y textos de control',()=>{
 assert.equal(codigo(()=>credencialERP({...base(),sede:'MATRIZ'},null)),'SOLICITUD_INVALIDA');
 assert.equal(codigo(()=>credencialERP({...base(),codigosCliente:[]},null)),'SOLICITUD_INVALIDA');
 assert.equal(codigo(()=>credencialERP({...base(),clienteNombre:'   '},null)),'SOLICITUD_INVALIDA');
 assert.equal(codigo(()=>credencialERP({...base(),clienteId:'no-es-uuid'},null)),'SOLICITUD_INVALIDA');
 assert.equal(codigo(()=>credencialERP({...base(),password:'clave\nfalsa'},null)),'SOLICITUD_INVALIDA');
});

test('un código ERP no puede repetirse entre cuentas de la misma sede',()=>{
 const a=credencialERP(base(),null);
 const b=credencialERP({...base(),etiqueta:'BGH NORTE',codigosCliente:['BGH2']},null);
 const registro=c=>({formato:'ims-erp-runtime-v1',modo:'solo_previsualizacion',conexiones:c});
 assert.throws(()=>validarRegistroRuntimeERP(registro([a,b])));
 assert.equal(validarRegistroRuntimeERP(registro([a])).length,1);
 assert.equal(validarRegistroRuntimeERP(registro([]),{permitirVacio:true}).length,0);
 assert.throws(()=>validarRegistroRuntimeERP(registro([])));
});

test('los metadatos que llegan a la pantalla no contienen usuario ni contraseña',()=>{
 const texto=JSON.stringify(metadatosConexionesERP([credencialERP(base(),null)]));
 for(const secreto of [USER,PASS])assert.equal(texto.includes(secreto),false);
 assert.equal(texto.includes('BGH2'),true);
});

test('el origen del registro ERP es el entorno salvo que la instalación declare la base',()=>{
 assert.equal(origenRegistroERP({}),'ENTORNO');
 assert.equal(origenRegistroERP({IMS_ERP_CREDENCIALES:'ENTORNO'}),'ENTORNO');
 assert.equal(origenRegistroERP({IMS_ERP_CREDENCIALES:'BASE'}),'BASE');
 for(const v of ['base','BASE ','SI','1',''])assert.throws(()=>origenRegistroERP({IMS_ERP_CREDENCIALES:v}));
});

test('el gestor recarga el registro y lo rechaza con una extracción en curso',async()=>{
 const uno=[credencialERP(base(),null)];
 const g=crearGestorVistasERP({conexiones:[],fetchImpl:async()=>{throw Error('sin red');}});
 assert.deepEqual(g.listar([SEDE]),[]);
 assert.equal(g.recargar(uno),1);
 assert.equal(g.listar([SEDE]).length,1);
 assert.equal(g.listar(['GYE']).length,0);
 assert.throws(()=>g.recargar('no es lista'),e=>e.codigo==='SOLICITUD_INVALIDA');
 // Con una consulta viva no se cambian las credenciales bajo sus pies.
 const consultaId='11111111-2222-4333-8444-555555555555';
 const pendiente=new Promise(()=>{});
 const lento=crearGestorVistasERP({conexiones:uno,fetchImpl:()=>pendiente});
 lento.iniciar('actor',{consultaId,sede:SEDE,referencias:[uno[0].referencia],modo:'SKU',skus:['A'],posiciones:[],incluirVariantes:false},async()=>{});
 assert.throws(()=>lento.recargar([]),e=>e.codigo==='ERP_OCUPADO');
});

test('administrar credenciales ERP es del administrador salvo que la operación lo declare',()=>{
 assert.deepEqual(permisosDesde(undefined).conexionesErp,['ADMIN']);
 assert.deepEqual(permisosDesde('conexionesErp=LIDER').conexionesErp,['ADMIN','LIDER']);
 // declarar un permiso no mueve los demas: crear sigue siendo de ADMIN y LIDER
 assert.deepEqual(permisosDesde('conexionesErp=LIDER').crear,['ADMIN','LIDER']);
 assert.throws(()=>permisosDesde('conexionesErp=OPERARIO,JEFE'));
});

/* Un codigo de error que la API no mapea sale como 500 y la pantalla muestra
   "No se pudo completar la solicitud" en vez de lo que hay que corregir. */
test('los errores del alta ERP salen con un codigo que la API sabe traducir',async()=>{
 const {readFile}=await import('node:fs/promises');
 const api=await readFile(new URL('../src/http/api.mjs',import.meta.url),'utf8');
 const mapa=/const STATUS=\{([\s\S]*?)\};/.exec(api);
 assert.ok(mapa,'no se encontro el mapa de estados de la API');
 const mapeados=new Set([...mapa[1].matchAll(/([A-Z_]+):\s*\d+/g)].map(x=>x[1]));
 assert.ok(mapeados.has('SOLICITUD_INVALIDA')&&mapeados.has('SIN_PERMISO'));
 const modulo=await readFile(new URL('../src/centro/conectores.mjs',import.meta.url),'utf8');
 assert.ok(modulo.includes("const ERP_TIPO="),'no se encontro el bloque de credenciales ERP');
 const usados=new Set([...modulo.matchAll(/exigir\([^;]*?,'([A-Z_]+)'/g)].map(x=>x[1]));
 assert.ok(usados.size>=3,'conectores deberia declarar codigos de error');
 assert.deepEqual([...usados].filter(c=>!mapeados.has(c)),[],'estos codigos saldrian como 500');
});

/* El reparto llega en el EnvironmentFile de la unidad. El valor se escribe entre
   comillas simples para que un shell que haga source del archivo no corte en el
   punto y coma; systemd tambien las quita. Los dos casos deben dar lo mismo. */
test('el reparto se lee igual con comillas que sin ellas',()=>{
 const crudo='crear=LIDER;exportar=COORDINADOR,LIDER;conexionesErp=LIDER';
 const esperado=JSON.stringify(permisosDesde(crudo));
 for(const forma of ["'"+crudo+"'",'"'+crudo+'"',' '+crudo+' ',"  '"+crudo+"'  "])
  assert.equal(JSON.stringify(permisosDesde(forma)),esperado,'forma rechazada: '+forma);
 assert.equal(ambitosDesde("'COORDINADOR=NINGUNO'").COORDINADOR,'NINGUNO');
 assert.equal(rolesWmsDesde('"COORDINADOR=AUDITOR"').COORDINADOR,'AUDITOR');
 assert.equal(sinComillas("'x'"),'x');
 assert.equal(sinComillas('"x"'),'x');
 // una comilla suelta no se adivina: el valor esta mal escrito y debe doler
 assert.equal(sinComillas("'x"),"'x");
 assert.throws(()=>permisosDesde("'crear=LIDER"));
 assert.throws(()=>permisosDesde('crear=LIDER"'));
 // y el reparto vacio sigue siendo el del codigo
 for(const vacio of ['',"''",'""','   ',undefined,null])
  assert.deepEqual(permisosDesde(vacio).crear,['ADMIN','LIDER']);
});
