# Entregas y métricas de Google

Esta revisión continúa sobre `13c78f559719510371304ffb8a41299eb2a2e7b7`, la versión identificada en el registro de instalación del Centro. La instalación se realiza con `habilitar_centro.sh REVISION --actualizar-conteo` y conserva el mecanismo existente de preparación y reversión.

## Problema corregido

La revisión comparaba capturas y creaba inventarios en proceso. Un cambio a Entregado en el panel podía quedar como «Sin cambios» cuando las cantidades ya coincidían. El tablero seguía usando cifras del respaldo importado y, para inventarios operativos, podía sustituir las unidades contadas por stock teórico.

La entrega, fecha final y orden de correo se revisan ahora como cambios propios. La entrega puede registrarse con fecha pendiente y completarla en una lectura posterior. Se conserva una entrega existente cuando una fuente vuelve a mostrar un estado anterior.

## Comportamiento

- Las acciones individuales son Registrar entrega, Incorporar inventario y Actualizar datos. Se muestran el estado de Google, el estado de IMS, la orden y la fecha disponible.
- La sincronización conserva cantidades existentes, ceros, notas, fotos, códigos y datos originales. Las diferencias quedan visibles. Una entrega aplicada manualmente con diferencias conserva sus conteos y deja pendiente la publicación de sus KPI.
- Un vínculo nuevo con una tarea existente exige un único archivo de origen y sede coincidentes. No se cierran otras tareas por compartir cliente.
- Actualizar métricas consulta el panel, incorpora novedades compatibles, actualiza el cronograma y consolida las entregas. La incorporación manual también continúa con la consolidación.
- La opción de lectura programada ejecuta esa secuencia cada 30 minutos. Los pasos e identificadores quedan guardados para continuar después de un reinicio sin repetir la incorporación. Los conflictos requieren revisión.
- Las tarjetas anuales usan las columnas J:L del panel actual para las sedes consultadas. Los inventarios propios de IMS siguen visibles en actividades y archivos. El cumplimiento usa las tareas del cronograma. Los cambios locales de agenda conservados pueden explicar diferencias respecto a la agenda de Google.
- La última consulta del panel queda visible. Una fila retirada del panel deja de participar en sus métricas y se conserva como evidencia histórica.

## Instalación y comprobación

La migración `019_origen_google.sql` añade dos tablas propias para evidencia y panel actual. La actualización no reimporta el respaldo. Debe utilizarse la revisión exacta publicada, obtenida con `git fetch`, y el instalador de esa misma revisión.

Después de instalar, entrar como administrador y pulsar Actualizar métricas. Revisar el resultado de cada etapa en Trabajos y descargas. En Validación y conexiones, comprobar los códigos completos de los inventarios reportados y resolver las diferencias que se indiquen. Verificar que una tarea futura del mismo cliente mantiene su estado.

Un Entregado sin fecha final o cantidades en el panel conserva esos campos pendientes. La sincronización no inventa fechas ni deduce unidades. La recepción de una orden en el panel conserva el asunto como evidencia de origen; no supone una nueva consulta o envío de correo.

## Validación de esta revisión

Se utilizaron MySQL 8.0.46, Chromium y datos sintéticos en bases separadas de la operación. Las comprobaciones incluyen entrega sin capturas nuevas, fecha pendiente y posterior, orden conservada, tarea futura intacta, diferencias locales conservadas, repetición idempotente, recuperación del proceso, permisos SQL limitados, panel actual sin sumar inventarios locales, y acciones de interfaz sin casillas.

Resultados verificados en tandas, con repetición dirigida de los casos corregidos:

- 309 pruebas de Node.
- 179 pruebas de Python, incluido el instalador.
- 191 casos de integración MySQL. Cuatro comprobaciones opcionales del montaje completo de piloto/permisos quedaron sin ejecutar en este entorno.
- 44 casos de navegador, incluidos inventarios, calendario, usuarios, reportes, mapas y gestión Google.

La instalación y conciliación sobre los datos del servidor `apps` siguen siendo una comprobación posterior. Esta validación no certifica que el servicio remoto ya esté actualizado.
