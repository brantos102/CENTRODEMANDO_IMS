# Auditoría operativa y coordinación · 4 de diciembre de 2026

## Base integrada

Esta entrega integra **80a72611147cb190351251073303a24f905bc29a** (reportes diarios y estados del panel) y **5ccfa11ad3ad7bc483780c7cf5cb614f306c304d** (cortes transaccionales en IMS, trazabilidad y exportación). El usuario confirmó que 5ccfa11 es la última revisión instalada. La rama de trabajo es `mejoras/auditoria-panel-20261204`; no reemplaza las ramas de los compañeros.

Se conservan las tablas aditivas 021, los reportes de ocho clientes, el directorio, filtros globales, exportaciones, publicación por hoja y programación a las 18:00 de Ecuador. Se conserva también la prioridad de SMTP, la sincronización Calendar, los destinatarios autorizados y sus comprobaciones de identidad. No se enviaron correos ni invitaciones ni se publicaron archivos productivos durante las pruebas.

## Cambios

- **Filtro de resultados:** la API recibía `resultado` pero lo rechazaba en su lista de parámetros antes de consultar MySQL. Ahora lo admite solo en `/analisis`, valida sus valores y rechaza parámetros repetidos. El navegador conserva la selección al recargar el análisis.
- **Tablas:** filtros por columna combinables con ordenamiento. Actúan sobre las filas cargadas; los filtros generales del análisis y del reporte de cliente buscan en todo el conjunto autorizado. No se presenta una página parcial como búsqueda completa.
- **Detalle:** cada línea abre un modal con cantidades C1/C2/C3, stock, físico, diferencia, ajuste, motivo, justificación, observación y versión. El acceso al conteo y al ajuste conserva los permisos. Los conteos no se editan; el ajuste mantiene el requisito de tres conteos.
- **Seguimiento:** Observaciones / seguimiento en Inventarios y documentos, con responsable, autor y fecha en auditoría. La edición comprueba una versión para no sobrescribir la nota de otra persona. No cambia estado ni cantidades.
- **Efectividad:** filas con los tres indicadores en 100% se distinguen de filas con otro resultado. La ausencia de un indicador no se convierte en cero ni en una exactitud confirmada. El porcentaje C1 de la terminal se consulta cada diez segundos sin reemplazar formularios abiertos.
- **Auditoría por inventario:** diferencia ENTREGADO consolidado en IMS, pendiente de consolidar y excluido por estado. Informa incidencias y comprobante de publicación en Sheets por inventario. Una publicación antigua sin listado de inventarios se muestra sin confirmación individual, no como archivo inexistente. La reapertura excluye el inventario de los resultados finales.
- **KPI:** la pestaña Analítica incluye resultados por cliente/sede/estado y distribuciones normalizadas de motivos y justificaciones de inventarios operativos autorizados. Los porcentajes de categorías usan como denominador las líneas con categoría registrada en ese grupo; valores ajenos al catálogo se agrupan en POR REVISAR. El histórico continúa en los reportes consolidados.
- **HYCITE:** equivalencia explícita HYCITE2 → HYCITE, confirmada por el usuario. Agrupa reportes e indicadores sin cambiar IDs, permisos, capturas ni el nombre original de las filas. Nuevas fuentes usan HYCITE cuando existe; las ya vinculadas conservan su identidad. No se aplican equivalencias por parecido a otros clientes.
- **Marca:** conserva la exportación por cliente del compañero y reutiliza su generador XLSX con logo. El libro por inventario mantiene cuatro hojas y añade logo en el análisis. PDF utiliza el logo existente, la fuente corporativa disponible y la paleta azul. CSV conserva su esquema de datos: este formato no admite imágenes.

## Google: creación y actualización

Conexiones incorpora **Crear inventarios UIO copiando INVENTARIOS_UIO**. Requiere escritura Sheets y renovar el consentimiento de Drive para copiar el archivo existente. La opción queda desactivada hasta autorizarla. Con ella activa, se encolan las creaciones de IMS con stock activo y acceso autorizado a las cantidades para la cuenta del programador; también se puede solicitar desde el análisis.

Se copia el archivo completo de la plantilla configurada en el código original (`1Y2VZpr-fy6iuZyfX-96N1r9l3WdZOBfFnEV6Y2BHWog`), incluyendo el proyecto vinculado, protecciones y validaciones. No se reemplaza el contenido de los proyectos de producción. Se comprueban las columnas y las fórmulas base de R/S/T en la fila 2 antes de rellenar la copia. Se conservan R:U, se rellenan datos de entrada, se mantiene el código operativo y se registra el enlace en PANEL DE CONTROL. Las solicitudes inciertas quedan pendientes para revisión y no vuelven a crear archivos automáticamente.

