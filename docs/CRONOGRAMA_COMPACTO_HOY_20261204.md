# Cronograma compacto y navegación a Hoy

Base integrada: 93cae5862ad5d1e1f26951f5c58aad74ffadcaad. Incluye auditoría y reportes de las entregas previas. Rama independiente: mejoras/cronograma-compacto-hoy.

## Comportamiento

- Semana y Gantt usan filas de 36 px, con cliente/tipo y título. Mes, frecuencia, prioridad y fechas completas permanecen en el detalle; no ocupan líneas adicionales en cada tarea del calendario.
- Cíclico, Emergente y WTW tienen etiquetas diferenciadas. Slotting y tareas sin clasificación conservan su identidad. WTW se reconoce por mención explícita de WTW, Wall to Wall o Inventario general; frecuencia ANUAL por sí sola no convierte un conteo en general. Un WTW emergente conserva ambas indicaciones.
- Los colores de las barras siguen representando el estado, no el tipo de inventario. La clasificación es visual; no modifica categorías ni estados almacenados.
- Búsqueda y estado permanecen visibles. Mes, frecuencia y prioridad quedan en Más filtros, que muestra cuántos filtros adicionales están activos cuando se pliega.
- Hoy vuelve al periodo actual sin cambiar de vista ni borrar filtros. Resalta la fecha, marca su columna en el Gantt y centra el día en el desplazamiento horizontal de la matriz anual. Restablece la posición vertical del calendario para ver el encabezado.
- El encabezado permanece visible al recorrer las filas. El refresco automático conserva el desplazamiento; no devuelve al usuario al principio de la lista.
- El Gantt mensual cabe en el ancho del panel de escritorio. En móvil conserva desplazamiento interno cuando hace falta para leer los días; la página no desborda.

## Verificación y coordinación

336 pruebas Node, 13 de despliegue y cuatro casos de navegador correctos. Verificación visual de semana y Gantt, filtros y detalle, lectura del maestro, fecha actual y navegación en móvil. El caso de Hoy se repitió después del último ajuste del encabezado mensual.

Solo se modifican `enterprise/public/centro.mjs`, `centro.html`, `centro.css`, compatibilidad del instalador y pruebas. No hay cambios SQL ni a Google, capturas, responsables, estados, SMTP, Calendar o reportes.

Para los compañeros: conservar `identidadAgenda`, `centrarHoy` y la recuperación del desplazamiento en `calendario`. No restaurar las filas con mes/prioridad/estado/fechas en líneas separadas. Al integrar nuevos controles del calendario, mantener los filtros y el detalle ya existente. Instalar por revisión exacta, sin forzar la validación si otro desarrollador actualizó el servidor.
