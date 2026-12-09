/** Reemplaza instalarTriggersEnCopia del código entregado; conserva el menú.
 * Este módulo debe ejecutarse en el proyecto VINCULADO a cada copia.
 * Requiere autorización Google de la cuenta que instala los activadores.
 * No es un endpoint público ni instala activadores en proyectos remotos.
 */
function instalarTriggersEnCopia() {
  const r = activarArchivoIMS();
  SpreadsheetApp.getUi().alert(r.estado + '\n\n' + r.mensaje);
  return r;
}
function activarArchivoIMS() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss || ss.getId() === '1Y2VZpr-fy6iuZyfX-96N1r9l3WdZOBfFnEV6Y2BHWog')
    throw new Error('Ejecuta la activación en una copia de inventario, no en la plantilla base.');
  const usuario = Session.getEffectiveUser().getEmail();
  if (!usuario) throw new Error('No se confirmó la cuenta que instalará los activadores.');
  const prop = PropertiesService.getScriptProperties(), id = ss.getId();
  const key = 'IMS_ACTIVACION:' + id, lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return {estado:'PENDIENTE',mensaje:'Otro proceso está trabajando. Vuelve a comprobar la activación.'};
  try {
    const anterior = prop.getProperty(CONTEO_CFG.PROP_ACTIVADO_POR);
    if (anterior && anterior !== usuario) throw new Error('Activado por otra cuenta: ' + anterior + '. No se duplicaron activadores.');
    const accesos = verificarAccesos_();
    if (!accesos.ok) throw new Error('La cuenta no puede leer el catálogo ABC. ' + accesos.maestroMsg);
    const specs = [
      ['manejadorCambiosExternos',ScriptApp.EventType.ON_CHANGE],
      ['alRegistrarConteo',ScriptApp.EventType.ON_EDIT],
      ['rutinaDeFondoMaestra',ScriptApp.EventType.CLOCK]
    ];
    const compatibles = (t,s) => t.getHandlerFunction() === s[0] && t.getEventType() === s[1] &&
      (s[1] === ScriptApp.EventType.CLOCK || t.getTriggerSourceId() === id);
    for (const s of specs) {
      const propios = ScriptApp.getProjectTriggers().filter(t=>compatibles(t,s));
      // Solo duplicados de estas funciones y de esta copia; nunca otros trabajos.
      propios.slice(1).forEach(t=>ScriptApp.deleteTrigger(t));
      if (!propios.length) {
        const b=ScriptApp.newTrigger(s[0]);
        if(s[1]===ScriptApp.EventType.CLOCK)b.timeBased().everyMinutes(30).create();
        else if(s[1]===ScriptApp.EventType.ON_EDIT)b.forSpreadsheet(ss).onEdit().create();
        else b.forSpreadsheet(ss).onChange().create();
      }
    }
    if (!specs.every(s=>ScriptApp.getProjectTriggers().filter(t=>compatibles(t,s)).length===1))
      throw new Error('No se confirmaron los tres activadores. Reintenta con la misma cuenta.');
    prop.setProperty(CONTEO_CFG.PROP_ACTIVADO_POR,usuario);
    prop.setProperty(claveProp_('WMS_LAST_INTERACTION',ss),String(Date.now()));
    prop.setProperty(claveProp_('WMS_SYSTEM_SLEEPING',ss),'false');
    prop.setProperty(key,JSON.stringify({estado:'INICIALIZANDO',archivo:id,usuario}));
    // Ya tenemos el lock: no llamar procesarConteo_, que intentaría adquirirlo otra vez.
    const r=ejecutarPipeline_({forzar:true,forzarABC:true,motivo:'ACTIVACION_IMS'});
    if(!r.ejecutado || r.pendiente || r.abc?.ok===false)throw new Error('Activadores instalados; inicialización pendiente. Reintenta con la misma cuenta.');
    const fecha=new Date().toISOString();
    prop.setProperty(CONTEO_CFG.PROP_ACTIVADO_EN,fecha);
    const resultado={estado:'ACTIVADO',archivo:id,usuario,fecha,activadores:3,
      mensaje:'Activadores e inicialización confirmados. Las escrituras por API deben llamar explícitamente actualizarInventario; no dependen de onChange.'};
    prop.setProperty(key,JSON.stringify(resultado));return resultado;
  } catch(e) {
    prop.setProperty(key,JSON.stringify({estado:'PENDIENTE',archivo:id,usuario,mensaje:String(e.message||e)}));
    return {estado:'PENDIENTE',archivo:id,mensaje:String(e.message||e)};
  } finally {lock.releaseLock();}
}
