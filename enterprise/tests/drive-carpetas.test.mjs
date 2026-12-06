import test from 'node:test';
import assert from 'node:assert/strict';
import {comprobarCarpetaDrive,clienteCarpetasDrive,validarSeleccionDrive} from '../src/centro/drive-carpetas.mjs';
import {CARPETAS_INVENTARIOS as roots} from '../src/centro/origen-drive.mjs';
import {cifrar} from '../src/centro/conectores.mjs';
const folder='carpeta_cliente_sintetica_12345',tipo='application/vnd.google-apps.folder',key='c'.repeat(64);
function api(sede='UIO'){return {carpeta:async id=>({id,name:id===folder?'SG':'Raíz '+sede,mimeType:tipo,parents:id===folder?[roots[sede]]:[],capabilities:{canAddChildren:true}})};}
test('el destino real debe ser carpeta descendiente de la raíz de la sede; no admite archivos ni otra sede',async()=>{
 assert.deepEqual((await comprobarCarpetaDrive(api(),'UIO',folder)).ruta,['Raíz UIO','SG']);assert.equal((await comprobarCarpetaDrive(api('GYE'),'GYE',folder)).id,folder);
 await assert.rejects(comprobarCarpetaDrive(api('GYE'),'UIO',folder),e=>e.codigo==='GOOGLE_CARPETA_NO_AUTORIZADA');
 for(const extra of [{mimeType:'text/plain'},{trashed:true},{parents:[folder]}])await assert.rejects(comprobarCarpetaDrive({carpeta:async id=>({...await api().carpeta(id),...extra})},'UIO',folder));
});
test('selección firmada pertenece a usuario y sede, expira y no permite destino de lectura',()=>{
 const base={formato:'ims-destino-drive-v1',actorId:'actor',sede:'UIO',id:folder,cuenta:'cuenta@sintetica.invalid',ruta:['UIO','SG'],puedeCrear:true,expira:2000},args={actorId:'actor',sede:'UIO',ahora:1000};
 assert.equal(validarSeleccionDrive(cifrar(base,key),key,args).id,folder);
 for(const cambio of [{actorId:'otro'},{sede:'GYE'},{expira:999},{puedeCrear:false}])assert.throws(()=>validarSeleccionDrive(cifrar({...base,...cambio},key),key,args));
 assert.throws(()=>validarSeleccionDrive('texto manipulado',key,args));
});
test('consulta Drive usa acceso autorizado, páginas limitadas y solo carpetas sin escrituras',async()=>{
 const calls=[],api=await clienteCarpetasDrive({plantillasInventario:true},{fetchImpl:async(url,o)=>{calls.push({url,o});return new Response(JSON.stringify(url.includes('oauth2')?{access_token:'sintetico'}:{files:[],nextPageToken:'pagina2'}));}});
 await api.hijas(roots.UIO,'pagina1');const c=calls.at(-1),u=new URL(c.url);assert.equal(c.o.method,'GET');assert.equal(u.searchParams.get('pageToken'),'pagina1');assert.equal(u.searchParams.get('supportsAllDrives'),'true');assert.match(u.searchParams.get('q'),/mimeType = 'application\/vnd.google-apps.folder'/);
 await assert.rejects(clienteCarpetasDrive({plantillasInventario:false}));
});
