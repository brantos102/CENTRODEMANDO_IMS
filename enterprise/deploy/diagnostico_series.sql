-- Definir @sede, @codigo, @sku, @pos antes de ejecutar. MySQL 8.
START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY;
SET @inv=(SELECT id FROM ims_op_inventario WHERE sede=@sede AND codigo_operativo=@codigo);
SELECT i.sede,i.codigo_operativo,i.estado,RIGHT(o.archivo,8) fin_archivo_google,
 (SELECT COUNT(*) FROM ims_nat_serie WHERE inventario_id=@inv) series_fisicas_inventario
FROM ims_op_inventario i LEFT JOIN ims_cm_origen_google o ON o.inventario_id=i.id WHERE i.id=@inv;
SELECT l.conteo_1 c1,COUNT(*) filas,COUNT(l.conteo_2) con_c2,COUNT(l.conteo_final) con_final,
 SUM(l.observacion LIKE '%SERIES NO VALIDADAS%') por_cantidad,
 SUM(EXISTS(SELECT 1 FROM ims_nat_serie s WHERE s.inventario_id=@inv AND s.cliente_id=l.cliente_id
 AND s.posicion=d.posicion AND BINARY s.serie=BINARY d.serie)) con_serie_fisica
FROM ims_op_linea l JOIN ims_op_detalle_linea d ON d.linea_id=l.id
WHERE l.inventario_id=@inv AND l.sku=@sku AND d.posicion=@pos GROUP BY l.conteo_1;
SELECT e.creado_en,e.operacion_id,JSON_EXTRACT(e.resultado,'$.etapa') etapa,
 JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.cantidad')) total_indicado,
 COUNT(*) asignadas,SUM(j.cant) unidades_nuevas,SUM(j.cant=0) ceros,
 SUM(l.version<>j.ver) cambiadas_despues
FROM ims_nat_evento e
JOIN JSON_TABLE(e.despues,'$.asignaciones[*]' COLUMNS(
 lid CHAR(36) PATH '$.lineaId',cant DECIMAL(30,9) PATH '$.cantidad',ver BIGINT PATH '$.version')) j ON TRUE
JOIN ims_op_linea l ON l.id=BINARY j.lid AND l.inventario_id=e.inventario_id
JOIN ims_op_detalle_linea d ON d.linea_id=l.id
WHERE e.inventario_id=@inv AND e.tipo='conteo_grupo' AND l.sku=@sku AND d.posicion=@pos
GROUP BY e.actor_id,e.operacion_id,e.creado_en ORDER BY e.creado_en DESC LIMIT 10;
SELECT creado_en,JSON_EXTRACT(resultado,'$.publicadas') enviadas,
 JSON_EXTRACT(resultado,'$.pendientesSalida') pendientes,
 JSON_EXTRACT(resultado,'$.auxiliares.seriesConfirmadas') series_confirmadas,
 JSON_EXTRACT(resultado,'$.error.codigo') error_google,
 JSON_EXTRACT(resultado,'$.totalIncidencias') incidencias,
 JSON_EXTRACT(resultado,'$.incidencias[0].motivo') primer_motivo
FROM ims_cm_auditoria WHERE tipo='conteos-google' AND JSON_UNQUOTE(JSON_EXTRACT(resultado,'$.inventarioId'))=@inv
ORDER BY creado_en DESC LIMIT 5;
COMMIT;
