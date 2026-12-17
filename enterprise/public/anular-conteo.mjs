/** Anulación de un conteo ya registrado.
 *
 * El servidor ya la trae: la operación `reiniciar` borra C1, C2, C3 y el ajuste
 * de una línea, exige un motivo y solo la admite de quien tiene permiso de
 * reinicio, que en Argentina son el administrador y el líder de conteo. Lo que
 * faltaba era ofrecerla en la terminal de conteo, que es donde el líder está.
 *
 * El motivo viaja como texto libre, así que aquí se compone con las mismas
 * listas de MOTIVO y JUSTIFICACION que usan los ajustes: el registro queda
 * comparable con el de la planilla en vez de depender de lo que cada uno
 * escriba. Los conteos anteriores no se pierden: quedan en la auditoría.
 */
import {MOTIVOS, JUSTIFICACIONES, categoriaAjuste} from './catalogo-ajustes.mjs';

export const MINIMO_MOTIVO = 10;   // lo que exige el servidor

/** Compone el motivo que se envía. Devuelve el texto o lanza con la razón. */
export function motivoAnulacion({motivo, justificacion, nota = ''} = {}) {
  const m = categoriaAjuste(motivo, MOTIVOS), j = categoriaAjuste(justificacion, JUSTIFICACIONES);
  if (!m) throw Error('Elige el motivo de la anulación.');
  if (!j) throw Error('Elige la justificación de la anulación.');
  const limpia = String(nota ?? '').replace(/\s+/g, ' ').trim();
  if (limpia.length > 1500) throw Error('La nota de la anulación es demasiado larga.');
  const texto = [m, j, limpia].filter(Boolean).join(' · ');
  // El servidor pide diez caracteres; con motivo y justificación del catálogo
  // siempre se superan, pero se comprueba por si el catálogo cambiara.
  if (texto.length < MINIMO_MOTIVO) throw Error('El motivo de la anulación es demasiado corto.');
  return texto;
}

/** Si la línea admite anulación. Sin conteos no hay nada que anular. */
export function puedeAnularse(linea, {puedeReiniciar = false, estadoInventario = ''} = {}) {
  if (!puedeReiniciar || estadoInventario !== 'EN_PROCESO') return false;
  if (linea?.agrupada) return false;   // un grupo no es una línea de la base
  return ['conteo_1', 'conteo_2', 'conteo_final'].some(k => linea?.[k] !== null && linea?.[k] !== undefined);
}

const el = (tag, texto, clase) => {
  const e = document.createElement(tag);
  if (texto !== undefined) e.textContent = String(texto);
  if (clase) e.className = clase;
  return e;
};

/** Abre el diálogo y resuelve con el motivo compuesto, o con null si se cancela. */
export function pedirMotivoAnulacion(linea, {formatear = v => String(v ?? '—')} = {}) {
  return new Promise(resolve => {
    const dlg = el('dialog', undefined, 'ajuste-dialog anulacion-dialog');
    const form = el('form');
    form.method = 'dialog';
    form.append(el('h3', 'Anular el conteo de ' + linea.sku));
    form.append(el('p', 'Posición ' + (linea.posicion || 'sin registrar') + ' · ' + (linea.cliente || '')));
    const etapas = [['conteo_1', 'C1'], ['conteo_2', 'C2'], ['conteo_final', 'C3']]
      .filter(([k]) => linea[k] !== null && linea[k] !== undefined)
      .map(([k, t]) => t + ': ' + formatear(linea[k]));
    form.append(el('p', 'Se borran ' + etapas.join(' · ') + ' y el ajuste de esta línea. La línea vuelve a quedar por contar.', 'nota'));
    form.append(el('p', 'Los conteos anteriores no se pierden: quedan registrados en la auditoría con quién los anuló.', 'nota'));

    const campo = (etiqueta, id, opciones) => {
      const l = el('label', etiqueta);
      l.htmlFor = id;
      const s = el('select');
      s.id = id;
      s.required = true;
      s.append(new Option('Selecciona…', ''), ...opciones.map(o => new Option(o, o)));
      form.append(l, s);
      return s;
    };
    const motivo = campo('Motivo', 'anular-motivo', MOTIVOS);
    const justificacion = campo('Justificación', 'anular-justificacion', JUSTIFICACIONES);
    const lNota = el('label', 'Nota (opcional)');
    lNota.htmlFor = 'anular-nota';
    const nota = el('input');
    nota.id = 'anular-nota';
    nota.maxLength = 1500;
    nota.placeholder = 'Detalle para la auditoría';
    form.append(lNota, nota);

    const error = el('p', '', 'error');
    error.setAttribute('role', 'alert');
    form.append(error);

    const acciones = el('div', undefined, 'wms-tools');
    const confirmar = el('button', 'Anular el conteo', 'primario');
    confirmar.type = 'button';
    const cancelar = el('button', 'Cancelar', 'secundario');
    cancelar.type = 'button';
    acciones.append(confirmar, cancelar);
    form.append(acciones);
    dlg.append(form);
    document.body.append(dlg);

    let resuelto = false;
    const cerrar = valor => {
      if (resuelto) return;
      resuelto = true;
      dlg.close();
      dlg.remove();
      resolve(valor);
    };
    confirmar.onclick = () => {
      try {
        cerrar(motivoAnulacion({motivo: motivo.value, justificacion: justificacion.value, nota: nota.value}));
      } catch (e) {
        error.textContent = e.message;
      }
    };
    cancelar.onclick = () => cerrar(null);
    dlg.addEventListener('cancel', e => {
      e.preventDefault();
      cerrar(null);
    });
    dlg.showModal();
    motivo.focus();
  });
}
