-- Requiere las tablas InnoDB v3. consolidado_en registra el último cambio por línea.
DELIMITER $$
CREATE PROCEDURE IF NOT EXISTS ims_indicadores.actualizar_consolidado_v5()
SQL SECURITY DEFINER
COMMENT 'IMS_CONSOLIDADO_MYSQL_V5'
BEGIN
 DECLARE v_lock INT DEFAULT 0;
 DECLARE v_corte DATETIME(6);
 DECLARE v_marca TEXT;
 DECLARE v_retiradas BIGINT DEFAULT 0;
 DECLARE EXIT HANDLER FOR SQLEXCEPTION
 BEGIN
  ROLLBACK;
  DROP TEMPORARY TABLE IF EXISTS ims_indicadores.ims_previo_v4;
  IF v_lock=1 THEN DO RELEASE_LOCK('ims_indicadores.consolidado_v1'); END IF;
  RESIGNAL;
 END;
 SELECT GET_LOCK('ims_indicadores.consolidado_v1',0) INTO v_lock;
 IF COALESCE(v_lock,0)<>1 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Ya existe una consolidacion MySQL en ejecucion'; END IF;
 SELECT TABLE_COMMENT INTO v_marca FROM information_schema.TABLES
 WHERE TABLE_SCHEMA='ims_indicadores' AND TABLE_NAME='inventarios_consolidado';
 IF COALESCE(v_marca,'')<>'IMS_CONSOLIDADO_MYSQL_V1' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Tabla existente no pertenece a este consolidado; no se modifica'; END IF;
 IF (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA='ims_indicadores' AND ENGINE='InnoDB' AND
  (TABLE_NAME,TABLE_COMMENT) IN (('inventarios_consolidado_uio','IMS_ENTREGADOS_UIO_V3'),
  ('inventarios_consolidado_gye','IMS_ENTREGADOS_GYE_V3'),('cortes_sede','IMS_CORTES_SEDE_V3'),
  ('inventarios_consolidado','IMS_CONSOLIDADO_MYSQL_V1')))<>4 THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Tablas de indicadores incompatibles. Se conserva el corte previo';
 END IF;
 DROP TEMPORARY TABLE IF EXISTS ims_indicadores.ims_previo_v4;
 CREATE TEMPORARY TABLE ims_indicadores.ims_previo_v4 LIKE ims_indicadores.inventarios_consolidado;
 SET v_corte=UTC_TIMESTAMP(6);
 SELECT 'Preparando datos en tabla temporal' etapa,v_corte inicio_utc;
 SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
 INSERT INTO ims_indicadores.ims_previo_v4 (`FECHA INICIO`,`FECHA FINAL`,`ID`,`N de línea`,`CLIENTE`,`ABC`,`PRODUCTO`,`DESCRIPCIÓN DEL PRODUCTO`,`SERIE`,`LOTE`,`N DESPACHO`,`N PARTIDA`,`CAT_LOG`,`EST_MER`,`POSICIÓN`,`UNI`,`DEPOT`,`CONTEO FISICO`,`DESFASE`,`RESULTADO UNIDADES`,`RESULTADO SERIES`,`CONTEO No. 1`,`CONTEO No. 2`,`CONTEO FINAL`,`AJUSTE`,`MOTIVO`,`JUSTIFICACION`,`OBSERVACION`,`NUEVA POSICION`,`ACTUALIZACION DEPOT`,`linea_id_ims`,`inventario_id_ims`,`cliente_id_ims`,`sede`,`estado_inventario`,`origen`,`consolidado_en`)
 WITH fechas_panel AS (
 SELECT archivo_drive,sede,
 CASE WHEN COUNT(DISTINCT fecha_inicio)=1 THEN MIN(fecha_inicio) END AS inicio,
 CASE WHEN COUNT(DISTINCT fecha_fin)=1 THEN MIN(fecha_fin) END AS fin
 FROM centromando_ims_ensayo.ims_cm_panel
 WHERE archivo_drive<>'' GROUP BY archivo_drive,sede
 ), base AS (
 SELECT COALESCE(h.fecha_inicio,n.fecha_inicio,CASE WHEN n.inventario_id IS NULL THEN fp.inicio END) AS `FECHA INICIO`,
COALESCE(h.fecha_fin,n.fecha_entrega,CASE WHEN n.inventario_id IS NULL THEN fp.fin END) AS `FECHA FINAL`,
i.codigo_operativo AS `ID`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.numero')),CAST(l.fila_origen AS CHAR)) ELSE CAST(x.numero AS CHAR) END AS `N de línea`,
cli.nombre AS `CLIENTE`,
CASE WHEN UPPER(TRIM(CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.abc')),'') ELSE x.abc END)) IN ('A','B','C') THEN UPPER(TRIM(CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.abc')),'') ELSE x.abc END)) WHEN UPPER(TRIM(cat.abc)) IN ('A','B','C') THEN UPPER(TRIM(cat.abc)) ELSE 'C' END AS `ABC`,
l.sku AS `PRODUCTO`,
d.descripcion AS `DESCRIPCIÓN DEL PRODUCTO`,
d.serie AS `SERIE`,
d.lote AS `LOTE`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.despacho')),'') ELSE x.despacho END AS `N DESPACHO`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.partida')),'') ELSE x.partida END AS `N PARTIDA`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.categoria')),'') ELSE x.categoria END AS `CAT_LOG`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.estado_mercancia')),'') ELSE x.estado_mercancia END AS `EST_MER`,
d.posicion AS `POSICIÓN`,
d.unidad AS `UNI`,
CASE WHEN x.linea_id IS NULL THEN h.depot ELSE x.depot END AS `DEPOT`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.resultado_series')),'') ELSE '' END AS `RESULTADO SERIES`,
l.conteo_1 AS `CONTEO No. 1`,
l.conteo_2 AS `CONTEO No. 2`,
l.conteo_final AS `CONTEO FINAL`,
CASE WHEN x.linea_id IS NULL THEN h.ajuste ELSE x.ajuste END AS `AJUSTE`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.motivo')),'') ELSE x.motivo END AS `MOTIVO`,
CASE WHEN x.linea_id IS NULL THEN COALESCE(JSON_UNQUOTE(JSON_EXTRACT(h.datos,'$.justificacion')),'') ELSE x.justificacion END AS `JUSTIFICACION`,
l.observacion AS `OBSERVACION`,
l.nueva_posicion AS `NUEVA POSICION`,
'' AS `ACTUALIZACION DEPOT`,
l.id AS linea_id_ims,
i.id AS inventario_id_ims,
l.cliente_id AS cliente_id_ims,
i.sede,
i.estado AS estado_inventario,
IF(n.inventario_id IS NULL,'HISTORICO','NATIVO') AS origen
 FROM centromando_ims_ensayo.ims_op_inventario i
 JOIN centromando_ims_ensayo.ims_op_linea l ON l.inventario_id=i.id
 JOIN centromando_ims_ensayo.ims_op_cliente cli ON cli.id=l.cliente_id
 LEFT JOIN centromando_ims_ensayo.ims_nat_inventario n ON n.inventario_id=i.id
 LEFT JOIN centromando_ims_ensayo.ims_nat_linea x ON x.linea_id=l.id
 LEFT JOIN centromando_ims_ensayo.ims_op_detalle_linea d ON d.linea_id=l.id
 LEFT JOIN centromando_ims_ensayo.ims_cm_linea_historica h ON h.linea_id=l.id
 LEFT JOIN centromando_ims_ensayo.ims_cm_codigo cat ON cat.sede=i.sede AND cat.cliente=TRIM(cli.nombre) AND cat.sku=l.sku
 LEFT JOIN fechas_panel fp ON fp.archivo_drive=l.origen_drive AND fp.sede=i.sede
 WHERE COALESCE(n.borrador,0)=0
 AND i.estado IN ('ENTREGADO','EN_PROCESO','EN_VALIDACION')
 ), fisicos AS (
 SELECT base.*,CASE WHEN `CONTEO No. 1` IS NULL THEN NULL
 ELSE (CASE WHEN `CONTEO No. 2` IS NULL OR `CONTEO FINAL` IS NULL OR `CONTEO No. 1`=`CONTEO No. 2`
 THEN `CONTEO No. 1` ELSE `CONTEO FINAL` END)+COALESCE(`AJUSTE`,0) END AS fisico FROM base
 ), resultados AS (
 SELECT fisicos.*,CASE WHEN fisico IS NULL OR DEPOT IS NULL THEN NULL ELSE fisico-DEPOT END AS desfase FROM fisicos
 ) SELECT `FECHA INICIO`,`FECHA FINAL`,`ID`,CASE WHEN `N de línea` REGEXP '^[0-9]+[.][0]+$' THEN SUBSTRING_INDEX(`N de línea`,'.',1) ELSE `N de línea` END,`CLIENTE`,`ABC`,`PRODUCTO`,`DESCRIPCIÓN DEL PRODUCTO`,`SERIE`,`LOTE`,`N DESPACHO`,`N PARTIDA`,`CAT_LOG`,`EST_MER`,`POSICIÓN`,`UNI`,CASE WHEN `DEPOT` IS NULL THEN NULL WHEN LOCATE('.',CAST(`DEPOT` AS CHAR))>0 THEN TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(`DEPOT` AS CHAR))) ELSE CAST(`DEPOT` AS CHAR) END,CASE WHEN fisico IS NULL THEN NULL WHEN LOCATE('.',CAST(fisico AS CHAR))>0 THEN TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(fisico AS CHAR))) ELSE CAST(fisico AS CHAR) END,CASE WHEN desfase IS NULL THEN NULL WHEN LOCATE('.',CAST(desfase AS CHAR))>0 THEN TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(desfase AS CHAR))) ELSE CAST(desfase AS CHAR) END,CASE WHEN desfase IS NULL THEN 'PENDIENTE' WHEN desfase=0 THEN 'CORRECTO' WHEN desfase>0 THEN 'SOBRANTE' ELSE 'FALTANTE' END,`RESULTADO SERIES`,CASE WHEN `CONTEO No. 1` IS NULL THEN NULL WHEN LOCATE('.',CAST(`CONTEO No. 1` AS CHAR))>0 THEN TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(`CONTEO No. 1` AS CHAR))) ELSE CAST(`CONTEO No. 1` AS CHAR) END,CASE WHEN `CONTEO No. 2` IS NULL THEN NULL WHEN LOCATE('.',CAST(`CONTEO No. 2` AS CHAR))>0 THEN TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(`CONTEO No. 2` AS CHAR))) ELSE CAST(`CONTEO No. 2` AS CHAR) END,CASE WHEN `CONTEO FINAL` IS NULL THEN NULL WHEN LOCATE('.',CAST(`CONTEO FINAL` AS CHAR))>0 THEN TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(`CONTEO FINAL` AS CHAR))) ELSE CAST(`CONTEO FINAL` AS CHAR) END,CASE WHEN `AJUSTE` IS NULL THEN NULL WHEN LOCATE('.',CAST(`AJUSTE` AS CHAR))>0 THEN TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM CAST(`AJUSTE` AS CHAR))) ELSE CAST(`AJUSTE` AS CHAR) END,`MOTIVO`,`JUSTIFICACION`,`OBSERVACION`,`NUEVA POSICION`,`ACTUALIZACION DEPOT`,linea_id_ims,inventario_id_ims,cliente_id_ims,sede,estado_inventario,origen,v_corte FROM resultados;
 SELECT 'Comparando el corte con las tablas vigentes' etapa,COUNT(*) filas FROM ims_indicadores.ims_previo_v4;
 SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
 START TRANSACTION;
 DELETE t FROM ims_indicadores.inventarios_consolidado t
 LEFT JOIN ims_indicadores.ims_previo_v4 n ON n.linea_id_ims=t.linea_id_ims
 WHERE n.linea_id_ims IS NULL OR NOT (
   CAST(t.`FECHA INICIO` AS BINARY) <=> CAST(n.`FECHA INICIO` AS BINARY)
   AND CAST(t.`FECHA FINAL` AS BINARY) <=> CAST(n.`FECHA FINAL` AS BINARY)
   AND CAST(t.`ID` AS BINARY) <=> CAST(n.`ID` AS BINARY)
   AND CAST(t.`N de línea` AS BINARY) <=> CAST(n.`N de línea` AS BINARY)
   AND CAST(t.`CLIENTE` AS BINARY) <=> CAST(n.`CLIENTE` AS BINARY)
   AND CAST(t.`ABC` AS BINARY) <=> CAST(n.`ABC` AS BINARY)
   AND CAST(t.`PRODUCTO` AS BINARY) <=> CAST(n.`PRODUCTO` AS BINARY)
   AND CAST(t.`DESCRIPCIÓN DEL PRODUCTO` AS BINARY) <=> CAST(n.`DESCRIPCIÓN DEL PRODUCTO` AS BINARY)
   AND CAST(t.`SERIE` AS BINARY) <=> CAST(n.`SERIE` AS BINARY)
   AND CAST(t.`LOTE` AS BINARY) <=> CAST(n.`LOTE` AS BINARY)
   AND CAST(t.`N DESPACHO` AS BINARY) <=> CAST(n.`N DESPACHO` AS BINARY)
   AND CAST(t.`N PARTIDA` AS BINARY) <=> CAST(n.`N PARTIDA` AS BINARY)
   AND CAST(t.`CAT_LOG` AS BINARY) <=> CAST(n.`CAT_LOG` AS BINARY)
   AND CAST(t.`EST_MER` AS BINARY) <=> CAST(n.`EST_MER` AS BINARY)
   AND CAST(t.`POSICIÓN` AS BINARY) <=> CAST(n.`POSICIÓN` AS BINARY)
   AND CAST(t.`UNI` AS BINARY) <=> CAST(n.`UNI` AS BINARY)
   AND CAST(t.`DEPOT` AS BINARY) <=> CAST(n.`DEPOT` AS BINARY)
   AND CAST(t.`CONTEO FISICO` AS BINARY) <=> CAST(n.`CONTEO FISICO` AS BINARY)
   AND CAST(t.`DESFASE` AS BINARY) <=> CAST(n.`DESFASE` AS BINARY)
   AND CAST(t.`RESULTADO UNIDADES` AS BINARY) <=> CAST(n.`RESULTADO UNIDADES` AS BINARY)
   AND CAST(t.`RESULTADO SERIES` AS BINARY) <=> CAST(n.`RESULTADO SERIES` AS BINARY)
   AND CAST(t.`CONTEO No. 1` AS BINARY) <=> CAST(n.`CONTEO No. 1` AS BINARY)
   AND CAST(t.`CONTEO No. 2` AS BINARY) <=> CAST(n.`CONTEO No. 2` AS BINARY)
   AND CAST(t.`CONTEO FINAL` AS BINARY) <=> CAST(n.`CONTEO FINAL` AS BINARY)
   AND CAST(t.`AJUSTE` AS BINARY) <=> CAST(n.`AJUSTE` AS BINARY)
   AND CAST(t.`MOTIVO` AS BINARY) <=> CAST(n.`MOTIVO` AS BINARY)
   AND CAST(t.`JUSTIFICACION` AS BINARY) <=> CAST(n.`JUSTIFICACION` AS BINARY)
   AND CAST(t.`OBSERVACION` AS BINARY) <=> CAST(n.`OBSERVACION` AS BINARY)
   AND CAST(t.`NUEVA POSICION` AS BINARY) <=> CAST(n.`NUEVA POSICION` AS BINARY)
   AND CAST(t.`ACTUALIZACION DEPOT` AS BINARY) <=> CAST(n.`ACTUALIZACION DEPOT` AS BINARY)
   AND CAST(t.`inventario_id_ims` AS BINARY) <=> CAST(n.`inventario_id_ims` AS BINARY)
   AND CAST(t.`cliente_id_ims` AS BINARY) <=> CAST(n.`cliente_id_ims` AS BINARY)
   AND CAST(t.`sede` AS BINARY) <=> CAST(n.`sede` AS BINARY)
   AND CAST(t.`estado_inventario` AS BINARY) <=> CAST(n.`estado_inventario` AS BINARY)
   AND CAST(t.`origen` AS BINARY) <=> CAST(n.`origen` AS BINARY));
 SET v_retiradas=ROW_COUNT();
 INSERT INTO ims_indicadores.inventarios_consolidado (`FECHA INICIO`,`FECHA FINAL`,`ID`,`N de línea`,`CLIENTE`,`ABC`,`PRODUCTO`,`DESCRIPCIÓN DEL PRODUCTO`,`SERIE`,`LOTE`,`N DESPACHO`,`N PARTIDA`,`CAT_LOG`,`EST_MER`,`POSICIÓN`,`UNI`,`DEPOT`,`CONTEO FISICO`,`DESFASE`,`RESULTADO UNIDADES`,`RESULTADO SERIES`,`CONTEO No. 1`,`CONTEO No. 2`,`CONTEO FINAL`,`AJUSTE`,`MOTIVO`,`JUSTIFICACION`,`OBSERVACION`,`NUEVA POSICION`,`ACTUALIZACION DEPOT`,`linea_id_ims`,`inventario_id_ims`,`cliente_id_ims`,`sede`,`estado_inventario`,`origen`,`consolidado_en`)
 SELECT n.`FECHA INICIO`,n.`FECHA FINAL`,n.`ID`,n.`N de línea`,n.`CLIENTE`,n.`ABC`,n.`PRODUCTO`,n.`DESCRIPCIÓN DEL PRODUCTO`,n.`SERIE`,n.`LOTE`,n.`N DESPACHO`,n.`N PARTIDA`,n.`CAT_LOG`,n.`EST_MER`,n.`POSICIÓN`,n.`UNI`,n.`DEPOT`,n.`CONTEO FISICO`,n.`DESFASE`,n.`RESULTADO UNIDADES`,n.`RESULTADO SERIES`,n.`CONTEO No. 1`,n.`CONTEO No. 2`,n.`CONTEO FINAL`,n.`AJUSTE`,n.`MOTIVO`,n.`JUSTIFICACION`,n.`OBSERVACION`,n.`NUEVA POSICION`,n.`ACTUALIZACION DEPOT`,n.`linea_id_ims`,n.`inventario_id_ims`,n.`cliente_id_ims`,n.`sede`,n.`estado_inventario`,n.`origen`,v_corte
 FROM ims_indicadores.ims_previo_v4 n LEFT JOIN ims_indicadores.inventarios_consolidado t ON t.linea_id_ims=n.linea_id_ims
 WHERE t.linea_id_ims IS NULL;
 SELECT 'GENERAL' alcance,v_retiradas retiradas_o_corregidas,ROW_COUNT() nuevas_o_corregidas;
 DELETE t FROM ims_indicadores.inventarios_consolidado_uio t
 LEFT JOIN ims_indicadores.inventarios_consolidado n ON n.linea_id_ims=t.linea_id_ims AND n.sede='UIO' AND n.estado_inventario='ENTREGADO'
 WHERE n.linea_id_ims IS NULL OR NOT (
   CAST(t.`FECHA INICIO` AS BINARY) <=> CAST(n.`FECHA INICIO` AS BINARY)
   AND CAST(t.`FECHA FINAL` AS BINARY) <=> CAST(n.`FECHA FINAL` AS BINARY)
   AND CAST(t.`ID` AS BINARY) <=> CAST(n.`ID` AS BINARY)
   AND CAST(t.`N de línea` AS BINARY) <=> CAST(n.`N de línea` AS BINARY)
   AND CAST(t.`CLIENTE` AS BINARY) <=> CAST(n.`CLIENTE` AS BINARY)
   AND CAST(t.`ABC` AS BINARY) <=> CAST(n.`ABC` AS BINARY)
   AND CAST(t.`PRODUCTO` AS BINARY) <=> CAST(n.`PRODUCTO` AS BINARY)
   AND CAST(t.`DESCRIPCIÓN DEL PRODUCTO` AS BINARY) <=> CAST(n.`DESCRIPCIÓN DEL PRODUCTO` AS BINARY)
   AND CAST(t.`SERIE` AS BINARY) <=> CAST(n.`SERIE` AS BINARY)
   AND CAST(t.`LOTE` AS BINARY) <=> CAST(n.`LOTE` AS BINARY)
   AND CAST(t.`N DESPACHO` AS BINARY) <=> CAST(n.`N DESPACHO` AS BINARY)
   AND CAST(t.`N PARTIDA` AS BINARY) <=> CAST(n.`N PARTIDA` AS BINARY)
   AND CAST(t.`CAT_LOG` AS BINARY) <=> CAST(n.`CAT_LOG` AS BINARY)
   AND CAST(t.`EST_MER` AS BINARY) <=> CAST(n.`EST_MER` AS BINARY)
   AND CAST(t.`POSICIÓN` AS BINARY) <=> CAST(n.`POSICIÓN` AS BINARY)
   AND CAST(t.`UNI` AS BINARY) <=> CAST(n.`UNI` AS BINARY)
   AND CAST(t.`DEPOT` AS BINARY) <=> CAST(n.`DEPOT` AS BINARY)
   AND CAST(t.`CONTEO FISICO` AS BINARY) <=> CAST(n.`CONTEO FISICO` AS BINARY)
   AND CAST(t.`DESFASE` AS BINARY) <=> CAST(n.`DESFASE` AS BINARY)
   AND CAST(t.`RESULTADO UNIDADES` AS BINARY) <=> CAST(n.`RESULTADO UNIDADES` AS BINARY)
   AND CAST(t.`RESULTADO SERIES` AS BINARY) <=> CAST(n.`RESULTADO SERIES` AS BINARY)
   AND CAST(t.`CONTEO No. 1` AS BINARY) <=> CAST(n.`CONTEO No. 1` AS BINARY)
   AND CAST(t.`CONTEO No. 2` AS BINARY) <=> CAST(n.`CONTEO No. 2` AS BINARY)
   AND CAST(t.`CONTEO FINAL` AS BINARY) <=> CAST(n.`CONTEO FINAL` AS BINARY)
   AND CAST(t.`AJUSTE` AS BINARY) <=> CAST(n.`AJUSTE` AS BINARY)
   AND CAST(t.`MOTIVO` AS BINARY) <=> CAST(n.`MOTIVO` AS BINARY)
   AND CAST(t.`JUSTIFICACION` AS BINARY) <=> CAST(n.`JUSTIFICACION` AS BINARY)
   AND CAST(t.`OBSERVACION` AS BINARY) <=> CAST(n.`OBSERVACION` AS BINARY)
   AND CAST(t.`NUEVA POSICION` AS BINARY) <=> CAST(n.`NUEVA POSICION` AS BINARY)
   AND CAST(t.`ACTUALIZACION DEPOT` AS BINARY) <=> CAST(n.`ACTUALIZACION DEPOT` AS BINARY)
   AND CAST(t.`inventario_id_ims` AS BINARY) <=> CAST(n.`inventario_id_ims` AS BINARY)
   AND CAST(t.`cliente_id_ims` AS BINARY) <=> CAST(n.`cliente_id_ims` AS BINARY)
   AND CAST(t.`sede` AS BINARY) <=> CAST(n.`sede` AS BINARY)
   AND CAST(t.`estado_inventario` AS BINARY) <=> CAST(n.`estado_inventario` AS BINARY)
   AND CAST(t.`origen` AS BINARY) <=> CAST(n.`origen` AS BINARY));
 SET v_retiradas=ROW_COUNT();
 INSERT INTO ims_indicadores.inventarios_consolidado_uio (`FECHA INICIO`,`FECHA FINAL`,`ID`,`N de línea`,`CLIENTE`,`ABC`,`PRODUCTO`,`DESCRIPCIÓN DEL PRODUCTO`,`SERIE`,`LOTE`,`N DESPACHO`,`N PARTIDA`,`CAT_LOG`,`EST_MER`,`POSICIÓN`,`UNI`,`DEPOT`,`CONTEO FISICO`,`DESFASE`,`RESULTADO UNIDADES`,`RESULTADO SERIES`,`CONTEO No. 1`,`CONTEO No. 2`,`CONTEO FINAL`,`AJUSTE`,`MOTIVO`,`JUSTIFICACION`,`OBSERVACION`,`NUEVA POSICION`,`ACTUALIZACION DEPOT`,`linea_id_ims`,`inventario_id_ims`,`cliente_id_ims`,`sede`,`estado_inventario`,`origen`,`consolidado_en`)
 SELECT n.`FECHA INICIO`,n.`FECHA FINAL`,n.`ID`,n.`N de línea`,n.`CLIENTE`,n.`ABC`,n.`PRODUCTO`,n.`DESCRIPCIÓN DEL PRODUCTO`,n.`SERIE`,n.`LOTE`,n.`N DESPACHO`,n.`N PARTIDA`,n.`CAT_LOG`,n.`EST_MER`,n.`POSICIÓN`,n.`UNI`,n.`DEPOT`,n.`CONTEO FISICO`,n.`DESFASE`,n.`RESULTADO UNIDADES`,n.`RESULTADO SERIES`,n.`CONTEO No. 1`,n.`CONTEO No. 2`,n.`CONTEO FINAL`,n.`AJUSTE`,n.`MOTIVO`,n.`JUSTIFICACION`,n.`OBSERVACION`,n.`NUEVA POSICION`,n.`ACTUALIZACION DEPOT`,n.`linea_id_ims`,n.`inventario_id_ims`,n.`cliente_id_ims`,n.`sede`,n.`estado_inventario`,n.`origen`,v_corte
 FROM ims_indicadores.inventarios_consolidado n LEFT JOIN ims_indicadores.inventarios_consolidado_uio t ON t.linea_id_ims=n.linea_id_ims
 WHERE t.linea_id_ims IS NULL AND n.sede='UIO' AND n.estado_inventario='ENTREGADO';
 SELECT 'UIO' alcance,v_retiradas retiradas_o_corregidas,ROW_COUNT() nuevas_o_corregidas;
 INSERT INTO ims_indicadores.cortes_sede (sede,corte_utc,inventarios,filas)
 SELECT 'UIO',v_corte,COUNT(DISTINCT inventario_id_ims),COUNT(*) FROM ims_indicadores.inventarios_consolidado_uio;
 DELETE t FROM ims_indicadores.inventarios_consolidado_gye t
 LEFT JOIN ims_indicadores.inventarios_consolidado n ON n.linea_id_ims=t.linea_id_ims AND n.sede='GYE' AND n.estado_inventario='ENTREGADO'
 WHERE n.linea_id_ims IS NULL OR NOT (
   CAST(t.`FECHA INICIO` AS BINARY) <=> CAST(n.`FECHA INICIO` AS BINARY)
   AND CAST(t.`FECHA FINAL` AS BINARY) <=> CAST(n.`FECHA FINAL` AS BINARY)
   AND CAST(t.`ID` AS BINARY) <=> CAST(n.`ID` AS BINARY)
   AND CAST(t.`N de línea` AS BINARY) <=> CAST(n.`N de línea` AS BINARY)
   AND CAST(t.`CLIENTE` AS BINARY) <=> CAST(n.`CLIENTE` AS BINARY)
   AND CAST(t.`ABC` AS BINARY) <=> CAST(n.`ABC` AS BINARY)
   AND CAST(t.`PRODUCTO` AS BINARY) <=> CAST(n.`PRODUCTO` AS BINARY)
   AND CAST(t.`DESCRIPCIÓN DEL PRODUCTO` AS BINARY) <=> CAST(n.`DESCRIPCIÓN DEL PRODUCTO` AS BINARY)
   AND CAST(t.`SERIE` AS BINARY) <=> CAST(n.`SERIE` AS BINARY)
   AND CAST(t.`LOTE` AS BINARY) <=> CAST(n.`LOTE` AS BINARY)
   AND CAST(t.`N DESPACHO` AS BINARY) <=> CAST(n.`N DESPACHO` AS BINARY)
   AND CAST(t.`N PARTIDA` AS BINARY) <=> CAST(n.`N PARTIDA` AS BINARY)
   AND CAST(t.`CAT_LOG` AS BINARY) <=> CAST(n.`CAT_LOG` AS BINARY)
   AND CAST(t.`EST_MER` AS BINARY) <=> CAST(n.`EST_MER` AS BINARY)
   AND CAST(t.`POSICIÓN` AS BINARY) <=> CAST(n.`POSICIÓN` AS BINARY)
   AND CAST(t.`UNI` AS BINARY) <=> CAST(n.`UNI` AS BINARY)
   AND CAST(t.`DEPOT` AS BINARY) <=> CAST(n.`DEPOT` AS BINARY)
   AND CAST(t.`CONTEO FISICO` AS BINARY) <=> CAST(n.`CONTEO FISICO` AS BINARY)
   AND CAST(t.`DESFASE` AS BINARY) <=> CAST(n.`DESFASE` AS BINARY)
   AND CAST(t.`RESULTADO UNIDADES` AS BINARY) <=> CAST(n.`RESULTADO UNIDADES` AS BINARY)
   AND CAST(t.`RESULTADO SERIES` AS BINARY) <=> CAST(n.`RESULTADO SERIES` AS BINARY)
   AND CAST(t.`CONTEO No. 1` AS BINARY) <=> CAST(n.`CONTEO No. 1` AS BINARY)
   AND CAST(t.`CONTEO No. 2` AS BINARY) <=> CAST(n.`CONTEO No. 2` AS BINARY)
   AND CAST(t.`CONTEO FINAL` AS BINARY) <=> CAST(n.`CONTEO FINAL` AS BINARY)
   AND CAST(t.`AJUSTE` AS BINARY) <=> CAST(n.`AJUSTE` AS BINARY)
   AND CAST(t.`MOTIVO` AS BINARY) <=> CAST(n.`MOTIVO` AS BINARY)
   AND CAST(t.`JUSTIFICACION` AS BINARY) <=> CAST(n.`JUSTIFICACION` AS BINARY)
   AND CAST(t.`OBSERVACION` AS BINARY) <=> CAST(n.`OBSERVACION` AS BINARY)
   AND CAST(t.`NUEVA POSICION` AS BINARY) <=> CAST(n.`NUEVA POSICION` AS BINARY)
   AND CAST(t.`ACTUALIZACION DEPOT` AS BINARY) <=> CAST(n.`ACTUALIZACION DEPOT` AS BINARY)
   AND CAST(t.`inventario_id_ims` AS BINARY) <=> CAST(n.`inventario_id_ims` AS BINARY)
   AND CAST(t.`cliente_id_ims` AS BINARY) <=> CAST(n.`cliente_id_ims` AS BINARY)
   AND CAST(t.`sede` AS BINARY) <=> CAST(n.`sede` AS BINARY)
   AND CAST(t.`estado_inventario` AS BINARY) <=> CAST(n.`estado_inventario` AS BINARY)
   AND CAST(t.`origen` AS BINARY) <=> CAST(n.`origen` AS BINARY));
 SET v_retiradas=ROW_COUNT();
 INSERT INTO ims_indicadores.inventarios_consolidado_gye (`FECHA INICIO`,`FECHA FINAL`,`ID`,`N de línea`,`CLIENTE`,`ABC`,`PRODUCTO`,`DESCRIPCIÓN DEL PRODUCTO`,`SERIE`,`LOTE`,`N DESPACHO`,`N PARTIDA`,`CAT_LOG`,`EST_MER`,`POSICIÓN`,`UNI`,`DEPOT`,`CONTEO FISICO`,`DESFASE`,`RESULTADO UNIDADES`,`RESULTADO SERIES`,`CONTEO No. 1`,`CONTEO No. 2`,`CONTEO FINAL`,`AJUSTE`,`MOTIVO`,`JUSTIFICACION`,`OBSERVACION`,`NUEVA POSICION`,`ACTUALIZACION DEPOT`,`linea_id_ims`,`inventario_id_ims`,`cliente_id_ims`,`sede`,`estado_inventario`,`origen`,`consolidado_en`)
 SELECT n.`FECHA INICIO`,n.`FECHA FINAL`,n.`ID`,n.`N de línea`,n.`CLIENTE`,n.`ABC`,n.`PRODUCTO`,n.`DESCRIPCIÓN DEL PRODUCTO`,n.`SERIE`,n.`LOTE`,n.`N DESPACHO`,n.`N PARTIDA`,n.`CAT_LOG`,n.`EST_MER`,n.`POSICIÓN`,n.`UNI`,n.`DEPOT`,n.`CONTEO FISICO`,n.`DESFASE`,n.`RESULTADO UNIDADES`,n.`RESULTADO SERIES`,n.`CONTEO No. 1`,n.`CONTEO No. 2`,n.`CONTEO FINAL`,n.`AJUSTE`,n.`MOTIVO`,n.`JUSTIFICACION`,n.`OBSERVACION`,n.`NUEVA POSICION`,n.`ACTUALIZACION DEPOT`,n.`linea_id_ims`,n.`inventario_id_ims`,n.`cliente_id_ims`,n.`sede`,n.`estado_inventario`,n.`origen`,v_corte
 FROM ims_indicadores.inventarios_consolidado n LEFT JOIN ims_indicadores.inventarios_consolidado_gye t ON t.linea_id_ims=n.linea_id_ims
 WHERE t.linea_id_ims IS NULL AND n.sede='GYE' AND n.estado_inventario='ENTREGADO';
 SELECT 'GYE' alcance,v_retiradas retiradas_o_corregidas,ROW_COUNT() nuevas_o_corregidas;
 INSERT INTO ims_indicadores.cortes_sede (sede,corte_utc,inventarios,filas)
 SELECT 'GYE',v_corte,COUNT(DISTINCT inventario_id_ims),COUNT(*) FROM ims_indicadores.inventarios_consolidado_gye;
 COMMIT;
 DROP TEMPORARY TABLE ims_indicadores.ims_previo_v4;
 DO RELEASE_LOCK('ims_indicadores.consolidado_v1');
 SET v_lock=0;
 SELECT sede,inventarios,filas,corte_utc FROM ims_indicadores.cortes_sede WHERE corte_utc=v_corte;
 SELECT sede,origen,estado_inventario,COUNT(DISTINCT inventario_id_ims) AS inventarios,
 COUNT(*) AS filas,MAX(consolidado_en) AS ultimo_cambio_utc
 FROM ims_indicadores.inventarios_consolidado GROUP BY sede,origen,estado_inventario;
END$$
DELIMITER ;
