/** Diagnóstico de lectura. Ejecutar en CONSOLIDADO_HISTORICO con la cuenta propietaria.
 * No instala, borra ni ejecuta activadores. Apps Script no expone aquí su hora exacta
 * ni los errores de ejecuciones anteriores: contrastar con Activadores/Ejecuciones.
 */
function ims_diagnosticarActivadores() {
  var funciones = ['dash_consolidarAuditoria','actualizarTodosLosReportesMensuales',
    'llenarDatosDesdeAnalisis','sincronizarEstadoCronogramaConPanel',
    'enviarRecordatoriosCronograma','_continuarConsolidacion','_watchdogConsolidacion'];
  var triggers = ScriptApp.getProjectTriggers();
  var resumen = funciones.map(function(nombre) {
    var encontrados = triggers.filter(function(t) { return t.getHandlerFunction() === nombre; });
    return {funcion:nombre,cantidad:encontrados.length,eventos:encontrados.map(function(t){return String(t.getEventType());}),
      nota:nombre==='llenarDatosDesdeAnalisis'?'El instalador del repositorio define tres horarios: 08, 13 y 18. Verificar las horas en la interfaz.':
        nombre==='dash_consolidarAuditoria'||nombre==='actualizarTodosLosReportesMensuales'?
          encontrados.length===1?'Un activador visible. Confirmar horario y última ejecución.':encontrados.length===0?'No hay activador visible para esta cuenta.':'Revisar posibles duplicados.':'Revisar su programación en la interfaz.'};
  });
  var informe={formato:'ims-diagnostico-activadores-v1',fecha:new Date().toISOString(),zonaProyecto:Session.getScriptTimeZone(),
    activadores:resumen,alcance:'Solo activadores visibles para la cuenta que ejecuta; no incluye los instalados por otras cuentas.',
    ejecucionesVerificadas:false,datosModificados:false};
  Logger.log(JSON.stringify(informe,null,2));return informe;
}
