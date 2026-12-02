export const MOTIVOS = Object.freeze([
 'CODIGO CRUZADO','CAUSA POR DEFINIR','OMISION DE INGRESO','OMISION DE EGRESO',
 'OMISION DE CONTEO','UBICACION ERRONEA','MOTIVO DESCONOCIDO','DESFACE REPORTADO',
 'DESFACE SISTEMATICO','DESFACE DE ORIGEN'
]);
export const JUSTIFICACIONES = Object.freeze([
 'PENDIENTE GESTION ADM','PENDIENTE GESTION CLIENTE','PENDIENTE GESTION INVENTARIOS',
 'RESUELTO GESTION ADM','RESUELTO GESTION CLIENTE','RESUELTO GESTION INVENTARIOS'
]);
export function categoriaAjuste(valor, catalogo) {
 const normalizar = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toUpperCase();
 const clave = normalizar(valor);
 return catalogo.find(item => normalizar(item) === clave) || null;
}
