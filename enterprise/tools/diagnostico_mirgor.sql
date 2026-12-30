-- Ejecutar con mysql --table centromando_ims_ensayo. Solo lectura.
SET SESSION MAX_EXECUTION_TIME=20000;
START TRANSACTION READ ONLY;
SELECT NOW() revision, DATABASE() base;
SELECT i.id, i.sede, i.codigo_operativo, i.estado, n.fecha_inicio
FROM ims_op_inventario i LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id
WHERE UPPER(i.codigo_operativo) LIKE '%MIRGOR%' ORDER BY i.sede,i.codigo_operativo;

SELECT 'general' fuente, t.ID, t.CLIENTE, t.sede, t.estado_inventario,
 t.inventario_id_ims, i.sede sede_ims, i.codigo_operativo, i.estado estado_ims,
 COUNT(*) lineas, MAX(t.consolidado_en) ultima_publicacion,
 CASE WHEN UPPER(TRIM(t.ID)) LIKE '250805!_MIRGOR%' ESCAPE '!'
        OR UPPER(TRIM(i.codigo_operativo)) LIKE '250805!_MIRGOR%' ESCAPE '!'
      THEN 'APARTAR Y REVISAR CON SHEETS'
      WHEN i.id IS NULL OR NOT (i.sede <=> t.sede) OR NOT (i.codigo_operativo <=> t.ID)
      THEN 'VERIFICAR ORIGEN'
      WHEN i.estado='ENTREGADO' AND t.estado_inventario='ENTREGADO' AND t.sede='GYE'
        AND UPPER(TRIM(t.CLIENTE))='MIRGOR' AND UPPER(TRIM(t.ID)) NOT LIKE '%!_UIO%' ESCAPE '!'
      THEN 'CANDIDATO GYE' ELSE 'EXCLUIR DE GYE' END revision_gye
FROM ims_indicadores.inventarios_consolidado t
LEFT JOIN ims_op_inventario i ON i.id=t.inventario_id_ims
WHERE UPPER(t.ID) LIKE '%MIRGOR%' OR UPPER(t.CLIENTE) LIKE '%MIRGOR%'
 OR UPPER(i.codigo_operativo) LIKE '%MIRGOR%'
GROUP BY t.ID,t.CLIENTE,t.sede,t.estado_inventario,t.inventario_id_ims,i.id,i.sede,i.codigo_operativo,i.estado
ORDER BY t.ID,t.sede;

SELECT 'gye' fuente, t.ID, t.CLIENTE, t.sede, t.estado_inventario,
 t.inventario_id_ims, i.sede sede_ims, i.codigo_operativo, i.estado estado_ims,
 COUNT(*) lineas, MAX(t.consolidado_en) ultima_publicacion,
 CASE WHEN UPPER(TRIM(t.ID)) LIKE '250805!_MIRGOR%' ESCAPE '!'
        OR UPPER(TRIM(i.codigo_operativo)) LIKE '250805!_MIRGOR%' ESCAPE '!'
      THEN 'APARTAR Y REVISAR CON SHEETS'
      WHEN i.id IS NULL OR NOT (i.sede <=> t.sede) OR NOT (i.codigo_operativo <=> t.ID)
      THEN 'VERIFICAR ORIGEN'
      WHEN i.estado='ENTREGADO' AND t.estado_inventario='ENTREGADO' AND t.sede='GYE'
        AND UPPER(TRIM(t.CLIENTE))='MIRGOR' AND UPPER(TRIM(t.ID)) NOT LIKE '%!_UIO%' ESCAPE '!'
      THEN 'CANDIDATO GYE' ELSE 'EXCLUIR DE GYE' END revision_gye
FROM ims_indicadores.inventarios_consolidado_gye t
LEFT JOIN ims_op_inventario i ON i.id=t.inventario_id_ims
WHERE UPPER(t.ID) LIKE '%MIRGOR%' OR UPPER(t.CLIENTE) LIKE '%MIRGOR%'
 OR UPPER(i.codigo_operativo) LIKE '%MIRGOR%'
GROUP BY t.ID,t.CLIENTE,t.sede,t.estado_inventario,t.inventario_id_ims,i.id,i.sede,i.codigo_operativo,i.estado
ORDER BY t.ID,t.sede;

SELECT 'uio' fuente, t.ID, t.CLIENTE, t.sede, t.estado_inventario,
 t.inventario_id_ims, i.sede sede_ims, i.codigo_operativo, i.estado estado_ims,
 COUNT(*) lineas, MAX(t.consolidado_en) ultima_publicacion,
 CASE WHEN UPPER(TRIM(t.ID)) LIKE '250805!_MIRGOR%' ESCAPE '!'
        OR UPPER(TRIM(i.codigo_operativo)) LIKE '250805!_MIRGOR%' ESCAPE '!'
      THEN 'APARTAR Y REVISAR CON SHEETS'
      WHEN i.id IS NULL OR NOT (i.sede <=> t.sede) OR NOT (i.codigo_operativo <=> t.ID)
      THEN 'VERIFICAR ORIGEN'
      WHEN i.estado='ENTREGADO' AND t.estado_inventario='ENTREGADO' AND t.sede='GYE'
        AND UPPER(TRIM(t.CLIENTE))='MIRGOR' AND UPPER(TRIM(t.ID)) NOT LIKE '%!_UIO%' ESCAPE '!'
      THEN 'CANDIDATO GYE' ELSE 'EXCLUIR DE GYE' END revision_gye
FROM ims_indicadores.inventarios_consolidado_uio t
LEFT JOIN ims_op_inventario i ON i.id=t.inventario_id_ims
WHERE UPPER(t.ID) LIKE '%MIRGOR%' OR UPPER(t.CLIENTE) LIKE '%MIRGOR%'
 OR UPPER(i.codigo_operativo) LIKE '%MIRGOR%'
GROUP BY t.ID,t.CLIENTE,t.sede,t.estado_inventario,t.inventario_id_ims,i.id,i.sede,i.codigo_operativo,i.estado
ORDER BY t.ID,t.sede;
ROLLBACK;
