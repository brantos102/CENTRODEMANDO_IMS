# Cola pendiente: aislamiento de fallos y diagnóstico

Base comprobada: `4da3d7b3a1bd66cd6c3c843add4b179890cfad47`, misma revisión remota antes de editar. En producción, siete solicitudes de planilla seguían pendientes; también la lectura de Google. El cierre HTTP pasó y había unos 26 GB libres. Estos datos no identifican por sí solos la causa del bloqueo.

## Cambio

- `enterprise/src/centro/trabajos.mjs`: un fallo en la programación de conteos, continuación de sincronizaciones o programación diaria ya no impide seleccionar el siguiente trabajo. Se conservan las comprobaciones de autorización de cada operación, el reclamo condicional y un único ejecutor. No se reinician ni borran solicitudes.
- `enterprise/src/centro/trabajador-diagnostico.mjs`: registra arranque, inicio y final de trabajos, etapa del error y demoras de más de un minuto. Incluye únicamente códigos admitidos e identificadores; excluye mensajes de excepciones, SQL, parámetros, tokens y respuestas. Las demoras se informan sin cancelar operaciones externas cuyo resultado podría ser incierto.
- El análisis de parámetros ocurre dentro del manejo de errores del trabajo: una solicitud inválida termina como error, no abandonada como ejecutándose.
- `enterprise/deploy/diagnosticar_cola.sh UUID_INVENTARIO`: consulta servicio, cola completa por tipo, trabajos ejecutándose, resultados de planillas del inventario y diagnóstico reciente. Solo lectura.
- `enterprise/deploy/preparar_centro.py`: admite actualizar desde la revisión confirmada `4da3d7b`.

## Verificación y límites

Pruebas de diagnóstico, exclusión de secretos, ausencia de ejecuciones concurrentes y recuperación en el siguiente ciclo. Una prueba MySQL usa un usuario automático inactivo y un fallo de continuación; la petición de calendario de otro usuario autorizado se completa exactamente una vez con Google simulado. Se comprueban también programación de plantillas y restricciones de destinatarios.

Validación local: 365 pruebas Node, 184 pruebas Python y 7 pruebas MySQL seleccionadas aprobadas; comprobación de sintaxis del diagnóstico y `git diff --check` sin errores.

No demuestra que Google haya creado la planilla de FLUKE en producción: eso debe confirmarse con un trabajo `COMPLETO`, su enlace y apertura del archivo. No cambia permisos de usuarios, ni activa Apps Script, ni instala gatillos. Los estados de error necesitan revisión; no se deben convertir a `COMPLETO` manualmente ni reencolar a ciegas trabajos con efectos externos.

## Aplicación y diagnóstico

Usar el instalador existente `habilitar_centro.sh REVISION --actualizar-conteo` de la nueva revisión. Comprueba el despliegue y reinicia solo el servicio IMS. El usuario autorizó el reinicio. Esta sesión no dispone de acceso SSH al servidor: la instalación debe ejecutarse allí.

Después:

```bash
bash enterprise/deploy/diagnosticar_cola.sh 7b11d2e7-c4cc-4182-9227-ad0a4979bd82
```

Ejecutar desde el directorio `codigo` de la preparación instalada. Si aparece `TRABAJO_INICIADO` seguido de `TRABAJO_COMPLETO`, consultar el enlace del resultado. Si hay `ERROR`, revisar etapa y código. Si aparece `ETAPA_DEMORADA`, indica dónde está esperando, no que haya fallado. No volver a pulsar Crear mientras exista una solicitud pendiente o ejecutándose. Una cola con tareas automáticas puede recibir nuevos trabajos aun después de terminar FLUKE.

## Coordinación con el equipo

Los puntos compartidos son el bucle de `trabajos.mjs` y la lista de revisiones del instalador. Conservar los cambios previos de prioridad y consulta de creación pendiente, además de permisos de planillas y carpetas. No sustituir módulos completos por una versión anterior. Esta entrega no toca conteos, visor, carpetas de Drive ni datos de producción.
