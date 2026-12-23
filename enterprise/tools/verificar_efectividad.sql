-- Solo lectura. Proporcionar @codigo1 y @codigo2 en la misma sesión.
START TRANSACTION READ ONLY;
WITH lineas AS (
 SELECT i.codigo_operativo codigo,i.sede,i.estado,l.sku,d.posicion,x.depot,x.ajuste,
 l.conteo_1 c1,l.conteo_2 c2,l.conteo_final c3,
 CASE WHEN l.conteo_1 IS NULL THEN NULL
 WHEN l.conteo_2 IS NULL OR l.conteo_final IS NULL OR l.conteo_1=l.conteo_2
 THEN l.conteo_1 ELSE l.conteo_final END + COALESCE(x.ajuste,0) - x.depot diferencia
 FROM ims_op_inventario i JOIN ims_op_linea l ON l.inventario_id=i.id
 LEFT JOIN ims_nat_linea x ON x.linea_id=l.id
 LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id
 WHERE i.codigo_operativo IN (@codigo1,@codigo2)
 AND TRIM(l.sku)<>'' AND UPPER(TRIM(COALESCE(x.categoria,'')))<>'DIF_INV'
)
SELECT codigo,sede,estado,COUNT(*) lineas,COUNT(c1) capturadas,
 SUM(COALESCE(ajuste,0)<>0) ajustes, SUM(depot) teorico,
 SUM(diferencia IS NULL) pendientes,SUM(diferencia=0) correctas,
 SUM(ABS(diferencia)) diferencia_absoluta,
 CASE WHEN COUNT(*)=SUM(diferencia=0) THEN '100%' ELSE 'REVISAR' END verificacion
FROM lineas GROUP BY codigo,sede,estado;
COMMIT;
