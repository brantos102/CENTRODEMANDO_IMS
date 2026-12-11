# Tabla completa para indicadores

Base de integración: bb9f4c65e32692046b7b640053ea06d02673e14f. Esta entrega no reinstala la aplicación, no cambia su revisión ni reinicia IMS, MySQL o Apache.

Objeto nuevo: `ims_indicadores.inventarios_consolidado`. No sustituye `centromando_ims_ensayo.ims_consolidado_inventarios` ni la vista anterior. Esos objetos conservan su contenido y sus consumidores. La conexión de KPI nueva debe seleccionar expresamente la nueva tabla.

Incluye las 30 columnas del reporte y metadatos: línea, inventario, cliente, sede, estado, origen y fecha UTC del corte. Una fila por ID de línea; repeticiones de SKU, posición y cantidades se conservan. No deduplica inventarios históricos contra nativos por parecido. La conciliación de diferencias con Sheets sigue siendo una tarea separada.

Fuente: todas las líneas de inventarios ENTREGADO, EN_PROCESO y EN_VALIDACION, de ambas sedes, salvo borradores. No requiere validación adicional. Cancelados y cerrados sin consolidar quedan excluidos. El stock y los atributos históricos proceden de ims_cm_linea_historica; los actuales, de ims_nat_linea. El cálculo reproduce fisicoWms y resultadoWms: C1 si C2/C3 faltan o C1=C2; en otro caso C3; después se suma ajuste. Sin C1 queda pendiente. No presupone que los nulos sean cero.

El procedimiento reemplaza el corte en una transacción READ COMMITTED, con bloqueo nominal para impedir ejecuciones simultáneas. Solo escribe la tabla nueva. El INSERT SELECT usa lectura consistente sin bloquear las filas fuente en este nivel de aislamiento. Un error revierte DELETE e INSERT. Las consultas concurrentes ven cortes confirmados. La actualización completa consume recursos MySQL; no implica impacto de rendimiento nulo.

La instalación crea tabla y procedimiento, ejecuta una primera carga y habilita un timer propio de systemd a las 18:00 America/Guayaquil. Persistent=true recupera una ejecución omitida tras apagado. No cambia event_scheduler ni exige Google. No se ejecuta automáticamente tras cada captura o cada trabajo REPORTES_CLIENTES: el corte es diario o manual. No publica en Sheets ni incorpora filas ausentes de MySQL. Los KPI siempre deben mostrar consolidado_en.

Consulta entregados:

```sql
SELECT * FROM ims_indicadores.inventarios_consolidado
WHERE estado_inventario='ENTREGADO';
```

Actualización manual en terminal:

```bash
sudo mysql --table -e 'CALL ims_indicadores.actualizar_consolidado_v1();'
```

Comprobar timer y resultado:

```bash
systemctl list-timers ims-indicadores-consolidado.timer --no-pager
sudo journalctl -u ims-indicadores-consolidado.service -n 50 --no-pager
```

Desactivar únicamente la programación nueva, conservando datos:

```bash
sudo systemctl disable --now ims-indicadores-consolidado.timer
```

Permisos: no modifica cuentas ni concesiones. Quienes ya tengan SELECT en ims_indicadores.* podrán consultar la tabla. El procedimiento se instala mediante sudo mysql y lo ejecuta la unidad nueva como root local; no se guardan contraseñas. La rutina no recibe parámetros ni construye SQL dinámico. No conceder edición de esta tabla a consumidores de KPI: se reemplaza en la siguiente ejecución.

Pruebas sintéticas MySQL 8.0.46: histórico y nativos, exclusión de borradores/cancelados, valores cero y nulos, SKU/serie con ceros iniciales, filas repetidas, selección C1/C2/C3, corrección posterior, carga repetida sin duplicación y reversión ante error de INSERT. El instalador se valida con bash -n; su ejecución y el timer en apps deben confirmarse con la salida del usuario.
