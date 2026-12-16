import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const ROOT=new URL('../../public/',import.meta.url);
const FILES={
  '/assets/destino-drive.mjs':['destino-drive.mjs','text/javascript; charset=utf-8'],
  '/assets/acceso-ims.css':['acceso-ims.css','text/css; charset=utf-8'],
  '/manual-usuario.html':['manual-usuario.html','text/html; charset=utf-8'],
  '/assets/carga-operarios.mjs':['carga-operarios.mjs','text/javascript; charset=utf-8'],
  '/assets/ingreso-google.mjs':['ingreso-google.mjs','text/javascript; charset=utf-8'],
  '/assets/catalogo-ajustes.mjs':['catalogo-ajustes.mjs','text/javascript; charset=utf-8'],
  '/assets/columnas-conteo.mjs':['columnas-conteo.mjs','text/javascript; charset=utf-8'],
  '/assets/itsa-icono.svg':['itsa-icono.svg','image/svg+xml'],
  '/assets/itsa-marca.svg':['itsa-marca.svg','image/svg+xml'],
  '/assets/vendor/SchibstedGrotesk.ttf':['vendor/SchibstedGrotesk.ttf','font/ttf'],
  '/assets/iconos.mjs':['iconos.mjs','text/javascript; charset=utf-8'],
  '/assets/administracion-ui.mjs':['administracion-ui.mjs','text/javascript; charset=utf-8'],
  '/assets/revision-google.mjs':['revision-google.mjs','text/javascript; charset=utf-8'],
  '/assets/navegacion-ui.mjs':['navegacion-ui.mjs','text/javascript; charset=utf-8'],
  '/assets/monitor-filtros.mjs':['monitor-filtros.mjs','text/javascript; charset=utf-8'],'/assets/ayuda-ims.mjs':['ayuda-ims.mjs','text/javascript; charset=utf-8'],
  '/assets/avatar-operario.mjs':['avatar-operario.mjs','text/javascript; charset=utf-8'],
  '/assets/presentacion-conteo.mjs':['presentacion-conteo.mjs','text/javascript; charset=utf-8'],
  '/assets/ocupacion-resumen.mjs':['ocupacion-resumen.mjs','text/javascript; charset=utf-8'],
  '/assets/evidencias-ui.mjs':['evidencias-ui.mjs','text/javascript; charset=utf-8'],
  '/assets/ruta-destino.mjs':['ruta-destino.mjs','text/javascript; charset=utf-8'],
  '/assets/navegacion-almacen.mjs':['navegacion-almacen.mjs','text/javascript; charset=utf-8'],
  '/assets/borradores-wms.mjs':['borradores-wms.mjs','text/javascript; charset=utf-8'],
  '/assets/layout-fisico.mjs':['layout-fisico.mjs','text/javascript; charset=utf-8'],
  '/assets/geometria-carga.mjs':['geometria-carga.mjs','text/javascript; charset=utf-8'],
  '/assets/visor-almacen-3d.mjs':['visor-almacen-3d.mjs','text/javascript; charset=utf-8'],
  '/assets/vendor/three.module.min.js':['vendor/three.module.min.js','text/javascript; charset=utf-8'],
  '/assets/vendor/OrbitControls.js':['vendor/OrbitControls.js','text/javascript; charset=utf-8'],
  '/ims':['index.html','text/html; charset=utf-8'],
  '/assets/ims.mjs':['ims.mjs','text/javascript; charset=utf-8'],
  '/assets/ims.css':['ims.css','text/css; charset=utf-8'],
  '/assets/mapa-posiciones.mjs':['mapa-posiciones.mjs','text/javascript; charset=utf-8'],
  '/assets/mapa-visor.mjs':['mapa-visor.mjs','text/javascript; charset=utf-8'],
  '/catalogos':['catalogos.html','text/html; charset=utf-8'],
  '/assets/catalogos.mjs':['catalogos.mjs','text/javascript; charset=utf-8'],
  '/assets/catalogos-csv.mjs':['catalogos-csv.mjs','text/javascript; charset=utf-8'],
  '/plantilla-ean.csv':['plantilla-ean.csv','text/csv; charset=utf-8'],
  '/plantilla-wtw.csv':['plantilla-wtw.csv','text/csv; charset=utf-8'],
  '/assets/interfaz.css':['interfaz.css','text/css; charset=utf-8'],
  '/assets/interfaz.mjs':['interfaz.mjs','text/javascript; charset=utf-8'],
  '/wms':['index.html','text/html; charset=utf-8'],
  '/assets/legado.mjs':['legado.mjs','text/javascript; charset=utf-8'],
  '/inventarios':['index.html','text/html; charset=utf-8'],
  '/centro':['centro.html','text/html; charset=utf-8'],
  '/crear':['crear.html','text/html; charset=utf-8'],
  '/assets/centro.css':['centro.css','text/css; charset=utf-8'],
  '/assets/reportes-clientes.mjs':['reportes-clientes.mjs','text/javascript; charset=utf-8'],
  '/assets/centro.mjs':['centro.mjs','text/javascript; charset=utf-8'],
  '/assets/crear.mjs':['crear.mjs','text/javascript; charset=utf-8'],
  '/assets/tablas.mjs':['tablas.mjs','text/javascript; charset=utf-8'],
  '/assets/comun-centro.mjs':['comun-centro.mjs','text/javascript; charset=utf-8'],
  '/assets/cantidades.mjs':['cantidades.mjs','text/javascript; charset=utf-8'],
  '/erp':['erp.html','text/html; charset=utf-8'],
  '/assets/erp.mjs':['erp.mjs','text/javascript; charset=utf-8'],
  '/operacion':['operacion.html','text/html; charset=utf-8'],
  '/plantilla-stock.csv':['plantilla-stock.csv','text/csv; charset=utf-8'],
  '/assets/camara.mjs':['camara.mjs','text/javascript; charset=utf-8'],
  '/assets/operacion.mjs':['operacion.mjs','text/javascript; charset=utf-8'],
  '/assets/stock-csv.mjs':['stock-csv.mjs','text/javascript; charset=utf-8'],
  '/':['index.html','text/html; charset=utf-8'],
  '/assets/estilos.css':['estilos.css','text/css; charset=utf-8'],
  '/assets/app.mjs':['app.mjs','text/javascript; charset=utf-8'],
  '/assets/modelo.mjs':['modelo.mjs','text/javascript; charset=utf-8'],
  '/assets/pendientes.mjs':['pendientes.mjs','text/javascript; charset=utf-8']
};
export async function servirEstatico(req,res,url,{centroHabilitado=false}={}){
  if(!['GET','HEAD'].includes(req.method)||!Object.hasOwn(FILES,url.pathname))return false;
  const [file,type]=centroHabilitado&&url.pathname==='/'?FILES['/centro']:FILES[url.pathname],body=await readFile(new URL(file,ROOT));
  // Solo la guía autónoma admite su bloque de estilo exacto; no se relaja la política del aplicativo.
  const estiloManual=file==='manual-usuario.html'?body.toString('utf8').match(/<style>([\s\S]*?)<\/style>/)?.[1]:null;
  const estiloPermitido=estiloManual?" 'sha256-"+createHash('sha256').update(estiloManual).digest('base64')+"'":'';
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Referrer-Policy':'no-referrer','Content-Length':body.length,
    'Content-Security-Policy':"frame-src 'self'; default-src 'none'; script-src 'self'; style-src 'self'"+estiloPermitido+"; font-src 'self'; connect-src 'self'; img-src 'self' data:; media-src 'self' blob:; base-uri 'none'; frame-ancestors "+(file==='crear.html'||url.pathname==='/ims'?"'self'":"'none'")+"; form-action 'self'"});
  res.end(req.method==='HEAD'?undefined:body);return true;
}
