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

## Corrección de formato v2

`actualizar_formato_consolidado_mysql.sh` instala el procedimiento v2, reconstruye el mismo consolidado y cambia únicamente la unidad propia para llamar a v2. Acepta la unidad v1 exacta o la v2; rechaza otras modificaciones. La tabla anterior y el procedimiento v1 se conservan. No cambia código, capturas, permisos ni estados de IMS.

Cantidades: elimina solo ceros decimales finales, sin redondeo; 24.000000000 → 24 y 1.125000000 → 1.125. El número de línea pierde el sufijo decimal únicamente si es .0 (o varios ceros). SKU y series permanecen sin conversiones.

Fechas: primero conserva fechas históricas/de inventario; si faltan en una línea histórica, busca el mismo archivo Drive y sede en el panel ya almacenado en MySQL. Solo acepta fechas únicas, no toma mínimos arbitrarios si existen valores distintos. No infiere fechas del código del inventario ni usa la fecha de la consolidación como entrega. Un NULL persistente significa falta de evidencia en esas fuentes o fechas contradictorias. Los inventarios abiertos pueden no tener fecha final. Los conteos nulos no equivalen a cero.

La actualización manual tras instalar v2 es:

```bash
sudo mysql --table -e 'CALL ims_indicadores.actualizar_consolidado_v2();'
```

Pruebas v2: enteros, fracciones exactas, número de línea histórico con .0, fecha histórica faltante, recuperación por archivo/sede, rechazo de fechas contradictorias, reversión transaccional y conservación de filas.

## Instalación en otra operación

El SQL de este repositorio nombra la base `centromando_ims_ensayo`, que es la de
Ecuador y también la de Argentina. `deploy/preparar_consolidado.py` lo redacta
para la base y la zona horaria que la operación declare, y se niega antes de
tocar nada si el SQL nombra una base ajena, si escribe fuera de
`ims_indicadores`, si falta alguna de las dos marcas o si reparte permisos. Una
escritura sin esquema delante también lo detiene, porque se resolvería contra
la base de la conexión, que es la de la operación.

La tabla conserva la marca `IMS_CONSOLIDADO_MYSQL_V1` aunque el procedimiento
avance de versión: es el mismo objeto, con los mismos consumidores. El
procedimiento lleva la suya y comprueba la de la tabla antes de reemplazarla, de
modo que no pisa una tabla que no sea suya.

Argentina corre el corte a las 18:30 de `America/Argentina/Buenos_Aires`. Con la
convergencia entró `bb9f4c6` de Ecuador, que resta del perfil SQL los permisos
sobre `centromando_ims_ensayo.ims_consolidado_inventarios` antes de compararlo.
En Argentina esa tabla heredada no existe, así que la resta no quita nada y la
comprobación de privilegios sigue siendo la misma; se conserva para que el
código no divirja de Ecuador.

## Indicadores para quien solo lee

`consolidado_indicadores_v1.sql` añade cuatro vistas de lectura sobre el corte,
para que un lector vea los indicadores sin escribir SQL:

| Vista | Una fila por | Trae |
|---|---|---|
| `lineas_indicadores` | línea | el corte con las cantidades ya numéricas, sin las líneas sin SKU ni las de categoría `DIF_INV` |
| `resumen_inventarios` | inventario | líneas, contadas, pendientes, correctas, faltantes, sobrantes, unidades, las tres efectividades y el avance |
| `resumen_clientes` | cliente y sede | inventarios, entregados, líneas, unidades y efectividad |
| `resumen_ajustes` | motivo y justificación | líneas, inventarios y desfase neto de las diferencias |

Las fórmulas son las de `src/dominio/analisis-wms.mjs`, la misma referencia
`ITSANET_IMS_WMS_V124` que usa la pantalla de análisis: una línea CORRECTO
aporta su físico, una SOBRANTE su teórico y una FALTANTE su físico; una
PENDIENTE no aporta pero sí suma al total, porque el teórico existe aunque no se
haya contado. Las efectividades de referencias y de posiciones cuentan cuántas
de las contadas no tienen ninguna línea con diferencia. Un porcentaje sobre un
total de cero se presenta como 0.0, no como nulo ni como cien.

`tests/mysql/consolidado_integracion.py` compara, inventario por inventario, lo
que dicen las vistas con lo que calcula el módulo de la aplicación sobre las
mismas filas. Si alguna de las dos cambia de criterio, la prueba lo dice.

Consulta de ejemplo para un tablero:

```sql
SELECT codigo, cliente, estado, lineas, contadas, avance,
       efectividad_unidades, efectividad_referencias, efectividad_posiciones, corte_utc
FROM ims_indicadores.resumen_inventarios
ORDER BY fecha_inicio DESC;
```

Lectura para una cuenta de indicadores, sin escritura en ningún caso:

```bash
python3 deploy/preparar_consolidado.py --concesion lector_ims
```

## El juego de caracteres de la instalación

Los dos archivos SQL empiezan con `SET NAMES utf8mb4;`. No es decorativo: el
cliente de MySQL elige su juego de caracteres según el entorno, y en varias
distribuciones resulta `latin1` aunque el servidor sea `utf8mb4`. Instalado
desde una conexión así y sin esa línea, la tabla se crea con los nombres de
columna acentuados corrompidos — `N de línea`, `POSICIÓN`, `DESCRIPCIÓN DEL
PRODUCTO` — y el procedimiento queda inservible: cada corte muere con
`Illegal mix of collations ... for operation 'coalesce'`, un mensaje que no
apunta a la causa. Como el corte lo dispara un temporizador a las 18:30, el
fallo no lo ve nadie hasta que alguien mira los indicadores y están vacíos.

`preparar_consolidado.py` se niega a redactar un SQL que no fije utf8mb4 como
primera instrucción, y `tests/mysql/consolidado_integracion.py` instala
expresamente desde un cliente `latin1` para que esa línea no se pueda perder sin
que una prueba lo diga. `32_comprobar.sh` verifica además que las tres columnas
acentuadas existan con su nombre correcto: si falta alguna, el consolidado se
instaló desde una conexión equivocada y hay que reinstalarlo.

Esto mismo le pasa a Ecuador, cuyo SQL no trae la línea: hoy funciona porque su
cliente habla utf8mb4, no porque esté protegido.
