import {normal} from './dominio.mjs';
const codigo=x=>normal(x).replace(/\s/g,'');
const unicos=(xs,k)=>[...new Map(xs.map(x=>[x[k],x])).values()];
// Proyección reversible. Conserva en SQL todos los eventos y sus auditorías.
export function conciliarAgenda(eventos,fuentes=[]){
 const clave=e=>JSON.stringify([e.sede,normal(e.cliente),normal(e.titulo)]);
 const indice=new Map();
 for(const f of fuentes){
  const k=clave(f);
  if(!indice.has(k))indice.set(k,[]);
  indice.get(k).push(f);
 }
 const es=eventos.map(e=>({...e,equipo:[...(e.equipo||[])],inventarios:[...(e.inventarios||[])],referenciasConservadas:[]}));
 for(const e of es){
  e.explicacionEstado='Estado registrado en IMS; la prioridad y la frecuencia no cambian el estado automáticamente.';
  const fs=(indice.get(clave(e))||[]).filter(f=>(Number(f.origen_fila)===Number(e.origen_fila)||f.fecha_inicio===e.fecha_inicio));
  if(fs.length===1){const f=fs[0];e.referenciaArchivo=f.referenciaArchivo||'';
   e.planificacionGoogle=Object.fromEntries(['mes','categoria','frecuencia','prioridad','observacion','fecha_inicio','fecha_fin','duracion','estado','responsable_nombre','origen_fila'].map(k=>[k,f[k]??null]));
   if(e.origen!=='NATIVO'&&Number(e.version)===0){for(const k of ['categoria','frecuencia','prioridad','observacion','fecha_inicio','fecha_fin','duracion','estado','avance'])if(f[k]!==undefined)e[k]=f[k];e.explicacionEstado='Estado de la última lectura confirmada del cronograma de Google Sheets.';}
   else e.explicacionEstado='Se conserva la decisión registrada en IMS. La planificación de Google se muestra como referencia y no reemplaza cambios locales.';
  }
 }
 const ocultos=new Set();
 function unir(destino,origen,motivo){if(destino===origen||ocultos.has(origen.id))return;destino.inventarios=unicos([...destino.inventarios,...origen.inventarios],'inventario_id');destino.equipo=unicos([...destino.equipo,...origen.equipo],'actor_id');destino.referenciasConservadas.push({id:origen.id,titulo:origen.titulo,fecha:origen.fecha_inicio,motivo});ocultos.add(origen.id);}
 for(const e of es){if(e.origen!=='NATIVO'||!/^Importado desde Google/.test(e.observacion||''))continue;const destinos=es.filter(d=>d.origen!=='NATIVO'&&d.sede===e.sede&&e.inventarios.some(i=>d.referenciaArchivo&&codigo(d.referenciaArchivo)===codigo(i.codigo_operativo)||d.archivo_drive&&d.archivo_drive===i.origen_drive));if(destinos.length===1)unir(destinos[0],e,'Mismo inventario de origen');}
 // Conciliación aprobada por el administrador el 02/12/2026 en esta revisión.
 const ciclo=es.filter(e=>!ocultos.has(e.id)&&e.sede==='UIO'&&normal(e.cliente)==='DEGSO'&&/NOVIEMBRE\s*-?\s*2026/.test(normal(e.titulo)));
 const resuelto=ciclo.filter(e=>codigo(e.referenciaArchivo)==='261201_DEGSO'||e.inventarios.some(i=>codigo(i.codigo_operativo)==='261201_DEGSO'));
 if(resuelto.length===1)for(const e of ciclo)unir(resuelto[0],e,'Ciclo noviembre 2026 resuelto con 261201_DEGSO');
 for(const e of es){const is=e.inventarios;e.cerradoSinConsolidar=is.length>0&&is.every(i=>i.estado==='CERRADO_SIN_CONSOLIDAR');if(is.length){if(is.every(i=>i.estado==='ENTREGADO')){e.estado='Entregado';e.avance=100;e.explicacionEstado='Todos los inventarios vinculados están entregados. Esto no implica que sus diferencias estén resueltas.';}else if(is.every(i=>i.estado==='CANCELADO')){e.estado='Cancelado';e.explicacionEstado='Todos los inventarios vinculados están cancelados.';}else if(e.estado!=='Pausado'&&is.some(i=>['EN_PROCESO','EN_VALIDACION'].includes(i.estado))){e.estado='En curso';e.explicacionEstado='Hay inventarios vinculados en proceso o en validación; sus estados determinan el avance operativo.';}}}
 return es.filter(e=>!ocultos.has(e.id));
}
export function tareasIndicador(es,tipo,hoy){const actuales=es.filter(e=>!e.eliminado&&!e.cerradoSinConsolidar&&e.fecha_inicio?.slice(0,4)===hoy.slice(0,4));const abiertos=actuales.filter(e=>!['Entregado','Cancelado','Cerrado sin consolidar'].includes(e.estado));const fin=new Date(Date.parse(hoy+'T12:00Z')+7*86400000).toISOString().slice(0,10);return tipo==='vencidos'?abiertos.filter(e=>e.fecha_inicio<hoy):tipo==='hoy'?abiertos.filter(e=>e.fecha_inicio===hoy):tipo==='proximos'?abiertos.filter(e=>e.fecha_inicio>hoy&&e.fecha_inicio<=fin):actuales;}
