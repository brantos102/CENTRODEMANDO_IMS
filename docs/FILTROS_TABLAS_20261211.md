# Filtros de tablas y novedades

El componente compartido de tablas mantiene la entrada de texto y añade un
selector de valores en cada encabezado de datos. Se excluyen las columnas de
acciones y las tablas que deliberadamente desactivan el componente o usan
encabezados combinados. El selector ofrece hasta 250 valores distintos de las
filas cargadas; no presenta ese listado como todos los valores de la base.
Elegir un valor aplica la misma búsqueda por contenido que escribirlo.

En tablas remotas, las columnas con campo de servidor siguen filtrando el conjunto
completo; las demás conservan la etiqueta «En filas cargadas». Se mantienen los
filtros al repintar y al añadir filas, se actualizan las sugerencias, y «Limpiar
filtros» restablece texto, encabezados y novedades de la tabla.

Las tablas locales con resultado/estado ofrecen «Solo novedades · ocultar
correctos». Las filas solo se ocultan por este criterio cuando todos sus campos
de resultado no vacíos están correctos. Se vuelve a evaluar al cambiar el texto
real de una celda, las filas o un control de captura; no se modifica ningún dato.

El análisis y la tabla de inventario incorporan NOVEDADES como filtro del servidor:
conserva pendientes, faltantes y sobrantes, excluye correctos. El análisis visible
se actualiza con el ciclo existente de diez segundos; conserva los filtros y
recarga tantas páginas como las que se habían abierto para no conservar novedades
obsoletas fuera de las primeras mil filas. El conteo ciego sigue sin acceso a
filtros por stock o resultados.

El consolidado MySQL incorpora filtros por encabezado combinables sobre toda la
tabla autorizada por sede. Su casilla de novedades se aplica también en SQL antes
de paginar. Mantiene su corte diario: no actualiza SQL ni se convierte en un visor
de capturas en tiempo real. «Actualizar corte» vuelve a consultar la fuente.

Validación: 389 pruebas Node, 187 Python, prueba MySQL con encabezados combinados
y exclusión de correctos, y tres escenarios Chromium (155→154 novedades al
contar correctamente, filtros globales del consolidado, actualización de celdas).
