# Tabla de inventario, presencia y agenda — entrega 2026-12-10

Base: bcff51aabb9283bd3100d2b9b9941e7fca1519fb, rama mejoras/conteo-sheets-operativo.
Esta entrega conserva el registro de series en columna B, PLANILLA ALTERNA, permisos y mejoras anteriores. No modifica inventarios, permisos Google ni disparadores de producción durante las pruebas.

## Corrección de posiciones y tabla

El buscador genérico filtraba únicamente las filas ya cargadas (50 de 155 en la captura). Ahora delega la búsqueda al servidor, que aplica el alcance de usuario y los filtros antes de paginar. La prueba con 155 líneas coloca BM-E-42-5 en la última fila por ID y verifica que aparezca con una búsqueda en minúsculas.

Tabla de inventario presenta filas originales sin agrupar, con número, inventario, fechas, cliente, ABC, SKU, descripción, serie, lote, despacho, partida, categoría, estado de mercancía, posición, unidad, stock, conteos, diferencias, ajustes, motivo, justificación, observación, nueva posición y autores de capturas IMS. Los filtros de esas columnas operativas consultan todo el inventario. Número, inventario y fechas conservan filtros explícitos sobre filas cargadas; la ordenación visual también opera sobre filas cargadas. No es un editor de fórmulas ni una réplica completa de Google Sheets. La captura existente permanece disponible con Ir a contar.

Usuarios de capturas en IMS identifica participantes con registros locales auditados; no atribuye a una persona las capturas históricas importadas que carecen de esa evidencia. Los usuarios de conteo ciego no reciben stock ni diferencias y el servidor rechaza los filtros sobre esos campos.

## Presencia y análisis

Los usuarios visibles por sede y cliente aparecen con avatares de operario y nombre/posición/SKU. La lista permite centrar al compañero; al hacerlo sale del filtro Alertas si hace falta. Presencia: consulta cada 5 segundos, caducidad de 90 segundos. Representa la selección en IMS, no ubicación física, GPS ni una reserva exclusiva de la posición.

El análisis presenta tres bloques de efectividad con totales, validados, con diferencia, faltantes y sobrantes. Conserva el cálculo WMS existente y usa decimales exactos. No compensa sobrantes contra faltantes. Actualiza cada 10 segundos mientras está visible, conserva filtros e informa errores de actualización. PDF y Excel consultan datos actuales al descargarlos; no envían correo automáticamente.

## Agenda, cronograma y avisos

Categoría: Cíclicos, Emergentes, WTW. Frecuencia: mensual, emergente, semanal, quincenal, trimestral, semestral, anual y única. La edición conserva valores anteriores no incluidos en esas listas.

El trabajador actualiza estado y avance del evento cuando hay capturas en inventarios activos vinculados (objetivo cada 15 segundos, sujeto a disponibilidad de la cola). Al entregar todos los inventarios vinculados, se conserva la regla de entrega del evento y se encola la sincronización. La reapertura también actualiza Calendar.

CALENDARIO_CAMBIO publica el evento en Calendar y el cronograma del año de inicio, CRONOGRAMA - 2026 para los eventos de 2026. CALENDARIO_LOTE continúa limitado a Calendar: no reescribe masivamente el histórico del cronograma.

Para filas importadas se exige coincidencia única de cliente, título y fecha o metadatos previamente registrados. Se actualizan M (estado), N (fecha de entrega) y P (avance). Las fórmulas de avance se conservan; las fórmulas en otras celdas de destino bloquean el cambio con un error explícito. Un original eliminado no se recrea silenciosamente.

Los eventos nativos usan metadatos de fila con UUID y sede; reintentos no crean nuevas filas. Se verifican cabeceras, ambigüedades y cambios entre lecturas antes de escribir; después se releen estado y fecha. Las filas de GYE incluyen su sede en observación y no se importan como UIO. La importación administrativa existente del maestro continúa limitada a UIO. Eliminar un evento en IMS cancela Calendar y conserva su fila de Sheets; no borra registros históricos.

Calendar invita al responsable y al equipo asignado activo autorizado (administración, coordinación, líderes y operadores). Excluye auditores, cuentas inactivas, miembros excluidos y accesos revocados. Las cuentas deben tener correo válido. La aparición en cada calendario depende de la aceptación/configuración de invitaciones de Google. Los recordatorios automáticos incluyen próximos eventos y pendientes iniciados en los últimos 30 días, con una solicitud por persona/evento/día. No envían recordatorios de tareas entregadas.

## Requisitos de producción y comprobación

En Conexiones deben estar autorizados: sincronizar agenda, invitar al equipo, lectura y escritura de Sheets y, para correos automáticos, envío automático de correo. No se habilitan opciones desactivadas ni se sustituyen credenciales en esta entrega. La cuenta Google necesita editar el maestro. Los disparadores de Apps Script existentes permanecen intactos.

Tras instalar, comprobar con una operación real autorizada:

1. Buscar BM-E-42-5 en 261209_HYCITE desde Tabla de inventario, sin cargar manualmente todas las páginas.
2. Dos miembros abren posiciones distintas; revisar nombres y ubicaciones seleccionadas en el mapa.
3. Registrar una captura permitida y comprobar la actualización del análisis.
4. Crear o editar un evento, revisar el trabajo CALENDARIO_CAMBIO y confirmar su fila en cronograma y la invitación del equipo.
5. Entregar un inventario solo cuando corresponda y confirmar estado del evento y fecha de entrega. No entregar un inventario de producción únicamente como prueba.

Consulta de diagnóstico de solo lectura:

```sql
SELECT id,tipo,estado,actualizado_en,
 JSON_UNQUOTE(JSON_EXTRACT(parametros,'$.eventoId')) evento,
 JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.mensaje')) mensaje,
 JSON_EXTRACT(resultado,'$.cronograma') cronograma
FROM ims_cm_trabajo
WHERE tipo IN ('CALENDARIO_CAMBIO','CALENDARIO_LOTE','RECORDATORIO')
ORDER BY creado_en DESC LIMIT 20;
```

Pruebas realizadas con datos sintéticos y transporte Google simulado. No se enviaron invitaciones ni correos reales, ni se confirmó un despliegue en el servidor apps desde esta sesión.

Validación de entrega: 184 pruebas Python, 8 casos MySQL seleccionados y 3 escenarios de navegador (búsqueda/actualización del análisis, ajuste con C3, mobiliario y presencia). Suite Node completa aprobada; las pruebas de transporte Google utilizan respuestas simuladas, sin envíos reales.

## Integración de la revisión activa del servidor

El servidor informó como activa la revisión 6e4bbbbb7e78b6f8b33d13618f86b84986ff505f. Se integra su historial completo (a672596, 8a4b5ca y 6e4bbbb) mediante merge con la entrega 2277ed0. Se conservan las parejas A/pared, B–C, D–E del mezzanine, los pasillos visuales mínimos de 1,20 m, las plataformas ampliadas y los frentes de navegación. Se mantiene la tabla, los avatares, el análisis y la agenda de la otra rama.

El instalador reconoce ambas revisiones únicamente después de integrar su código. Continúa rechazando revisiones desconocidas; no se modifica el estado del servidor para eludir la comprobación.

Validación de la integración de 6e4bbbb: 384 pruebas Node, 184 pruebas Python y 3 escenarios de navegador aprobados (mezzanine WebGL, mobiliario/presencia y búsqueda BM-E-42-5 con actualización del análisis).
