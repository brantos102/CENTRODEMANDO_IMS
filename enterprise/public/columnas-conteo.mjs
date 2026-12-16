/** Catálogo de columnas de la tabla de conteo.
 *
 * Los títulos son los de la planilla de inventario, para que la pantalla y el
 * Excel se lean igual. Una sola definición alimenta el encabezado, las celdas
 * y el selector de columnas, así que no pueden desalinearse.
 *
 * `lee` devuelve el texto de una celda de datos. Las columnas interactivas
 * (captura, estado, notas y las dos compuestas) no traen `lee`: las pinta la
 * pantalla, que es la que tiene los borradores y los permisos a mano.
 */
import {formatearCantidad} from './cantidades.mjs';

const texto=v=>{const s=String(v??'').trim();return s||'—';};
const cantidad=v=>formatearCantidad(v===undefined?null:v);

export const COLUMNAS_CONTEO=Object.freeze(Object.fromEntries([
 // id, título de la planilla, clase CSS, atributos
 {id:'numero',titulo:'N de línea',clase:'numero',numerica:true,lee:r=>r.numero??null,
  ayuda:'Número de fila de la planilla de origen. Las líneas agrupadas no tienen uno solo.'},
 {id:'producto_compuesto',titulo:'Producto / cliente',interactiva:true},
 {id:'posicion_compuesta',titulo:'Posición / serie',interactiva:true},
 {id:'cliente',titulo:'CLIENTE',lee:r=>r.cliente},
 {id:'abc',titulo:'ABC',lee:r=>r.abc},
 {id:'sku',titulo:'PRODUCTO',lee:r=>r.sku},
 {id:'descripcion',titulo:'DESCRIPCIÓN DEL PRODUCTO',clase:'celda-ancha',lee:r=>r.descripcion},
 {id:'serie',titulo:'SERIE',lee:r=>r.serie},
 {id:'lote',titulo:'LOTE',lee:r=>r.lote},
 {id:'despacho',titulo:'N DESPACHO',lee:r=>r.despacho},
 {id:'partida',titulo:'N PARTIDA',lee:r=>r.partida},
 {id:'categoria',titulo:'CAT_LOG',lee:r=>r.categoria},
 {id:'estado_mercancia',titulo:'EST_MER',lee:r=>r.estado_mercancia},
 {id:'posicion',titulo:'POSICIÓN',lee:r=>r.posicion},
 {id:'unidad',titulo:'UNI',lee:r=>r.unidad},
 {id:'depot',titulo:'DEPOT',clase:'numero cantidad-comparativa',numerica:true,teorico:true,lee:r=>cantidad(r.depot)},
 {id:'conteo_1',titulo:'CONTEO No. 1',clase:'numero',numerica:true,lee:r=>cantidad(r.conteo_1)},
 {id:'conteo_2',titulo:'CONTEO No. 2',clase:'numero',numerica:true,lee:r=>cantidad(r.conteo_2)},
 {id:'conteo_final',titulo:'CONTEO FINAL',clase:'numero',numerica:true,lee:r=>cantidad(r.conteo_final)},
 {id:'fisico',titulo:'CONTEO FISICO',clase:'numero cantidad-comparativa',numerica:true,teorico:true,lee:r=>cantidad(r.fisico)},
 {id:'desfase',titulo:'DESFASE',clase:'numero cantidad-comparativa',numerica:true,teorico:true,lee:r=>cantidad(r.desfase)},
 {id:'estado',titulo:'RESULTADO UNIDADES',interactiva:true},
 {id:'ajuste',titulo:'AJUSTE',clase:'numero cantidad-comparativa',numerica:true,teorico:true,lee:r=>cantidad(r.ajuste)},
 {id:'motivo',titulo:'MOTIVO',teorico:true,lee:r=>r.motivo},
 {id:'justificacion',titulo:'JUSTIFICACION',clase:'celda-ancha',teorico:true,lee:r=>r.justificacion},
 {id:'accion',titulo:'Físico / evidencia',clase:'accion-conteo',interactiva:true,sinFiltro:true},
 {id:'observacion',titulo:'OBSERVACION',clase:'conteo-notas',interactiva:true,sinFiltro:true},
 {id:'nueva_posicion',titulo:'NUEVA POSICION',clase:'conteo-notas',interactiva:true,sinFiltro:true},
].map(c=>[c.id,Object.freeze({clase:'',numerica:false,teorico:false,interactiva:false,sinFiltro:false,ayuda:'',lee:null,...c})])));

