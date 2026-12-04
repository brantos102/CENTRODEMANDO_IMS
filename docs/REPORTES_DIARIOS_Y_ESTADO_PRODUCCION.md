# Reportes diarios y estado del panel de producción

Base integrada: `d3081d39f630c3203b31c99f48000f56fd9f102b`, que conserva las mejoras anteriores de conteos, ajustes, planillas, gestión y SMTP. Esta rama añade reportes y actualización de estados; no requiere modificar el esquema SQL.

## Reportes por cliente

Los ocho archivos proporcionados por administración están registrados en `enterprise/src/centro/destinos-reportes.mjs`. Sus identificadores permanecen estables. Los demás destinos válidos pueden seguir resolviéndose desde HISTORIAL_REPORTES, incluidos enlaces, chips e IDs literales. Una asociación no identificada se informa por separado y no impide procesar los demás clientes.

La consulta lee la pestaña original `Inventarios` mediante Sheets API. Comprueba cabeceras, cliente, fechas y cantidades; pagina la lectura y conserva los identificadores de texto. La caché de consulta dura como máximo un minuto, tiene límite de filas y está separada por configuración y archivo. Los permisos se vuelven a comprobar para cada solicitante. Una lectura fallida se presenta explícitamente como datos de IMS únicamente y no permite descargar silenciosamente un CSV incompleto.

La vista ofrece todos los años o un año concreto, entregados o en proceso/en validación, fecha de consulta de Google, enlace al archivo original y CSV completo. La tabla muestra como máximo 200 filas y lo indica. Los años se obtienen de los datos; el título del libro no se usa como prueba de que sus filas pertenezcan a ese año.

El reporte combina el histórico original y los inventarios actuales de IMS por código de inventario completo. No elimina filas por SKU: un SKU puede repetirse en distintas posiciones. Los nativos de IMS prevalecen para conservar sus capturas y ajustes auditados; un inventario abierto, cancelado o cerrado sin consolidar no aparece como entregado por existir todavía en el reporte original. La consulta de coordinadores mantiene los códigos de inventario autorizados. Los archivos de clientes son de UIO y no se muestran como reportes de GYE.

## Consolidación a las 18:00 de Ecuador

El planificador persistente de IMS utiliza America/Guayaquil. Desde las 18:00 encola una operación identificada por fecha, por lo que los siguientes minutos y los reinicios del servicio no duplican el trabajo del día. Si está detenido a esa hora y vuelve más tarde el mismo día, encola el trabajo pendiente al volver. No se instala un segundo trigger en Apps Script.

- KPI de entregados: conserva la consolidación por estado, con incidencias informativas.
- Reportes de clientes, si Sheets tiene escritura autorizada: `IMS_CONSOLIDADO` para entregados e `IMS_EN_PROCESO` para abiertos, dentro de los mismos archivos existentes. Un consolidado sin filas conserva su cabecera y retira valores anteriores de la pestaña administrada por IMS.
- Corte general: ZIP con un CSV de todos los clientes e inventarios abiertos autorizados, incluidas sedes UIO/GYE y clientes sin archivo Google asociado. Incluye sede y estado; se consulta en Trabajos y descargas y expira después de siete días. Su descarga revalida los permisos actuales. También puede solicitarse desde Reportes por cliente.

Las pestañas originales se conservan. La publicación usa pestañas temporales propias, escritura RAW, verificación de bloques y sustitución de valores mediante batchUpdate. No ejecuta fórmulas provenientes de una celda. Se vuelve a leer el original antes de publicar para detectar cambios durante la preparación. Los permisos de la conexión y la identidad de la pestaña de destino siguen siendo obligatorios; la validación operativa del inventario no es un requisito para consolidar.

## Estados durante la coexistencia con Google

La consulta ligera de producción cada cinco minutos actualiza directamente el estado de un inventario nativo vinculado de forma única al archivo del panel, sin esperar a incorporar capturas ni aprobar diferencias. Se conserva la lectura completa cada treinta minutos y el refresco de la pantalla cada quince segundos.

La actualización del panel registra auditoría, conserva el número de conflictos existentes y no modifica C1/C2/C3, stock ni ajustes. En esta fase de coexistencia, el estado del panel prevalece sobre una decisión local de proceso/validación para un inventario vinculado. Las cancelaciones y cierres explícitos sin consolidar se conservan, y un entregado no vuelve a proceso por una fuente atrasada. Si el vínculo es ambiguo o la fecha de entrega es inválida, se informa la incidencia.

La revisión completa y las herramientas de validación siguen disponibles para conciliar cantidades y otras diferencias. Se conserva la lógica de entrega manual y de reapertura de la revisión base; no se modifica la fuente Google durante la consulta de estados.

## Verificación y puesta en servicio

Se verificaron los metadatos de los ocho archivos reales y cabeceras/muestras de sus fuentes mediante lecturas del conector. No se escribió en los libros de producción. Las pruebas de publicación, correo y conteos usan datos sintéticos.

Antes de instalar, comparar de nuevo la rama del otro trabajo y conservar cualquier revisión posterior mediante integración. El instalador admite las revisiones anteriores verificadas, incluida d3081d3; no se edita manualmente el estado de despliegue ni se omiten sus comprobaciones. La publicación del código y su instalación son pasos separados.

Después de activar: comprobar la revisión en `/salud`, abrir un reporte con Todos los años, contrastar su origen y filtrar En proceso; comprobar el trabajo diario de las 18:00, las dos pestañas del mismo archivo y la descarga general. La ejecución real de ese trabajo y sus permisos externos se confirman en el servidor, no a partir de las pruebas sintéticas.
