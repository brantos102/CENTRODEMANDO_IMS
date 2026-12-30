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
 CASE WHEN t.inventario_id_ims='efa7b088-d551-86ee-822d-4235e4e2024c'
      AND t.ID='250805_MIRGOR_UIO' AND t.CLIENTE='MIRGOR_UIO' AND i.codigo_operativo=t.ID
      AND t.sede='UIO' AND i.sede='UIO' AND i.estado=t.estado_inventario AND i.estado='EN_PROCESO'
      THEN 'UIO EN PROCESO - EXCLUIR GYE'
      WHEN UPPER(TRIM(t.ID)) LIKE '250805!_MIRGOR%' ESCAPE '!'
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
