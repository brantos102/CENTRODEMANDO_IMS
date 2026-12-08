# Alertas y resumen de análisis · 8 diciembre 2026

Base: 9c6caeb6889e171a56e005177641c01d861054aa. Rama: mejoras/conteo-sheets-operativo.

- Alertas filtra posiciones con faltantes, sobrantes, diferencias mixtas o capturas que requieren revisión. Las posiciones correctas o simplemente pendientes no son novedades. Respeta los filtros del usuario, tanto en plano como en vista lineal. Progreso recupera el conjunto anterior. Las estructuras intermedias sirven de contexto y no añaden posiciones de conteo.
- La tabla de análisis se refrescaba al filtrar, pero sus gráficas y tarjetas conservaban la primera respuesta. Ahora resumen, gráficas, categorías, SKU críticos y tabla utilizan la misma respuesta. Los indicadores siguen siendo del inventario autorizado completo, no solamente de las filas filtradas.
- No se han modificado cantidades, estados, permisos ni procesos de sincronización. La categoría DIF_INV sigue excluida de los indicadores según la regla existente; esta entrega no cambia esa regla.
- Se acepta la revisión 9c6caeb como origen del instalador.

Archivos compartidos: public/operacion.mjs, public/visor-almacen-3d.mjs, deploy/preparar_centro.py y tests/browser/centro.browser.mjs, dentro de enterprise. Integrar por diff y preservar las entregas anteriores de escáner, racks y búsqueda.

La prueba de navegador comprueba un faltante y una posición correcta, filtra Alertas en ambas vistas, vuelve a Progreso y simula un cambio posterior de faltante a sobrante: al filtrar el análisis, verifica tabla y ambos indicadores actualizados. Datos exclusivamente sintéticos.

Publicar esta revisión no instala producción. Tampoco elimina los dos inventarios de prueba 261208_HYCITE: ese retiro sigue pendiente de identificar ambos IDs en el servidor y comprobar sus publicaciones.
