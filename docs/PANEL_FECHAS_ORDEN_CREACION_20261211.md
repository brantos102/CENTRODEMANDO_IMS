# Creación de Sheets, fechas y orden del panel

La creación operativa evita construir los informes auxiliares que no se usan al copiar la plantilla. La comprobación final del panel lee solamente la fila afectada. La cola prioriza PLANILLA_GOOGLE dentro de cada banda de antigüedad y conserva la prioridad de los trabajos que llevan más de un minuto esperando. No interrumpe trabajos en ejecución. El resultado del trabajo incluye duración del procesamiento; no incluye la espera en cola. No se ha medido la latencia en producción.

Para inventarios creados desde IMS, FECHA/HORA INICIO utiliza la creación registrada en MySQL, convertida a America/Guayaquil. La entrega utiliza el evento auditado cuando su fecha local coincide con la fecha de entrega confirmada. Cuando solo existe una fecha fiable, se muestra como fecha, sin inventar una hora.

ORDEN (E-MAIL) utiliza el asunto de la orden guardada en ims_cm_orden. No se fabrica un asunto si falta la orden. El asunto de entrega permanece en la evidencia de entrega y no reemplaza la orden original. Estos cambios no envían correos ni demuestran su recepción.

Entregar un inventario propio con archivo Google asociado encola la actualización del panel dentro de la misma transacción. Repetir la misma operación no duplica el trabajo. Se reutiliza el archivo existente. Los permisos Google y el conector siguen siendo necesarios para ejecutar la actualización.

En filas existentes se completan celdas vacías y se corrige la medianoche artificial cuando coincide el día y existe una hora comprobada. Se preservan asuntos y horas manuales. Un texto como ACTUADOR en una fecha se conserva y queda reportado en panel.incidencias: requiere revisión de esa celda. No se ejecuta una reparación masiva de filas históricas. Las entregas anteriores a esta versión no encolan retroactivamente trabajos.

## Validación

- 392 pruebas Node aprobadas.
- 187 pruebas Python aprobadas.
- Integración MySQL: entrega y reintento generan una sola actualización del panel; metadatos auditados y fecha de entrega histórica conservada.
- Pruebas con respuestas Google simuladas: conversión horaria, asunto original, actualización selectiva y conservación de datos manuales.
- Sin escrituras en Google ni despliegue en producción durante esta validación.
