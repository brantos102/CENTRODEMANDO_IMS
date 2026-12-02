# Agenda y métricas actualizadas

Continuación de `f6f0a2d163869485baad5c3960970aae9c07ade1`, sin nueva migración ni reimportación del respaldo.

## Qué cambia

- Vencidos, Hoy y Próximos 7 días abren las tareas que forman su cifra, con fecha, cliente, responsable, estado y acceso al detalle. El filtro Próximos usa la misma selección.
- Vencidos significa fecha de inicio anterior al día actual de Ecuador dentro del año consultado. Hoy es el día actual; Próximos incluye desde mañana hasta siete días después. Se excluyen entregados, cancelados y cierres sin consolidar. No se fija artificialmente la cifra en 28, 29 o 31.
- Calendario, cronograma, actividades e indicadores usan la misma proyección de eventos. Una tarea vinculada a inventarios entregados aparece entregada; los inventarios en proceso o validación se muestran en curso, conservando una pausa registrada por el equipo mientras sigan abiertos.
- Las referencias inequívocas por archivo o código completo permiten mostrar una sola actividad para una tarea original y su evento generado al importar Google. Una coincidencia ambigua conserva las tareas separadas.
- Según la confirmación del administrador, el ciclo DEGSO de noviembre de 2026 se resuelve con `261201_DEGSO`. Sus referencias quedan consultables en el detalle. El ciclo de diciembre permanece independiente. No se eliminan los registros originales de SQL ni de Google.
- El detalle distingue equipo, inventarios y gestión. Crear inventario permanece visible cuando corresponde; edición, vinculación y eliminación están agrupadas. Auditoría no recibe la acción Unirme como apoyo.
- Cronograma y actividades incorporan iconos y estados; las páginas principales usan el isotipo ITSANET como favicon.

## Automatización y conservación

La vista del Centro consulta IMS cada 15 segundos mientras está visible. La consulta se pospone mientras se edita un formulario de diálogo. Los datos ya guardados en IMS se reflejan en la siguiente consulta.

Con la opción existente **Lectura programada** habilitada y la cuenta Google autorizada, el trabajador consulta panel y agenda cada cinco minutos. La lectura completa de inventarios sigue programada cada treinta minutos; una entrega o cambio de sus metadatos detectados en la consulta ligera solicita antes esa secuencia. El botón **Actualizar métricas** inicia una consulta y una sincronización completa urgentes. Los trabajos quedan persistidos para continuar después de un reinicio.

Estos son intervalos de consulta, no una garantía de recepción instantánea: una fuente cambiante, una cola ocupada, una interrupción de red o una autorización revocada pueden demorar la confirmación. La última lectura se muestra en pantalla y los procesos se consultan en Validación y conexiones.

La consulta ligera nunca cierra un inventario ni cambia capturas. La secuencia completa revisa primero las planillas y conserva las capturas locales. Una entrega compatible puede registrarse automáticamente aunque existan diferencias de cantidad; esas diferencias siguen visibles y bloquean la publicación de KPI auditados hasta conciliarlas. No se sobrescriben conteos para hacerlos coincidir con Google.

Las tarjetas de unidades, referencias y posiciones continúan usando el panel Google consultado; los KPI auditados tienen su propia validación. Se conservan roles, equipos, documentos, histórico y cambios locales de agenda.

## Instalación y comprobación en el servidor

Publicar la revisión exacta con `enterprise/deploy/habilitar_centro.sh REVISION --actualizar-conteo`. Se admite como origen la revisión `f6f0a2d163869485baad5c3960970aae9c07ade1` que el servidor ya verificó. Se conserva el procedimiento de preparación y reversión existente.

Tras instalar y completar la primera lectura:

1. Abrir Vencidos, Hoy y Próximos y comprobar que la cantidad de filas coincide con la tarjeta para la misma sede y fecha de corte.
2. Buscar DEGSO: noviembre debe mostrar una sola actividad entregada, con `261201_DEGSO` y sus referencias conservadas. Diciembre debe seguir separado.
3. Verificar la consulta automática en Validación y conexiones y comparar las columnas de cantidades con el panel de Google en el mismo corte.
4. Comprobar un inventario ya existente desde su tarea y consultar el informe habitual de cierre, sin generar capturas de prueba en producción.

La validación local usa datos sintéticos y no sustituye esta comprobación sobre el servidor operativo. Los pendientes anteriores de cuentas, equipos y diferencias de conteo siguen requiriendo su resolución correspondiente.

## Pruebas

- 313 pruebas unitarias de Node verificadas en tandas: suite de 311 y dos casos adicionales de referencias ambiguas y cambios locales, con repetición del módulo de conciliación.
- 179 pruebas de Python, incluido el instalador.
- 80 pruebas de integración MySQL en una base sintética nueva; incluyen recuperación del proceso desde la consulta ligera, permisos limitados, preservación de capturas y publicación.
- 45 casos de navegador verificados en tandas. Se repitieron en una base nueva la programación de códigos, cuyo dato sintético ya existía en la base reutilizada, y el desglose con refresco automático real. Se actualizó y repitió la prueba del temporizador para el nuevo intervalo de 15 segundos.

Las pruebas verifican que el refresco de la vista conserva filtros y no inicia por sí mismo envíos ni lecturas Google desde el navegador. Las lecturas programadas corresponden al trabajador del servidor.
