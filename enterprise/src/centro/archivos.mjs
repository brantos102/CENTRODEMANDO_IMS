import {analisisExcel} from './planilla.mjs';
// Estilos 6 en adelante. Las etiquetas acompañan al color en Excel.
const paleta=['073763','FFD966','92D050','FFFF00','FF4545','D9F4E4','FDE0E3','FFE6BD','E7ECF5','240FAB','FFF9A3','CDE7F7','F4F6F8','FFFFFF','DCEAFF','B8E1CF','FFF1B2','F7C7BE'];
const rellenos=paleta.map(rgb=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+rgb+'"/><bgColor indexed="64"/></patternFill></fill>').join('');
const fuentes=['092C50','06643D','AB1631','914900','435779','E00000'].map(rgb=>'<font><b/><sz val="10"/><color rgb="FF'+rgb+'"/><name val="Calibri"/></font>').join('');
const formatos=paleta.map((_,i)=>'<xf numFmtId="0" fontId="'+[1,3,3,3,3,4,5,6,7,1,3,3,0,0,3,3,3,3][i]+'" fillId="'+(i+4)+'" borderId="'+(i<10||i===13||i===14?1:0)+'" xfId="0" applyFill="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>').join('');
function estiloLibro(i,j,v,fin,analisis,planilla){
 const estado=['CORRECTO','FALTANTE','SOBRANTE','PENDIENTE','DIFERENCIAS'].indexOf(v?.valor??v),abc=['A','B','C'].indexOf(v);
 if(analisis){
  if(i<4)return i===0?6:20;
  if(i===10)return 20;
  if(i===5||i===11)return 6;
  if(i===6||i===7)return [3,4,8,9,13,14].includes(j)?7:19;
  if(i===9||i===fin)return 20;
  if(i>11&&j===2&&abc>=0)return 8+abc;
  if(i>11&&j===5&&estado>=0)return 11+Math.min(estado,3);
  return 19;
 }
 if(planilla){
  if(!i)return 15;
  if(j===5&&abc>=0)return 21+abc;
  if(j===19&&estado>=0)return 11+Math.min(estado,3);
  if(j>=17&&j<=20)return 16;
  if(j<3)return 17;
  return i%2?19:18;
 }
}
import {readFile} from 'node:fs/promises';
import {crc32,deflateRawSync,createDeflateRaw} from 'node:zlib';
import {once} from 'node:events';
const enc=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
function empaquetar(entries){const locales=[],centrales=[];let offset=0;
 for(const {nombre,data,crc,bytes} of entries){const n=Buffer.from(nombre),l=Buffer.alloc(30),c=Buffer.alloc(46);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt16LE(0x800,6);l.writeUInt16LE(8,8);l.writeUInt32LE(crc,14);l.writeUInt32LE(data.length,18);l.writeUInt32LE(bytes,22);l.writeUInt16LE(n.length,26);locales.push(l,n,data);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(8,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(bytes,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);centrales.push(c,n);offset+=30+n.length+data.length;}
 const central=Buffer.concat(centrales),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(central.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...locales,central,e]);
}
function entrada(nombre,b){const raw=Buffer.isBuffer(b)?b:Buffer.from(b);return {nombre,crc:crc32(raw),bytes:raw.length,data:deflateRawSync(raw)};}
export function zip(archivos){let total=0;const nombres=new Set(),out=[];for(const [nombre,b] of archivos){if(!/^[A-Za-z0-9_.-]+$/.test(nombre)||nombres.has(nombre))throw Error('Nombre ZIP incompatible.');nombres.add(nombre);total+=Buffer.byteLength(b);if(total>100*1024*1024)throw Error('Reporte demasiado grande.');out.push(entrada(nombre,b));}return empaquetar(out);}
// Hojas comprimidas por bloques; SKU, series y decimales se conservan como texto.
async function comprimirHoja(filas,nombre,formato=false,analisis=false,marca=false,logo=false,detalle=false){
 const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',z=createDeflateRaw(),parts=[];let crc=0,bytes=0;
 const terminado=new Promise((resolve,reject)=>{z.on('data',b=>parts.push(b));z.once('end',resolve);z.once('error',reject);});terminado.catch(()=>{});
 async function escribir(s){const b=Buffer.from(s);bytes+=b.length;if(bytes>256*1024*1024){z.destroy();throw Error('Reporte demasiado grande.');}crc=crc32(b,crc);if(!z.write(b))await once(z,'drain');}
 const columna=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
 const planilla=filas[0]?.[5]==='ABC'&&filas[0]?.[6]==='PRODUCTO';
 const ancho=filas.reduce((n,r)=>Math.max(n,r.length),1);
 await escribir(xml+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'+(formato?'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>'+Array.from({length:ancho},(_,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(detalle?([3,4,5,7,8].includes(i)?21:i===0?3:[1,6,11].includes(i)?34:16):analisis?([0,5,10].includes(i)?3:[1,6,11].includes(i)?36:14):i===7?44:i===25||i===26||i===27?28:18)+'" customWidth="1"/>').join('')+'</cols>':'')+'<sheetData>');
 let lote='';for(const [i,r]of filas.entries()){lote+='<row r="'+(i+1)+'"'+(formato?' ht="'+(i?(detalle&&i>=12?18:planilla?22:30):logo?76:44)+'" customHeight="1"':'')+'>'+r.map((c,j)=>{
 const especial=estiloLibro(i,j,c,filas.length-1,detalle,planilla);
 const estilo=especial!=null?' s="'+especial+'"':formato?' s="'+(i===0||analisis&&i===20?1:analisis&&i===9?4:marca&&i%2===0?5:2)+'"':'';
 const ref=' r="'+columna(j)+(i+1)+'"';
 if(planilla&&(c==null||c===''))return '<c'+ref+estilo+'/>';
 if(((detalle&&((i>11&&[3,4].includes(j))||(i>=6&&i<=8&&j%5>=2)))||(planilla&&i&&[16,21,22,23,24].includes(j)))&&/^-?\d+(?:\.\d+)?$/.test(String(c))&&String(c).replace(/\D/g,'').length<=15)return '<c'+ref+estilo+' t="n"><v>'+enc(c)+'</v></c>';
 if(formato&&c&&typeof c==='object'&&typeof c.formula==='string')return '<c'+ref+estilo+' t="'+(/^-?\d+(?:\.\d+)?$/.test(String(c.valor))?'n':'str')+'"><f>'+enc(c.formula)+'</f><v>'+enc(c.valor)+'</v></c>';
 if(formato&&c&&typeof c==='object'&&typeof c.numero==='string'&&/^-?\d+(?:\.\d+)?$/.test(c.numero))return '<c'+ref+' s="3" t="n"><v>'+enc(c.numero)+'</v></c>';
 return '<c'+ref+estilo+' t="inlineStr"><is><t xml:space="preserve">'+enc(c)+'</t></is></c>';
 }).join('')+'</row>';if(Buffer.byteLength(lote)>=65536){await escribir(lote);lote='';}}
 await escribir(lote+'</sheetData>'+(formato?'<sheetProtection sheet="1" objects="1" scenarios="1" autoFilter="0" selectLockedCells="0"/>'+ (detalle?'<autoFilter ref="B12:'+columna(filas[11].length-1)+Math.max(12,filas.length-1)+'"/><mergeCells count="8">'+[1,2,3,4,11].map(n=>'<mergeCell ref="B'+n+':O'+n+'"/>').join('')+'<mergeCell ref="D7:E7"/><mergeCell ref="I7:J7"/><mergeCell ref="N7:O7"/></mergeCells>':'<autoFilter ref="A1:'+columna(ancho-1)+Math.max(1,filas.length)+'"/>'+(analisis?'<mergeCells count="5">'+[1,2,3,4,28].map(n=>'<mergeCell ref="B'+n+':O'+n+'"/>').join('')+'</mergeCells>':''))+'<printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="8" orientation="landscape" fitToWidth="1" fitToHeight="0"/>':'')+(logo?'<drawing r:id="rLogo"/>':'')+'</worksheet>');z.end();await terminado;return {nombre,data:Buffer.concat(parts),crc,bytes};
}
export async function xlsx(filas,nombre='INVENTARIOS'){return xlsxLibro([{nombre,filas}]);}
export async function xlsxLibro(hojas,{marca=false,logo=null}={}){
 const inventario=hojas[0]?.nombre==='ANALISIS';if(inventario){marca=true;logo??=await readFile(new URL('../../public/itsa-marca.png',import.meta.url));}
 if(!Array.isArray(hojas)||!hojas.length||hojas.length>12)throw Error('Libro incompatible.');const nombres=new Set(),xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',datos=[];
 for(const [i,h]of hojas.entries()){if(typeof h.nombre!=='string'||!h.nombre||h.nombre.length>31||/[\\/?*:[\]]/.test(h.nombre)||nombres.has(h.nombre.toUpperCase())||!Array.isArray(h.filas))throw Error('Nombre de hoja incompatible.');nombres.add(h.nombre.toUpperCase());datos.push(await comprimirHoja(h.codigos?analisisExcel(h):h.filas,'xl/worksheets/sheet'+(i+1)+'.xml',h.formato,h.nombre==='ANALISIS',marca,!!logo&&i===0,!!h.codigos));}
 const files=[entrada('[Content_Types].xml',xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+ (logo?'<Default Extension="png" ContentType="image/png"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>':'')+'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+hojas.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'),entrada('_rels/.rels',xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),entrada('xl/workbook.xml',xml+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+hojas.map((h,i)=>'<sheet name="'+enc(h.nombre)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr calcMode="manual" fullCalcOnLoad="0"/></workbook>'),entrada('xl/_rels/workbook.xml.rels',xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+'<Relationship Id="rStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'+hojas.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'</Relationships>'),entrada('xl/styles.xml',xml+'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.#########"/></numFmts><fonts count="9"><font><sz val="10"/><name val="'+(marca?'Schibsted Grotesk':'Calibri')+'"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="10"/><name val="'+(marca?'Schibsted Grotesk':'Calibri')+'"/></font><font><b/><sz val="24"/><color rgb="'+(marca?'FF1C58D7':'FF356854')+'"/><name val="'+(marca?'Schibsted Grotesk':'Calibri')+'"/></font>'+fuentes+'</fonts><fills count="22"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="'+(marca?'FF1C58D7':'FF356854')+'"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F5FC"/></patternFill></fill>'+rellenos+'</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF94A9BE"/></left><right style="thin"><color rgb="FF94A9BE"/></right><top style="thin"><color rgb="FF94A9BE"/></top><bottom style="thin"><color rgb="FF94A9BE"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="24"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="3" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>'+formatos+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'),...datos];if(logo){
 // B1 en análisis, centrado verticalmente en los 76 puntos de la cabecera.
 const ancla=inventario?{col:1,x:30,y:19}:{col:2,x:10,y:10};
 const desde='<xdr:from><xdr:col>'+ancla.col+'</xdr:col><xdr:colOff>'+ancla.x*9525+'</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>'+ancla.y*9525+'</xdr:rowOff></xdr:from>';
 files.push(entrada('xl/media/logo.png',logo),entrada('xl/worksheets/_rels/sheet1.xml.rels',xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>'),entrada('xl/drawings/_rels/drawing1.xml.rels',xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rImg" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/></Relationships>'),entrada('xl/drawings/drawing1.xml',xml+'<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><xdr:oneCellAnchor>'+desde+'<xdr:ext cx="1914525" cy="600075"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Itsanet"/><xdr:cNvPicPr/></xdr:nvPicPr><xdr:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rImg"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>'));
 }return empaquetar(files);
}
