import PDFDocument from 'pdfkit';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {xlsxLibro} from './archivos.mjs';
import {consultarReporteCliente} from './reportes-google.mjs';
import {exigir} from './dominio.mjs';
import {ZONA,LOCALE} from '../dominio/zona.mjs';
const logoURL=new URL('../../public/itsa-marca.png',import.meta.url),font=fileURLToPath(new URL('../../public/vendor/SchibstedGrotesk.ttf',import.meta.url));
const hora=s=>s?new Date(s).toLocaleString(LOCALE,{timeZone:ZONA,hour12:false})+' Ecuador':'Sin confirmar';
export function trazabilidadReporte(r){return [
 ['ITSANET IMS','Reporte por cliente'],['Cliente',r.cliente.nombre],['Estado',r.estado],['Año',r.anio],
 ['Consolidado en IMS',hora(r.consolidadoEn)],['Fuente Google consultada',hora(r.fuente?.consultadoEn)],
 ['Última publicación confirmada',hora(r.publicacion?.confirmadoEn)],['Datos publicados corresponden al corte',r.publicacion?.firma&&r.publicacion.firma===r.firma?'Sí':'No confirmado'],
 ['Emitido',hora(r.actualizadoEn)],['Filas exportadas',String(r.filas.length)],['Filtros',Object.entries(r.filtros||{}).filter(([,v])=>v).map(([k,v])=>({codigo:'Código',posicion:'Posición',resultado:'Resultado',mercancia:'Estado de mercancía'}[k]||k)+': '+v).join(' · ')||'Sin filtros adicionales'],
 ['Google Sheets',r.publicacion?.url||r.fuente?.url||'Sin enlace'],['Firma del corte',r.firma||'Consulta local sin corte'],['Observaciones',r.aviso||'Copia del corte guardado en IMS'],['Fechas de inicio pendientes',String(r.fechasInicioPendientes||0)]
 ];}
export async function excelCliente(r){return xlsxLibro([{nombre:'TRAZABILIDAD',filas:trazabilidadReporte(r),formato:true},{nombre:'INVENTARIOS',filas:[r.cabecera,...r.filas],formato:true}],{marca:true,logo:await readFile(logoURL)});}
export async function pdfCliente(r){
 exigir(r.filas.length<=20000,'SOLICITUD_INVALIDA','El PDF admite 20.000 filas. Filtra por código, posición o año, o descarga XLSX.');
 const logo=await readFile(logoURL),d=new PDFDocument({size:'A3',layout:'landscape',margin:28,autoFirstPage:false,info:{Title:'ITSANET · '+r.cliente.nombre,Author:'ITSANET IMS'}}),buffers=[];
 const resultado=new Promise((resolve,reject)=>{let size=0;d.on('data',b=>{size+=b.length;if(size>32*1024*1024)d.destroy(Error('El PDF supera 32 MiB. Filtra el reporte o descarga XLSX.'));else buffers.push(b);});d.on('end',()=>resolve(Buffer.concat(buffers)));d.on('error',reject);});
 d.registerFont('Marca',font);let pag=0;
 const pagina=titulo=>{d.addPage();pag++;d.font('Marca');d.image(logo,28,24,{width:145});d.fillColor('#0e2c6b').fontSize(17).text('Reportes por cliente · '+r.cliente.nombre,190,34);d.fontSize(9).text(titulo,190,60);d.fontSize(8).text('Consolidado IMS: '+hora(r.consolidadoEn)+' · Fuente: '+hora(r.fuente?.consultadoEn),28,85);d.text('Publicación confirmada: '+hora(r.publicacion?.confirmadoEn)+' · Emitido: '+hora(r.actualizadoEn),28,99);d.fillColor('#0e2c6b').text('ITSANET IMS · '+r.estado+' · Página '+pag,28,810,{lineBreak:false});};
 try{
 pagina('Trazabilidad · '+r.filas.length+' filas · '+r.anio);let y=130;
 for(const [k,v]of trazabilidadReporte(r).slice(1)){d.fillColor('#0e2c6b').fontSize(10).text(k,28,y,{width:240});d.text(String(v),280,y,{width:850});y+=Math.max(26,d.heightOfString(String(v),{width:850})+8);}
 const otras=Array.from({length:30},(_,i)=>i).filter(i=>i!==2&&i!==6);
 for(let b=0;b<otras.length;b+=6){const cols=[2,6,...otras.slice(b,b+6)],w=1134/cols.length;let y=0;
  const cab=()=>{pagina('Detalle completo · Bloque de columnas '+(b/6+1)+' / '+Math.ceil(otras.length/6));y=123;d.rect(28,y,1134,38).fill('#1c58d7');cols.forEach((c,i)=>d.fillColor('white').fontSize(8).text(r.cabecera[c],32+i*w,y+5,{width:w-8,height:32}));y+=38;};cab();
  // Partir las celdas largas permite conservar TODO el contenido del PDF.
  const lineas=v=>{d.fontSize(8);const out=[];for(const par of String(v??'').split(/\r?\n/)){let line='';for(const ch of par){if(line&&d.widthOfString(line+ch)>w-10){out.push(line);line='';}line+=ch;}out.push(line);}return out;};
  for(const [index,row]of r.filas.entries()){const ls=cols.map(c=>lineas(row[c])),max=Math.max(...ls.map(x=>x.length));for(let off=0;off<max;){if(y>770)cab();const n=Math.min(max-off,Math.max(1,Math.floor((787-y-8)/11))),h=n*11+8;d.rect(28,y,1134,h).fill(index%2?'#f2f5fc':'#ffffff');cols.forEach((c,j)=>{d.fillColor(c===19&&/FALT|SOBR|DIFER/i.test(row[c])?'#914400':'#0e2c6b').fontSize(8).text(ls[j].slice(off,off+n).join('\n'),32+j*w,y+4,{width:w-8,lineGap:0,break:false});});y+=h;off+=n;}}
 }
 d.end();
 }catch(e){d.destroy(e);}return resultado;
}
export async function exportarCliente(pool,p,id,q,formato){const r=await consultarReporteCliente(pool,p,id,q);return {nombre:'ITSANET_'+r.cliente.nombre.replace(/[^A-Za-z0-9_-]/g,'_')+'_'+r.anio+'_'+r.estado+'.'+formato,tipo:formato==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',contenido:formato==='pdf'?await pdfCliente(r):await excelCliente(r)};}
