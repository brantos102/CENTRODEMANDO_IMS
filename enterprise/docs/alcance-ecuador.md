# Alcance de inventarios y publicación para Ecuador

## Decidir una exclusión
En IMS, abrir el inventario nativo con una cuenta ADMIN que tenga permiso para la sede y supervisión de todos los clientes. En **Gestionar alcance**, revisar el código y las cantidades, filtrar por número, cliente, SKU o ubicación, seleccionar las líneas exactas y documentar el motivo y la referencia de la autorización. Al cambiar de filtro se borra la selección. Se admiten hasta 1.000 líneas por operación. Revisar la cantidad seleccionada antes de confirmar.

Reconciliar antes las capturas de otros dispositivos y Sheets. No usar el porcentaje, una fila ausente o el deseo de mejorar un KPI como evidencia de exclusión. Si se necesita revertir, usar **Reintegrar líneas** con motivo mientras esté abierto. Solo se admiten EN_PROCESO y EN_VALIDACION. La versión de la línea, el stock y la ausencia de capturas y ajustes se vuelven a comprobar. Si la versión cambia, revisar el alcance de nuevo. Se conserva la decisión en ims_nat_evento junto con actor, operación, motivo y fecha. Los conteos a cero cuentan como capturas.

La entrega del Centro toma una copia del alcance autorizado. Se requiere una línea contada como mínimo y cero pendientes sin autorización. Un conflicto en Sheets bloquea la entrega automática. Resolver las diferencias antes de una entrega manual. Las exclusiones se entregan desde IMS. Reabrir requiere justificación y el siguiente corte satisfactorio retira el inventario de las tablas de entregados hasta una nueva entrega.

## Sheets
Probar primero en un inventario de ensayo. La generación de una copia operativa nueva requiere una cuenta propietaria de Mi unidad sin edición colectiva heredada. En PLANILLA DE CONTEO FISICO se protege toda la hoja con excepción de las filas del inventario en V a AD. Una segunda regla restringe Y al propietario y a líderes y administradores autorizados al crearla. Revisar Y cuando se reasignen responsables. La matriz regula a quienes ya tienen acceso al archivo. No concede por sí misma acceso a operadores ni sustituye una revisión de permisos en Drive. El control se ejecuta en Ubuntu. Los scripts vinculados preexistentes siguen siendo accesibles a editores. Revisar los activadores antes de modificar la plantilla.

En la copia de prueba, comprobar con una cuenta operativa de ensayo que se puedan marcar AD y editar V a X y Z a AC. Comprobar que Y, Q y eliminar la fila estén bloqueados. Con una cuenta autorizada verificar el ajuste en Y. No usar datos reales en la prueba. Ninguna tarea altera en masa las planillas ya emitidas.

## Power BI
La consulta de solo lectura [alcance_pbi_ec.sql](../sql/consultas/alcance_pbi_ec.sql) genera una fila por línea de las dos tablas de entregados del último corte. Toma el último evento de estado anterior al corte por inventario. Las entregas anteriores a la función conservan pendientes sin C1 y no reciben exclusiones retroactivas. Las filas sin autorización vigente nunca se interpretan como excluidas por el mero hecho de faltar en Google.

1. Ejecutar en MySQL 8 con la conexión de extracción autorizada tras finalizar el corte diario. Llevar el resultado a Azure por el canal autorizado si el informe solo consume Azure. Evitar otorgar al informe acceso a la tabla de auditoría. Importar el resultado como **AlcanceIMS**.
2. En Power Query combinar por sede, inventario_id_ims y linea_id_ims con la tabla de entregados del mismo corte, o usar la consulta como tabla independiente. Replicar filtros de seguridad por sede y cliente. No unir por nombre. Validar unicidad, fecha de corte y número de filas por sede frente a cortes_sede. Si hay diferencias, detener la actualización e investigar. No sumar la tabla general a las dos de sede.
3. Usar una matriz por sede, cliente e ID y tarjetas de unidades originales, excluidas y vigentes. Mostrar las dos coberturas juntas, calculadas en el mismo contexto, sin filtrar por estado de línea. Formatear las medidas de avance como porcentaje. Mantener la efectividad física separada.

```dax
Líneas originales = COUNTROWS(AlcanceIMS)
Líneas excluidas = SUM(AlcanceIMS[excluida])
Líneas C1 = SUM(AlcanceIMS[con_c1])
Avance original = DIVIDE([Líneas C1], [Líneas originales])
Avance autorizado = DIVIDE([Líneas C1], [Líneas originales] - [Líneas excluidas])
Unidades originales = SUM(AlcanceIMS[unidades_originales])
Unidades excluidas = SUM(AlcanceIMS[unidades_excluidas])
Unidades vigentes = SUM(AlcanceIMS[unidades_vigentes])
```

Antes de publicar validar que originales = vigentes + excluidas, que ninguna excluida tenga C1 y que una reapertura desaparezca del próximo corte de entregados. Con tres líneas, dos C1 y una exclusión se esperan 66,67 % original y 100 % autorizado. Probar en un informe de ensayo antes de actualizar el informe compartido. Instalar la aplicación no modifica el modelo de Power BI.
