# Entrega IMS · sincronización y acceso · 6 de diciembre de 2026

## Base e integración con el equipo

Rama `mejoras/sincronizacion-google-acceso`, sobre `13da9a3242fe96f4c8ebc23599a279397595425b` (`mejoras/manual-carga-operarios`). Incluye por ascendencia los reportes diarios del equipo (`80a7261`), auditoría (`5ccfa11`), agenda compacta, manual y carga por operario. No reemplazar archivos completos con versiones antiguas ni usar `reset --hard` en el servidor compartido.

La revisión de producción más reciente evidenciada por el usuario es `13da9a3` en su captura. El instalador admite esa base, conserva la comprobación de revisión activa y prepara una copia aislada. Si un compañero despliega otra revisión, comparar e integrar esa revisión antes de instalar; no eliminar el bloqueo de concurrencia.

## Cambio real ya realizado en Google

Se encontró `261204_SG` en `PANEL DE CONTROL`, fila 381, con F (SEDE) vacía. El archivo `14ssPdA2NBRnj-Y38-QBX-7xAytcxZm5MJqOXiYNlF28` pertenece a SG → DICIEMBRE → 2026 → raíz UIO, confirmado mediante los padres de Drive. Se escribió únicamente `UIO` en F381 y se leyó de nuevo B381:G381. Código, ID, fechas, estado **En Proceso** y formato se conservaron. No se cambiaron cantidades, fórmulas, permisos ni activadores. No repetir esta escritura.

La confirmación de incorporación en el servidor queda pendiente: esta sesión no tiene SSH ni sesión administrativa del servidor. Una lectura de Google correcta no acredita por sí sola una incorporación en MySQL.

## Cambios de código

- `src/centro/origen-drive.mjs` y `google-hojas.mjs`: resuelven sedes vacías por ascendencia verificada hasta las raíces UIO/GYE, únicamente cuando existe permiso Drive. No adivinan la sede por el cliente ni sobreescriben una sede explícita. Leen también observaciones del panel (P).
- `refresco-google.mjs`, `google-delta.mjs`, `trabajos.mjs`: consulta programada del panel cada minuto; prioriza archivos nuevos, entregas cambiadas y archivos en proceso de los últimos 30 días. La selección se verifica contra panel y sedes del administrador. No acumula otra consulta ligera mientras hay una pendiente o en ejecución. Los ciclos prioritarios terminan después de incorporar; no disparan reportes completos cada minuto. El barrido general y su cadena de publicación conservan 30 minutos; se conserva el reporte diario.
- Los conteos existentes no se sustituyen: diferencias se conservan como conflictos auditables. Los permisos, estados decididos por responsables, C1/C2/C3, ajustes y reglas de captura permanecen vigentes.
- `estado-google.mjs`, `revision-google.mjs`, `centro.mjs`: diferencia lectura parcial, en curso, prioritaria y completa. Un informe en ejecución ya no dice que todas las fuentes están revisadas.
- `plantilla-operativa.mjs`: la copia completa de INVENTARIOS_UIO se crea dentro de la raíz UIO autorizada y se registra en el panel con la lógica idempotente existente. No se recrea desde una exportación XLSX. Conserva el aviso sobre activadores instalables y autorización de la copia. GYE sigue requiriendo una plantilla propia verificada; no se le asigna silenciosamente la de UIO.
- `centro.html`, `acceso-ims.css`, `ingreso-google.mjs`: acceso visual de dos paneles, adaptable al móvil, con Google destacado cuando está configurado. Correo/contraseña queda disponible en un desplegable. No se muestran métricas operativas antes de autenticar ni se simula un monitor. OAuth, destinos y permisos no cambian.
- `sql/consultas/powerbi_consolidado_clientes.sql`: consulta de solo lectura con las 30 columnas originales y metadatos de estado, calidad, fecha y publicación del corte. No introduce migraciones ni privilegios automáticos.
- `tools/auditoria/ContratoIMS.gs`: herramienta opcional de lectura del contrato de cada proyecto vinculado, protecciones, validaciones, fórmulas base y activadores visibles para su ejecutor. No se ha instalado en producción.
- Manual actualizado; nuevo CSS incluido en rutas estáticas, manifest de comprobación HTTPS y prueba independiente del instalador. El manual sigue en `/manual-usuario.html`.

## Cadencia y límites reales

La consulta se programa cada minuto si están autorizadas `lecturaProgramada` y `hojasLectura`. La incorporación tarda además lo que requieran cola, cuota de Google, doble lectura estable y tamaño del archivo. Es sincronización periódica, no push instantáneo. El avance registrado directamente en IMS conserva su refresco de pantalla actual. Los archivos antiguos siguen incluidos en el barrido completo.

