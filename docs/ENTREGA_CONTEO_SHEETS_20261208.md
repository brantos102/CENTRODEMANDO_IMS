# Entrega: captura, stock y Google Sheets — 8 diciembre 2026

Base: `e1c7d5f2d5c8f2e6b36ae6f0669d6d45374e818a`. Rama: `mejoras/conteo-sheets-operativo`.
Esta entrega conserva los cambios anteriores de carpetas Drive/IMS, marca corporativa, visor, agenda, reportes diarios y consolidación por estado. No se ha instalado en producción desde esta sesión. Ecuador debe validarse antes del traslado a Argentina.

## Cambios y archivos que deben coordinarse con el equipo

| Área | Cambio | Archivos principales |
|---|---|---|
| Creación API / CSV | SKU ausentes y sin stock positivo, variantes excluidas por defecto, revisión explícita, filtros por estado/categoría, borrador copiable para correo | `enterprise/src/conexiones/vistas-erp.mjs`, `public/stock-csv.mjs`, `public/crear.mjs`, `public/crear.html` |
| Responsables y apoyos | Responsable predeterminado = creador; alta rápida de operario de la sede, clave inicial con cambio obligatorio para acceso local | `src/centro/crear.mjs`, `src/centro/servicio.mjs`, `public/crear.mjs` |
| Google | Enlace nativo de archivo y ampliación de tabla INVENTARIOS del PANEL DE CONTROL; fechas y métricas numéricas; conserva responsables/estados ya existentes | `src/centro/plantilla-operativa.mjs`, `src/centro/reportes.mjs` |
| Equipo Google | Editores activos con autorización de captura para todos los clientes del documento; respeta política de módulos; conserva propietarios/protecciones y no envía avisos | `src/centro/equipo-google.mjs`, `src/centro/planilla-google.mjs` |
| Conteos | Enter guarda total; C1→C2→C3 automático; cuarta lectura abre ajuste autorizado. Acumulación por unidades separada. Grupos mantienen capturas previas | `public/app.mjs`, `public/ims.mjs`, `public/operacion.mjs`, `public/index.html` |
| Visor | Travesaños de niveles sin mercancía, etiquetas opcionales, colores de resultados; leyenda diferenciada para conteo ciego | `public/visor-almacen-3d.mjs` |
| Sincronización | Cola durable CONTEOS_GOOGLE, importación y publicación de etapas vacías, conflictos visibles por SKU/posición y cantidades; verificación posterior y registro del intento ante respuesta perdida | `src/centro/conteos-google.mjs`, `src/centro/trabajos.mjs`, `src/centro/servicio.mjs`, `src/http/api.mjs`, `public/ims.mjs` |
| Instalador y ayuda | Acepta la base e1c7d5f; manual autónomo actualizado a edición 1.1 | `enterprise/deploy/preparar_centro.py`, `enterprise/public/manual-usuario.html` |

No hay nueva migración SQL ni cambios al esquema de Power BI. Se utilizan las tablas existentes de trabajos y auditoría. No sustituir estos archivos completos con copias antiguas: revisar diferencias de cada módulo al integrar otros cambios. No cambiar cantidades o estados para resolver incidencias de sincronización.

## Activación y límites operativos

- El trabajador usa `IMS_CENTRO_ADMIN_ID` y la conexión Google ya autorizada. Necesita `hojasLectura`, `reportesSheets` y `lecturaProgramada`; para conceder editores necesita además `plantillasInventario` y alcance Drive suficiente.
- Cada 15 segundos comprueba si puede encolar un ciclo, sin duplicar otro pendiente/en ejecución. Revisa hasta tres inventarios en proceso: prioriza hasta dos con presencia activa y utiliza el resto del cupo para rotación. Las lecturas comparten el regulador y respetan las respuestas temporales de Google. La cola y las cuotas pueden aumentar el plazo; no es simultaneidad garantizada.
- El ciclo directo admite planillas de hasta 10.001 filas de cuadrícula. El flujo existente de revisión/incorporación sigue disponible para archivos mayores y otras incidencias.
- Se compara la identidad completa de la existencia, incluido cliente, SKU, posición, serie, lote, unidad, stock, despacho, partida, categoría y estado. Las identidades ambiguas, cantidades distintas, ajustes discordantes y líneas reiniciadas se conservan para revisión. No se publican fórmulas, stock teórico ni estados operacionales en este ciclo.
- Las escrituras de capturas leen de nuevo antes de publicar y verifican después. Google Sheets no tiene una transacción conjunta ni actualización condicional por valor con MySQL. Evitar capturar simultáneamente la misma etapa/posición en ambas interfaces: queda una ventana de concurrencia entre lectura y escritura. El intento y los valores observados se conservan en la auditoría; esto no equivale a un bloqueo de edición de Sheets.
- No se eliminan permisos manuales de Drive al excluir a una persona. Revisarlos en Drive cuando corresponda. Los permisos de archivo no eliminan las protecciones de celdas de la plantilla.
- El correo de inicio se prepara como texto copiable; no se envía automáticamente al revisar stock.
- No se modificaron los Apps Script o triggers productivos. Las autorizaciones/activadores instalables de una copia y la plantilla específica de GYE mantienen sus comprobaciones previas; no se presume que copiar un archivo los active.

## Corrección aplicada al archivo madre

En `PANEL DE CONTROL`, fila 382, `261208_HYCITE`: se sustituyó la fórmula inválida de B por un chip de archivo y se amplió la tabla nativa INVENTARIOS para incluir esa fila. D conserva el día 2026-12-08 como fecha numérica, sin hora de creación inferida; J:L conservan 8528, 33 y 152 como números. Estado: En Proceso. No se asignó un responsable histórico sin evidencia del creador. No se modificaron capturas de la planilla ni se enviaron correos.

## Validación realizada

- 355 pruebas Node: aprobadas.
- 86 pruebas MySQL en base sintética limpia: aprobadas. Los tres casos nuevos de sincronización/permisos/planificador se repitieron después de los últimos cambios y aprobaron.
- 184 pruebas Python del despliegue: aprobadas. La primera ejecución encontró falta de espacio en el contenedor de pruebas; se liberaron bases/logs de pruebas propios y la repetición pasó.
- 11 casos de navegador de los flujos afectados: aprobados. Se repitieron visor, escáner, árbol y alta de apoyo tras los cambios correspondientes.
- Revisión visual del modal de ajuste: cuarta lectura abre motivo y justificación, con C1/C2/C3 originales intactos.
- No se utilizaron inventarios reales para capturas de prueba ni se cambiaron cantidades productivas.

## Instalación y prueba de campo

Usar el SHA completo de la entrega publicada, recuperado mediante `git fetch origin mejoras/conteo-sheets-operativo`, y ejecutar el instalador de ese SHA:
`enterprise/deploy/habilitar_centro.sh SHA --actualizar-conteo`.
El instalador exige repositorio limpio, prepara un worktree separado y valida el origen instalado. Si detecta una revisión desconocida o cambios locales, detenerse y coordinar con el compañero; no usar reset/clean para saltarse el control. La comprobación HTTPS verifica también el manual.

Validar en un inventario controlado: crear desde API/CSV con SKU ausente, cero y variante; revisar responsable y carpeta; comprobar chip/tabla madre y acceso del líder/apoyo; capturar C1, C2 y C3; comprobar sincronización/avance; provocar únicamente en datos de prueba una discrepancia y revisar el modal; verificar travesaños/etiquetas; confirmar que la entrega y consolidación siguen dependiendo del estado asignado.

El manual permanece en `/manual-usuario.html` y es HTML autónomo descargable/publicable en GitHub.
