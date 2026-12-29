// CSV textual: conserva SKU, ceros, celdas vacías y filas repetidas.
export function leerTablaCsv(text){
 if(typeof text!=='string'||text.length>24*1024*1024)throw Error('CSV demasiado grande.');
 text=text.replace(/^\uFEFF/,'').replace(/^(?:[ \t]*\r?\n)+/,'').replace(/^sep=[;,|\t]\r?\n/i,'');
 const primera=text.split(/\r?\n/,1)[0];
 const separador=primera.includes(';')?';':primera.includes('\t')?'\t':primera.includes('|')?'|':primera.includes(',')?',':'   ';
 const depot=['CODIGO_CLIENTE','CODIGO_PRODUCTO','CANTIDAD'].every(k=>primera.toUpperCase().split(separador).some(h=>h.trim().replace(/^"|"$/g,'')===k));
 const encabezados=primera.split(separador).map(k=>k.trim().replace(/^"|"$/g,'').toUpperCase());
 const textoDepot=()=>depot&&['DESCRIPCION_PRODUCTO','DESCRIPCION_CLIENTE','FAMILIA_DESCIPCION','FAMILIA_DESCRIPCION','DESCRIP_CAT_LOGICA'].includes(encabezados[row.length]);
 const ubicacion=()=> ' Registro '+(rows.length+1)+', columna '+(row.length+1)+'.';
 const rows=[];let row=[],cell='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){
   if(ch!=='"'){cell+=ch;continue;}
   if(text[i+1]==='"'){cell+='"';i++;continue;}
   if(textoDepot()&&i+1<text.length&&!text.startsWith(separador,i+1)&&!/[\r\n]/.test(text[i+1])){
    cell+=ch;continue;
   }
   quoted=false;closed=true;continue;
  }
  if(ch==='"'){
   // Un TXT de Depot puede indicar pulgadas en texto sin delimitar.
   // Conserva la comilla literal sin cambiar el tratamiento de campos entrecomillados.
   if(depot&&cell&&!closed){cell+=ch;continue;}
   if(cell||closed)throw Error('Comillas CSV inválidas.'+ubicacion());
   quoted=true;continue;}
  if(ch===separador||(separador==='   '&&text.startsWith(separador,i))){i+=separador.length-1;row.push(cell);cell='';closed=false;continue;}
  if(ch==='\n'||ch==='\r'){
   if(ch==='\r'&&text[i+1]==='\n')i++;
   row.push(cell);if(row.some(v=>v!==''))rows.push(row);row=[];cell='';closed=false;
  }else{if(closed)throw Error('Texto después de comillas CSV.'+ubicacion());cell+=ch;}
 }
 if(quoted)throw Error('Comillas CSV sin cerrar.'+ubicacion());
 row.push(cell);if(row.some(v=>v!==''))rows.push(row);
 if(rows.length<2||rows.length>100001)throw Error('El CSV debe tener cabecera y de 1 a 100.000 líneas.');
 return rows;
}
const camposDepot={
 codigo_producto:'sku',cantidad:'depot',descripcion_producto:'descripcion',posicion:'posicion',
 nro_serie:'serie',nro_lote:'lote',nro_despacho:'despacho',nro_partida:'partida',
 categoria_logica:'categoria',estado_mercaderia:'estado_mercancia',unidad_id:'unidad'
};
export function leerCsv(text,{codigosCliente=[]}={}){
 const rows=leerTablaCsv(text);
 const alias=new Map(Object.entries({
  codigo:'sku',codigo_producto:'sku',cod_producto:'sku',codigo_de_producto:'sku',codigo_sku:'sku',
  cantidad:'depot',stock:'depot',nro_serie:'serie',nro_lote:'lote',nro_despacho:'despacho',
  nro_partida:'partida',cat_log:'categoria',est_merc:'estado_mercancia',ubicacion:'posicion'
 }));
 const original=rows.shift().map(v=>{
  const k=v.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f.]/g,'').replace(/\s+/g,'_');
  return k;
 });
 if(original.includes('codigo_cliente')&&original.includes('codigo_producto')&&original.includes('cantidad')){
  if(original.some(k=>!k)||new Set(original).size!==original.length||original.some(k=>['cliente_id','sku','depot'].includes(k)))throw Error('Cabecera Depot ambigua.');
  const permitidos=new Set(codigosCliente.map(k=>k.trim().toUpperCase()).filter(Boolean));
  const indice=original.indexOf('codigo_cliente');
  const campos=Object.entries(camposDepot).map(([k,v])=>[original.indexOf(k),v]).filter(([i])=>i>=0);
  return rows.map((r,i)=>{
   if(r.length!==original.length)throw Error('Ancho distinto a la cabecera Depot en fila '+(i+2)+'. Exporta delimitado por tabulaciones o punto y coma.');
   if(!permitidos.has(r[indice].trim().toUpperCase()))throw Error('El código de cliente no corresponde a la cuenta y sede elegidas en fila '+(i+2));
   return Object.fromEntries(campos.map(([j,v])=>[v,r[j]]));
  });
 }
 const head=original.map(k=>alias.get(k)??k);
 if(new Set(head).size!==head.length||head.some(x=>!x)||!head.includes('sku')||!head.includes('depot'))throw Error('Cabeceras inválidas: requiere sku y depot, sin duplicados.');
 const permitidos=['cliente_id','sku','depot','descripcion','posicion','serie','lote','unidad','abc','despacho','partida','categoria','estado_mercancia'];
 if(head.some(h=>!permitidos.includes(h)))throw Error('Revisa las columnas fuera de la plantilla de stock. '+head.filter(h=>!permitidos.includes(h)).slice(0,8).join(', '));
 return rows.map((r,i)=>{if(r.length!==head.length)throw Error('Ancho distinto a la cabecera en fila '+(i+2));return Object.fromEntries(head.map((h,k)=>[h,r[k]]));});
}
export function cantidadCsv(v,formato){
 v=String(v).trim();
 if(formato==='coma_decimal'){
  if(!/^\d+(?:,\d{1,9})?$/.test(v))throw Error('Cantidad inválida para coma decimal. No admite separadores de miles.');v=v.replace(',','.');
 }else if(formato==='coma_miles'){
  if(!/^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.\d{1,9})?$/.test(v))throw Error('Agrupación de miles inválida.');v=v.replaceAll(',','');
 }else if(formato!=='punto_decimal')throw Error('Selecciona el formato de cantidades.');
 if(!/^\d+(?:\.\d{1,9})?$/.test(v))throw Error('Cantidad inválida: no se convierte texto o negativo a cero.');
 let [n,d='']=v.split('.');n=n.replace(/^0+(?=\d)/,'');if(n.length>21)throw Error('Cantidad fuera de precisión.');
 return n+'.'+d.padEnd(9,'0');
}
export function prepararCsv(text,{clienteId,formato,codigosCliente}){
 const registros=leerCsv(text,{codigosCliente});
 if(formato==='auto'){
  const cantidades=registros.map(r=>r.depot.trim());
  const opciones=['punto_decimal','coma_decimal','coma_miles'].filter(f=>cantidades.every(v=>{
   try{cantidadCsv(v,f);return true;}catch{return false;}
  }));
  if(!opciones.length)throw Error('Revisa CANTIDAD. El archivo contiene valores inválidos o formatos mezclados.');
  if(opciones.length>1&&cantidades.some(v=>v.includes(',')))throw Error('CANTIDAD admite dos interpretaciones. Elige coma decimal o coma de miles para continuar.');
  formato=opciones[0];
 }
 return registros.map((r,i)=>{
  let depot;
  try{depot=cantidadCsv(r.depot,formato);}catch(e){throw Error('Registro '+(i+1)+'. '+e.message);}
  if(!r.sku.trim())throw Error('Falta SKU en el registro '+(i+1));
  if(!['','0','N/A'].includes((r.serie??'').trim().toUpperCase())&&depot!=='1.000000000')throw Error('Una serie física requiere una unidad en el registro '+(i+1));
  return {numero:i+1,clienteId:r.cliente_id||clienteId,sku:r.sku.trim(),depot,
  ...Object.fromEntries(['descripcion','posicion','serie','lote','unidad','abc','despacho','partida','categoria'].map(k=>[k,r[k]??''])),estadoMercancia:r.estado_mercancia??''};});
}
export function sumaStock(rows){const sum=rows.reduce((s,r)=>s+BigInt(r.depot.replace('.','')),0n);return (sum/1000000000n)+'.'+String(sum%1000000000n).padStart(9,'0');}

