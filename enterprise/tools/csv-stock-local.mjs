// Genera una página autónoma para la estación de trabajo. No lee archivos del servidor IMS.
import {readFileSync} from 'node:fs';
const lector=readFileSync(new URL('../public/stock-csv.mjs',import.meta.url),'utf8');
process.stdout.write(`<!doctype html><html lang="es"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'">
<title>IMS · Stock local</title>
<style>body{font:17px system-ui;color:#123456;max-width:760px;margin:4% auto;padding:1em}
label,textarea{display:block;margin:1em 0}textarea{width:100%}input,button,select{font:inherit;padding:.45em}button{border:0;border-radius:.4em;background:#154bc5;color:white;cursor:pointer}button:disabled{background:#657686}</style>
<h1>Stock Depot · Revisión local</h1>
<p>Solo en este equipo. No crea inventarios. Usa un archivo de una sola cuenta y verifica sus totales.</p>
<label>Cuenta Depot <input id="cuenta" placeholder="MIRGOR o MIRGOR_UIO"></label>
<label>Cantidades <select id="formato"><option value="punto_decimal">Punto decimal</option><option value="coma_decimal">Coma decimal</option><option value="coma_miles">Coma de miles</option></select></label>
<label>Archivo <input id="archivo" type="file" accept=".csv,.txt"></label>
<button id="validar">Leer archivo</button>
<p role="status" id="estado"></p>
<label>SKU únicos para copiar<textarea id="lista" rows="10" readonly></textarea></label>
<button id="sku" disabled>Descargar códigos</button>
<button id="stock" disabled>Descargar plantilla IMS</button>
<p>La plantilla conserva las filas repetidas. Cárgala en IMS con punto decimal y selecciona la misma cuenta y sede. Evita abrirla y guardarla con Excel.</p>
<script type="module">
${lector}
const el=id=>document.getElementById(id);
let version=0;
function limpiar(){
 version++;
 el('lista').value='';el('estado').textContent='';
 for(const id of ['stock','sku']){el(id).disabled=true;el(id).onclick=null;}
}
for(const id of ['archivo','cuenta','formato'])el(id).oninput=limpiar;
function descargar(nombre,texto){
 const a=document.createElement('a');a.download=nombre;
 a.href=URL.createObjectURL(new Blob([texto],{type:'text/csv;charset=utf-8'}));
 a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
el('validar').onclick=async()=>{
 limpiar();const turno=version;
 try{
 const f=el('archivo').files[0],cuenta=el('cuenta').value.trim().toUpperCase();
 if(!f||!cuenta||f.size>24*1024*1024)throw Error('Indica la cuenta y un archivo de hasta 24 MB.');
 const buffer=await f.arrayBuffer();if(turno!==version)return;
 const texto=decodificarStock(buffer);
 if(!/^["\\s]*CODIGO_CLIENTE["\\s,;|]/i.test(texto))throw Error('Se espera un reporte Depot con CODIGO_CLIENTE en la primera columna.');
 const filas=prepararCsv(texto,{codigosCliente:[cuenta],formato:el('formato').value});
 const codigos=codigosStock(filas);
 el('lista').value=codigos.join('\\n');
 el('estado').textContent=cuenta+' · '+filas.length+' filas · '+codigos.length+' SKU · '+sumaStock(filas)+' unidades';
 el('sku').disabled=el('stock').disabled=false;
 el('sku').onclick=()=>{try{descargar('codigos.csv',csvCodigos(codigos));}catch(e){alert(e.message);}};
 el('stock').onclick=()=>{
 const claves='sku depot descripcion posicion serie lote unidad abc despacho partida categoria estadoMercancia'.split(' ');
 const lineas=[claves.join(';').replace('estadoMercancia','estado_mercancia')];
 for(const f of filas){
 const campos=claves.map(k=>f[k]);
 if(campos.some(v=>/^\\s*[=+@-]/.test(v)))return alert('Hay campos con posible fórmula. Usa el importador directo de IMS.');
 lineas.push(campos.map(v=>'"'+v.replaceAll('"','""')+'"').join(';'));
 }
 const salida='\\uFEFF'+lineas.join('\\r\\n');
 if(new Blob([salida]).size>7*1024*1024)return alert('Supera los 7 MB de la versión anterior. Usa el importador actualizado.');
 descargar('stock-'+cuenta.replace(/[^A-Z0-9_-]/g,'_')+'.csv',salida);
 };
 }catch(e){if(turno===version)el('estado').textContent=e.message;}
};
</script></html>`);
