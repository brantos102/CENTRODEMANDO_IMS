# Consolidado diario de entregados

El instalador tools/actualizar_consolidado_sedes.sh conserva la tabla general
ims_indicadores.inventarios_consolidado para la consulta y trazabilidad del IMS.
Genera el primer corte al instalarse y conserva un solo temporizador de systemd,
ims-indicadores-consolidado.timer, con horario 18:00 America/Guayaquil.
Persistent=true permite recuperar un disparo tras un apagado.

El procedimiento actualizar_consolidado_v3 toma el mismo bloqueo que las
versiones previas. Construye la tabla general y después dos tablas físicas con
las mismas columnas. Las tres se publican en una transacción InnoDB.

- inventarios_consolidado_uio contiene solo ENTREGADO de UIO.
- inventarios_consolidado_gye contiene solo ENTREGADO de GYE.
- cortes_sede conserva el total por sede de cada ejecución confirmada, incluso
  si una sede no recibió entregados. Incluye también ejecuciones manuales.

Los cortes reflejan las líneas al momento de consolidar. Una entrega posterior
a la hora del corte aparecerá en el siguiente. Para informes por sede se debe
usar una sola tabla por sede. Sumarla a la tabla general duplicaría los totales.
Los KPI de efectividad publicados por IMS se mantienen en el flujo existente.
El visor usa el corte general con filtros de sede y estado y conserva sus
permisos de lectura. No se otorgan permisos adicionales a cuentas externas.

## Comprobar horario y resultado

    systemctl list-timers --all ims-indicadores-consolidado.timer
    systemctl show ims-indicadores-consolidado.service -p Result -p ExecMainStatus -p ExecMainExitTimestamp
    sudo journalctl -u ims-indicadores-consolidado.service --since '7 days ago' --no-pager -n 40

Contrastar las horas del servicio con la consulta siguiente. Los horarios de
MySQL en cortes_sede son UTC. El ejemplo los convierte a Ecuador continental.

    SELECT sede, corte_utc - INTERVAL 5 HOUR AS hora_ecuador, inventarios, filas
    FROM ims_indicadores.cortes_sede ORDER BY corte_utc DESC, sede LIMIT 14;

La versión 3 vuelve a cargar las tablas. Vigilar espacio libre
y crecimiento de registros binarios. Si falla una escritura se conserva el
corte confirmado anterior. Revisar el registro del servicio antes de reintentar.

## Recuperación incremental v4 sobre las tablas v3

Usar tools/recuperar_consolidado_sedes.sh si la construcción inicial de v3
se interrumpió y ya existen las cuatro tablas. Conserva el temporizador
y la unidad anterior hasta confirmar el corte. El trabajo transitorio de
systemd espera hasta dos horas por el bloqueo y las reversiones de MySQL.
El cierre de SSH después de iniciar la unidad no cancela la operación.

    sudo journalctl -u ims-recuperar-consolidado -n 35 --no-pager
    systemctl show ims-indicadores-consolidado.service -p ExecStart

La consulta v4 sigue leyendo el origen completo para identificar correcciones
y bajas. Usa espacio temporal en InnoDB y solo escribe altas, bajas y cambios
en las tablas definitivas. La primera carga de cada tabla vacía escribe todas
sus líneas. consolidado_en es la fecha del último cambio de cada línea.
Usar cortes_sede para comprobar la fecha del corte más reciente incluso
cuando no hubo cambios. El temporizador sigue en horario de Ecuador.
El instalador anterior de v3 no debe ejecutarse para reintentar el corte.
