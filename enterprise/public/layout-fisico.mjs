/** Geometría física: unidades de catálogo en cm, posiciones del layout en m.
 * Nunca transforma el nombre, stock o las capturas del inventario. */
const cmp=new Intl.Collator('es',{numeric:true}).compare;
const txt=x=>String(x??'').trim().toUpperCase();
export function identificarEstructura(p){
 const parts=txt(p.posicion).split('-'),nave=txt(p.bodega||parts[0]),literal=txt(p.calle||parts[1]),tipoOriginal=txt(p.tipo||p.descripcion||p.origen?.datos?.TIPO_POS),mz=['MZ','MZJV'].includes(nave),m=mz?/^([12])(.+)$/.exec(literal):null;
 if(p.sede==='GYE')return {nave,literal,literalBase:literal,piso:1,tipoVisual:tipoOriginal||'SIN_ASIGNAR_TIPO',tipoOriginal,seguridad:nave.endsWith('JV'),columna:txt(p.columna||parts[2]),nivel:txt(p.nivel||parts[3]),gaveta:tipoOriginal==='GAVETA'?txt(p.profundidad||parts.slice(4).join('-')):''};
 const piso=nave==='MZJV'?2:m?Number(m[1]):1,literalSinPiso=m?m[2]:literal;
 let tipo=tipoOriginal;if(mz&&/[A-Z]G$/.test(literalSinPiso))tipo='GAVETA';if(nave==='MZJV')tipo=tipoOriginal||'RACK_LIVIANO';if(nave==='BM'&&/^[ABC][12]$/.test(literal))tipo='ESTANTERIA';
 if(tipo==='PISO'||/^(?:TRAN[S]?[_-]?ING(?:RESO)?|BPA|BPB|PISO)/.test(txt(p.posicion)))tipo='PISO';
 const gaveta=tipo==='GAVETA',base=gaveta&&literalSinPiso.length>1&&literalSinPiso.endsWith('G')?literalSinPiso.slice(0,-1):literalSinPiso;
 return {nave,literal,literalBase:base,piso,tipoVisual:tipo||'SIN_ASIGNAR_TIPO',tipoOriginal,seguridad:nave.endsWith('JV'),columna:txt(p.columna||parts[2]),nivel:txt(p.nivel||parts[3]),gaveta:gaveta?txt(p.profundidad||parts.slice(4).join('-')):''};
}
export function validarPerfilLayout(p){
 if(!p||p.formato!=='ims-layout-fisico-v1'||p.sede!=='UIO'||p.almacen!=='CD_QUITO1'||!Array.isArray(p.racks)||p.racks.length>200||!Array.isArray(p.zonas)||p.zonas.length>100)throw Error('Layout físico incompatible.');
 for(const k of ['ancho','fondo','alturaEntrepiso'])if(!Number.isFinite(p[k])||p[k]<=0||p[k]>1000)throw Error('Dimensión del layout incompatible.');
 if(typeof p.nombre!=='string'||!p.nombre||p.nombre.length>255||!/^[a-f0-9]{64}$/.test(p.sha256Pdf))throw Error('Identificación del plano incompatible.');
 const keys=new Set();for(const r of p.racks){if(!/^[A-Z0-9]+$/.test(r.nave)||!/^[A-Z0-9]+$/.test(r.literal)||!['X','Y'].includes(r.eje)||![1,2].includes(r.piso)||!Number.isFinite(r.x)||!Number.isFinite(r.y)||Math.min(r.x,r.y)<0||r.x>p.ancho||r.y>p.fondo)throw Error('Ancla del layout incompatible.');const k=[r.nave,r.literal,r.piso].join(':');if(keys.has(k))throw Error('Ancla duplicada.');keys.add(k);}
 for(const z of p.zonas)if(typeof z.nombre!=='string'||z.nombre.length>150||!['x','y','ancho','fondo'].every(k=>Number.isFinite(z[k])&&z[k]>=0)||z.x+z.ancho>p.ancho+.01||z.y+z.fondo>p.fondo+.01)throw Error('Zona del layout incompatible.');
 return structuredClone(p);
}
const claveCol=r=>r.tipoVisual==='PISO'?r.posicion:(r.columna||r.posicion)+(r.tipoVisual!=='GAVETA'&&r.profundidad?':'+r.profundidad:'');
const max=(a,f,def=0)=>a.reduce((m,x)=>Math.max(m,f(x)),def);
function prepararProvisionales(grupos,plano,anclas){
 const bloques=new Map(),resultado=new Map();
 for(const [key,rows]of grupos){const p=rows[0];if(p.sede==='UIO'&&p.almacen==='CD_QUITO1'&&anclas.has([p.nave,p.literalBase,p.piso].join(':')))continue;if(rows.every(r=>r.tipoVisual==='SIN_ASIGNAR_TIPO')){resultado.set(key,{x:0,y:0,eje:'Y',piso:p.piso});continue;}const k=JSON.stringify([p.sede,p.almacen,p.nave]);if(!bloques.has(k))bloques.set(k,[]);bloques.get(k).push([key,rows]);}
 let origen=plano?plano.ancho+10:0;
 for(const [,gs]of [...bloques].sort(([a],[b])=>cmp(a,b))){const literales=[...new Set(gs.map(([,r])=>r[0].literalBase))].sort((a,b)=>{const aa=/^[A-Z]+$/.test(a),bb=/^[A-Z]+$/.test(b);return aa&&bb?a.length-b.length||cmp(a,b):aa!==bb?(aa?-1:1):cmp(a,b);}),prof=max(gs,([,r])=>max(r,p=>Math.min(...p.dimensionesCm.slice(0,2))/100),1);let ancho=0;
  for(const [key,rs]of gs){const l=rs[0].literalBase,indice=literales.indexOf(l);const x=indice===0?0:prof+2.4+Math.floor((indice-1)/2)*(2*prof+.12+2.4)+((indice-1)%2)*(prof+.12);resultado.set(key,{x:origen+x,y:3,eje:'Y',piso:rs[0].piso});ancho=Math.max(ancho,x+prof);}
  origen+=ancho+10;
 }
 return resultado;
}
// Corrección visual del mezzanine: mantiene A contra pared y
// parejas B-C, D-E… en ambos pisos. MZJV y MZ pertenecen a la misma secuencia.
// El ancho calculado del pasillo no sustituye una medición física.
function anclasMezzanine(plano,grupos,anclas,avisos){
 if(!plano)return;
 for(const piso of [1,2]){
  const racks=plano.racks.filter(r=>['MZ','MZJV'].includes(r.nave)&&r.piso===piso&&/^[A-Z]$/.test(r.literal)).sort((a,b)=>cmp(a.literal,b.literal));
  if(racks.length<2||racks[0].literal!=='A')continue;
  const a=racks[0],trans=a.eje==='X'?'y':'x',long=a.eje==='X'?'x':'y';
  // No reinterpretar perfiles con secuencias incompletas o varias alineaciones.
  if(racks.some((r,i)=>r.literal!==String.fromCharCode(65+i)||r.eje!==a.eje||Math.abs(r[long]-a[long])>.001))continue;
  const profundidades=racks.map(r=>{
   const filas=[...grupos.values()].flatMap(rs=>rs.filter(p=>p.sede===plano.sede&&p.almacen===plano.almacen&&p.nave===r.nave&&p.piso===piso&&p.literalBase===r.literal&&p.tipoVisual!=='GAVETA'&&p.tipoVisual!=='SIN_ASIGNAR_TIPO'));
   return max(filas,p=>Math.min(...p.dimensionesCm.slice(0,2))/100);
  });
  const conocidas=profundidades.filter(p=>p>0);if(!conocidas.length)continue;
  const estimada=Math.max(...conocidas),prof=profundidades.map(p=>p||estimada);
  const extremo=racks.at(-1)[trans]+prof.at(-1),ancho=extremo-a[trans],pasillos=Math.floor(racks.length/2),pasilloCalculado=(ancho-prof.reduce((n,p)=>n+p,0))/pasillos;
  const pasillo=Math.max(1.2,pasilloCalculado);
  if(!Number.isFinite(pasilloCalculado)||pasilloCalculado<=0){avisos.push({piso,codigo:'MEZZANINE_SIN_ESPACIO_PARA_PASILLOS'});continue;}
  let posicion=a[trans];
  for(const [i,r]of racks.entries()){
   if(i)posicion+=prof[i-1]+(i%2===1?pasillo:0);
   anclas.set([r.nave,r.literal,piso].join(':'),{...r,[trans]:posicion,frenteSigno:i%2===0?1:-1,distribucionMezzanine:true,pasilloVisualCm:pasillo*100});
  }
  avisos.push({piso,codigo:'MEZZANINE_PASILLOS_VISUALES',pasilloCm:pasillo*100,ampliacionVisual:pasillo>pasilloCalculado,profundidadesEstimadas:profundidades.some(p=>!p)});
 }
}
export function aplicarLayoutFisico(modelo,perfil=null){
 const plano=perfil?validarPerfilLayout(perfil):null,ps=modelo.posiciones.map(p=>({...p,...identificarEstructura(p),dimensionesCm:[...p.dimensionesCm]})),grupos=new Map(),anclas=new Map(plano?.racks.map(r=>[[r.nave,r.literal,r.piso].join(':'),r])||[]),marcos=[],zonas=plano?.zonas.map(z=>({...z}))||[],avisos=[];
 for(const p of ps){if(p.origenGeometria==='EXPLICITA')continue;const gk=JSON.stringify([p.sede,p.almacen,p.nave,p.literalBase,p.piso]);if(!grupos.has(gk))grupos.set(gk,[]);grupos.get(gk).push(p);}
 anclasMezzanine(plano,grupos,anclas,avisos);
 const provisionales=prepararProvisionales(grupos,plano,anclas);
 for(const [key,rows]of [...grupos].sort(([a],[b])=>cmp(a,b))){const ref=rows[0],tipos=rows.filter(r=>r.tipoVisual!=='GAVETA'),ligero=['MZ','MZJV'].includes(ref.nave)||rows.some(r=>r.tipoVisual==='RACK_LIVIANO'),est=rows.every(r=>r.tipoVisual==='ESTANTERIA'),baseSpan=max(tipos,r=>Math.max(...r.dimensionesCm.slice(0,2))/100)||(ligero?2.4:est?1:1.2),baseProf=max(tipos,r=>Math.min(...r.dimensionesCm.slice(0,2))/100)||(ligero?.6:est?.4:1),h=max(tipos,r=>r.dimensionesCm[2]/100)||(ligero?.6:est?.35:1.35),columnas=[...new Set(rows.map(claveCol))].sort(cmp),anchos=new Map(),cols=new Map();
  // En BM la numeración desciende desde empaquetado hacia el fondo.
  if(ref.sede==='UIO'&&ref.almacen==='CD_QUITO1'&&ref.nave==='BM'&&!ligero&&!est)columnas.reverse();
  for(const c of columnas){const rs=rows.filter(r=>claveCol(r)===c);anchos.set(c,max(rs.filter(r=>r.tipoVisual!=='GAVETA'),r=>Math.max(...r.dimensionesCm.slice(0,2))/100,baseSpan));}
  let total=0;for(const c of columnas){cols.set(c,total);total+=anchos.get(c);}
  let a=ref.sede==='UIO'&&ref.almacen==='CD_QUITO1'?anclas.get([ref.nave,ref.literalBase,ref.piso].join(':')):null;
  const anclado=!!a;
  if(!a){a=provisionales.get(key);avisos.push({grupo:key,codigo:'SIN_ANCLA_EN_PLANO'});let distancia=0;for(const [i,c]of columnas.entries()){if(i&&i%12===0)distancia+=2.4;cols.set(c,distancia);distancia+=anchos.get(c);}total=distancia;}
  const zBase=ref.piso===2?(plano?.alturaEntrepiso||2.1):0,medidasCol=[];
  for(const c of columnas){const cr=rows.filter(r=>claveCol(r)===c),nivelMax=max(cr,r=>r.tipoVisual==='SIN_ASIGNAR_TIPO'?1:/^\d+$/.test(r.nivel)?Number(r.nivel):1,1),w=anchos.get(c),porFila=Math.max(1,Math.floor(w/.29)),alturas=Array.from({length:nivelMax},()=>h),limitePiso=plano?.alturaEntrepiso||2.1;
   if(['MZ','MZJV'].includes(ref.nave)&&h>=.6){let exceso=alturas.reduce((a,b)=>a+b,0)-limitePiso;for(let n=nivelMax-1;n>=0&&exceso>.001;n--){const gs=cr.filter(p=>p.tipoVisual==='GAVETA'&&Number(p.nivel)===n+1),necesario=max(gs,p=>{const cap=Math.max(1,Math.floor(w/(p.dimensionesCm[1]/100)));return Math.ceil(Math.max(1,Number(p.gaveta)||1)/cap)*p.dz;});const candidatas=[.3,.4].filter(v=>v>=necesario-.001&&v<alturas[n]-.001),objetivo=alturas[n]-exceso,preferidas=candidatas.filter(v=>v<=objetivo+.001),nueva=preferidas.length?Math.max(...preferidas):candidatas.length?Math.min(...candidatas):alturas[n];exceso-=alturas[n]-nueva;alturas[n]=nueva;}}
   const bases=alturas.map((_,i)=>alturas.slice(0,i).reduce((a,b)=>a+b,0));
   for(const p of cr){let span=Math.max(...p.dimensionesCm.slice(0,2))/100,prof=Math.min(...p.dimensionesCm.slice(0,2))/100,ox=0,oz=0;const nivel=p.tipoVisual==='SIN_ASIGNAR_TIPO'?1:/^\d+$/.test(p.nivel)?Math.max(1,Number(p.nivel)):1;
    if(p.tipoVisual==='GAVETA'){span=p.dimensionesCm[1]/100;prof=p.dimensionesCm[0]/100;const n=/^\d+$/.test(p.gaveta)?Math.max(1,Number(p.gaveta)):1,cap=Math.max(1,Math.floor(w/span));ox=((n-1)%cap)*span;oz=Math.floor((n-1)/cap)*p.dz;if(oz+p.dz>alturas[nivel-1]+.001){p.incompatibleHueco=true;avisos.push({posicion:p.posicion,codigo:'GAVETAS_SUPERAN_HUECO'});}}
    const u=cols.get(c)+ox,v=0;p.ejeEstructura=a.eje;if(a.distribucionMezzanine){p.frenteSigno=a.frenteSigno;p.distribucionMezzanine=true;p.pasilloVisualCm=a.pasilloVisualCm;}p.frenteEstructura={x:a.x+(a.eje==='X'?cols.get(c):0),y:a.y+(a.eje==='Y'?cols.get(c):0),dx:a.eje==='X'?w:baseProf,dy:a.eje==='Y'?w:baseProf};p.x=a.x+(a.eje==='X'?u:v);p.y=a.y+(a.eje==='X'?v:u);p.dx=a.eje==='X'?span:prof;p.dy=a.eje==='X'?prof:span;p.z=zBase+bases[nivel-1]+oz;p.dz=p.dimensionesCm[2]/100;if(p.tipoVisual!=='GAVETA'&&alturas[nivel-1]<p.dz-.001){p.dz=alturas[nivel-1];p.alturaHuecoVisualCm=p.dz*100;p.alturaVisualProvisional=true;avisos.push({posicion:p.posicion,codigo:'ALTURA_SUPERIOR_AJUSTADA_PROVISIONAL'});}if(['MZ','MZJV'].includes(p.nave)&&p.z+p.dz-zBase>(plano?.alturaSegundaPlanta||plano?.alturaEntrepiso||2.1)+.001){p.incompatibleAltura=true;avisos.push({posicion:p.posicion,codigo:'ALTURA_SUPERA_PISO_MEZZANINE'});}p.layoutGrupo=key;p.origenGeometria=anclado?'PLANO_PDF_CM':'DISTRIBUCION_PROVISIONAL_CM';p.contenedor=p.tipoVisual!=='GAVETA'&&cr.some(r=>r.tipoVisual==='GAVETA'&&r.nivel===p.nivel);
    if(p.tipoVisual==='PISO'){p.z=zBase;p.areaPiso=true;}
   }
   const altoMarco=['MZ','MZJV'].includes(ref.nave)?Math.min(limitePiso,alturas.reduce((a,b)=>a+b,0)):alturas.reduce((a,b)=>a+b,0);medidasCol.push({codigo:c,inicio:cols.get(c),ancho:w,alto:altoMarco,niveles:bases.filter(z=>z<altoMarco-.001)});
  }
  marcos.push({id:key,nave:ref.nave,literal:ref.literalBase,piso:ref.piso,seguridad:ref.seguridad,x:a.x,y:a.y,z:zBase,eje:a.eje,ancho:total,profundidad:baseProf,alto:max(medidasCol,r=>r.alto),columnas:medidasCol,tipo:rows.every(p=>p.tipoVisual==='SIN_ASIGNAR_TIPO')?'SIN_ASIGNAR_TIPO':rows.every(p=>p.tipoVisual==='PISO')?'PISO':est?'ESTANTERIA':ligero?'RACK_LIVIANO':'RACK',provisional:!anclado});
 }
 // Extiende solo las plataformas visuales de mezzanine que contenían estas
 // anclas. El plano guardado se conserva; el recorrido sigue la geometría dibujada.
 for(const zona of zonas.filter(z=>/MEZZ|JAULA/i.test(z.nombre))){
  const original={...zona};
  for(const m of marcos.filter(m=>m.piso===2&&['MZ','MZJV'].includes(m.nave))){
   const a=plano?.racks.find(r=>r.nave===m.nave&&r.literal===m.literal&&r.piso===m.piso);
   if(!a||!anclas.get([m.nave,m.literal,m.piso].join(':'))?.distribucionMezzanine||a.x<original.x||a.y<original.y||a.x>original.x+original.ancho||a.y>original.y+original.fondo)continue;
   zona.ancho=Math.max(zona.ancho,m.x+(m.eje==='X'?m.ancho:m.profundidad)+.6-zona.x);
   zona.fondo=Math.max(zona.fondo,m.y+(m.eje==='Y'?m.ancho:m.profundidad)+.6-zona.y);
  }
 }
 const incompatibles=ps.filter(p=>p.incompatibleHueco||p.incompatibleAltura),pasoX=max(incompatibles,p=>p.dx)+.3,pasoY=max(incompatibles,p=>p.dy)+.3;let fuera=0;for(const p of incompatibles){p.x=(plano?.ancho||25)+8+(fuera%12)*pasoX;p.y=(plano?.fondo||100)+8+Math.floor(fuera/12)*pasoY;p.z=0;p.layoutGrupo='GAVETAS_PARA_REVISION';p.origenGeometria='DISTRIBUCION_PROVISIONAL_CM';fuera++;}
 // Una ubicación sin tipo físico no permite inferir una estructura vertical de su código.
 const sinTipo=ps.filter(p=>p.tipoVisual==='SIN_ASIGNAR_TIPO'&&p.origenGeometria!=='EXPLICITA'),sx=max(sinTipo,p=>p.dx)+.4,sy=max(sinTipo,p=>p.dy)+.4;
 for(const [i,p]of sinTipo.entries()){p.x=(plano?.ancho||25)+160+(i%20)*sx;p.y=Math.floor(i/20)*sy;p.z=0;p.estructuraSinConfirmar=true;p.layoutGrupo='TIPO_FISICO_PARA_REVISION';p.origenGeometria='DISTRIBUCION_PROVISIONAL_CM';avisos.push({posicion:p.posicion,codigo:'TIPO_FISICO_NO_CONFIRMADO'});}
 const limites=ps.reduce((b,p)=>({minX:Math.min(b.minX,p.x),minY:Math.min(b.minY,p.y),minZ:0,maxX:Math.max(b.maxX,p.x+p.dx),maxY:Math.max(b.maxY,p.y+p.dy),maxZ:Math.max(b.maxZ,p.z+p.dz)}),{minX:0,minY:0,maxX:plano?.ancho||0,maxY:plano?.fondo||0,maxZ:0});
 return {...modelo,version:'ims-layout-fisico-v3',pasilloProvisionalCm:240,cruceProvisionalCadaColumnas:12,posiciones:ps,marcos,zonas,plano,avisos,limites,excluidas:modelo.excluidas.map(p=>({...p,...identificarEstructura(p)}))};
}

