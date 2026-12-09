# Planillas pendientes y activación · 9 diciembre 2026

Base: 24553251e3d914163b39d4e8f09ef2daf751e461.

## Creación en cola

La selección de trabajos daba prioridad permanente a CONTEOS_GOOGLE. Una sincronización frecuente podía postergar PLANILLA_GOOGLE. Ahora primero se atienden trabajos que llevan más de un minuto esperando y, dentro de cada grupo, se conserva la prioridad de conteos y el orden cronológico. No se interrumpe un trabajo ya ejecutándose.

La pantalla deja de afirmar La creación continúa sin confirmación: muestra PENDIENTE/EJECUTANDO y el ID del trabajo. Consultar creación pendiente reutiliza el mismo ID mientras esa vista permanezca abierta. Cambiar de vista abandona la espera; no cancela el trabajo del servidor. No se afirma persistencia del ID en el navegador tras recargar.

Para diagnosticar producción, consultar ims_cm_trabajo (tipo PLANILLA_GOOGLE): estado, creado_en, actualizado_en y resultado.mensaje. Si está ERROR, tratar su error concreto; si sigue EJECUTANDO, comprobar el servicio y sus registros. Esta entrega no prueba la causa concreta de la captura del usuario ni confirma una planilla creada en producción.

## Código adjunto INVENTARIOS_UIO_CODIGO.txt

El menú llama instalarTriggersEnCopia: instala manejadorCambiosExternos (onChange), alRegistrarConteo (onEdit), rutinaDeFondoMaestra (30 minutos) y fuerza el pipeline. El pipeline inicializa configuración, fecha/ID/secuencia cuando corresponde, ABC, análisis y respaldo de columnas protegidas. La rutina de fondo también actualiza Registro.

Problemas encontrados: borra todos los activadores visibles de la cuenta; las marcas de activación se escriben antes de comprobar el resultado del pipeline; el comentario que presupone que escrituras API disparan onChange es incorrecto. Las escrituras por API necesitan invocar explícitamente el procesamiento, no depender de ese evento.

Se entrega enterprise/tools/plantilla/ActivacionSegura.gs como reemplazo de instalarTriggersEnCopia y función activarArchivoIMS. Conservar las demás funciones del código adjunto y retirar la definición anterior de instalarTriggersEnCopia para no tener dos funciones con el mismo nombre. La nueva función conserva activadores ajenos, deduplica solo los tres compatibles, impide otra cuenta instaladora, verifica ABC y resultado de inicialización, y registra estado pendiente si falla. No corre en la plantilla base. Mantiene el temporizador existente si lo encuentra; su intervalo debe revisarse si fue alterado manualmente.

**No está integrado como activación automática del servidor.** El módulo debe existir y ejecutarse en el proyecto vinculado de cada copia bajo una cuenta autorizada. No es un endpoint remoto ni un instalador global. La API Sheets/Drive no ejecuta ese menú ni instala triggers de Apps Script. Hace falta configurar una vía de ejecución Google autorizada para automatizar ese paso y las llamadas explícitas tras escritura API. No anunciar ACTIVADO por copiar el archivo o guardar una marca MySQL. Esta entrega no modifica el proyecto Google activo ni sus activadores.

## Validación y equipo

362 pruebas Node (incluyen tres de activación segura), 184 Python, prueba SQL de prioridad y navegador con 120 respuestas pendientes seguidas de confirmación: un solo POST de creación y el mismo trabajo consultado. Todos aprobados en la ejecución final; datos sintéticos y Google simulado.

Archivos compartidos: enterprise/src/centro/trabajos.mjs, enterprise/public/operacion.mjs, enterprise/deploy/preparar_centro.py, tests de cola y navegador. Nuevo módulo GAS y pruebas. Mantener las entregas anteriores de permisos, carpetas, racks y análisis. No se cambiaron cantidades, inventarios de prueba, permisos productivos ni datos Google.
