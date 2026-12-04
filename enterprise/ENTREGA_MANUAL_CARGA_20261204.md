# Manual de usuario y consulta de carga por operario

Base integrada: `6826908b4d226ff100cf0769e79f7cf7c57ce721` (cronograma compacto y Hoy). Conserva la línea de reportes `5ccfa11` y sus antecesores. No es una confirmación de despliegue en producción.

## Resultado

- `public/manual-usuario.html`: guía en español, autónoma, con logo incorporado, índice, presentación móvil e impresión. Cubre perfiles, agenda, tareas, C1/C2/C3, ajustes, entrega, auditoría, exportables, sincronización, KPI y soporte. Puede copiarse a GitHub Pages sin dependencias.
- Ayuda permite abrir el manual en otra pestaña y descargar el mismo HTML. La ruta es `/manual-usuario.html`.
- Carga por operario presenta botones compactos. Cada botón abre una tabla de tareas con cliente/título, sede, participación, fechas, estado, inventarios y acceso a Revisar tarea. Desde el detalle se puede volver a la lista.
- El contador y el modal utilizan exactamente el mismo conjunto de tareas: asignaciones activas en la sede seleccionada, excluyendo entregadas, canceladas, eliminadas y cerradas sin consolidar. Una tarea cuenta una sola vez por cuenta, incluso con una asignación duplicada; cuentas homónimas no se fusionan.
- Se conserva el detalle de tareas existente, sus permisos y las acciones de gestión. Abrir la consulta no cambia estado, inventarios ni asignaciones. La lista es una instantánea del panel; cerrar y actualizar permite consultar cambios.

## Archivos de coordinación

| Área | Archivos | Cuidado al integrar cambios del equipo |
| --- | --- | --- |
| Modal y contador | `public/carga-operarios.mjs`, `public/centro.mjs` | Preservar la función de agrupación común para no desalinear cifra y lista. `detalleEvento` acepta un callback opcional de regreso. No reemplazar el resto de las acciones o filtros del calendario. |
| Presentación | `public/centro.html`, `public/centro.css` | El ancho adicional aplica solo al modal de carga, no al cronograma ni a otros detalles. |
| Manual y ayuda | `public/manual-usuario.html`, `public/ayuda-ims.mjs` | El manual es un único archivo; actualizar su edición cuando cambien las pantallas. Los dos enlaces de Ayuda deben apuntar al mismo documento. |
| Publicación estática | `src/http/estaticos.mjs` | Conservar ambas rutas nuevas. La CSP agrega la huella del estilo únicamente al manual; no habilitar `unsafe-inline` globalmente. |
| Instalación | `deploy/actualizar_piloto.py`, `deploy/preparar_centro.py` | Verificar manual y módulo nuevos por contenido. Se reconoce `6826908` como origen integrado; se conserva la protección ante revisiones desconocidas. |
| Pruebas | `tests/carga-operarios.test.mjs`, `tests/manual-usuario.test.mjs`, `tests/browser/centro.browser.mjs`, `tests/centro_deploy_test.py` | Mantener cobertura de identidad, duplicados, filtros, navegación, consulta sin mutaciones y CSP. |

No hay cambios de esquema, conteos, cálculo de resultados, consolidación, conectores, correo, Calendar ni programación de reportes. La única ampliación del servidor es la entrega de los dos archivos estáticos.

## Validación

- 338 pruebas Node aprobadas, incluidas agrupación de tareas y manual/CSP.
- 13 pruebas del instalador del Centro aprobadas.
- Dos pruebas nuevas de navegador aprobadas: consulta por sede, cuentas homónimas, vuelta al listado, filtros, vínculo al inventario y ausencia de mutaciones; manual desde Ayuda, descarga, logo, estilos bajo CSP, índice, móvil e impresión.
- Tres pruebas de regresión de navegador aprobadas: reportes, detalle de planificación y cronograma compacto con Hoy.
- Revisión visual de escritorio y móvil. En escritorio el modal tiene ancho suficiente para la acción; en móvil la tabla permite desplazamiento horizontal dentro del modal.
- No se enviaron correos, no se modificaron fuentes Google y no se desplegó el servicio de producción.

## Publicación de la guía

En IMS queda disponible después de instalar la revisión. Para GitHub Pages, copiar `public/manual-usuario.html` a la carpeta de documentación publicada y enlazarla como `manual-usuario.html`. No es necesario cambiar la configuración de Pages para instalar el manual dentro de IMS.

## Despliegue y coordinación

Usar el instalador de esta misma revisión con `--actualizar-conteo`. Este comprueba la revisión activa, prepara una copia separada y verifica los archivos servidos. No usar `reset --hard`, no sobrescribir `estado_despliegue.json` y no eliminar la comprobación de origen para forzar una actualización.

Si otro desarrollador publica una revisión posterior o modifica los archivos señalados, integrar primero su trabajo y ejecutar las pruebas afectadas. Un origen desconocido requiere revisar la divergencia; no añadir un SHA al instalador sin comprobar que sus cambios están integrados.

## Corrección del bloqueo de pruebas del instalador

La revisión `b137987` incorporó dos archivos a la comprobación HTTPS, pero el transporte simulado de `tests/versiones_test.py` conservaba los 38 anteriores. Por ello la batería completa se detenía con `KeyError: '/manual-usuario.html'` antes de ejecutar la actualización del servicio.

Se incorporaron las rutas del manual y de carga por operario al conjunto independiente de archivos de prueba. Se verifica que se consulten los 40 archivos, que el resultado comunique el total correcto y que se rechace específicamente cualquiera de los dos archivos nuevos si su contenido servido difiere. No se eliminó ninguna comprobación del despliegue.

`b137987` se reconoce también como origen integrado para permitir actualizar una instalación que ya lo tenga. Se conserva el rechazo de revisiones no reconocidas y módulos incompatibles.

Validación de la corrección: batería completa de 184 pruebas Python y 338 pruebas Node aprobadas. No cambió el código funcional del manual, el modal, los conteos, las integraciones ni los reportes. Coordinar únicamente `tests/versiones_test.py`, `tests/centro_deploy_test.py` y el listado de orígenes de `deploy/preparar_centro.py` al integrar otras ramas.
