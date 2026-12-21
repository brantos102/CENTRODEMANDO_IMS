SET SESSION MAX_EXECUTION_TIME=15000;
START TRANSACTION READ ONLY;
SELECT sede,cliente,COUNT(*) AS codigos,SUM(TRIM(abc)<>'') clasificados,
 SUM(JSON_LENGTH(meses)>0) programados FROM ims_cm_codigo GROUP BY sede,cliente;
SELECT i.sede,i.codigo_operativo,cli.nombre,COUNT(*) lineas,
 SUM(TRIM(COALESCE(x.abc,''))='') sin_abc,
 SUM(TRIM(COALESCE(x.abc,''))='' AND TRIM(COALESCE(t.abc,''))<>'') recuperables,
 SUM(TRIM(x.abc)<>'' AND TRIM(t.abc)<>'' AND TRIM(x.abc)<>TRIM(t.abc)) discrepancias
 FROM ims_op_inventario i JOIN ims_op_linea l ON l.inventario_id=i.id
 JOIN ims_op_cliente cli ON cli.id=l.cliente_id JOIN ims_nat_linea x ON x.linea_id=l.id
 LEFT JOIN ims_cm_codigo t ON t.sede=i.sede AND t.cliente=TRIM(cli.nombre) AND t.sku=l.sku
 WHERE i.estado IN ('EN_PROCESO','EN_VALIDACION') OR (i.estado='ENTREGADO' AND cli.nombre='HYCITE')
 GROUP BY i.sede,i.codigo_operativo,cli.nombre;
SELECT sede,cliente,sku,abc,meses FROM ims_cm_codigo WHERE cliente='HYCITE' AND sku IN ('PR2685','CO4780','CU0800','CO4600','RP4907');
SELECT * FROM ims_indicadores.cortes_sede;
SELECT @@binlog_expire_logs_seconds/86400 dias,@@log_bin binlog;
SHOW REPLICAS;
COMMIT;
