# Series físicas y adicionales en Sheets

Base integrada: `ed0e25227bd4aa3891b61fca76a9ce505c4d6f3d`. Se conserva la corrección del trabajador, la prioridad de la cola y los permisos anteriores. Esta entrega no ha sido instalada por esta sesión en el servidor de producción.

## Comportamiento

- Escanear una serie exacta desde la tabla registra cantidad 1 y la serie física en la misma transacción MySQL. La serie se valida contra la existencia autorizada. Reintentar no duplica el registro; C2/C3 reutilizan la misma serie. La captura de SKU sin leer la serie no se presenta como escaneo de serie.
- El flujo existente de la pestaña Series continúa registrando sus capturas. Una serie desconocida registrada como hallazgo se publica tanto en series físicas como en la alterna.
- La sincronización escribe cada serie auditada como texto en **B** de `PLANILLA DE SERIES FISICAS` (también reconoce `PLANILLA SERIES`). Conserva ceros iniciales y las fórmulas de A y C:F; no sustituye validadores con resultados calculados en IMS.
- Los adicionales llegan a `PLANILLA ALTERNA`: fecha de captura en Ecuador, código del inventario, número de fila, SKU, descripción, serie, lote, posición, cantidad en C1, observación y justificación. J/K quedan disponibles para reconteos manuales y fórmulas.
- Amplía el rango de las tablas nativas correspondientes cuando necesita filas adicionales, conservando columnas y configuración de tabla. Una estructura diferente genera una incidencia, no una sustitución de la hoja.
- Publica por lotes de hasta 200 capturas de cada tipo por documento y ciclo. Las marcas de fila y los valores se guardan en un mismo lote atómico; tras una respuesta perdida, vuelve a leer y reconoce lo ya publicado.
- Conserva filas manuales. Una coincidencia manual única puede vincularse sin reescribirla. Coincidencias ambiguas o cambios de contenido de una captura publicada se informan para revisión.
- Los inventarios en validación o entregados pueden terminar de publicar auxiliares auditados pendientes. En esos estados no importa ni publica C1/C2/C3 ni cambia el estado del inventario. Una vez confirmados sus auxiliares, salen de esa revisión pendiente.

## Alcance y límites

Requiere un archivo vinculado, sus hojas operativas, lectura programada y escritura de Sheets autorizadas, además de un trabajador activo. El plazo depende de la cola, permisos y cuotas de Google; no se garantiza publicación instantánea. Las lecturas y búsquedas de metadatos respetan el ritmo compartido del servicio.

Las capturas antiguas guardadas en `ims_nat_serie` y `ims_nat_hallazgo` se recuperan al sincronizar. No se deducen series físicas de un C1 antiguo ni del stock: la versión anterior del escáner solo guardaba la cantidad. No se inventan escaneos históricos.

No instala activadores ni ejecuta `onEdit`: las escrituras API no disparan ese evento. Se alimentan las columnas de entrada para que las fórmulas existentes de Sheets recalculen. Si las fórmulas de la plantilla faltan o están dañadas, requieren revisión separada; esta entrega no las reemplaza.

## Pruebas realizadas

373 pruebas Node y 184 pruebas Python aprobadas. Cuatro pruebas MySQL seleccionadas cubren el flujo completo de captura/publicación, ceros y conflictos, permisos y conteos agrupados. Dos pruebas de navegador confirman escaneo con Enter, acumulación/guardado masivo, registro único de la serie y reconteo C2. Google se simuló en estas pruebas; no se modificó una planilla real desde esta sesión.

## Validación operativa tras instalar

1. Abrir un inventario con planilla vinculada y escanear una serie real desde el campo Código/EAN/serie. Confirmar C1=1 e historial de Series físicas.
2. Consultar el estado de Sheets; esperar la confirmación del ciclo y comprobar la serie exacta en la columna B. Verificar el resultado de la fórmula de series de esa existencia.
3. Registrar un adicional y comprobar su fila en `PLANILLA ALTERNA`. Si tiene serie, verificar también su entrada en B.
4. Repetir la consulta/sincronización: no debe generar otra fila por la misma captura. Un reconteo C2 tampoco debe duplicar la serie física.
5. Si hay una incidencia, abrir la revisión de Sheets: identifica hoja, serie/SKU/posición y causa. No repetir capturas para intentar reparar una publicación pendiente.

## Archivos compartidos con el equipo

- `enterprise/public/app.mjs`: conserva el identificador de serie escaneada en el borrador y envío durable; no sustituir por la versión previa.
- `enterprise/src/dominio/conteo.mjs`, `enterprise/src/mysql/conteos.mjs`, `conteos-grupo.mjs`: campo opcional auditado, validación de cantidad 1 y escritura transaccional de la serie; no exige nuevas tablas ni permisos MySQL. Los grupos con varias filas para la misma serie requieren revisión explícita.
- `enterprise/src/centro/auxiliares-google.mjs`: publicación, recuperación e identificación de filas auxiliares.
- `enterprise/src/centro/conteos-google.mjs`: incorpora auxiliares al ciclo y limita las operaciones sobre entregados.
- `enterprise/src/centro/servicio.mjs`, `enterprise/public/ims.mjs`: estado pendiente e identificación de incidencias auxiliares.
- `enterprise/deploy/preparar_centro.py`: admite actualizar desde `ed0e252` y las revisiones ya integradas.

No modifica los scripts de la plantilla, los triggers, el login, el árbol de carpetas ni el visor de racks. El instalador existente verifica la versión y reinicia únicamente el servicio IMS; no hace falta crear otra planilla.
