-- La conexion que instala esto fija utf8mb4 aqui mismo. Si el cliente de
-- MySQL trae otro juego por omision (latin1 en varias distribuciones), los
-- nombres de columna con tilde se crean mal y el procedimiento queda
-- inservible con un error de colaciones imposible de relacionar con la causa.
SET NAMES utf8mb4;
-- Indicadores sobre el consolidado. Solo vistas de lectura: no escriben nada,
-- no crean tablas y no dependen de Google. Se apoyan exclusivamente en
-- ims_indicadores.inventarios_consolidado, que es el corte diario.
--
-- Las formulas son las mismas que calcula la aplicacion en
-- src/dominio/analisis-wms.mjs (referencia ITSANET_IMS_WMS_V124):
--   * se excluyen las lineas sin SKU y las de categoria DIF_INV
--   * efectividad de unidades = unidades correctas / unidades teoricas, donde
--     una linea CORRECTO aporta su fisico, una SOBRANTE su teorico y una
--     FALTANTE su fisico; una PENDIENTE no aporta nada pero si cuenta en el
--     total, porque el teorico existe aunque no se haya contado
--   * efectividad de referencias y de posiciones = cuantas de las contadas no
--     tienen ninguna linea con diferencia
--   * avance = lineas contadas / lineas del inventario
-- Un porcentaje sobre un total de cero se presenta como 0.0, igual que en la
-- aplicacion: no se deja en nulo ni se asume cien.

CREATE OR REPLACE VIEW ims_indicadores.lineas_indicadores AS
SELECT linea_id_ims, inventario_id_ims, cliente_id_ims, `ID` AS codigo, `CLIENTE` AS cliente,
 sede, estado_inventario, origen,
 `PRODUCTO` AS sku, `POSICIÓN` AS posicion, `CAT_LOG` AS categoria,
 CAST(NULLIF(`DEPOT`,'') AS DECIMAL(30,9)) AS teorico,
 CAST(NULLIF(`CONTEO FISICO`,'') AS DECIMAL(30,9)) AS fisico,
 CAST(NULLIF(`DESFASE`,'') AS DECIMAL(30,9)) AS desfase,
 `RESULTADO UNIDADES` AS resultado, `MOTIVO` AS motivo, `JUSTIFICACION` AS justificacion,
 `FECHA INICIO` AS fecha_inicio, `FECHA FINAL` AS fecha_final, consolidado_en
FROM ims_indicadores.inventarios_consolidado
WHERE TRIM(COALESCE(`PRODUCTO`,''))<>''
  AND UPPER(TRIM(COALESCE(`CAT_LOG`,'')))<>'DIF_INV';

