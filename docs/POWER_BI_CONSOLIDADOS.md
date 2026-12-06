# Power BI: cortes consolidados por estado

La consulta `enterprise/sql/consultas/powerbi_consolidado_clientes.sql` es un SELECT para MySQL 8. Recupera las 30 columnas de la planilla desde los cortes ya almacenados por el proceso de reportes. No sustituye las tablas de conteo ni modifica el histórico.

## Conexión

Usar el conector MySQL de Power BI y pegar el SELECT en Opciones avanzadas → Instrucción SQL. La conexión necesita un usuario de lectura autorizado sobre `ims_cm_reporte_cliente`, `ims_cm_reporte_bloque` e `ims_op_inventario`, a través de la red/gateway corporativa. Este cambio no crea cuentas, no distribuye contraseñas ni abre MySQL a internet. La conexión real de Power BI no se ha configurado desde esta sesión.

El origen actual de reportes por cliente corresponde a **UIO**. La consulta lo etiqueta expresamente. GYE debe tener su propio proceso de consolidación confirmado antes de incluir sus cifras.

## Modelo y reglas

- `ESTADO_CONSOLIDADO`: ENTREGADO o EN_CURSO. Separar las páginas de resultados entregados y seguimiento. No sumar ambos conjuntos en el mismo KPI.
- `ID`: código de inventario original; PRODUCTO, POSICIÓN, SERIE, LOTE y códigos se conservan como texto, incluidos ceros iniciales. `N de línea` identifica la fila del archivo.
- `DEPOT`, `CONTEO FISICO`, `DESFASE`, C1/C2/C3 y AJUSTE: decimales exactos en MySQL. Cero sigue siendo cero y ausencia sigue siendo NULL. En Power BI, formato `#,0.#########`; no convertir unidades a texto para ocultar decimales. El tipo de número y las medidas deben conservar la precisión necesaria para cada cliente.
- `CALIDAD_CANTIDADES`: una cantidad no numérica se marca para revisión y devuelve NULL, nunca cero inventado. Excluirla de indicadores aprobados hasta revisar el origen.
- `CORTE_FECHA_UTC` y `FUENTE_CONSULTADA_UTC`: antigüedad del corte y de la fuente. Mostrar ambas en el tablero. No equivalen al instante de la última captura.
- `PUBLICACION_SHEETS`: solo CONFIRMADA si la firma publicada corresponde al corte actual. Una publicación anterior no confirma el corte nuevo.
- `ESTADO_OPERATIVO_ACTUAL` y `REVISION_ESTADO`: detectan reaperturas/cambios posteriores. `SIN_VINCULO_IMS` indica que no se halló un inventario local por código; `NO_UNIVOCO` indica ambigüedad. No ocultar estas filas: llevarlas a una página de auditoría.

Para la auditoría por inventario, agrupar por CLIENTE_ID_IMS, SEDE, ID y ESTADO_CONSOLIDADO, mostrar fecha de corte, filas, diferencias, revisión del estado y confirmación de Sheets. Conservar las líneas afectadas mediante drill-through por ID y PRODUCTO/POSICIÓN.

No afirmar paridad global de Sheets/MySQL solo porque el SELECT ejecuta: deben cotejarse cobertura, estados, filas, capturas y sumas por inventario con una lectura estable del origen. Los conflictos protegen capturas locales y no se eliminan para forzar igualdad. Los históricos con secuencias heredadas se mantienen como tales.
