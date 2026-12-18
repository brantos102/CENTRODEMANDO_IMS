# Consolidado diario y comprobación de agenda

Se integra sin modificaciones de datos la rama de indicadores hasta
`d5f65bd2381ddca3ff4b46faa44f3bdde94c05eb`. La aplicación anterior
`bb9f4c65e32692046b7b640053ea06d02673e14f` sigue siendo un origen admitido.

## Consolidado

Centro de Mando → **Ver consolidado diario MySQL**.
Fuente exclusiva: `ims_indicadores.inventarios_consolidado`, no la tabla antigua
`centromando_ims_ensayo.ims_consolidado_inventarios`.

Conserva los 30 encabezados y los valores textuales del formato Sheets, incluidos
ceros iniciales, decimales y celdas vacías. Añade sede, estado y origen al final.
Filtros por cliente, sede, estado y texto en una columna seleccionada se aplican
sobre toda la fuente. Páginas de 100 filas, orden estable por clave de línea,
fecha del corte visible y rechazo de navegación si cambia el corte.
Administradores y coordinadores con analítica habilitada solo consultan sus sedes.
No se habilita a operadores ni se revela stock mediante este recurso.

El corte sigue dependiendo del servicio/timer independiente ya instalado a las
18:00 America/Guayaquil. Abrir el modal no ejecuta la consolidación, no reconstruye
la tabla ni cambia el procedimiento. Es una consulta de corte diario, no de tiempo real.

Antes de desplegar, otorgar exclusivamente:

```sql
GRANT SELECT ON ims_indicadores.inventarios_consolidado
TO 'ims_cm_operacion'@'127.0.0.1';
```

El instalador acepta solo ese permiso adicional exacto; no admite escritura,
esquemas completos ni otras tablas externas. Los permisos de consolidación previos
se conservan. No se otorgan permisos desde la pantalla.

## Calendar y correo

Abrir una tarea → **Comprobar Calendar y correos**.
La consulta autenticada verifica el evento IMS en Google con GET y compara sus
invitados con el responsable/equipo autorizado actual. Muestra aceptación,
rechazo, respuesta pendiente y miembros que faltan; distingue evento ausente,
cancelado y autorización no verificable. No envía correos ni invitaciones.

Muestra canal de correo, automatización configurada y los últimos 20 trabajos
individuales Calendar/recordatorio del evento. Los eventos creados por lote se
verifican en Google aunque no tengan trabajo individual. Los nuevos recordatorios
guardan los destinatarios realmente aceptados por el proveedor en el resultado;
los antiguos sin esa evidencia se indican como no registrados.

No se confunde configuración con autorización vigente, invitación con aceptación
ni aceptación SMTP/Gmail con entrega en bandeja. No se cambian automáticamente las
opciones de Conexiones. Las invitaciones requieren notificarEquipo y la agenda
automática requiere sincronizarAgenda; el correo automático usa automaticos del
canal efectivo (SMTP tiene prioridad sobre Gmail). La ventana actual es
08:00–17:30 Ecuador; incluye vencidos hasta 30 días y próximos según política.

## Validación

388 pruebas Node y 187 Python aprobadas; prueba MySQL con DDL real en tabla temporal
sintética (sede, segunda página, filtro fuera de las primeras 100 filas, texto/decimales)
y prueba Chromium del modal, filtros y navegación aprobadas.
Las consultas Calendar se probaron con transporte simulado; no se enviaron avisos.
La conexión y los destinatarios de producción deben comprobarse desde la tarea
tras desplegar. No hay acceso SSH directo al servidor desde esta sesión.

Las dos pruebas manuales de consolidado heredadas ahora solo se ejecutan como
scripts explícitos, no al descubrir pruebas del instalador. No se cambió su SQL.
