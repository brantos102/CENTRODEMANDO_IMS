# Gestión y actualización de inventarios · 2 de diciembre de 2026

Esta revisión continúa el Centro publicado en `e7a733b6eee468416dda1006195e9219d14a742f` y las mejoras de interfaz de la rama `mejoras/historial-conteo-colaborativo`. La comprobación del servidor compartida por el usuario confirma servicio activo, HTTPS y cinco cuentas pendientes de cambiar clave; es una observación anterior a esta revisión. No se dispone de una sesión SSH al servidor `apps` desde el entorno de desarrollo.

## Conteos y ajustes

- Los registros C1/C2/C3 siguen siendo inmutables. Un operario no puede anularlos ni reiniciarlos.
- Un administrador o líder con supervisión del inventario puede anular y reiniciar los tres conteos de una línea. Debe indicar un motivo de diez caracteres o más. El historial conserva cantidades, ajuste anterior, usuario, fecha y versiones. La actualización SQL solo admite el vaciado respaldado por ese evento de auditoría.
- Un ajuste requiere C1, C2 y C3, incluso cuando alguno es cero. La cantidad es el **ajuste total** de la línea: positivo suma, negativo resta. Cambiarlo conserva el anterior en auditoría y no modifica los tres conteos.
- Motivo y justificación se eligen de catálogos cerrados basados en las opciones proporcionadas. Espacios, mayúsculas y acentos se normalizan. El análisis agrupa las variantes reconocidas; los valores históricos desconocidos aparecen juntos como `POR REVISAR`, conservando su texto original.
- El análisis presenta pendiente, faltante, sobrante y correcto, permite abrir SKU/posición en el conteo y acceder al ajuste habilitado. La vista de análisis muestra hasta mil líneas; la tabla de inventario conserva filtros sobre todo el inventario y la exportación incluye todas las líneas autorizadas.
- Se conserva la entrega con diferencias. Una entrega incompleta requiere la confirmación que ya existe en el sistema.
- La opción de anular un inventario creado por error exige código exacto y motivo. Pasa a cancelado y conserva los datos. No se ejecutó ninguna anulación sobre `231126_DEGSO`.

## Selección, planillas y seguimiento

`/ims` sin inventario muestra cliente e inventario base. Las opciones se ordenan por nombre descendente y la creación sugiere `AAMMDD_CLIENTE`, por ejemplo `261201_DEGSO`. Los códigos anteriores se conservan.

La consulta de planillas permite elegir inventarios autorizados de los mismos clientes, consultar sus capturas actuales y las hojas auxiliares disponibles en el respaldo original. Las hojas originales representan el corte migrado, no una consulta en vivo a Google.

El Centro refresca su consulta cada diez minutos. El conteo recibe el progreso compartido con el latido de presencia cada cinco segundos. Se mantienen las mejoras anteriores de ventana integrada, nombres de participantes, advertencia de coincidencia en una posición y atenuación del mapa.

## Google y correo

La lectura y la incorporación de Google eran trabajos separados. Con Sheets autorizado y el actor automático configurado, se programa una revisión cada treinta minutos y se encolan los grupos aplicables de los últimos treinta días que no tengan conflictos. Puede desactivarse en Conexiones. No solapa una lectura con una incorporación pendiente.

Los vínculos del panel pueden venir de la columna ID, un enlace, una fórmula HYPERLINK o un chip de archivo. Una fuente entregada solo se marca como entregada en IMS si tiene fecha final válida, C1 completo e identidades, stock y capturas conciliados. Las diferencias locales quedan para revisión. Una línea reiniciada en IMS no se repuebla desde Google.

El ID `1QPDNLYYqLXkOjNyWoL49JepzxW32XaTskLWfSYOfCdE10Dt62FAfhlsD` es un proyecto de Apps Script. La integración usa la API de Sheets y el maestro ya configurado en el código; no usa ese ID como hoja ni instala activadores en Apps Script. Queda pendiente verificar la lectura real de `261201_DEGSO` con la cuenta del servidor.

Desde el historial puede enviarse un correo de inicio o entrega con enlace al correo asociado y el XLSX actual dentro de un ZIP. El mensaje incluye logo, HTML y alternativa de texto. El correo de entrega exige el estado entregado. Cada envío se registra en la cola y conserva su operación para reintentos. Las descargas XLSX/PDF mantienen las restricciones del perfil; XLSX administrativo incorpora auditoría de ajustes y anulaciones. Los enlaces Sheets existentes corresponden al último consolidado confirmado de clientes.

## Instalación y comprobación

Usar `enterprise/deploy/habilitar_centro.sh REVISION --actualizar-conteo` desde una revisión descargada y comprobada. Prepara una copia aislada, reutiliza la configuración activa, agrega las tablas de orden/presencia si faltan y reemplaza exclusivamente el trigger anterior reconocido. El reemplazo conserva una protección temporal y puede reanudarse si se interrumpe.

El instalador valida módulos, configuración y totales históricos antes de activar el servicio propio; comprueba HTTPS y puede restaurar la unidad anterior si falla la activación. La activación reinicia brevemente el servicio IMS. No reinstala las cuentas ni ejecuta la importación administrativa completa.

Las pruebas se ejecutan sobre MySQL y usuarios sintéticos. Cubren permisos, conteos inmutables, reinicio auditado, ajuste tras C3, entrega incompleta confirmada, incorporación automática, conflictos, referencias Google y correos simulados. La verificación en el servidor y las autorizaciones externas permanecen pendientes de instalación.

Después de instalar, consultar el informe de cierre y Centro → Conexiones → Inventarios. Verificar el último trabajo de lectura e incorporación y buscar `261201_DEGSO` en el historial: si la fuente está entregada, no debe buscarse únicamente bajo el filtro de pendientes/en proceso. Para las cuentas pendientes, cada persona entra con su correo y clave temporal, cambia la clave en Centro → Mi perfil y recibe la asignación de líder/equipo correspondiente.
