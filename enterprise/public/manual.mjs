/** Manual por rango: filtra lo que no es del rango elegido y busca dentro.
 *
 * Mejora progresiva. Sin este archivo el manual se lee entero: las secciones
 * llevan su rango en el HTML y nada depende de JavaScript para mostrarse. Aqui
 * solo se oculta lo ajeno, se arma el indice y, si el manual se abre desde la
 * aplicacion, se preselecciona el rango de quien entro.
 *
 * El reparto de permisos NO se escribe aqui: se lee de la tabla «Quien puede
 * que» de la propia pagina, que es la que ve el usuario. Asi no hay dos
 * versiones del mismo dato que puedan discrepar.
 */
const $ = id => document.getElementById(id);
const RANGOS = ['OPERARIO', 'LIDER', 'COORDINADOR', 'ADMIN'];
const normalizar = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');

/** Permisos por rango, leidos de la tabla de la pagina. */
export function permisosDeLaTabla(tabla) {
  const mapa = {};
  if (!tabla) return mapa;
  const columnas = [...tabla.querySelectorAll('thead th')].map(th => th.dataset.rango || null);
  for (const fila of tabla.querySelectorAll('tbody tr[data-permiso]')) {
    const celdas = [...fila.cells];
    mapa[fila.dataset.permiso] = columnas
      .map((rango, i) => rango && /^s[ií]$/i.test((celdas[i]?.textContent || '').trim()) ? rango : null)
      .filter(Boolean);
  }
  return mapa;
}

/** Si un bloque corresponde al rango elegido. */
export function correspondeAlRango(el, rango, permisos) {
  if (rango === 'TODOS') return true;
  const roles = (el.dataset.roles || '').trim();
  if (roles && !roles.split(/\s+/).includes(rango)) return false;
  const permiso = (el.dataset.permiso || '').trim();
  // Un permiso que la tabla no nombra (contar, por ejemplo) no restringe nada:
  // la seccion que lo contiene ya decide a quien pertenece.
  if (permiso && Object.hasOwn(permisos, permiso) && !permisos[permiso].includes(rango)) return false;
  return true;
}

export function coincideConBusqueda(el, texto) {
  if (!texto) return true;
  return normalizar(el.textContent).includes(normalizar(texto));
}

function aplicar(estado) {
  const {rango, busqueda, permisos} = estado;
  let visibles = 0;
  for (const seccion of document.querySelectorAll('main > section')) {
    const propia = correspondeAlRango(seccion, rango, permisos);
    let hijosVisibles = 0, hayHijos = false;
    for (const bloque of seccion.querySelectorAll('.funcion,.fallo,.termino,[data-roles],[data-permiso]')) {
      if (bloque.closest('section') !== seccion || bloque.tagName === 'TR' || bloque.tagName === 'TH') continue;
      hayHijos = true;
      const ver = propia && correspondeAlRango(bloque, rango, permisos) && coincideConBusqueda(bloque, busqueda);
      bloque.hidden = !ver;
      if (ver) hijosVisibles++;
    }
    // Una seccion se ve si es de este rango y, o bien coincide con la busqueda,
    // o bien le queda algun bloque que coincide.
    const ver = propia && (hayHijos ? hijosVisibles > 0 || coincideConBusqueda(seccion, busqueda) && !busqueda
                                    : coincideConBusqueda(seccion, busqueda));
    seccion.hidden = !ver;
    if (ver) visibles++;
  }
  $('sin-resultados').style.display = visibles ? 'none' : 'block';
  armarIndice();
}

function armarIndice() {
  const caja = $('indice-enlaces');
  if (!caja) return;
  caja.replaceChildren(...[...document.querySelectorAll('main > section')]
    .filter(s => !s.hidden)
    .map(s => {
      const a = document.createElement('a');
      a.href = '#' + s.id;
      a.textContent = (s.querySelector('h2')?.textContent || s.id).replace(/\s+/g, ' ').trim();
      return a;
    }));
}

