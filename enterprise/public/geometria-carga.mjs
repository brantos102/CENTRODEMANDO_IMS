/** Representación ilustrativa del mobiliario, dentro de las medidas del catálogo.
 * Las cajas no representan unidades de stock. Solo se dibujan con ocupación confirmada. */
export function geometriaCarga(p,{ocupada=false,aContar=false,detalle=true}={}){
 const partes={estado:[],madera:[],carton:[],cinta:[],gaveta:[],metal:[]};
 if(![p.x,p.y,p.z,p.dx,p.dy,p.dz].every(Number.isFinite)||Math.min(p.dx,p.dy,p.dz)<=0)return partes;
 const poner=(tipo,x,y,z,dx,dy,dz)=>partes[tipo].push({x:p.x+x*p.dx,y:p.y+y*p.dy,z:p.z+z*p.dz,dx:dx*p.dx,dy:dy*p.dy,dz:dz*p.dz});
 // Una banda de estado deja visible la estructura; no rellena el hueco completo.
 poner('estado',.02,.005,.01,.96,.025,.055);
 // Marcador del trabajo asignado. No representa stock ni altera la ocupación SQL.
 if(aContar){
  const alto=p.tipoVisual==='GAVETA'?.25:.61;
  for(const x of [.07,.515])poner('estado',x,.09,.14,.415,.80,alto);
  for(const x of [.25,.695])poner('cinta',x,.09,.14+alto,.05,.80,.008);
  ocupada=false;
 }
 if(p.areaPiso||p.tipoVisual==='SIN_ASIGNAR_TIPO')return partes;
 if(p.tipoVisual==='GAVETA'){
  poner('gaveta',.04,.05,.04,.92,.90,.055); // fondo
  poner('gaveta',.04,.05,.09,.045,.90,.68);poner('gaveta',.915,.05,.09,.045,.90,.68);
  poner('gaveta',.085,.905,.09,.83,.045,.68);poner('gaveta',.085,.05,.09,.83,.045,.27); // frente rebajado
  poner('cinta',.35,.035,.18,.30,.012,.12); // portaetiqueta
 }else if(p.tipoVisual==='ESTANTERIA'){
  poner('metal',.02,.03,.015,.96,.94,.035);
 }else{
  // Patines y tablas con espacio de entrada para las uñas del montacargas.
  for(const x of [.04,.46,.88])poner('madera',x,.04,.015,.08,.92,.065);
  for(let j=0;j<5;j++)poner('madera',.025,.035+j*.19,.08,.95,.14,.035);
 }
 if(ocupada){
  const gaveta=p.tipoVisual==='GAVETA',nx=detalle?2:1,ny=gaveta?1:2,nz=gaveta||!detalle?1:2;
  const base=gaveta?.12:.14,alto=gaveta?.28:.72;
  for(let z=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){
   const X=.12+x*.76/nx,Y=.15+y*.70/ny,Z=base+z*alto/nz,dx=.76/nx-.035,dy=.70/ny-.035,dz=alto/nz-.025;
   poner('carton',X,Y,Z,dx,dy,dz);poner('cinta',X+dx*.43,Y,Z+dz,dx*.14,dy,.006);
  }
 }
 return partes;
}