// Solo diagnóstico: no fusiona códigos ni sustituye la aritmética decimal del stock.
export function diagnosticarStock(filas,solicitados=[]){
 const canon=v=>String(v??'').trim().toUpperCase(),pedidos=[...new Set(solicitados.map(canon).filter(Boolean))],map=new Map();
 for(const f of filas){const k=canon(f.sku);if(!map.has(k))map.set(k,{positivo:false,cero:false});const v=Number(f.depot);if(Number.isFinite(v)){if(v>0)map.get(k).positivo=true;if(v===0)map.get(k).cero=true;}}
 return {solicitados:pedidos,noEncontrados:pedidos.filter(k=>!map.has(k)),sinStock:pedidos.filter(k=>map.has(k)&&!map.get(k).positivo),variantes:[...map.keys()].filter(k=>!pedidos.includes(k)&&pedidos.some(p=>k.startsWith(p))).sort(),categorias:[...new Set(filas.map(f=>canon(f.categoria)))].sort(),estados:[...new Set(filas.map(f=>canon(f.estadoMercancia)))].sort()};
}
export function textoDiagnosticoStock(d){return ['SKU no encontrados: '+(d.noEncontrados.join(', ')||'ninguno'),'SKU sin stock positivo: '+(d.sinStock.join(', ')||'ninguno'),'Variantes detectadas: '+(d.variantes.join(', ')||'ninguna'),'Categorías lógicas: '+(d.categorias.map(v=>v||'Sin categoría').join(', ')||'sin datos'),'Estados de mercancía: '+(d.estados.map(v=>v||'Sin estado').join(', ')||'sin datos')].join('\n');}

