# Espera de stock ERP

Stock getstock admite 90 segundos por cuenta, incluyendo lectura de la respuesta. Autenticación gettoken conserva 20 segundos. Se mantienen límites de bytes, filas, ámbitos autorizados y lectura sin cambios al stock.

Preparar inventario informa inmediatamente del inicio. Ambas pantallas de extracción muestran En proceso, cuentas completadas, cuenta actual cuando el servidor la proporciona y la espera de lectura por cuenta. No se simulan porcentajes ni autenticación confirmada. La cola sigue consultándose sin repetir la extracción.

Los TimeoutError se traducen a un mensaje de tiempo agotado distinto de una conclusión sobre credenciales o conectividad. No se exponen mensajes internos ni respuestas privadas. El presupuesto general de consultas múltiples permanece sin cambios.

Validación: suite previa de 392 pruebas Node aprobada; 15 pruebas del módulo ERP aprobadas, incluidas dos nuevas para límites y error sanitizado; 187 Python aprobadas; una prueba de navegador con estado CONSULTANDO simulado y finalización real sintética aprobada.

No se consultó el ERP de producción ni se registró MIRGOR. El alta requiere guardar su conexión con credenciales en el servidor. No se hicieron escrituras sobre inventarios existentes.
