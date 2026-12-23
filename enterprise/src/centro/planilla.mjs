import {cantidadExportable} from '../../public/cantidades.mjs';
import {acumuladorWms,decimal,textoDecimal,resultadoWms} from '../dominio/analisis-wms.mjs';
export const HOJAS_PLANILLA=['ANALISIS','PLANILLA DE CONTEO FISICO','PLANILLA DE SERIES FISICAS','PLANILLA ALTERNA'];
// Fórmulas propias, nunca tomadas de texto ingresado por usuarios ni de las fuentes.
export function formulasConteo(tabla){return tabla.map((fila,i)=>{const r=[...fila];if(!i)return r;const n=i+1;
 // Excel y Sheets tienen 15 dígitos significativos: cantidades mayores conservan el resultado exacto como texto.
 if([16,21,22,23,24].some(j=>String(r[j]??'').replace(/[-.]/g,'').replace(/^0+/,'').length>15))return r;
 r[17]={formula:`IF(V${n}="","",IF(OR(W${n}="",X${n}="",V${n}=W${n}),V${n},X${n})+IF(Y${n}="",0,Y${n}))`,valor:r[17]};
 r[18]={formula:`IF(OR(R${n}="",Q${n}=""),"",IF(R${n}-Q${n}=0,"",R${n}-Q${n}))`,valor:r[18]==='0'?'':r[18]};
 r[19]={formula:`IF(OR(R${n}="",Q${n}=""),"",IF(R${n}=Q${n},"CORRECTO",IF(R${n}>Q${n},"SOBRANTE","FALTANTE")))`,valor:r[19]==='PENDIENTE'?'':r[19]};for(const j of [16,21,22,23,24])if(/^-?\d+(?:\.\d+)?$/.test(String(r[j])))r[j]={numero:String(r[j])};return r;});}
export function construirPlanilla(n,filas,tabla,series=[],alterna=[],{ciego=false}={}){
 const a=acumuladorWms();for(const f of filas)a.agregar(n.global?{...f,sku:f.sku?JSON.stringify([f.inventario_id,f.cliente_id,f.sku]):'',posicion:f.posicion?JSON.stringify([f.inventario_id,f.posicion]):''}:f);const k=a.terminar();
 const analisis=Array.from({length:28},()=>Array(15).fill(''));
 analisis[0][1]='ITSANET IMS · ANÁLISIS';analisis[1][1]=n.codigo_operativo;analisis[2][1]=n.sede+' · '+n.estado;analisis[3][1]=ciego?'Conteo ciego':'Resultados actuales · diferencias conservadas';analisis[5][1]='Líneas del inventario';analisis[5][2]=filas.length;analisis[6][1]='Líneas con C1';analisis[6][2]=filas.filter(f=>f.conteo_1!==null).length;
 if(filas.some(f=>f.resultado_series==='SERIES NO VALIDADAS'))analisis[4][1]='SERIES NO VALIDADAS · Ver observaciones de conteo por cantidad';
 const faltan={u:0n,refs:new Set(),pos:new Set()},sobran={u:0n,refs:new Set(),pos:new Set()};if(!ciego)for(const f of filas){if(f.categoria==='DIF_INV')continue;const r=resultadoWms(f),dest=r.resultado==='FALTANTE'?faltan:r.resultado==='SOBRANTE'?sobran:null;if(dest){const d=decimal(r.desfase);dest.u+=d<0n?-d:d;dest.refs.add(f.sku);dest.pos.add(f.posicion);}}
 for(const [col,titulo,total,validas,ef,falta,sobra]of [[1,'Unidades',k.kpis.uniTotal,k.kpis.uniValidadas,k.kpis.efectividadUnidades,textoDecimal(faltan.u),textoDecimal(sobran.u)],[6,'Referencias',k.kpis.refTotal,k.kpis.refValidadas,k.kpis.efectividadRef,faltan.refs.size,sobran.refs.size],[11,'Posiciones',k.kpis.posTotal,k.kpis.posValidadas,k.kpis.efectividadPos,faltan.pos.size,sobran.pos.size]]){
  analisis[8][col]='Efectividad '+titulo+' %';analisis[9][col]=ciego?'—':cantidadExportable(ef);analisis[11][col]='Faltantes';analisis[11][col+1]=ciego?'—':cantidadExportable(falta);analisis[12][col]='Sobrantes';analisis[12][col+1]=ciego?'—':cantidadExportable(sobra);
  analisis[20][col]=titulo;analisis[20][col+1]='Netos';analisis[21][col]=titulo+' totales a contar';analisis[21][col+1]=ciego?'—':cantidadExportable(total);analisis[21][col+2]='Diferencias';analisis[22][col]=titulo+' validadas';analisis[22][col+1]=ciego?'—':cantidadExportable(validas);analisis[22][col+2]='Faltantes';analisis[22][col+3]='Sobrantes';analisis[23][col]=titulo+' con diferencia';analisis[23][col+2]=ciego?'—':cantidadExportable(falta);analisis[23][col+3]=ciego?'—':cantidadExportable(sobra);analisis[24][col]='Efectividad del inventario %';analisis[24][col+1]=ciego?'—':cantidadExportable(ef);
 }
 analisis[27][1]='Copia de revisión protegida. C1, C2, C3 y ajustes se registran en IMS. Indicadores: reglas ITSANET IMS / WMS.';

 const porId=new Map(filas.map(f=>[f.id,f]));
 const sf=[['NO.','SERIE FISICA','VALIDADOR','PRODUCTO','POSICIÓN DEPOT','USUARIO / PICK'],...series.map((s,i)=>{const f=porId.get(s.linea_id);return [i+1,s.serie,f?'REGISTRADA':'PLANILLA ALTERNA',f?.sku||'',s.posicion,s.nombre];})];
 const alt=[['FECHA','ID','#','CÓDIGO DEL PRODUCTO','DESCRIPCIÓN DEL PRODUCTO','SERIE','LOTE','POSICION','CONTEO No. 1','CONTEO No. 2','CONTEO FINAL','OBSERVACION','JUSTIFICACIÓN'],...alterna.map((h,i)=>[h.creado_en,n.codigo_operativo,i+1,h.sku,h.descripcion,h.serie,h.lote,h.posicion,cantidadExportable(h.cantidad),'','',h.observacion,h.justificacion])];
 if(n.global){
  sf[0].push('INVENTARIO','CLIENTE');alt[0].push('CLIENTE');
  series.forEach((r,i)=>sf[i+1].push(r.codigo,r.cliente));
  alterna.forEach((r,i)=>{alt[i+1][1]=r.codigo;alt[i+1].push(r.cliente);});
 }
 return [analisis,ciego||n.global?tabla:formulasConteo(tabla),sf,alt].map((datos,i)=>({nombre:HOJAS_PLANILLA[i],filas:datos,formato:true,...(i===0&&!ciego?{codigos:resumenCodigos(filas),detalle:k.detalleEfectividad,global:!!n.global}:{})}));
}