// Cada campo usa coincidencia exacta. El vacío es un valor distinto del texto "SIN DATO".
export const camposAlcance={lote:'Lote',partida:'N.º partida',despacho:'N.º despacho',categoria:'Categoría lógica',estadoMercancia:'Estado de mercancía'};
const claveStock=v=>String(v??'').trim().toUpperCase();
export function opcionesAlcance(filas){
 return Object.fromEntries(Object.keys(camposAlcance).map(k=>[k,[...new Set(filas.map(f=>claveStock(f[k])))].sort()]));
}
export function filtrarAlcance(filas,filtros={}){
 if(!filtros||typeof filtros!=='object'||Array.isArray(filtros))throw Error('Filtros inválidos');
 const pruebas=Object.entries(filtros).map(([k,f])=>{
  if(!Object.hasOwn(camposAlcance,k)||!['incluir','excluir'].includes(f?.modo)||!Array.isArray(f.valores)||f.valores.length>500||!f.valores.every(v=>typeof v==='string'&&[...v].length<=255))throw Error('Filtro de stock inválido. Selecciona hasta 500 valores por campo.');
  if(!f.valores.length)return ()=>true;
  const valores=new Set(f.valores.map(claveStock));
  return fila=>valores.has(claveStock(fila[k]))===(f.modo==='incluir');
 });
 return filas.filter(f=>pruebas.every(p=>p(f))).map((f,i)=>({...f,numero:i+1}));
}

export function decodificarStock(buffer){
 const b=new Uint8Array(buffer);
 if(b[0]===255&&b[1]===254)return new TextDecoder('utf-16le',{fatal:true}).decode(b);
 if(b[0]===254&&b[1]===255)return new TextDecoder('utf-16be',{fatal:true}).decode(b);
 try{return new TextDecoder('utf-8',{fatal:true}).decode(b);}
 catch{return new TextDecoder('windows-1252').decode(b);}
}
export function codigosStock(filas){
 const codigos=new Set();
 for(const [i,f] of filas.entries()){
  const sku=f.sku.trim();
  if(!sku||/[\r\n\0]/.test(sku))throw Error('SKU vacío o inválido en el registro '+(i+1));
  codigos.add(sku);
 }
 return [...codigos];
}
export function csvCodigos(codigos){
 return '\uFEFFsku\r\n'+codigos.map(k=>{
  if(/^[\s]*[=+@-]/.test(k))throw Error('Hay códigos que Excel interpretaría como fórmulas. Usa la lista de texto.');
  return '"'+k.replaceAll('"','""')+'"';
 }).join('\r\n')+'\r\n';
}
