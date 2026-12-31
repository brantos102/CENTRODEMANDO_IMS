-- MySQL 8, consulta de solo lectura. El corte es DATETIME UTC y el evento es TIMESTAMP.
-- Usar en una conexión de extracción autorizada. No dar acceso de Power BI al registro de auditoría.
WITH cortes AS (
 SELECT sede,MAX(corte_utc) corte FROM ims_indicadores.cortes_sede GROUP BY sede
), entregas AS (
 SELECT e.inventario_id,e.resultado,
 ROW_NUMBER() OVER (PARTITION BY e.inventario_id ORDER BY
 CAST(JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.version')) AS UNSIGNED) DESC,e.creado_en DESC) AS orden
 FROM centromando_ims_ensayo.ims_nat_evento e
 JOIN centromando_ims_ensayo.ims_op_inventario i ON i.id=e.inventario_id
 JOIN cortes c ON c.sede=i.sede AND UNIX_TIMESTAMP(e.creado_en)*1000000<=TIMESTAMPDIFF(MICROSECOND,'1970-01-01 00:00:00',c.corte)
 WHERE e.tipo='estado'
), exclusiones AS (
 SELECT e.inventario_id,j.linea,j.numero,j.unidades,j.operacion
 FROM entregas e JOIN JSON_TABLE(e.resultado,'$.excluidas[*]' COLUMNS(
 linea CHAR(36) PATH '$.id', numero INT PATH '$.numero',
 unidades DECIMAL(30,9) PATH '$.depot',operacion CHAR(36) PATH '$.operacion'
 )) AS j ON TRUE
 WHERE e.orden=1 AND JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.estado'))='ENTREGADO'
), publicado AS (
 SELECT sede,ID,CLIENTE,inventario_id_ims,linea_id_ims,DEPOT,`CONTEO No. 1`,estado_inventario FROM ims_indicadores.inventarios_consolidado_uio WHERE sede='UIO'
 UNION ALL
 SELECT sede,ID,CLIENTE,inventario_id_ims,linea_id_ims,DEPOT,`CONTEO No. 1`,estado_inventario FROM ims_indicadores.inventarios_consolidado_gye WHERE sede='GYE'
)
SELECT p.sede,p.ID,p.CLIENTE,p.inventario_id_ims,p.linea_id_ims,c.corte AS corte_utc,
 p.DEPOT AS unidades_originales,
 CASE WHEN x.linea IS NOT NULL THEN p.DEPOT ELSE 0 END AS unidades_excluidas,
 CASE WHEN x.linea IS NULL THEN p.DEPOT ELSE 0 END AS unidades_vigentes,
 IF(x.linea IS NULL,0,1) AS excluida,
 IF(p.`CONTEO No. 1` IS NULL,0,1) AS con_c1,
 CASE WHEN x.linea IS NOT NULL THEN 'EXCLUIDA'
      WHEN p.`CONTEO No. 1` IS NULL THEN 'PENDIENTE' ELSE 'CONTADA' END AS alcance,
 x.operacion AS autorizacion_ims
FROM publicado p JOIN cortes c ON c.sede=p.sede
LEFT JOIN exclusiones x ON x.inventario_id=p.inventario_id_ims AND x.linea=p.linea_id_ims
 AND x.unidades=p.DEPOT AND p.`CONTEO No. 1` IS NULL
WHERE p.estado_inventario='ENTREGADO'
