# Ecuador: carpetas Drive/IMS y mobiliario 3D · candidato para validación

Base integrada: `5b35a629eea953c3e0b3a4ecc17b6ea838f382c2`.
Rama de entrega: `mejoras/carpetas-espejo-visor`.
No se ha instalado esta revisión en producción desde esta sesión. El responsable la instala por SHA con `enterprise/deploy/habilitar_centro.sh SHA --actualizar-conteo` y valida en campo.

## Cambios de esta entrega

- El paso 4 de Crear inventario permite crear una carpeta dentro de la raíz UIO/GYE o cualquier subcarpeta autorizada. La nueva carpeta queda seleccionada y puede usarse como padre de otra.
- La navegación consulta los hijos reales de Drive y refleja las rutas visitadas en `ims_cm_carpeta`. La carga es progresiva, por rama y por páginas de 100; no afirma haber recorrido toda la unidad.
- La ruta elegida se conserva en la auditoría de creación y se asigna a `ims_cm_documento`. La copia de planilla utiliza el destino auditado y vuelve a comprobar el permiso Google.
- El espejo del servidor es **el árbol lógico de MySQL y el inventario nativo**, no un directorio físico con una copia completa de cada archivo. Elegir o crear una carpeta no acredita que la planilla esté generada; ese proceso mantiene su confirmación separada.
- Los pallets tienen patines y tablas; las gavetas son abiertas y tienen portaetiquetas; las estanterías muestran apoyos. Se mantienen medidas, identificadores, navegación, permisos y capturas. Se retiran los bloques macizos por posición y las cajas de contorno de altura completa. Las bandas de estado y la selección siguen disponibles.
- Las cajas son ilustrativas, solo con ocupación confirmada. Un corte sin datos no se interpreta como mercancía ni como ubicación libre. En vistas extensas se reduce el detalle geométrico.
- Manual actualizado en `/manual-usuario.html`, descargable como HTML independiente desde `enterprise/public/manual-usuario.html`.

## Reintentos, permisos y auditoría

`POST /api/centro/drive/carpetas` exige sesión, CSRF, módulo de creación, rol autorizado y sede permitida. La selección del padre está sellada para usuario/cuenta/sede y se verifica otra vez en Google. No se permiten destinos fuera de las dos raíces autorizadas.

Google genera un ID; IMS lo reserva antes de crear la carpeta. Una respuesta perdida se recupera consultando ese ID. El navegador conserva la operación mediante el mecanismo existente **Recuperar guardado**. La confirmación se añade como otra entrada de auditoría: nunca se actualizan ni borran registros anteriores. No hay una transacción distribuida entre Google y MySQL; ante fallo intermedio, la operación queda recuperable y no se informa confirmación de ambos destinos.

Privilegio nuevo mínimo: `UPDATE (padre_id,nombre)` sobre `ims_cm_carpeta`, para reflejar rutas verificadas. Sin permiso de modificación de cantidades ni ampliación de escritura en auditorías. El instalador incorpora este permiso tanto en preparación inicial como en actualización y conserva la comprobación del perfil SQL.

Raíces conservadas:

- UIO: `12QkkKJ61AisU7vsNDqSuw03LGd4MSZFY`.
- GYE: `1vClQh7AOD1oeVaThMH-4H6eTROVv3HJr`.

## Validación antes de aceptar producción

1. Instalar el SHA de entrega mediante el instalador aislado; conservar su informe de cierre. Si el repositorio tiene cambios de otro compañero o la revisión activa no es un origen reconocido, detenerse y revisar: no usar `reset --hard` ni saltarse la comprobación.
2. Con un inventario real autorizado, seleccionar sede y destino; crear la carpeta necesaria y su subcarpeta. Comprobar ambas en Drive y en la organización interna de IMS. No generar inventarios ficticios en producción para forzar la comprobación.
3. Crear inventario, confirmar código/cliente/equipo/ruta, revisar su vínculo y el resultado del proceso de planilla Google.
4. Crear o revisar evento, fechas, responsable y calendario. Pulsar Hoy y comprobar el día de Ecuador sin perder los filtros.
5. Abrir ubicaciones, seleccionar rack/gaveta/estante y acceder al conteo correcto; revisar avance y filtros. Las formas de cajas no sustituyen el conteo físico.
6. Comprobar que sigue disponible el manual y que la comprobación HTTPS incluye `geometria-carga.mjs`.

Pruebas automatizadas superadas: 348 pruebas Node, 83 de integración MySQL del Centro, 184 del instalador Python y 9 flujos distintos de navegador (incluidos creación, carpetas, calendario, acceso Google y visor). Las pruebas Google utilizan respuestas sintéticas y MySQL utiliza bases de prueba. No se crearon carpetas ni se modificaron cantidades en producción para estas pruebas.

## Límites que no deben confundirse con tareas terminadas

- El árbol y la creación de carpetas funcionan para UIO y GYE. **La copia operativa de la plantilla continúa limitada a UIO**, como en la revisión base. No se ha certificado una plantilla de GYE ni se ha quitado ese control.
- Copiar un archivo Google no activa sus triggers instalables ni autoriza a otras cuentas. La inspección completa del código y activadores de Apps Script no quedó certificada mediante acceso público a Sheets.
- No se certifica aquí la conexión productiva de Power BI ni el resultado de OAuth/SMTP en las cuentas reales.
- **Argentina se pospone** hasta aceptar Ecuador. Su configuración deberá contener una sola sede, con datos, secretos y destinos propios; no reutilizar las restricciones UIO/GYE por simple cambio de etiquetas.

## Continuidad del equipo: archivos que no se deben sobrescribir

| Área | Archivos | Cuidado |
|---|---|---|
| Carpetas | `src/centro/drive-carpetas.mjs`, `carpetas.mjs`, `crear.mjs` | Reserva antes de Drive; confirmación aparte; carpeta local estable por ID Drive. |
| Asistente | `public/destino-drive.mjs`, `crear.html` | Recuperación existente; separar ruta seleccionada de confirmación de planilla. |
| Visor | `public/geometria-carga.mjs`, `visor-almacen-3d.mjs` | No modificar coordenadas ni colisiones; la geometría ilustrativa no mide stock. |
| HTTP | `src/http/api.mjs`, `estaticos.mjs` | Preservar CSRF, autorización de módulo y manifiesto de recursos. |
| Instalación | `deploy/preparar_centro.py`, `actualizar_piloto.py` | Permisos por columnas y comprobación HTTPS de todos los módulos. |
| Pruebas | `tests/mysql/centro.integration.mjs`, `tests/browser/centro.browser.mjs`, pruebas de geometría e instalación | Mantener protección de auditoría sin UPDATE y casos de pérdida de respuesta. |
| Manual | `public/manual-usuario.html` | HTML independiente, enlace de ayuda y comprobación de despliegue. |

Se conservan por ascendencia los reportes de `80a7261`, trazabilidad de `5ccfa11`, manual/carga por operario, Gantt compacto, sincronización y logotipo corporativo. El remoto principal `04fdb88` también es antecesor de esta rama. No se reemplaza el logotipo ni se modifica su manual de marca. Desplegar por SHA no fusiona automáticamente la rama principal de GitHub.
