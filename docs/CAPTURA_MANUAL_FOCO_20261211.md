# Captura manual sin pérdida de foco

Al tener una tabla ordenada, cada evento input ejecutaba el ordenamiento y volvía a insertar las filas con append. Aunque el orden fuera el mismo, ese movimiento retiraba el foco del campo de cantidad. La primera cifra podía provocar además el evento change y el resguardo del borrador antes de terminar de escribir.

El componente común de tablas pospone su actualización de filtros y orden mientras un campo del cuerpo de la tabla mantiene el foco. Al salir de la edición se vuelven a aplicar los filtros, las novedades y el orden. También se protegen las ediciones durante las notificaciones de actualización de filas. No se modifican las reglas de guardado, etapas, acumulación por escáner, series ni transporte de conteos.

Validación en navegador y base MySQL sintética:

- Antes del cambio, la prueba falla al comprobar el foco después del primer 4.
- Después del cambio permite escribir 44, conserva el foco ante ims:filas y no registra C1 hasta Enter; MySQL confirma 44 y C2 permanece vacío.
- Escáner C1/C2/C3 y ajuste posterior: aprobado.
- Acumulación SKU, total digitado y serie obligatoria de una unidad: aprobado.
- Filtros de encabezados y ocultación de correctos al actualizar: aprobado.
- Suite Node: 392 aprobadas. Suite Python: 187 aprobadas.

No se ha desplegado ni capturado información en producción durante estas pruebas.
