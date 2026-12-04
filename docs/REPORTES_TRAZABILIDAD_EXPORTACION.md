# Reportes por cliente: consolidación, trazabilidad y exportación

Base de integración: `80a72611147cb190351251073303a24f905bc29a`, que incluye `d3081d39f630c3203b31c99f48000f56fd9f102b` del trabajo de conteo colaborativo. Rama de esta entrega: `mejoras/reportes-trazabilidad-exportacion`. No fusionar ni instalar una revisión antigua sobre esta entrega: comprobar la ascendencia de las ramas y la revisión activa antes de publicar.

## Comportamiento

1. El trabajo REPORTES_CLIENTES lee y contrasta la fuente original de cada cliente. Mantiene los mismos ocho IDs registrados.
2. Combina el histórico con los inventarios nativos según su estado, conserva filas repetidas de un mismo producto y reemplaza inventarios completos por su código.
3. Guarda los cortes ENTREGADO y EN_CURSO en MySQL antes de publicar el cliente. Cada corte se reemplaza transaccionalmente; un fallo en sus bloques revierte ese reemplazo.
4. Publica cada hoja de forma independiente. Si falla IMS_EN_PROCESO, mantiene la confirmación de IMS_CONSOLIDADO. Un fallo remoto conserva el corte local y la última publicación confirmada.
5. La consulta interactiva y las descargas leen MySQL, sin esperar conexiones a Google. Hasta el primer corte se presentan los inventarios locales con un aviso explícito.

La programación existente continúa a las 18:00 de America/Guayaquil. Con lectura autorizada pero sin escritura se guardan los cortes locales y se informa que falta autorizar la publicación. La pantalla consulta IMS cada 60 segundos cuando está visible y no se están editando filtros. Este refresco no inicia sincronizaciones con Google: muestra el corte disponible y sus fechas, no afirma que la fuente se acaba de leer.

## Interfaz y exportaciones

- Directorio de los ocho clientes: enlaces estables, cantidad de filas, hora de consolidación IMS, hora de publicación confirmada e incidencias por hoja y etapa. En móvil se presenta como tarjetas.
- Filtros globales por año, estado del reporte, código de inventario o producto, posición, estado de mercancía y resultado. Páginas de 100 filas. La búsqueda rápida y el orden de columnas dentro de la tabla se identifican como operaciones de la página visible.
- CSV, XLSX y PDF respetan los mismos filtros y exportan todas sus filas autorizadas, no solo la página visible.
- XLSX incluye TRAZABILIDAD e INVENTARIOS; conserva identificadores como texto y no interpreta fórmulas de las fuentes. PDF conserva las 30 columnas en bloques, repite ID y producto, y divide celdas largas entre páginas.
- Logo derivado del SVG corporativo existente, Schibsted Grotesk, Azul Real #1c58d7, azul profundo #0e2c6b y fondos de la paleta documentada. No incorpora dependencias nuevas.
- Fechas explícitas: lectura de fuente, consolidación, publicación confirmada y emisión. La firma permite indicar si la última publicación corresponde al corte actual. La nota de A1 en las hojas administradas registra también los tiempos sin mover las 30 columnas.
- PDF: hasta 20.000 filas y 32 MiB. Para volúmenes mayores, filtrar o utilizar XLSX/CSV. El límite de consolidación continúa en 200.000 filas.

## Datos incompletos y diagnósticos

Una fecha de inicio vacía se mantiene vacía. El filtro de año utiliza la fecha final cuando existe; las filas sin ambas fechas solo aparecen al consultar todos los años. Se muestran advertencias por fechas de inicio pendientes.

Una celda CLIENTE vacía dentro de un archivo registrado conserva su contenido original; la pertenencia viene del destino registrado. Se informa cuántas filas tienen ese campo vacío. Una fila con otro cliente explícito detiene la incorporación de esa fuente y muestra su número de fila. No se crean equivalencias de clientes automáticamente.

Se conservan código, etapa, hoja, número de fila y diagnóstico seguro de Google. No se exponen tokens, cuerpos HTML ni mensajes internos. Las consultas HTML del proxy se presentan como respuesta no válida con el estado HTTP. Se extienden los reintentos acotados de lectura a la comprobación de valores de Sheets; las escrituras no se repiten ante resultados inciertos.

## Integración y permisos

Migración aditiva `enterprise/sql/021_reportes_clientes.sql`:

- `ims_cm_reporte_cliente`: cabecera, firma y metadatos del corte actual por cliente/estado. Permisos SELECT, INSERT, UPDATE.
- `ims_cm_reporte_bloque`: filas JSON en bloques de 200. Permisos SELECT, INSERT, DELETE, restringidos a esta tabla de reportes.

No modifica el esquema ni las capturas de los inventarios. El instalador incorpora las tablas y sus permisos mínimos; reconoce como origen la revisión 80a7261 y conserva los orígenes anteriores. La comprobación HTTPS incluye el nuevo módulo de interfaz.

Los cortes externos corresponden a UIO. Administradores autorizados pueden consultar el histórico del archivo; los demás exportadores reciben únicamente códigos de inventario con permiso vigente. Los roles sin exportación y las otras sedes no reciben las filas del corte de UIO.

Las hojas originales Inventarios se conservan. La publicación continúa usando hojas temporales propias, comprobación de contenido y cambio final en lote. Las hojas vacías reciben cabecera y un rango filtrable de dos filas; no se inventan registros.

## Validación y coordinación

Pruebas de regresión del proyecto, integración MySQL con cuenta restringida, publicación parcial simulada, rollback de bloques, permisos revocados, filtros después de la primera página, PDF/XLSX reales, errores HTML y revisión visual de escritorio/móvil. Las pruebas usan datos sintéticos; no publican en los archivos productivos.

Antes de instalar, comprobar nuevamente ambas ramas remotas y la revisión activa. Descargar primero la rama colaborativa y conservar su SHA; descargar esta rama al final, porque el instalador valida contra FETCH_HEAD. Si el otro chat avanzó, integrar y probar sus cambios antes de continuar. No borrar la protección ni editar estado_despliegue.json para forzar la actualización.

Después de instalar: comprobar salud y revisión, ejecutar una consolidación manual, revisar el directorio de clientes, probar filtros y descargas, y verificar que las publicaciones confirmadas correspondan al corte. Compartir esa salida y el SHA activo con el otro chat antes de continuar nuevas mejoras.