// Solo mobiliario contextual: nunca agrega existencias ni modifica el catálogo.
export function marcosParaInventario(modelo,solicitadas){
 const salida=[];
 for(const m of modelo.marcos){
  const ps=solicitadas.filter(p=>p.layoutGrupo===m.id&&p.frenteEstructura),activos=new Map();
  for(const p of ps){const inicio=m.eje==='X'?p.frenteEstructura.x-m.x:p.frenteEstructura.y-m.y,idx=m.columnas.findIndex(c=>Math.abs(c.inicio-inicio)<.001);if(idx>=0)activos.set(idx,Math.max(activos.get(idx)||0,p.z+p.dz-m.z));}
  if(!activos.size)continue;const indices=[...activos.keys()].sort((a,b)=>a-b),primero=indices[0],ultimo=indices.at(-1),columnas=[];
  for(let i=primero;i<=ultimo;i++){const c=m.columnas[i];let alto=activos.get(i);if(alto===undefined){const antes=indices.filter(n=>n<i).at(-1),despues=indices.find(n=>n>i);alto=Math.min(activos.get(antes),activos.get(despues));}
   alto=Math.min(c.alto,alto);columnas.push({...c,alto,niveles:c.niveles?.filter(h=>h<alto-.001),contextual:!activos.has(i)});
  }
  salida.push({...m,columnas,alto:Math.max(...columnas.map(c=>c.alto))});
 }
 return salida;
}

