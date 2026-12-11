# Orden del consolidado y trazabilidad de conteos

## Orden global

Los encabezados del consolidado alternan ascendente y descendente en MySQL,
antes de paginar. Los filtros de encabezados se conservan. Cantidades y número
de línea usan orden decimal; SKU, series e identificadores conservan orden de
texto y ceros iniciales. Fechas ISO se ordenan cronológicamente. La clave de línea
desempata para no duplicar filas al pasar de página. El corte debe mantenerse
igual durante la navegación; al cambiar se pide actualizar.

La consulta admite solamente columnas y direcciones de una lista cerrada. La
paginación ordenada usa offsets validados, páginas de 100 filas y límite de un
millón de desplazamiento. No crea índices ni modifica la tabla de indicadores.

## Trazabilidad

En el conteo/IMS y en Operación aparece **Revisar trazabilidad**. En las filas del
análisis el botón abre el SKU de la fila. Se puede buscar un SKU o una posición
exactos, filtrar por encabezados, ordenar y elegir solo novedades. Muestra las 30
columnas del consolidado, incluidas fechas, conteos, desfase, motivo, justificación
y observación. No se confunde un antecedente con la causa del desfase actual.

**Abrir inventario** abre otro modal de solo lectura con todas las líneas del
inventario histórico para los clientes autorizados en el conteo actual. No abre
una pantalla de captura ni habilita edición de inventarios entregados.

El servidor verifica sesión, inventario actual, sede, perfil de conteo y clientes.
Los antecedentes se limitan a inventarios ENTREGADOS, excluyen el inventario
actual y usan solo la misma sede y clientes con permiso vigente en el conteo.
Operarios y líderes pueden consultar con visibilidad de cantidades autorizada;
el conteo ciego conserva su protección y explica por qué no muestra el histórico.
No se asignan permisos nuevos sobre inventarios históricos ni se habilita acceso
al consolidado general a operadores.

Fuente: `ims_indicadores.inventarios_consolidado`, corte diario existente a las
18:00 Ecuador. La falta de coincidencias no demuestra ausencia de antecedentes
fuera de ese corte. No se reconstruyen tablas ni se consulta Google al buscar.

## Evidencia

390 pruebas Node, 187 Python y dos escenarios Chromium aprobados. Prueba MySQL
con el DDL real en tabla temporal: orden decimal y segunda página sin repetición,
consulta de histórico por operador autorizado, bloqueo de conteo ciego y actor
no asignado, exclusión de otras sedes/clientes e inventarios en proceso.
No se consultó ni alteró información de producción durante estas pruebas.
