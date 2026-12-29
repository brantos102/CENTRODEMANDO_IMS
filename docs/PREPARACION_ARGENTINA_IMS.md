# Preparación de Argentina para la próxima puesta en marcha

La referencia informada del servidor es 407beb4a, pendiente de confirmar. No figura en el historial consultado. La candidata se basa en migracion/convergencia-ecuador (48a74d6), que ya incluye el trabajo de sede única. Esta rama prepara código para pruebas, sin autorizar un cambio de servidor.

## Comprobación en entregar-app

Desde la VPN y con la cuenta local de despliegue, registrar sólo revisión, salud y estado del árbol. Ejecutar también 32_comprobar.sh desde el paquete local si está disponible. El commit del repositorio puede ser distinto de la revisión en ejecución.

```bash
hostname
curl -fsS --max-time 10 http://127.0.0.1:3003/salud
echo
git -C /home/entregar/itsanet-ims-arg rev-parse HEAD
git -C /home/entregar/itsanet-ims-arg status --short
df -h /
```

Si la revisión es de un paquete reconstruido, identificar su manifiesto y commit fuente antes de generar el paquete sucesor. No aplicar el instalador de Ecuador. No copiar el archivo de entorno, usuarios, tablas, credenciales, conexiones Depot, índices de clientes, carpetas ni tareas de Ecuador.

## Validación de paridad

| Bloque | Estado y prueba de aceptación |
|---|---|
| Trazabilidad | Cambio preparado. Verificar encabezados, orden, filtros, paginación y permisos en un inventario entregado. |
| Crear inventario | Cambio preparado. TXT/CSV directo de Depot con código de una cuenta argentina, decimales y ceros iniciales. Comparar total por SKU, lote y serie. Rechazar otra cuenta. |
| ERP | Conservar credenciales y cuentas de Matriz. Contrastar alta, permisos y respuesta ante HTML, demoras y errores sin publicar resultados parciales. |
| Conteo | Comparar lectura EAN por cliente, modo ciego, móvil, rangos, series, recuentos y conciliación C1 con permisos locales. |
| Análisis y archivos | Comparar ABC, filtros, exportación Excel por cliente y correo. Usar un destinatario de pruebas en el ensayo. |
| Operación | Revisar cronograma, plazos, Google Sheets, Drive y publicaciones con zona horaria y calendario de Argentina. |
| 3D | Probar recorrido, posiciones y racks con el layout local, incluyendo una prueba sin corte de ocupación. |
| Indicadores | Comparar totales y permisos con el consolidado argentino. No importar SQL de Ecuador ni sus reglas por sede. |
| Soporte | Revisar manual local, respaldo cifrado, prueba de restauración aislada y tareas propias antes del inicio. |

## Secuencia de entrega

1. Documentar la revisión real, perfil Matriz, versión de Node y MySQL y módulos activos. Conciliar las diferencias del anexo con el código instalado. Mantener los permisos y el manual local.
2. Preparar un entorno aislado, probar la restauración del respaldo argentino y desactivar salidas a servicios productivos en el ensayo.
3. Completar los bloques pendientes y validar con un líder, un operador y un administrador locales. Registrar diferencias de existencias y permisos. No autorizar salida con diferencias pendientes en stock, acceso o publicación.
4. Generar paquete versionado mediante el flujo argentino. Ensayar actualización y reversión con la revisión anterior. Solicitar ventana y autorización al responsable local antes de ejecutar 30_actualizar.sh.
5. Confirmar salud, revisión y pruebas anteriores con 32_comprobar.sh y el equipo local. Ante fallo, detener altas, conservar registros y volver al paquete previo según el procedimiento local. Si hubo escrituras, conciliarlas antes de cualquier restauración.

## Anexo de comparación

Los 38 commits de Ecuador desde la base compartida e11a533 hasta a6d25b0 afectan los siguientes archivos en enterprise. Las cifras representan líneas agregadas y eliminadas en Ecuador. “Ambos” indica que también cambió en la rama argentina base y requiere revisión de compatibilidad, sin implicar necesariamente conflicto.