function marcarColumna(rango) {
  for (const celda of document.querySelectorAll('#tabla-permisos th[data-rango]')) {
    const suya = celda.dataset.rango === rango;
    celda.style.background = suya ? '#1b58cf' : '';
    celda.style.color = suya ? '#fff' : '';
  }
}

const ETIQUETA = {OPERARIO: 'Operario', LIDER: 'Líder de conteo', COORDINADOR: 'Coordinador · auditor', ADMIN: 'Administrador'};

export function iniciar() {
  const estado = {rango: 'TODOS', busqueda: '', sesion: null, permisos: permisosDeLaTabla($('tabla-permisos'))};
  const nombrarRango = () => {
    const suyo = estado.sesion?.rol;
    const texto = suyo && estado.rango === suyo ? 'Tu rango: ' + (ETIQUETA[suyo] || suyo) + (estado.sesion.nombre ? ' · ' + estado.sesion.nombre : '')
      : 'Rango: ' + (ETIQUETA[estado.rango] || 'todos') + (suyo ? ' · el tuyo es ' + (ETIQUETA[suyo] || suyo) : '');
    $('ctx-rol').textContent = texto;
  };
  const botones = [...document.querySelectorAll('.rango')];
  const elegir = (rango, {recordar = true} = {}) => {
    estado.rango = RANGOS.includes(rango) ? rango : 'TODOS';
    for (const b of botones) b.setAttribute('aria-pressed', String(b.dataset.rango === estado.rango));
    marcarColumna(estado.rango);
    nombrarRango();
    aplicar(estado);
    if (recordar) {
      try { localStorage.setItem('ims.manual.rango', estado.rango); } catch { /* sin almacenamiento, no pasa nada */ }
      const url = new URL(location.href);
      if (estado.rango === 'TODOS') url.searchParams.delete('rango'); else url.searchParams.set('rango', estado.rango);
      history.replaceState(null, '', url);
    }
  };
  for (const b of botones) b.onclick = () => elegir(b.dataset.rango);
  const buscar = $('buscar');
  buscar.oninput = () => { estado.busqueda = buscar.value.trim(); aplicar(estado); };

  // Prioridad: lo que pida el enlace, luego lo recordado, luego nada.
  let inicial = new URL(location.href).searchParams.get('rango');
  if (!inicial) { try { inicial = localStorage.getItem('ims.manual.rango'); } catch { inicial = null; } }
  elegir(inicial || 'TODOS', {recordar: false});

  // Si el manual se abre desde la aplicacion, se dice el rango y la sede reales.
  void (async () => {
    try {
      const r = await fetch('/api/centro/perfil', {credentials: 'same-origin', cache: 'no-store'});
      if (!r.ok) return;
      const {perfil, usuario} = await r.json();
      if (!perfil?.rol) return;
      $('ctx-sede').textContent = 'Sede: ' + ((perfil.sedes || []).join(', ') || 'sin sede asignada');
      estado.sesion = {rol: perfil.rol, nombre: usuario?.nombre || usuario?.correo || ''};
      nombrarRango();
      for (const b of botones) {
        if (b.dataset.rango !== perfil.rol) continue;
        const tuyo = document.createElement('span');
        tuyo.className = 'tuyo';
        tuyo.textContent = 'tu rango';
        b.append(tuyo);
      }
      // Solo se cambia la vista si el usuario no eligio nada todavia.
      if (!new URL(location.href).searchParams.get('rango')) elegir(perfil.rol, {recordar: false});
    } catch { /* manual abierto fuera de la aplicacion: se queda como esta */ }
  })();
  try {
    $('ctx-zona').textContent = 'Hora: ' + (Intl.DateTimeFormat().resolvedOptions().timeZone || 'la del equipo');
  } catch { /* sin Intl utilizable, se deja el texto del HTML */ }
}

if (typeof document !== 'undefined' && document.getElementById('tabla-permisos')) iniciar();
