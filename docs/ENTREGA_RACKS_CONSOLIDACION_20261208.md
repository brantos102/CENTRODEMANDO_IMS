# Racks y revisión de consolidación · 8 diciembre 2026

Base conservada: `b125b3c213bffb496913d086745a6a46009105cb`, rama `mejoras/conteo-sheets-operativo`.

## Cambios de la app

- En el inventario, cada columna termina en el nivel más alto solicitado: G04-5 no muestra niveles vacíos 6 ni 7. Se conservan los travesaños inferiores.
- Entre G04 y G11 se conserva la estructura G05–G10 presente en el catálogo. Su altura se limita a la menor altura de las columnas solicitadas que la rodean. Estas estructuras no crean líneas, stock ni pallets de conteo.
- **Vista lineal** dispone los tramos en una sola línea, sin las calles internas del plano. **Volver al plano** recupera la distribución original. Se conservan códigos, niveles, dimensiones, selección y resultados. Las coordenadas transformadas no se guardan en la base ni sustituyen el plano físico.
- Continúan la búsqueda de ubicaciones por SKU/serie, los colores de resultados, el escáner, los borradores, C1/C2/C3 y el ajuste auditado de la entrega anterior.
- Manual autónomo actualizado a edición 1.3: `enterprise/public/manual-usuario.html` (ruta de la app `/manual-usuario.html`).

## Consolidación: evidencia y corrección

Se leyó el archivo Google `CONTEOS CICLICOS ITSANET` sin modificar sus datos ni ejecutar consolidaciones:

- `LOG_CONSOLIDACION`: encabezado **07/12/2026 19:11**, 40 archivos con incidencias, 1388 validaciones y 1358 duplicados. Es el contenido del registro, no una certificación del activador actual.
- `AUDITORIA_CONSOLIDACION`: total 104064 filas leídas, 103559 incluidas y 505 excluidas en el corte consultado.
- `ERRORES_REPORTES_CLIENTE`: registros **08/12/2026 16:30:57**, entre ellos seis exclusiones por `CANTIDAD_CERO` y duplicados intraarchivo. No se ha determinado si cada duplicado era legítimo; se conserva su regla actual.
- Se comprobó en el código que tanto el consolidado general como el reporte por cliente descartaban un cero numérico como “conteo no realizado”. El parche conserva cero y no lo transforma en captura confirmada. La decisión de incluir el inventario sigue siendo su estado **Entregado**. Se mantienen las validaciones de SKU, cantidad inválida y deduplicación.
- El instalador del reporte mensual decía “6:00 AM” aunque programaba las 18:00. Se corrigió el texto, sin cambiar la hora ni reinstalar activadores.

**El parche Google está en `Cronograma_Recordatorios.js`, pero no se ha aplicado al proyecto Apps Script activo.** Instalar la app del servidor no actualiza ese proyecto. Antes de aplicar el diff, cotejar el código activo con el repositorio: no sustituir todo el script si el equipo hizo cambios posteriores. No se ejecutaron recalculados históricos ni se modificaron cantidades de producción.

## Activadores: confirmado y pendiente

- El código del servidor programa desde las **18:00 de Ecuador**, una vez al día, publicación, seguimiento en proceso y reportes por cliente según su configuración. Las pruebas verificaron idempotencia, concurrencia, selección por estado y seguimiento separado. Esto verifica el código; falta comprobar los trabajos del servidor instalado.
- El instalador Google de métricas define **08, 13 y 18**: tres activadores de `llenarDatosDesdeAnalisis` pueden ser correctos. No eliminarlos como duplicados sin ver sus horas.
- El reporte mensual se programa en la franja de las **18:00 de la zona del proyecto**. La hora del consolidado Google debe contrastarse en la configuración activa; no asumir que es igual a la del servidor. La zona de la hoja observada es America/Bogota (UTC−5), que no demuestra por sí sola la zona del proyecto Apps Script.
- La captura del usuario muestra **16,67 %** de error en `actualizarTodosLosReportesMensuales`. La interfaz del proyecto privado no fue accesible con la sesión disponible; no se leyeron la excepción ni los horarios actuales. La exclusión de ceros es un defecto confirmado, pero **no prueba la causa de ese porcentaje de error**.
- Se añadió `enterprise/tools/auditoria/ActivadoresIMS.gs`: `ims_diagnosticarActivadores()` enumera activadores visibles para la cuenta ejecutora y zona del proyecto. No instala, elimina ni dispara trabajos, ni accede al historial de errores. Para cerrar la revisión: consultar **Ejecuciones → actualizarTodosLosReportesMensuales → ejecución fallida**, registrar excepción y comprobar que cada consolidación diaria termine y publique su auditoría.

Fuentes de revisión: [auditoría general](https://docs.google.com/spreadsheets/d/1Cq2AqRVAZJYmj_zs_zg8C63FPrgRBtJHaNcHWXygaPk/edit#gid=392284456), [incidencias de reportes](https://docs.google.com/spreadsheets/d/1Cq2AqRVAZJYmj_zs_zg8C63FPrgRBtJHaNcHWXygaPk/edit#gid=535394911), [proyecto Apps Script](https://script.google.com/home/projects/1QPDNLYYqLXkOjNyWoL49JepzxW32XaTskLWfSYOfCdE10Dt62FAfhlsD/triggers).

## Pruebas y validación final

- 359 pruebas Node de la app, 184 Python del instalador y herramientas: aprobadas.
- 97 pruebas del proyecto Apps Script: aprobadas; incluyen 49 de consolidación y las nuevas de cero entregado y reporte por cliente (cero, vacío, inválido y exclusión de en proceso).
- Cinco casos MySQL: consolidación diaria, concurrencia/idempotencia, auditoría, reporte original y separación por estado.
- Tres casos de navegador: racks/gavetas/entrepiso, búsqueda SKU/serie y G04–G11 con cambio de vista. No se registraron conteos al cambiar de vista.
- Pruebas con datos sintéticos y revisión de las dos vistas. Falta instalación y validación del operador en producción.

Tras instalar: abrir un inventario G04-5/G11-4, comprobar seis columnas intermedias sin carga, niveles inferiores, ausencia de niveles 6/7 y cambio de vista. Seleccionar una ubicación, consultar un SKU y verificar que contador, etapa y cantidad permanecen intactos.

## Archivos que no debe pisar otra entrega

- `enterprise/public/layout-fisico.mjs`: recorte y transformación geométrica en memoria.
- `enterprise/public/visor-almacen-3d.mjs`: marcos, etiquetas y alternancia de vistas.
- `enterprise/public/manual-usuario.html`: edición 1.3.
- `enterprise/deploy/preparar_centro.py`: añade b125b3c como origen de actualización aceptado.
- `Cronograma_Recordatorios.js`: solo reglas de cantidad cero y texto del horario; requiere integración independiente en Google.
- Pruebas `enterprise/tests/layout-ocupacion.test.mjs`, `enterprise/tests/browser/centro.browser.mjs`, `tests/consolidacion.test.cjs`; nuevo diagnóstico Google.

No hay migración SQL ni cambios de permisos, carpetas, autenticación, sincronización, correo, plantillas o cantidades. Integrar por diff sobre la revisión base; no reemplazar archivos completos con versiones antiguas. Publicar código en GitHub no equivale a instalarlo en el servidor ni en Google.