/** Columnas que la planilla trae a nivel de inventario, no de línea. La
 * pantalla ya las muestra en su cabecera, así que no se repiten por fila. */
export const COLUMNAS_DE_CABECERA=Object.freeze(['FECHA INICIO','FECHA FINAL','ID']);

export const PRESETS=Object.freeze({
 OPERATIVA:Object.freeze({
  titulo:'Operativa · compacta',
  descripcion:'Producto y posición agrupados en dos columnas. Pensada para contar en el pasillo.',
  columnas:Object.freeze(['producto_compuesto','posicion_compuesta','conteo_1','conteo_2','conteo_final',
   'estado','depot','fisico','desfase','accion','observacion','nueva_posicion'])}),
 PLANILLA:Object.freeze({
  titulo:'Planilla · columnas del Excel',
  descripcion:'Una columna por cada campo de la planilla de inventario, en su mismo orden.',
  // La captura va primera para que el operario no tenga que recorrer la
  // planilla entera antes de escribir; de ahi en adelante es el orden del Excel.
  columnas:Object.freeze(['accion','numero','cliente','abc','sku','descripcion','serie','lote','despacho',
   'partida','categoria','estado_mercancia','posicion','unidad','depot','fisico','desfase','estado',
   'conteo_1','conteo_2','conteo_final','ajuste','motivo','justificacion','observacion','nueva_posicion'])}),
});
export const PRESET_POR_OMISION='OPERATIVA';

/** Columnas visibles, en orden, para una vista y unos permisos dados.
 * `ocultas` son las que el usuario apagó a mano en el selector. */
export function columnasVisibles(preset,{teorico=false,ocultas=[]}={}){
 const vista=PRESETS[preset]||PRESETS[PRESET_POR_OMISION],apagadas=new Set(ocultas);
 return vista.columnas.map(id=>COLUMNAS_CONTEO[id]).filter(Boolean)
  .filter(c=>(!c.teorico||teorico)&&(!apagadas.has(c.id)||c.id==='accion'));
}

/** Las columnas que el selector ofrece apagar: las de la vista que el perfil
 * puede ver. La captura nunca se apaga, porque es con lo que se cuenta. */
export function columnasOpcionales(preset,{teorico=false}={}){
 return columnasVisibles(preset,{teorico}).filter(c=>c.id!=='accion');
}

const CLAVE_VISTA='ims.conteo.vista',CLAVE_OCULTAS='ims.conteo.columnas-ocultas';
const almacen=()=>{try{return globalThis.localStorage??null;}catch{return null;}};

export function leerPreferencias(){
 const s=almacen();let preset=PRESET_POR_OMISION,ocultas=[];
 try{
  const v=s?.getItem(CLAVE_VISTA);if(v&&PRESETS[v])preset=v;
  const o=JSON.parse(s?.getItem(CLAVE_OCULTAS)||'[]');
  if(Array.isArray(o))ocultas=o.filter(id=>typeof id==='string'&&COLUMNAS_CONTEO[id]&&id!=='accion');
 }catch{/* sin almacenamiento o con contenido ilegible: se usan los valores por omisión */}
 return {preset,ocultas};
}

export function guardarPreferencias({preset,ocultas}){
 const s=almacen();
 try{
  if(preset&&PRESETS[preset])s?.setItem(CLAVE_VISTA,preset);
  if(Array.isArray(ocultas))s?.setItem(CLAVE_OCULTAS,JSON.stringify(ocultas.filter(id=>COLUMNAS_CONTEO[id]&&id!=='accion')));
 }catch{/* la vista funciona igual sin recordar la preferencia */}
}