| Archivo | Agregadas | Eliminadas | Cambió en |
|---|---:|---:|---|
| `enterprise/deploy/actualizar_piloto.py` | 8 | 1 | Ambos |
| `enterprise/deploy/aplicar_revision.sh` | 11 | 0 | Ambos |
| `enterprise/deploy/habilitar_centro.sh` | 1 | 0 | Ambos |
| `enterprise/deploy/preparar_centro.py` | 32 | 0 | Ambos |
| `enterprise/deploy/verificar_unidades.py` | 14 | 0 | Ambos |
| `enterprise/public/app.mjs` | 335 | 58 | Ambos |
| `enterprise/public/centro.css` | 72 | 0 | Ecuador |
| `enterprise/public/centro.html` | 1 | 1 | Ambos |
| `enterprise/public/centro.mjs` | 376 | 34 | Ambos |
| `enterprise/public/crear.html` | 10 | 3 | Ambos |
| `enterprise/public/crear.mjs` | 47 | 7 | Ambos |
| `enterprise/public/erp-alta.mjs` | 9 | 1 | Ecuador |
| `enterprise/public/erp.mjs` | 10 | 6 | Ambos |
| `enterprise/public/ims.css` | 73 | 6 | Ambos |
| `enterprise/public/ims.mjs` | 28 | 15 | Ecuador |
| `enterprise/public/index.html` | 1 | 1 | Ambos |
| `enterprise/public/interfaz.mjs` | 14 | 0 | Ambos |
| `enterprise/public/layout-fisico.mjs` | 2 | 0 | Ecuador |
| `enterprise/public/manual-usuario.html` | 20 | 4 | Ambos |
| `enterprise/public/operacion.html` | 1 | 1 | Ecuador |
| `enterprise/public/operacion.mjs` | 33 | 15 | Ecuador |
| `enterprise/public/presentacion-conteo.mjs` | 41 | 0 | Ecuador |
| `enterprise/public/reportes-clientes.mjs` | 42 | 4 | Ambos |
| `enterprise/public/stock-csv.mjs` | 92 | 13 | Ecuador |
| `enterprise/public/tablas.mjs` | 1 | 1 | Ambos |
| `enterprise/public/visor-almacen-3d.mjs` | 39 | 12 | Ecuador |
| `enterprise/sql/consultas/consolidado_mysql_incremental_v5.sql` | 241 | 0 | Ecuador |
| `enterprise/src/centro/archivos.mjs` | 42 | 8 | Ecuador |
| `enterprise/src/centro/consolidado-visor.mjs` | 17 | 4 | Ecuador |
| `enterprise/src/centro/consulta-clientes.mjs` | 219 | 7 | Ecuador |
| `enterprise/src/centro/conteos-google.mjs` | 146 | 3 | Ecuador |
| `enterprise/src/centro/crear.mjs` | 3 | 0 | Ecuador |
| `enterprise/src/centro/dominio.mjs` | 1 | 1 | Ambos |
| `enterprise/src/centro/monitor.mjs` | 5 | 2 | Ambos |
| `enterprise/src/centro/planilla.mjs` | 48 | 2 | Ecuador |
| `enterprise/src/centro/plazos.mjs` | 3 | 1 | Ecuador |
| `enterprise/src/centro/reportes-google.mjs` | 12 | 2 | Ambos |
| `enterprise/src/centro/reportes.mjs` | 2 | 0 | Ambos |
| `enterprise/src/centro/servicio.mjs` | 4 | 3 | Ambos |
| `enterprise/src/centro/trabajos.mjs` | 10 | 2 | Ambos |
| `enterprise/src/conexiones/itsanet.mjs` | 20 | 8 | Ambos |
| `enterprise/src/conexiones/vistas-erp.mjs` | 19 | 8 | Ambos |
| `enterprise/src/dominio/grupos-conteo.mjs` | 1 | 1 | Ambos |
| `enterprise/src/http/api.mjs` | 22 | 8 | Ambos |
| `enterprise/src/mysql/abc.mjs` | 22 | 0 | Ecuador |
| `enterprise/src/mysql/consultas.mjs` | 8 | 1 | Ambos |
| `enterprise/src/mysql/crear-desde-erp.mjs` | 7 | 2 | Ecuador |
| `enterprise/src/mysql/operacion-nativa.mjs` | 27 | 7 | Ambos |
| `enterprise/tests/abc.test.mjs` | 15 | 0 | Ecuador |
| `enterprise/tests/analisis-excel.test.mjs` | 28 | 0 | Ecuador |
| `enterprise/tests/browser/centro.browser.mjs` | 2 | 2 | Ambos |
| `enterprise/tests/browser/fin-evento.browser.mjs` | 24 | 0 | Ecuador |
| `enterprise/tests/browser/lectores.browser.mjs` | 80 | 0 | Ecuador |
| `enterprise/tests/browser/mapa-libre.browser.mjs` | 33 | 0 | Ecuador |
| `enterprise/tests/browser/terminal-movil.browser.mjs` | 181 | 14 | Ecuador |
| `enterprise/tests/centro_deploy_test.py` | 1 | 1 | Ambos |
| `enterprise/tests/conciliar-cortes.test.mjs` | 36 | 0 | Ecuador |
| `enterprise/tests/consulta-clientes.test.mjs` | 92 | 4 | Ecuador |
| `enterprise/tests/conteos-google.test.mjs` | 39 | 0 | Ecuador |
| `enterprise/tests/dependencias_seguras_test.py` | 35 | 0 | Ecuador |
| `enterprise/tests/gestion-actual.test.mjs` | 2 | 2 | Ecuador |
| `enterprise/tests/itsanet.test.mjs` | 10 | 0 | Ecuador |
| `enterprise/tests/layout-ocupacion.test.mjs` | 8 | 2 | Ecuador |
| `enterprise/tests/revision-stock.test.mjs` | 21 | 0 | Ecuador |
| `enterprise/tests/ruta-inventario.test.mjs` | 36 | 0 | Ecuador |
| `enterprise/tests/stock-csv.test.mjs` | 35 | 0 | Ecuador |
| `enterprise/tests/test_vscode_mantenimiento.py` | 29 | 0 | Ecuador |
| `enterprise/tests/unidades-guardadas.test.mjs` | 24 | 1 | Ecuador |
| `enterprise/tests/vistas-erp.test.mjs` | 30 | 1 | Ecuador |
| `enterprise/tools/IMS-CONVERTIDOR-DEPOT.html` | 191 | 0 | Ecuador |
| `enterprise/tools/actualizar-hycite.sh` | 33 | 0 | Ecuador |
| `enterprise/tools/cerrar-cortes.sh` | 26 | 0 | Ecuador |
| `enterprise/tools/conciliar-cortes.mjs` | 191 | 0 | Ecuador |
| `enterprise/tools/continuar_dependencias.sh` | 35 | 0 | Ecuador |
| `enterprise/tools/continuar_preparaciones.sh` | 20 | 0 | Ecuador |
| `enterprise/tools/csv-stock-local.mjs` | 63 | 0 | Ecuador |
| `enterprise/tools/diagnostico_lector.sql` | 20 | 0 | Ecuador |
| `enterprise/tools/estado_almacenamiento_ims.sh` | 28 | 0 | Ecuador |
| `enterprise/tools/limpiar_dependencias.py` | 137 | 0 | Ecuador |
| `enterprise/tools/limpiar_vscode.py` | 86 | 0 | Ecuador |
| `enterprise/tools/revisar_abc.sql` | 18 | 0 | Ecuador |
| `enterprise/tools/revisar_y_limpiar.sh` | 47 | 0 | Ecuador |
| `enterprise/tools/verificar-unidades-erp.mjs` | 66 | 11 | Ecuador |
| `enterprise/tools/verificar_efectividad.sql` | 21 | 0 | Ecuador |
| `enterprise/tools/vscode_fondo.sh` | 30 | 0 | Ecuador |
