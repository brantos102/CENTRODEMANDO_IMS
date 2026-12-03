# Centro compacto, correo corporativo y ajustes auditados

Origen integrado y confirmado en el servidor: `68ce6a12e38be89c626d62c9e2d8df5747e92b47`.
El instalador admite esta revisión, comprueba el estado antes de instalar dependencias y vuelve a comprobarlo bajo el bloqueo de despliegue. No se modifica manualmente el manifiesto de publicación.

## Identidad Google

`CUENTA_DISTINTA` en la etapa `IDENTIDAD` corresponde al consentimiento de la conexión compartida, cuyo retorno es `/api/centro/google/callback`. La cuenta principal confirmada por Google debe coincidir con la configurada. Se conserva la conexión anterior ante un fallo.

Los integrantes ingresan con el botón de Google del acceso IMS (`/api/sesion/google/callback`). Deben existir como usuarios activos, con sus sedes y permisos. El nuevo texto diferencia las dos acciones; no se relaja la comprobación de identidad ni se vinculan alias automáticamente.

## Correo

Si existe una configuración SMTP, tiene prioridad para recordatorios y reportes. Gmail sigue disponible únicamente cuando no existe SMTP; un fallo SMTP no cambia silenciosamente de remitente. La opción de recordatorios automáticos del SMTP seleccionado determina su programación.

Se admiten 587 y 2525 con STARTTLS obligatorio y 465 con TLS directo. Nunca se autentica antes de negociar TLS. La contraseña vacía conserva el secreto cifrado solo si servidor y usuario coinciden con los guardados. Cambiarlos exige introducir su contraseña. La interfaz muestra transporte, remitente, servidor y puerto, pero no recupera el secreto.

Configurar en Conexiones → Cuenta y agenda → Correo corporativo por SMTP. Para el servicio solicitado: `pro.turbo-smtp.com`, puerto `587` o `2525`, remitente `notificaciones@flexnetecuador.com`; introducir usuario y contraseña exclusivamente en ese formulario privado. La IP de origen permitida depende de la salida de red del servidor, no del campo remitente.

La plantilla usa el logo existente, HTML y texto alternativo, cliente, sede, fecha, responsable, estado, detalle y siguiente paso. Los reportes conservan los adjuntos. Las pruebas usan transportes simulados: no se envían correos reales.

## Interfaz y gestión

- Calendario semanal compacto con barras de estado, rótulos de cliente/tarea y detalle de responsable/sede; mantiene las fuentes reales y la conciliación existente.
- Tarjetas y cronograma más compactos en escritorio; se conserva el diseño móvil.
- Tablas con encabezados ordenables y búsqueda sobre filas cargadas. Se indica cuántas filas se muestran; no se presenta este filtro como búsqueda sobre registros todavía no cargados. Los números se comparan con precisión decimal y los códigos conservan sus ceros.
- Historial: cantidades y porcentajes sin ceros decimales sobrantes; fechas ordenadas por el valor original, estado por inventario y acceso a asignar responsable mediante la tarea vinculada.
- Estados nativos: en proceso → pendiente de validación → entregado; desde validación puede volver a proceso. No se transforma arbitrariamente un inventario entregado en pendiente.
- Entrega manual: asunto del correo o justificación de al menos diez caracteres, guardados en la auditoría existente. No envía correo al registrar el asunto. Conserva la confirmación explícita cuando hay líneas sin contar. Las incorporaciones automáticas de Google conservan su procedencia y su flujo de revisión.
- Análisis: estado de discrepancia, cantidades C1/C2/C3 y número de conteos. Modal de búsqueda por SKU/posición/descripción que consulta todo el inventario autorizado y pagina las coincidencias, seguido del modal de ajuste.
- Ajuste disponible únicamente tras los tres conteos y para las cuentas autorizadas. No modifica los conteos; conserva total de ajuste, categorías, control de versión e idempotencia.

La sincronización existente se conserva: lectura ligera de estados/agenda cada 5 minutos y lectura completa cada 30 minutos cuando están habilitadas; el panel consulta IMS cada 15 segundos. No se alteran fuentes Google, cantidades, histórico ni asignaciones durante el despliegue.

El punto solicitado «en la consolidación de inventario por cliente» quedó incompleto y requiere precisar el cambio; los reportes y reglas actuales se conservan.

## Verificación del 3 de diciembre de 2026

- 322 pruebas JavaScript y 184 pruebas Python aprobadas.
- 71 pruebas de integración del Centro aprobadas con usuario SQL operativo y datos sintéticos.
- 49 recorridos de navegador comprobados entre la ejecución completa y las repeticiones enfocadas: refresco sin interrumpir escritura, historial, búsqueda y ajuste por código, panel compacto y entrega con evidencia. Se actualizaron las expectativas del espacio antes de `%` y de la pausa de refresco al escribir.
- 20 pruebas adicionales de operación nativa y series aprobadas; dos casos optativos de privilegios no se ejecutaron en esas suites. El usuario SQL operativo sí se verifica en la suite del Centro.
- Vista del correo revisada con datos ficticios. El despliegue y el envío real por el proveedor corporativo quedan para el servidor.
