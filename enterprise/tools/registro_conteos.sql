-- MySQL 8. Ejecutar una vez en la base IMS. No reemplaza objetos existentes.
-- Cada captura confirmada se guarda en ims_op_operacion, incluidas las
-- asignaciones de grupos. No sumar de nuevo los eventos padre de ims_nat_evento.
CREATE SQL SECURITY INVOKER VIEW registro AS
SELECT o.actor_id, u.nombre AS operador, o.operacion_id, o.inventario_id,
 i.codigo_operativo AS inventario,i.sede,o.linea_id,l.cliente_id,c.nombre AS cliente,l.sku,
 d.unidad, d.posicion, o.creado_en AS hora_servidor,
 TIMESTAMPADD(HOUR,-5,TIMESTAMPADD(MICROSECOND,CAST(UNIX_TIMESTAMP(o.creado_en)*1000000 AS SIGNED),CAST('1970-01-01' AS DATETIME(6)))) AS hora_ecuador,
 CAST(JSON_UNQUOTE(JSON_EXTRACT(o.resultado,'$.etapa')) AS UNSIGNED) AS etapa,
 CAST(JSON_UNQUOTE(JSON_EXTRACT(o.resultado,'$.cantidad')) AS DECIMAL(30,9)) AS cantidad
FROM ims_op_operacion o
JOIN ims_op_inventario i ON i.id=o.inventario_id
JOIN ims_op_linea l ON l.id=o.linea_id AND l.inventario_id=i.id
JOIN ims_op_cliente c ON c.id=l.cliente_id
LEFT JOIN ims_op_detalle_linea d ON d.linea_id=o.linea_id
LEFT JOIN ims_auth_usuario u ON u.actor_id=o.actor_id
WHERE JSON_CONTAINS_PATH(o.resultado,'all','$.cantidad','$.etapa');

-- Actividad bruta, incluidas capturas posteriormente anuladas. No es saldo físico.
CREATE SQL SECURITY INVOKER VIEW registro_hora AS
SELECT sede,actor_id,operador,cliente_id,cliente,sku,unidad,etapa,
 DATE_FORMAT(hora_ecuador,'%Y-%m-%d %H:00') AS hora_ec,
 COUNT(*) AS lineas_registradas,SUM(cantidad) AS unidades,
 MIN(hora_ecuador) AS primera,MAX(hora_ecuador) AS ultima,
 TIMESTAMPDIFF(SECOND,MIN(hora_ecuador),MAX(hora_ecuador)) AS intervalo_segundos
FROM registro
GROUP BY sede,actor_id,operador,cliente_id,cliente,sku,unidad,etapa,DATE_FORMAT(hora_ecuador,'%Y-%m-%d %H:00');

CREATE SQL SECURITY INVOKER VIEW registro_operador AS
SELECT sede,actor_id,operador,unidad,etapa,hora_ec,
 COUNT(DISTINCT cliente_id,sku) AS referencias,SUM(unidades) AS unidades,
 SUM(lineas_registradas) AS lineas_registradas,
 MIN(primera) AS primera,MAX(ultima) AS ultima,
 TIMESTAMPDIFF(SECOND,MIN(primera),MAX(ultima)) AS intervalo_segundos
FROM registro_hora GROUP BY sede,actor_id,operador,unidad,etapa,hora_ec;
