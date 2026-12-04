// La cifra y el detalle se construyen con las mismas asignaciones visibles.
export function agruparCarga(eventos){
 const personas=new Map();
 for(const e of eventos){
  if(e.eliminado||e.cerradoSinConsolidar||['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado))continue;
  const vistos=new Set();
  for(const q of e.equipo||[]){
   if(q.estado!=='ACTIVO'||!q.actor_id||vistos.has(q.actor_id))continue;
   vistos.add(q.actor_id);
   if(!personas.has(q.actor_id))personas.set(q.actor_id,{id:q.actor_id,nombre:q.nombre,tareas:[]});
   const persona=personas.get(q.actor_id);
   if(!persona.tareas.some(t=>t.evento.id===e.id))persona.tareas.push({evento:e,papel:e.responsable_id===q.actor_id?'RESPONSABLE':q.papel});
  }
 }
 return [...personas.values()].map(p=>({...p,tareas:p.tareas.sort((a,b)=>(a.evento.fecha_inicio||'').localeCompare(b.evento.fecha_inicio||'')||a.evento.titulo.localeCompare(b.evento.titulo))}))
  .sort((a,b)=>b.tareas.length-a.tareas.length||a.nombre.localeCompare(b.nombre,'es')||a.id.localeCompare(b.id));
}

export function pintarCarga({eventos,contenedor,detalle,verEvento,fmt,nodo,boton,enlace,tabla}){
 const cargas=agruparCarga(eventos);
 function abrir(persona){
  const d=nodo('div',undefined,'carga-detalle'),total=persona.tareas.length;
  d.append(nodo('p',`${total} ${total===1?'tarea asignada':'tareas asignadas'} · según la sede seleccionada.`, 'carga-resumen'),
   nodo('p','Asignaciones activas de responsable o apoyo. Se excluyen entregadas, canceladas y cerradas sin consolidar. Esta vista conserva la última consulta; ciérrala y actualiza las métricas para comprobar cambios.', 'leyenda'));
  const contenedorTabla=nodo('div',undefined,'scroll carga-tabla');
  tabla(contenedorTabla,['Cliente / tarea','Sede','Participación','Inicio / fin','Estado','Inventarios','Acción'],persona.tareas.map(({evento:e,papel})=>{
   const identidad=nodo('div'),estado=nodo('span',e.estado,'estado-pill'),archivos=nodo('div');
   identidad.append(nodo('strong',e.cliente),nodo('p',e.titulo));
   estado.dataset.estado=e.estado;
   for(const i of e.inventarios||[])archivos.append(enlace(i.codigo_operativo,'/ims?inventario='+encodeURIComponent(i.inventario_id)),nodo('br'));
   if(!archivos.children.length)archivos.textContent='Sin inventario vinculado';
   const revisar=boton('Revisar tarea',()=>verEvento(e,()=>abrir(persona)));
   revisar.dataset.eventoId=e.id;revisar.setAttribute('aria-label','Revisar tarea: '+e.titulo);
   return [identidad,e.sede,papel==='RESPONSABLE'?'Responsable':'Apoyo',fmt(e.fecha_inicio)+' / '+(e.fecha_fin?fmt(e.fecha_fin):'Sin fecha de fin'),estado,archivos,revisar];
  }));
  d.append(contenedorTabla);detalle('Tareas asignadas · '+persona.nombre,d);
 }
 contenedor.replaceChildren(...cargas.map(p=>{
  const b=boton('',()=>abrir(p),'carga-persona');b.dataset.cargaActor=p.id;
  b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-label',p.nombre+' · '+p.tareas.length+' tareas · Ver tareas asignadas');
  b.append(nodo('span',p.nombre),nodo('span',p.tareas.length+' '+(p.tareas.length===1?'tarea':'tareas'),'carga-cifra'));
  return b;
 }));
 if(!cargas.length)contenedor.append(nodo('p','Sin asignaciones activas.'));
}