-- Una fila por inventario, con sus indicadores listos para leer.
CREATE OR REPLACE VIEW ims_indicadores.resumen_inventarios AS
WITH sku_estado AS (
 SELECT inventario_id_ims, sku,
  MAX(resultado<>'PENDIENTE') AS contado,
  MAX(resultado IN ('FALTANTE','SOBRANTE')) AS con_diferencia
 FROM ims_indicadores.lineas_indicadores GROUP BY inventario_id_ims, sku
), pos_estado AS (
 SELECT inventario_id_ims, posicion,
  MAX(resultado<>'PENDIENTE') AS contado,
  MAX(resultado IN ('FALTANTE','SOBRANTE')) AS con_diferencia
 FROM ims_indicadores.lineas_indicadores GROUP BY inventario_id_ims, posicion
), base AS (
 SELECT inventario_id_ims, MIN(codigo) AS codigo, MIN(cliente) AS cliente, MIN(sede) AS sede,
  MIN(estado_inventario) AS estado, MIN(origen) AS origen,
  MIN(fecha_inicio) AS fecha_inicio, MAX(fecha_final) AS fecha_final,
  COUNT(*) AS lineas,
  SUM(resultado<>'PENDIENTE') AS contadas,
  SUM(resultado='PENDIENTE') AS pendientes,
  SUM(resultado='CORRECTO') AS correctas,
  SUM(resultado='FALTANTE') AS faltantes,
  SUM(resultado='SOBRANTE') AS sobrantes,
  SUM(COALESCE(teorico,0)) AS unidades_teoricas,
  SUM(IF(resultado<>'PENDIENTE',COALESCE(teorico,0),0)) AS unidades_validadas,
  SUM(CASE resultado WHEN 'CORRECTO' THEN COALESCE(fisico,0)
                     WHEN 'FALTANTE' THEN COALESCE(fisico,0)
                     WHEN 'SOBRANTE' THEN COALESCE(teorico,0)
                     ELSE 0 END) AS unidades_correctas,
  SUM(IF(resultado='FALTANTE',COALESCE(desfase,0),0)) AS unidades_faltantes,
  SUM(IF(resultado='SOBRANTE',COALESCE(desfase,0),0)) AS unidades_sobrantes,
  MAX(consolidado_en) AS corte_utc
 FROM ims_indicadores.lineas_indicadores GROUP BY inventario_id_ims
)
SELECT b.inventario_id_ims, b.codigo, b.cliente, b.sede, b.estado, b.origen,
 b.fecha_inicio, b.fecha_final, b.lineas, b.contadas, b.pendientes,
 b.correctas, b.faltantes, b.sobrantes,
 b.unidades_teoricas, b.unidades_validadas, b.unidades_correctas,
 b.unidades_faltantes, b.unidades_sobrantes,
 ROUND(IF(b.unidades_teoricas=0,0,b.unidades_correctas*100/b.unidades_teoricas),1) AS efectividad_unidades,
 (SELECT COUNT(*) FROM sku_estado s WHERE s.inventario_id_ims=b.inventario_id_ims AND s.contado) AS referencias_contadas,
 (SELECT COUNT(*) FROM sku_estado s WHERE s.inventario_id_ims=b.inventario_id_ims) AS referencias,
 ROUND(IF((SELECT COUNT(*) FROM sku_estado s WHERE s.inventario_id_ims=b.inventario_id_ims AND s.contado)=0,0,
  (SELECT COUNT(*) FROM sku_estado s WHERE s.inventario_id_ims=b.inventario_id_ims AND s.contado AND NOT s.con_diferencia)*100
  /(SELECT COUNT(*) FROM sku_estado s WHERE s.inventario_id_ims=b.inventario_id_ims AND s.contado)),1) AS efectividad_referencias,
 (SELECT COUNT(*) FROM pos_estado q WHERE q.inventario_id_ims=b.inventario_id_ims AND q.contado) AS posiciones_contadas,
 (SELECT COUNT(*) FROM pos_estado q WHERE q.inventario_id_ims=b.inventario_id_ims) AS posiciones,
 ROUND(IF((SELECT COUNT(*) FROM pos_estado q WHERE q.inventario_id_ims=b.inventario_id_ims AND q.contado)=0,0,
  (SELECT COUNT(*) FROM pos_estado q WHERE q.inventario_id_ims=b.inventario_id_ims AND q.contado AND NOT q.con_diferencia)*100
  /(SELECT COUNT(*) FROM pos_estado q WHERE q.inventario_id_ims=b.inventario_id_ims AND q.contado)),1) AS efectividad_posiciones,
 ROUND(IF(b.lineas=0,0,b.contadas*100/b.lineas),1) AS avance,
 b.corte_utc
FROM base b;

-- Una fila por cliente y sede, para el tablero de indicadores.
CREATE OR REPLACE VIEW ims_indicadores.resumen_clientes AS
SELECT cliente_id_ims, MIN(cliente) AS cliente, sede,
 COUNT(DISTINCT inventario_id_ims) AS inventarios,
 COUNT(DISTINCT IF(estado_inventario='ENTREGADO',inventario_id_ims,NULL)) AS entregados,
 COUNT(*) AS lineas,
 SUM(resultado<>'PENDIENTE') AS contadas,
 SUM(resultado='CORRECTO') AS correctas,
 SUM(resultado='FALTANTE') AS faltantes,
 SUM(resultado='SOBRANTE') AS sobrantes,
 SUM(COALESCE(teorico,0)) AS unidades_teoricas,
 SUM(CASE resultado WHEN 'CORRECTO' THEN COALESCE(fisico,0)
                    WHEN 'FALTANTE' THEN COALESCE(fisico,0)
                    WHEN 'SOBRANTE' THEN COALESCE(teorico,0)
                    ELSE 0 END) AS unidades_correctas,
 ROUND(IF(SUM(COALESCE(teorico,0))=0,0,
  SUM(CASE resultado WHEN 'CORRECTO' THEN COALESCE(fisico,0)
                     WHEN 'FALTANTE' THEN COALESCE(fisico,0)
                     WHEN 'SOBRANTE' THEN COALESCE(teorico,0)
                     ELSE 0 END)*100/SUM(COALESCE(teorico,0))),1) AS efectividad_unidades,
 MAX(consolidado_en) AS corte_utc
FROM ims_indicadores.lineas_indicadores GROUP BY cliente_id_ims, sede;

-- Los motivos y justificaciones de las diferencias, para la gestion posterior.
CREATE OR REPLACE VIEW ims_indicadores.resumen_ajustes AS
SELECT sede, cliente, COALESCE(NULLIF(TRIM(motivo),''),'SIN MOTIVO') AS motivo,
 COALESCE(NULLIF(TRIM(justificacion),''),'SIN JUSTIFICACION') AS justificacion,
 COUNT(*) AS lineas, COUNT(DISTINCT inventario_id_ims) AS inventarios,
 SUM(COALESCE(desfase,0)) AS desfase_neto, MAX(consolidado_en) AS corte_utc
FROM ims_indicadores.lineas_indicadores
WHERE resultado IN ('FALTANTE','SOBRANTE')
GROUP BY sede, cliente, motivo, justificacion;
