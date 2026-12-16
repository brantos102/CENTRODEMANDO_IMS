/** Las columnas de la tabla de conteo salen de un solo catalogo, con los
    nombres de la planilla de inventario. Si la vista y las celdas se tomaran
    de sitios distintos podrian desalinearse. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {COLUMNAS_CONTEO, COLUMNAS_DE_CABECERA, PRESETS, PRESET_POR_OMISION,
        columnasVisibles, columnasOpcionales, leerPreferencias, guardarPreferencias} from '../public/columnas-conteo.mjs';

// Las 30 columnas de la planilla, en su orden. Las tres primeras son del
// inventario entero y la pantalla ya las muestra en su cabecera.
const PLANILLA = ['FECHA INICIO','FECHA FINAL','ID','N de línea','CLIENTE','ABC','PRODUCTO',
 'DESCRIPCIÓN DEL PRODUCTO','SERIE','LOTE','N DESPACHO','N PARTIDA','CAT_LOG','EST_MER','POSICIÓN',
 'UNI','DEPOT','CONTEO FISICO','DESFASE','RESULTADO UNIDADES','RESULTADO SERIES','CONTEO No. 1',
 'CONTEO No. 2','CONTEO FINAL','AJUSTE','MOTIVO','JUSTIFICACION','OBSERVACION','NUEVA POSICION',
 'ACTUALIZACION DEPOT'];

test('la vista de planilla trae una columna por campo de la planilla', () => {
  const titulos = PRESETS.PLANILLA.columnas.map(id => COLUMNAS_CONTEO[id].titulo);
  // Lo unico que la planilla tiene y la tabla no: las tres de cabecera, el
  // resultado de series (que el IMS no calcula por linea) y la marca de Depot.
  const ausentes = PLANILLA.filter(t => !titulos.includes(t));
  assert.deepEqual(ausentes, [...COLUMNAS_DE_CABECERA, 'RESULTADO SERIES', 'ACTUALIZACION DEPOT']);
  // y ninguna columna inventada que la planilla no tenga
  const sobrantes = titulos.filter(t => !PLANILLA.includes(t));
  assert.deepEqual(sobrantes, ['Físico / evidencia']);
});

test('el orden de la vista planilla sigue al de la planilla', () => {
  // La captura no es columna de la planilla: va primera, para contar sin scroll.
  assert.equal(PRESETS.PLANILLA.columnas[0], 'accion');
  const orden = PRESETS.PLANILLA.columnas
    .map(id => PLANILLA.indexOf(COLUMNAS_CONTEO[id].titulo)).filter(i => i >= 0);
  assert.deepEqual(orden, [...orden].sort((a, b) => a - b), 'las columnas de la planilla van en su mismo orden');
});

test('la vista operativa conserva las columnas con las que se venia contando', () => {
  assert.deepEqual([...PRESETS.OPERATIVA.columnas],
    ['producto_compuesto','posicion_compuesta','conteo_1','conteo_2','conteo_final',
     'estado','depot','fisico','desfase','accion','observacion','nueva_posicion']);
  assert.equal(PRESET_POR_OMISION, 'OPERATIVA');
});

test('sin permiso de teorico no se arma ninguna columna de stock ni de ajuste', () => {
  for (const preset of Object.keys(PRESETS)) {
    const ids = columnasVisibles(preset, {teorico:false}).map(c => c.id);
    for (const prohibida of ['depot','fisico','desfase','ajuste','motivo','justificacion'])
      assert.ok(!ids.includes(prohibida), preset + ' no debe traer ' + prohibida + ' en conteo a ciegas');
    assert.ok(columnasVisibles(preset, {teorico:true}).some(c => c.id === 'depot'), preset + ' con teorico si trae DEPOT');
  }
});

test('las columnas apagadas desaparecen, pero la de captura nunca', () => {
  const ids = columnasVisibles('PLANILLA', {teorico:true, ocultas:['lote','serie','accion']}).map(c => c.id);
  assert.ok(!ids.includes('lote'));
  assert.ok(!ids.includes('serie'));
  assert.ok(ids.includes('accion'), 'sin la columna de captura no se puede contar');
  assert.ok(!columnasOpcionales('PLANILLA', {teorico:true}).some(c => c.id === 'accion'),
    'el selector no ofrece apagar la captura');
});

test('solo se ofrece apagar lo que el perfil puede ver', () => {
  assert.deepEqual(columnasOpcionales('OPERATIVA', {teorico:false}).map(c => c.id),
    ['producto_compuesto','posicion_compuesta','conteo_1','conteo_2','conteo_final','estado','observacion','nueva_posicion']);
});

test('las columnas de datos leen la fila y las interactivas no', () => {
  const fila = {numero:7, cliente:'BGH', abc:'A', sku:'SKU-1', descripcion:'Caja', serie:'S1', lote:'L1',
    despacho:'D1', partida:'P1', categoria:'CAT', estado_mercancia:'BUENO', posicion:'AV-01-01', unidad:'UN',
    depot:'10', conteo_1:'10', conteo_2:null, conteo_final:null, fisico:'10', desfase:'0', ajuste:null,
    motivo:'OMISION DE CONTEO', justificacion:'PENDIENTE GESTION ADM'};
  assert.equal(COLUMNAS_CONTEO.numero.lee(fila), 7);
  assert.equal(COLUMNAS_CONTEO.sku.lee(fila), 'SKU-1');
  assert.equal(COLUMNAS_CONTEO.motivo.lee(fila), 'OMISION DE CONTEO');
  assert.equal(COLUMNAS_CONTEO.depot.lee(fila), '10');
  assert.equal(COLUMNAS_CONTEO.ajuste.lee(fila), '—', 'un ajuste ausente no se presenta como cero');
  assert.equal(COLUMNAS_CONTEO.conteo_2.lee(fila), '—');
  for (const id of ['producto_compuesto','posicion_compuesta','estado','accion','observacion','nueva_posicion']) {
    assert.equal(COLUMNAS_CONTEO[id].lee, null, id + ' la pinta la pantalla, no el catalogo');
    assert.equal(COLUMNAS_CONTEO[id].interactiva, true);
  }
});

test('las columnas de captura y notas no admiten orden ni filtro de encabezado', () => {
  for (const id of ['accion','observacion','nueva_posicion'])
    assert.equal(COLUMNAS_CONTEO[id].sinFiltro, true, id + ' contiene campos editables, no datos');
  assert.equal(COLUMNAS_CONTEO.sku.sinFiltro, false);
});

test('las cantidades se marcan como numericas para que ordenen por valor', () => {
  for (const id of ['numero','depot','conteo_1','conteo_2','conteo_final','fisico','desfase','ajuste'])
    assert.equal(COLUMNAS_CONTEO[id].numerica, true, id);
  assert.equal(COLUMNAS_CONTEO.posicion.numerica, false);
});

test('la preferencia de vista y de columnas se recuerda y se valida al leerla', () => {
  const datos = new Map();
  const previo = globalThis.localStorage;
  globalThis.localStorage = {getItem:k => datos.has(k) ? datos.get(k) : null, setItem:(k, v) => datos.set(k, String(v))};
  try {
    assert.deepEqual(leerPreferencias(), {preset:'OPERATIVA', ocultas:[]});
    guardarPreferencias({preset:'PLANILLA', ocultas:['lote','accion','inventada']});
    // ni la captura ni una columna que no existe se guardan
    assert.deepEqual(JSON.parse(datos.get('ims.conteo.columnas-ocultas')), ['lote'],
      'la captura no llega siquiera al almacen del navegador');
    assert.deepEqual(leerPreferencias(), {preset:'PLANILLA', ocultas:['lote']});
    datos.set('ims.conteo.vista', 'INVENTADA');
    datos.set('ims.conteo.columnas-ocultas', 'no es json');
    assert.deepEqual(leerPreferencias(), {preset:'OPERATIVA', ocultas:[]}, 'un valor ilegible vuelve a lo de siempre');
  } finally {
    if (previo === undefined) delete globalThis.localStorage; else globalThis.localStorage = previo;
  }
});

test('sin almacenamiento la vista sigue funcionando', () => {
  const previo = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, get(){ throw Error('bloqueado'); }});
  try {
    assert.deepEqual(leerPreferencias(), {preset:'OPERATIVA', ocultas:[]});
    guardarPreferencias({preset:'PLANILLA', ocultas:[]});
  } finally {
    if (previo) Object.defineProperty(globalThis, 'localStorage', previo);
    else delete globalThis.localStorage;
  }
});