Google no copia activadores instalables ni concede autorizaciones personales de Apps Script. Deben revisarse en la nueva copia antes de usar sus funciones que los requieran. Esta entrega no inventa ni instala activadores de los usuarios. GYE requiere su propia plantilla verificada; no utiliza la de UIO silenciosamente. La prueba de copia/registro usa respuestas simuladas; falta la comprobación real con la cuenta autorizada.

Actualizar métricas conserva la secuencia de lectura/incorporación/consolidación y, con escritura autorizada, actualiza indicadores de entregados en el panel madre y después los reportes de clientes. Solo escribe indicadores calculados y no ambiguos; preserva fórmulas existentes, estados y observaciones originales de producción. No reemplaza conteos ni stock desde este proceso. La actualización de indicadores del panel es una tarea explícita PANEL_METRICAS, con resultado y errores visibles.

## Archivos y puntos de coordinación

| Área | Archivos principales | Precaución al integrar |
|---|---|---|
| API y gestión | `src/http/api.mjs`, `src/centro/servicio.mjs`, `auditoria-inventarios.mjs` | Conservar validación de parámetros, permisos y control de versión de notas. |
| Google y clientes | `google-delta.mjs`, `clientes-identidad.mjs`, `clientes-reportes.mjs`, `reportes-google.mjs`, `plantilla-operativa.mjs` | Conservar identidad de líneas, archivos destino, cortes locales y confirmaciones por hoja. No hacer una fusión física del catálogo para HYCITE. |
| Trabajos | `trabajos.mjs`, `google-oauth.mjs`, `conectores.mjs` | Conservar la programación, reservas contra duplicados y consentimiento requerido. Las tareas externas no deben repetirse a ciegas. |
| Interfaz | `centro.mjs`, `operacion.mjs`, `ims.mjs`, `tablas.mjs` | Mantener el módulo `reportes-clientes.mjs` integrado del compañero, filtros globales y formularios de captura. |
| Exportación | `archivos.mjs`, `pdf.mjs`, `exportar-cliente.mjs` | El generador compartido soporta libro por inventario y reporte por cliente; probar ambos. |
| Despliegue | `deploy/preparar_centro.py`, migración 021 y manifiesto de interfaz | Se reconoce 5ccfa11 y se mantienen sus dos tablas, permisos mínimos y 38 archivos de interfaz. No editar el estado registrado para forzar un despliegue. |

Antes del siguiente despliegue del equipo, obtener todas las ramas y comprobar que su revisión incluye esta entrega y 5ccfa11. Si una rama avanzó, integrar sus diferencias y probar antes de publicar; no usar force-push ni sustituir archivos completos por versiones anteriores. Compartir el SHA instalado y el resumen de cierre con los demás desarrolladores.

## Validación de esta integración

- 335 pruebas unitarias Node correctas.
- 184 pruebas Python correctas; después se verificaron nuevamente las 13 de despliegue, incluyendo el origen instalado 5ccfa11.
- 80 pruebas MySQL del Centro correctas, más una prueba nueva del programador de plantillas. Se repitió también la publicación parcial del compañero, conservando el corte local aunque Google falle.
- 22 pruebas de incorporación Google correctas con respuestas externas simuladas, incluida HYCITE2.
- Navegador: 50 de 52 casos pasaron en la ejecución completa. Dos casos fallaron por datos de prueba reutilizados y una espera de carga; se aislaron los códigos de prueba y se esperó la carga inicial. Ambos pasaron en la repetición dirigida final. El filtro nuevo, el detalle, los estados y los reportes del compañero pasaron en la ejecución completa.
- Se inspeccionó el PDF renderizado y el XLSX sintético (cuatro hojas, logo, fórmulas y protección).

No se ha instalado esta revisión en producción desde este entorno. La copia real de la plantilla, sus funciones Apps Script y la escritura del panel deben comprobarse con la cuenta autorizada después del despliegue. El instalador comprueba el origen antes de ejecutar las pruebas y vuelve a comprobarlo bajo bloqueo; no se elimina esa protección. Si otro compañero instala una revisión posterior, integrarla antes de intentar actualizar.
