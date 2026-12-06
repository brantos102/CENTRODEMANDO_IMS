/** Auditoría de solo lectura. Pegar en un archivo NUEVO del proyecto vinculado.
 * Ejecutar auditarContratoIMS; no ejecutar onOpen/onEdit ni instalar activadores.
 * No lee celdas de usuarios, contraseñas, tokens ni propiedades del script.
 */
function auditarContratoIMS() {
  var libro = SpreadsheetApp.getActiveSpreadsheet();
  if (!libro) throw new Error('Ejecutar desde el proyecto vinculado a la hoja.');
  var normal = function(s) { return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  var proteccion = function(p) {
    return {rango: p.getProtectionType() === SpreadsheetApp.ProtectionType.RANGE ? p.getRange().getA1Notation() : 'HOJA', soloAdvertencia: p.isWarningOnly(), editablePorEjecutor: p.canEdit()};
  };
  var hojas = libro.getSheets().map(function(h) {
    var nombre = normal(h.getName()), cabecera = nombre === 'PLANILLADECONTEOFISICO' || nombre === 'PANELDECONTROL' ? 1 : /^CRONOGRAMA20\d\d$/.test(nombre) ? 8 : null;
    var out = {nombre: h.getName(), id: h.getSheetId(), filas: h.getMaxRows(), columnas: h.getMaxColumns(), oculta: h.isSheetHidden(), filasFijas: h.getFrozenRows(), columnasFijas: h.getFrozenColumns(), protecciones: h.getProtections(SpreadsheetApp.ProtectionType.SHEET).concat(h.getProtections(SpreadsheetApp.ProtectionType.RANGE)).map(proteccion)};
    if (cabecera && h.getMaxRows() >= cabecera) out.cabecera = h.getRange(cabecera,1,1,Math.min(30,h.getMaxColumns())).getDisplayValues()[0];
    if (nombre === 'PLANILLADECONTEOFISICO' && h.getMaxRows() > 1) {
      var ancho = Math.min(30,h.getMaxColumns()), rango = h.getRange(2,1,1,ancho);
      out.formulasFilaBase = rango.getFormulas()[0];
      out.validacionesFilaBase = rango.getDataValidations()[0].map(function(v) { return v ? {tipo: String(v.getCriteriaType()), permiteInvalido: v.getAllowInvalid()} : null; });
    }
    return out;
  });
  var out = {formato:'ims-contrato-origen-v1', consulta:new Date().toISOString(), libro:libro.getId(), proyecto:ScriptApp.getScriptId(), hojas:hojas,
    activadoresDelEjecutor:ScriptApp.getProjectTriggers().map(function(t) { return {id:t.getUniqueId(), funcion:t.getHandlerFunction(), evento:String(t.getEventType()), fuente:String(t.getTriggerSource())}; }),
    alcanceActivadores:'Solo activadores instalables visibles para la cuenta ejecutora. Ejecutar con cada propietario. Los simples dependen del código onOpen/onEdit y no aparecen aquí.',
    datosModificados:false, activadoresModificados:false};
  console.log(JSON.stringify(out,null,2));
  return out;
}