// No compensar diferencias entre posiciones, ni mezclar clientes o inventarios.
export function resumenCodigos(filas){
 const grupos=new Map();
 for(const f of filas){
  if(!String(f.sku??'').trim()||String(f.categoria??'').trim().toUpperCase()==='DIF_INV')continue;
  const key=JSON.stringify([f.inventario_id,f.cliente_id,f.sku,f.unidad]);
  const a=grupos.get(key)??{codigo:f.codigo,cliente:f.cliente,sku:f.sku,unidad:f.unidad,abc:new Set(),fisico:0n,depot:0n,pendiente:false,falta:false,sobra:false,sinDepot:false};
  const r=resultadoWms(f);
  if(f.abc)a.abc.add(String(f.abc).trim().toUpperCase());
  a.pendiente||=r.resultado==='PENDIENTE';a.sinDepot||=decimal(f.depot)===null;
  a.falta||=r.resultado==='FALTANTE';a.sobra||=r.resultado==='SOBRANTE';
  a.fisico+=decimal(r.fisico)??0n;a.depot+=decimal(f.depot)??0n;grupos.set(key,a);
 }
 return [...grupos.values()].map(a=>({
  codigo:a.codigo,cliente:a.cliente,sku:a.sku,unidad:a.unidad,abc:[...a.abc].sort().join('/')||'—',
  fisico:a.pendiente?null:cantidadExportable(textoDecimal(a.fisico)),depot:a.sinDepot?null:cantidadExportable(textoDecimal(a.depot)),
  resultado:a.pendiente?'PENDIENTE':a.falta&&a.sobra?'DIFERENCIAS':a.falta?'FALTANTE':a.sobra?'SOBRANTE':'CORRECTO'
 })).sort((a,b)=>String(a.codigo??'').localeCompare(String(b.codigo??''))||a.abc.localeCompare(b.abc)||a.sku.localeCompare(b.sku,'es',{numeric:true}));
}
export function analisisExcel(hoja){
 const {codigos,filas:base,detalle,global}=hoja;
 const tabla=base.slice(0,4).map(r=>[...r]);
 const fila=()=>Array(15).fill('');
 tabla.push(fila(),...base.slice(20,25).map(r=>[...r]));
 const pct=(a,b)=>Number(b)?(Number(a)*100/Number(b)).toFixed(2)+' %':'—';
 for(const [j,d] of [[1,detalle.unidades],[6,detalle.referencias],[11,detalle.posiciones]]){
  tabla[8][j+1]=cantidadExportable(d.conDiferencia);
  tabla[9][j+1]=Number(tabla[9][j+1]).toFixed(2)+' %';
  tabla[9][j+2]=pct(d.faltantes,d.total);tabla[9][j+3]=pct(d.sobrantes,d.total);
 }
 tabla.push(['',base[4][1]||'Detalle por código · cantidades según el corte de IMS'],['','CÓDIGO','ABC','FÍSICO','DEPOT','VALIDACIÓN','UNI',...(global?['INVENTARIO','CLIENTE']:[])]);
 let fisico=0n,depot=0n,pendiente=false,sinDepot=false;
 for(const r of codigos){
  tabla.push(['',r.sku,r.abc,r.fisico??'—',r.depot??'—',r.resultado,r.unidad??'',...(global?[r.codigo,r.cliente]:[])]);
  pendiente||=r.fisico==null;sinDepot||=r.depot==null;
  fisico+=decimal(r.fisico)??0n;depot+=decimal(r.depot)??0n;
 }
 tabla.push(['','Total general','',pendiente?'Pendiente':cantidadExportable(textoDecimal(fisico)),sinDepot?'—':cantidadExportable(textoDecimal(depot))]);
 return tabla;
}
