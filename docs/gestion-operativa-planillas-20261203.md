# Gestión operativa y planillas · 3 de diciembre de 2026

## Problemas corregidos

El archivo `261202_HYCITE` se detectaba en Sheets, pero su cliente de línea `HYCITE2` no existía en el catálogo. La revisión preparaba un bloqueo y nunca creaba el inventario. La incorporación ahora prepara un identificador estable para un cliente nuevo de una fuente autorizada y lo materializa dentro de la transacción de incorporación. Conserva el nombre exacto: `HYCITE2` no se fusiona con `HYCITE`. Nombres vacíos o ambiguos y cambios de cliente en inventarios existentes siguen requiriendo revisión. Revisar el plan no escribe clientes.

La entrega ya no requiere el estado intermedio En validación. El líder o administrador autorizado puede entregar desde En proceso; confirma expresamente las líneas pendientes y registra asunto de entrega o justificación. La reapertura requiere motivo, conserva capturas y retira el inventario de la vista de entregados. Una decisión de estado registrada en IMS prevalece sobre las siguientes lecturas de Google. Los ajustes siguen exigiendo C1, C2 y C3; los conteos permanecen inmutables salvo anulación auditada autorizada.

La consolidación incluye los entregados con conflictos de Google y conserva las incidencias junto con los indicadores calculados de las capturas locales. No reemplaza cantidades por la fuente. Si falta stock histórico, publica la cobertura con indicadores no calculables en `null`, sin inventar una exactitud. Los horarios existentes de lectura y publicación se mantienen.

## Interfaz

- Inventarios y documentos tiene acceso en la navegación, modal amplio, desplazamiento horizontal, filtros por estado y responsable y orden por encabezados.
- El responsable puede cambiarse con auditoría aunque el inventario esté entregado, sin modificar su estado ni cantidades. Se comprueba cuenta activa y sede autorizada.
- Resultados muestra C1, C2 y C3 en columnas independientes, estados con color, filtros de resultado y búsqueda sobre todo el inventario autorizado con paginación. Gráficas y SKU críticos permiten filtrar resultados. Cada fila abre la ubicación y SKU en IMS o el modal de ajuste autorizado.
- Inventarios pendientes, series, revisión administrativa y planillas anteriores quedan plegados. La pestaña Series abre automáticamente su sección. El conteo sigue ocurriendo en IMS.
- Entregar desde IMS abre el formulario en un modal. La visibilidad del stock tiene acceso desde la terminal y conserva la autorización del servidor.

## Exportación

La referencia es el XLSX adjunto por el usuario. El libro operativo tiene ANALISIS, PLANILLA DE CONTEO FISICO, PLANILLA DE SERIES FISICAS y PLANILLA ALTERNA. Conserva las 30 columnas de la planilla base, identificadores, cantidades exactas, ceros, fórmulas propias de físico/diferencia/resultado y protección de la copia de revisión. Las hojas técnicas de auditoría no aparecen en el libro operativo; sus registros permanecen en la base.

Se incluyen auxiliares originales compatibles cuando existe un respaldo autorizado y registros complementarios de IMS. No se reutilizan fórmulas externas ni funciones `__xludf.DUMMYFUNCTION` exportadas por Google. El análisis usa las reglas existentes de ITSANET IMS/WMS y valores actuales; no copia cifras del XLSX de ejemplo. La presentación se reconstruye: no es una copia binaria de gráficos, hojas internas ocultas o scripts del archivo adjunto.

Los números no tienen ceros decimales de relleno. SKU y series se conservan como texto. Cantidades que exceden 15 dígitos significativos permanecen como texto exacto, sin fórmulas que las redondeen en Excel. Los exportables son copias de revisión; no reimportan capturas ni permiten modificar conteos en IMS.

El PDF usa tablas apaisadas A3, resumen de análisis y bloques que repiten producto, línea y posición para conservar las 30 columnas con legibilidad. Admite 20.000 líneas; archivos mayores usan XLSX. Un texto que supera una página requiere XLSX.

Google Sheets abre el archivo original cuando existe. En su ausencia permite crear una planilla de cuatro hojas en la cuenta conectada, con fórmulas y protección. Requiere autorizar escritura de Sheets. No comparte archivos ni envía correos automáticamente. Límite de creación: 10.000 líneas y 12 MiB de solicitud. La reserva persistente evita duplicar una creación incierta; si Google no confirma la respuesta debe revisarse Drive antes de repetir. Una copia creada se reutiliza: no se sobrescriben revisiones externas automáticamente.

## Despliegue y validación

Se integra la revisión anterior `7b837871c45f9b4563d7277117284bff23eddd5a` en la precomprobación. El único privilegio adicional es INSERT sobre el catálogo de clientes, sin UPDATE ni DELETE. No se añaden tablas ni se reimportan usuarios. Se conservan configuraciones de Google, SMTP y ERP.

El instalador ejecuta pruebas y actualiza exclusivamente el servicio IMS, con la reversión existente. Después de instalar, Actualizar métricas inicia la secuencia de lectura/incorporación; con la actualización programada activa, la revisión completa se repite cada 30 minutos. La vista del monitor se refresca cada 15 segundos desde MySQL.

Validación con datos sintéticos: pruebas unitarias Node y Python, MySQL con privilegios de operación, navegador Chromium y comprobación independiente del XLSX/PDF. Google se prueba con respuestas simuladas, sin crear documentos reales ni enviar correos durante las pruebas. La autorización y disponibilidad de la cuenta Google se verifican en el servidor al usar la función.
