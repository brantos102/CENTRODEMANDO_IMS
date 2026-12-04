# Eventos y planificación del cronograma

Base: dc09cd77a5d4ffa22194beca7b5f8b91af45fa29, que ya integra 5ccfa11. Rama: mejoras/eventos-detalle-cronograma.

## Resultado

- El calendario semanal muestra mes, frecuencia, prioridad, estado y rango de fechas. El Gantt incluye planificación y el listado incorpora inicio, fin, planificación y observaciones.
- Filtros combinables por mes planificado, frecuencia, prioridad y estado. La búsqueda incluye observaciones y categoría.
- Al seleccionar cliente o barra se abre una ficha con mes, categoría, frecuencia, prioridad, fechas, responsable, sede, observaciones y explicación del estado.
- El mes procede de la columna MES del cronograma, no se deduce siempre de la fecha: diciembre puede tener una tarea en enero. Hasta recibir una lectura nueva con ese campo, la interfaz señala explícitamente «según inicio».
- La fecha de fin explícita prevalece sobre una duración antigua en la representación del calendario y su exportación. Si falta, se muestra la fecha estimada por duración.
- Los eventos importados sin edición local muestran la planificación de la última lectura confirmada. Si hubo cambios locales, se conservan y se permite comparar con Google. El responsable planificado en Google se distingue de la asignación vigente en IMS cuando difieren.
- La explicación del estado distingue decisión IMS, lectura Google e inventarios vinculados. Entregado no implica diferencias resueltas. No se inventa una justificación cuando faltan observaciones.

## Activación

Desplegar la revisión y recargar el navegador. Ejecutar Actualizar métricas o esperar la lectura programada de Google habilitada para obtener MES. No se crean activadores ni se envían correos o invitaciones por consultar esta vista.

## Coordinación

Archivos tocados: `public/centro.mjs`, `centro.html`, `centro.css`; `src/centro/agenda-viva.mjs`, `migracion-centro.mjs`, `dominio.mjs`; compatibilidad del instalador y pruebas.

No hay migración SQL ni cambios a capturas, reportes diarios, SMTP, permisos o configuración de Calendar. La prioridad de estados de inventarios vinculados se conserva. Coordinar modificaciones de calendario con `agenda-viva.mjs` y `finalEvento`: no restaurar la antigua regla que prolongaba una fecha de fin explícita por duración.

Validación: 336 pruebas Node, 13 de despliegue y tres casos de navegador (calendario/ayuda, lectura del maestro y ficha/filtros). La última prueba se repitió con identidad única para no depender de una base sintética vacía. Se inspeccionaron capturas de escritorio y móvil. Las pruebas utilizaron datos sintéticos; no se consultó ni modificó el cronograma productivo.
