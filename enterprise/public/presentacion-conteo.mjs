const canon=v=>String(v).replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
const tiene=v=>v!==null&&v!==undefined&&v!=='';
export function estadoLinea(r){
 const [a,b,c]=[r.conteo_1,r.conteo_2,r.conteo_final];
 if(!tiene(a)&&(tiene(b)||tiene(c))||!tiene(b)&&tiene(c))return {codigo:'REVISAR',texto:'Revisar historial',clase:'revisar'};
 if(!tiene(a))return {codigo:'PENDIENTE',texto:'Falta contar',clase:'pendiente'};
 if(tiene(b)&&!tiene(c)&&canon(a)!==canon(b))return {codigo:'RECUENTO',texto:'Recuento pendiente',clase:'revisar'};
 if(['CORRECTO','FALTANTE','SOBRANTE'].includes(r.resultado))return {codigo:r.resultado,texto:({CORRECTO:'Correcto',FALTANTE:'Faltante',SOBRANTE:'Sobrante'})[r.resultado],clase:r.resultado.toLowerCase()};
 return {codigo:'REGISTRADO',texto:tiene(c)?'Conteos completos':'Conteo registrado',clase:'registrado'};
}
export function etiquetaEstado(r){const e=estadoLinea(r),span=document.createElement('span');span.className='estado-conteo estado-'+e.clase;span.dataset.estado=e.codigo;span.textContent=e.texto;return span;}
export function resumenConteo(box,t,{ciego=true}={}){
 box.replaceChildren();if(!t)return;const cols=[['lineas','Líneas'],['contadas','Con C1'],['pendientes','Falta contar'],['recuentos','Recuento pendiente'],...(!ciego?[['correctas','Correctas'],['diferencias','Con diferencia']]:[])];
 for(const [k,label]of cols){const d=document.createElement('div'),l=document.createElement('span'),v=document.createElement('strong');l.textContent=label;v.textContent=String(t[k]??0);d.dataset.resumenConteo=k;d.append(l,v);box.append(d);}
 const barra=document.createElement('progress');barra.max=Math.max(1,t.lineas||0);barra.value=t.contadas||0;barra.setAttribute('aria-label','Líneas con primer conteo confirmado');box.append(barra);
}

// Distancia de edición acotada. La banda evita construir una matriz por pareja.
export function distanciaSku(a,b){
 if(Math.abs(a.length-b.length)>5)return 6;
 let prev=Array.from({length:b.length+1},(_,i)=>i),cur=new Array(b.length+1);
 for(let i=1;i<=a.length;i++){
  const inicio=Math.max(1,i-5),fin=Math.min(b.length,i+5);
  cur[0]=i;if(inicio>1)cur[inicio-1]=6;
  let min=cur[0];
  for(let j=inicio;j<=fin;j++){
   cur[j]=Math.min(prev[j]+1,cur[j-1]+1,prev[j-1]+Number(a[i-1]!==b[j-1]));
   min=Math.min(min,cur[j]);
  }
  if(min>5)return 6;
  cur[fin+1]=6;[prev,cur]=[cur,prev];
 }
 return Math.min(6,prev[b.length]);
}
export function crucesSku(x,filas){
 if(!x.diferencia||!Number(x.diferencia))return [];
 const candidatos=[];
 for(const y of filas){
  if(y.unidad!==x.unidad||!y.diferencia||Math.sign(Number(x.diferencia))*Math.sign(Number(y.diferencia))!==-1)continue;
  const cambios=distanciaSku(x.sku,y.sku);
  if(cambios&&cambios<=5)candidatos.push({...y,cambios,compensa:x.diferencia.replace('-','')===y.diferencia.replace('-','')});
 }
 return candidatos.sort((a,b)=>Number(b.compensa)-Number(a.compensa)||a.cambios-b.cambios||a.sku.localeCompare(b.sku)).slice(0,3);
}

export function memoriaVista(actor,id,vista){
 const clave='ims.vista.2.'+actor+'.'+id+'.'+vista;
 return {
  leer(){try{return JSON.parse(localStorage.getItem(clave))||{};}catch{return {};}},
  guardar(datos){try{if(actor&&id)localStorage.setItem(clave,JSON.stringify(datos));}catch{}}
 };
}
export function coincideRuta(posicion,f){
 const partes=String(posicion||'').trim().toUpperCase().split('-');
 return ['nave','literal','columna','nivel'].every((k,i)=>!f[k]||partes[i]===f[k]);
}
export function filtrosRuta(inicial,cambiar){
 const caja=document.createElement('details'),titulo=document.createElement('summary'),grupo=document.createElement('div');
 caja.className='ims-ruta-filtros';caja.append(titulo,grupo);
 const entradas={},checks=[];
 for(const [i,label] of ['Nave','Literal','Columna','Nivel'].entries()){
  const l=document.createElement('label'),input=document.createElement('input'),k=label.toLowerCase();
  input.maxLength=24;input.placeholder=['BM','I','53','1'][i];input.value=String(inicial[k]||'').slice(0,24);
  entradas[k]=input;l.append(label,input);grupo.append(l);
 }
 const estados=document.createElement('fieldset'),leyenda=document.createElement('legend');
 leyenda.textContent='Resultados · sin marcar incluye todos';estados.append(leyenda);grupo.append(estados);
 for(const nombre of ['Pendiente','Correcto','Sobrante','Faltante']){
  const l=document.createElement('label'),c=document.createElement('input');
  c.type='checkbox';c.value=nombre.toUpperCase();c.checked=inicial.estados?.includes(c.value)||false;
  checks.push(c);l.append(c,nombre);estados.append(l);
 }
 function leer(){
  const f={};for(const [k,e] of Object.entries(entradas))if(e.value.trim())f[k]=e.value.trim().toUpperCase();
  const marcados=checks.filter(c=>c.checked&&!estados.hidden).map(c=>c.value);
  if(marcados.length)f.estados=marcados;
  return f;
 }
 function mostrar(){titulo.textContent=['Filtrar ubicación y resultados',...Object.values(leer()).flat()].join(' · ');}
 function aplicar(){mostrar();cambiar(leer());}
 const limpiar=document.createElement('button');limpiar.type='button';limpiar.textContent='Quitar filtros';
 limpiar.onclick=()=>{for(const e of Object.values(entradas))e.value='';for(const c of checks)c.checked=false;aplicar();};
 grupo.append(limpiar);grupo.onchange=aplicar;grupo.onkeydown=e=>{if(e.key==='Enter'&&e.target.type==='text'){e.preventDefault();e.target.blur();}};
 mostrar();return {caja,leer,desmarcar(){for(const c of checks)c.checked=false;mostrar();},visible(v){estados.hidden=!v;mostrar();},limpiar};
}
