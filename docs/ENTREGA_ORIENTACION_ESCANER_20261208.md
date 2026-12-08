# Orientación y lectura de códigos · 8 diciembre 2026

Base conservada: `d6aa253d604f8887abce4f2db23eceec5b0bfcde`, rama `mejoras/conteo-sheets-operativo`.

## Cambio operativo

- SKU/EAN con cantidad 1 (incluye 1,0 y 1.000): cada lectura agrega una unidad al borrador de la etapa pendiente. Se confirma con **Guardar masivo · confirmar acumulado**.
- Otra cantidad digitada, incluido cero: la lectura confirma ese total; no lo agrega al borrador anterior. Para registrar total 1 sin acumular, se puede escribir 1 en la fila y pulsar Enter.
- Una existencia con serie identificada siempre registra exactamente 1 al escanear, aunque el campo cantidad muestre otro valor. Si hay varias existencias, se conserva la selección explícita de ubicación/atributos.
- Continúan C1 → C2 → C3 y ajuste auditado posterior, control de versiones, outbox y borradores por usuario/inventario. Las lecturas en cola conservan el código, cantidad y posición con los que se recibieron.
- Búsqueda de SKU/EAN/serie: lista de posiciones y atributos autorizados, **Ver en mapa** y **Contar aquí**. Contornos violetas identifican coincidencias sin cambiar colores de progreso/resultados. La búsqueda por sí sola no registra conteos.
- Etiquetas de posición visibles al abrir el visor; agrupaciones ampliables y selección destacada. Panel con selección actual, referencia cercana al avatar y ubicaciones alrededor, según su orientación virtual. **Centrar selección** coloca el avatar frente al destino seleccionado.
- Las referencias usan la geometría existente; no son GPS ni certifican una distribución provisional. Una ubicación sin geometría sigue disponible en la lista para contar.
- El localizador recorre páginas de resultados hasta 2000 líneas coincidentes. Si quedan más, indica resultado parcial y pide precisar el código. No expone stock teórico adicional.

## Archivos compartidos que requieren cuidado al integrar

- `enterprise/public/app.mjs`, `borradores-wms.mjs`, `index.html`: captura y localizador.
- `enterprise/public/ims.mjs`, `ims.css`: lista, navegación y presentación.
- `enterprise/public/visor-almacen-3d.mjs`, `navegacion-almacen.mjs`: etiquetas, referencias y resaltado; conservar medidas, pallets, gavetas, marcos y recorrido anteriores.
- `enterprise/public/manual-usuario.html`: edición 1.2 con las nuevas reglas.
- `enterprise/deploy/preparar_centro.py`: acepta como origen la revisión d6aa253.
- Pruebas en `tests/browser/centro.browser.mjs`, `layout-ocupacion.test.mjs`, `navegacion-evidencias.test.mjs`.

Esta entrega no modifica SQL, permisos, sincronización Google, plantillas, correos ni cantidades de producción. Mantiene las implementaciones de la revisión base. No sustituir estos módulos completos por versiones anteriores al integrar cambios de compañeros; revisar el diff de ambos trabajos.

## Instalación y validación en campo

Usar el instalador `enterprise/deploy/habilitar_centro.sh` de la nueva revisión fijada con `--actualizar-conteo`, como en la entrega anterior. El código publicado no equivale a instalación en el servidor. Conservar la revisión previa y el informe del instalador; no ejecutar reset forzado ante cambios locales o un origen desconocido.

1. En un inventario de validación, escanear el mismo SKU tres veces con cantidad 1: borrador 3, C1 todavía pendiente. Guardar masivo: C1 = 3.
2. Digitar 7 y escanear: C2 = 7 automáticamente; no 10.
3. Escanear una serie identificada con cantidad 99: registra 1 en la etapa pendiente de esa existencia.
4. Buscar SKU con varias posiciones y una serie; comprobar lista, contornos, selección y apertura del conteo. Buscar no debe registrar capturas.
5. Recorrer el mapa, girar, seleccionar una ubicación cercana y centrar la selección. Verificar etiquetas también en móvil.
6. Si se captura desde Sheets en paralelo, siguen aplicando los controles y limitaciones documentados en la entrega anterior; este cambio no altera el sincronizador.

## Validación ejecutada

- 357 pruebas Node: todas aprobadas.
- 184 pruebas Python del instalador y herramientas: todas aprobadas.
- 10 casos de navegador con MySQL sintético: borradores durables, racks/gavetas/entrepiso, navegación B2, C1/C2/C3 y ajuste, captura por unidades/totales/series, búsqueda visual SKU/serie, paginación de 105 posiciones, tabla y conteo ciego, ráfagas agrupadas y C2/C3 de grupos parcialmente completados. Todos aprobados en su ejecución final.
- Revisión visual de la búsqueda en escritorio y comprobación de ancho en móvil.

Las pruebas usan datos sintéticos. La instalación y la validación final del operador en producción continúan siendo pasos separados.
