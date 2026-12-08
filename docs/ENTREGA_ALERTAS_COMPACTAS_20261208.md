# Alertas agrupadas · 8 diciembre 2026

Base: 5d2cb96147fff22a58a97bd5170c417de52f4129, mejoras/conteo-sheets-operativo.

Al activar Alertas, las columnas con novedades se colocan juntas, omitiendo las columnas intermedias sin novedades. Los tramos distintos se separan solo 35 cm en la representación. Se conservan códigos, niveles, dimensiones, selección y acceso al conteo. La cabecera y el detalle advierten que son distancias esquemáticas, no un recorrido físico.

La agrupación aplica también al cambiar los filtros. El selector Vista lineal queda deshabilitado durante Alertas, que ya usa su propia disposición compacta. Progreso recupera el modo anterior (plano o lineal), con su estructura y posiciones originales. No se escriben coordenadas ni cantidades en la base.

Archivos compartidos: enterprise/public/layout-fisico.mjs y visor-almacen-3d.mjs. Mantener los filtros y las correcciones anteriores del análisis. enterprise/deploy/preparar_centro.py acepta la revisión base para actualizar. Pruebas unitarias verifican que G04 y G11 quedan adyacentes sin cambiar sus niveles ni el modelo original; navegador comprueba filtro, dos alertas agrupadas, selección y restauración de ocho columnas al regresar a Progreso.

Este cambio no retira los inventarios de prueba pendientes ni modifica Apps Script, sincronización o consolidaciones. Publicado no equivale a instalado en producción.