No se confirmó en esta sesión el código vivo, despliegues ni activadores de los tres proyectos Apps Script. Compartir la hoja públicamente no concede lectura del proyecto Apps Script ni acceso a los activadores personales. Tampoco se cambió el catálogo de ubicaciones: hacerlo sin comparar la fuente autorizada sería una modificación no verificada.

## Continuación de la auditoría del origen

1. En la conexión Google existente, usar el cotejo/resguardo de Apps Script (`scriptsLectura`), con cuenta propietaria y Apps Script API autorizada. El servidor ya incluye `codigo-origen.mjs`: guarda los archivos cifrados y devuelve huellas y funciones, sin publicar secretos.
2. En cada proyecto vinculado, agregar **un archivo nuevo** con `tools/auditoria/ContratoIMS.gs` y ejecutar únicamente `auditarContratoIMS`. Recoger el JSON de ejecución. No ejecutar funciones productivas ni crear/borrar activadores para obtener el diagnóstico.
3. Repetir el punto 2 con cada propietario de activadores: Google solo devuelve los visibles para esa cuenta. Los activadores simples se cotejan en el código (`onOpen`, `onEdit`). No se puede afirmar que una copia conserva activadores instalables.
4. Comparar los tres contratos con la implementación y probar una copia independiente de la plantilla antes de habilitar automatizaciones adicionales. Confirmar permisos efectivos, protecciones por columna/rango y scripts de ubicación.

Fuentes: master `1Cq2AqRVAZJYmj_zs_zg8C63FPrgRBtJHaNcHWXygaPk`; interfaz `1DTNYkDGdkTbMsAyUa2xeaMeY3zgk77cgua0Gd7_rJSk`; plantilla `1Y2VZpr-fy6iuZyfX-96N1r9l3WdZOBfFnEV6Y2BHWog`. Los IDs de los tres proyectos ya están en `src/centro/codigo-origen.mjs`. Raíces UIO/GYE en `origen-drive.mjs`.

## Comprobación posterior a instalación

- Revisar la revisión en `/salud` y el resultado del instalador; no confundir los 401 antes de login y después de logout ni el 403 del histórico protegido con fallos.
- En Centro, actualizar métricas. Esperar lectura e incorporación confirmadas y buscar `261204_SG` con todos los estados seleccionados. Revisar incidencias si el proceso no lo incorpora; no crear otro inventario del mismo código.
- Verificar acceso Google con un líder autorizado, sin cambiar usuarios ni permisos.
- Verificar una captura real autorizada y su avance; no generar capturas de prueba en un inventario productivo.
- Para Power BI utilizar `docs/POWER_BI_CONSOLIDADOS.md`. No mezclar ENTREGADO y EN_CURSO ni presentar una publicación pendiente como confirmada.

## Precauciones al integrar

Los puntos compartidos más sensibles son `trabajos.mjs` (programación/reportes), `google-delta.mjs` (capturas y conflictos), `plantilla-operativa.mjs` (Drive), `centro.mjs` (UI) y los dos manifests del instalador. Mantener las pruebas de reportes diarios, entrega con incidencias, decisiones operativas, alias HYCITE, históricos, OAuth y carga por operario. No incluir contraseñas ni tokens en commits o diagnósticos.

## Evidencia de validación

- JavaScript: 342 pruebas de lógica aprobadas.
- MySQL: 26 pruebas de incorporación/sincronización (incluye el SELECT Power BI) y 81 pruebas del Centro aprobadas. Usan bases sintéticas aisladas, no MySQL de producción.
- Navegador: acceso Google en Centro/IMS conservando destino y scopes, modal de carga por operario y manual descargable aprobados (3 pruebas). Además se verificaron los casos de agenda/Gantt seleccionados durante la revisión.
- Instalador: 184 pruebas Python. Durante la ejecución conjunta, la prueba de recepción segura detectó menos de 1 GiB libre en el entorno de pruebas; se liberaron únicamente bases sintéticas propias y se repitió sin debilitar el control de disco.
- Capturas revisadas: `docs/capturas/acceso-google-escritorio-20261206.png` y `acceso-google-movil-20261206.png`.

No se enviaron correos ni notificaciones, no se publicaron eventos Calendar y no se reinició el servicio productivo desde esta sesión. La única escritura en los archivos Google de producción fue F381 descrita arriba. La consulta Power BI y el auditor Apps Script se entregan para ejecución autorizada en sus respectivos entornos; no acreditan una conexión o auditoría ya realizadas.