// Vista de consulta: despliega los tramos en X; las coordenadas originales no se guardan.
export function layoutLineal(modelo,solicitadas,{compacto=false}={}){
 const marcos=marcosParaInventario(modelo,solicitadas).map(m=>compacto?{...m,columnas:m.columnas.filter(c=>!c.contextual)}:m),posiciones=[],nuevos=[];let siguienteX=0;
 for(const m of marcos){const x=siguienteX,inicios=new Map();let ancho=0;for(const c of m.columnas){inicios.set(c,ancho);ancho+=c.ancho;}
  nuevos.push({...m,x,y:0,eje:'X',ancho,columnas:m.columnas.map(c=>({...c,inicio:inicios.get(c)}))});
  for(const p of (compacto?solicitadas:modelo.posiciones).filter(p=>p.layoutGrupo===m.id)){const u=m.eje==='X'?p.x-m.x:p.y-m.y,v=m.eje==='X'?p.y-m.y:p.x-m.x,c=m.columnas.find(c=>u>=c.inicio-.001&&u<c.inicio+c.ancho-.001);if(!c)continue;const f=p.frenteEstructura,base=x+inicios.get(c);
   posiciones.push({...p,x:base+u-c.inicio,y:v,dx:m.eje==='X'?p.dx:p.dy,dy:m.eje==='X'?p.dy:p.dx,ejeEstructura:'X',frenteEstructura:f?{x:base,y:0,dx:m.eje==='X'?f.dx:f.dy,dy:m.eje==='X'?f.dy:f.dx}:null,origenGeometria:compacto?'VISTA_ALERTAS':'VISTA_LINEAL'});
  }siguienteX+=ancho+(compacto?.35:1.2);
 }
 // Posiciones sin marco (por ejemplo coordenadas explícitas) siguen disponibles.
 const ids=new Set(posiciones.map(p=>p.id));for(const p of solicitadas)if(!ids.has(p.id)){posiciones.push({...p,x:siguienteX,y:0,origenGeometria:compacto?'VISTA_ALERTAS':'VISTA_LINEAL'});siguienteX+=p.dx+(compacto?.35:1.2);}
 return {...modelo,posiciones,marcos:nuevos,zonas:[],plano:null,vistaLineal:true};
}
