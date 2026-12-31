#!/usr/bin/env bash
# Ejecutar desde el repositorio de Ecuador con la revisión exacta para validar el corte ya publicado.
set -euo pipefail
revision=${1:?Indica el commit de IMS}
[[ $revision =~ ^[0-9a-f]{40}$ ]]
consulta=$(git show "$revision:enterprise/sql/consultas/alcance_pbi_ec.sql")
sudo mysql --table <<SQL
START TRANSACTION READ ONLY;
WITH alcance AS (
$consulta
), totales AS (
 SELECT sede,corte_utc,COUNT(*) filas,COUNT(DISTINCT linea_id_ims) unicas,
 COUNT(DISTINCT inventario_id_ims) inventarios,
 SUM(excluida) excluidas,SUM(excluida*con_c1) excluidas_con_c1,
 SUM(unidades_originales) originales,SUM(unidades_vigentes) vigentes,SUM(unidades_excluidas) fuera
 FROM alcance GROUP BY sede,corte_utc
)
SELECT c.sede,c.corte_utc,c.inventarios,c.filas,t.excluidas,t.originales,t.vigentes,t.fuera,
 CASE WHEN t.filas=c.filas AND t.unicas=c.filas AND t.inventarios=c.inventarios
 AND t.excluidas_con_c1=0 AND t.originales=t.vigentes+t.fuera THEN 'OK'
 WHEN c.filas=0 THEN 'SIN FILAS' ELSE 'REVISAR' END conciliacion
FROM ims_indicadores.cortes_sede c LEFT JOIN totales t ON c.sede=t.sede AND c.corte_utc=t.corte_utc
WHERE c.corte_utc=(SELECT MAX(h.corte_utc) FROM ims_indicadores.cortes_sede h WHERE h.sede=c.sede);
ROLLBACK;
SQL
