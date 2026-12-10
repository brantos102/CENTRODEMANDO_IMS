# Consolidado físico para KPI

Tabla: `centromando_ims_ensayo.ims_consolidado_inventarios`.

Conserva las 30 columnas de los cortes entregados de reportes por cliente, en el mismo orden, y añade `cliente_id_ims`, `fila_consolidado`, `consolidado_en` y `firma_corte`. Los valores del reporte se almacenan como texto para conservar códigos, ceros iniciales y celdas vacías. Para KPI numéricos, normalizar los valores antes de convertirlos; no convertir cadenas vacías directamente a enteros.

La migración 022 carga los cortes entregados ya guardados en IMS. No vuelve a importar Google ni garantiza que toda la historia de Sheets esté incorporada. En cada nueva consolidación entregada, sustituye únicamente las filas de ese cliente dentro de la misma transacción de cabecera y bloques. Un error revierte toda esa transacción y conserva el corte anterior. Los cortes EN_CURSO no sustituyen los entregados. La publicación en Google sigue siendo una operación posterior y su fallo no elimina el corte de IMS.

`consolidado_en` contiene el instante UTC del corte, no la hora de confirmación de Google. Esta tabla no debe editarse manualmente: la siguiente consolidación reemplaza sus filas. Los indicadores derivados deben guardarse en el esquema de indicadores.

Consulta de control:

```sql
SELECT cliente_id_ims, COUNT(*) AS filas,
       MAX(consolidado_en) AS corte_utc
FROM centromando_ims_ensayo.ims_consolidado_inventarios
GROUP BY cliente_id_ims;
```

## Coordinación entre ramas

Esta rama integra como ancestros completos `6e4bbbbb7e78b6f8b33d13618f86b84986ff505f` (mezzanine) y `2277ed06e88d98da92c5ecb5ea5d14ce42e3e8d2` (conteo Sheets, búsqueda, equipo y agenda). Mantiene el control de revisión activa del instalador. Si producción cambia antes del despliegue, volver a comparar; no saltar la comprobación. No modifica las credenciales ERP ni las capturas de inventario. No incluye otros borradores no integrados.
