START TRANSACTION READ ONLY;
SELECT LEFT(e.id,8) AS evento,e.sede,e.titulo,e.fecha_inicio,e.estado AS estado_evento,e.eliminado,e.version,
 i.codigo_operativo AS inventario,i.estado AS estado_inventario,
 CASE WHEN e.eliminado=1 THEN 'ELIMINADO EN IMS'
      WHEN n.inventario_id IS NOT NULL AND i.estado<>'ENTREGADO' THEN 'INVENTARIO VINCULADO SIN ENTREGAR'
      WHEN e.estado='Entregado' THEN 'EVENTO ENTREGADO'
      ELSE 'EVENTO VISIBLE' END AS diagnostico,
 (SELECT MAX(a.creado_en) FROM ims_cm_auditoria a
  WHERE a.tipo='accion' AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.eventoId'))=e.id
  AND JSON_UNQUOTE(JSON_EXTRACT(a.resultado,'$.accion'))='eliminar') AS baja_confirmada
FROM ims_cm_evento e
LEFT JOIN ims_cm_vinculo v ON v.evento_id=e.id
LEFT JOIN ims_op_inventario i ON i.id=v.inventario_id
LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id
WHERE UPPER(e.cliente) LIKE '%SCHNEIDER%'
 AND e.fecha_inicio BETWEEN '2026-12-01' AND '2026-12-31'
ORDER BY e.fecha_inicio,e.id;
COMMIT;
