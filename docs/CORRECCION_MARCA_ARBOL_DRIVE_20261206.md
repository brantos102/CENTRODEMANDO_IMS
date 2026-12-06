# Corrección de marca y árbol Drive · 6 de diciembre de 2026

Base: `b508e0c7a516d68b6b83383a50d6fac708965bee`. Rama: `mejoras/marca-arbol-drive`.

## Causas y correcciones

El login usaba un símbolo compuesto para IMS. Se retira y se utiliza `enterprise/public/itsa-marca.svg`, el logotipo corporativo extraído del manual 2024 que ya emplea la aplicación. Se conserva el recurso sin modificar sus trazados, colores ni proporciones. La referencia local de marca es `docs/GUIA_ENTREGA_VISUAL_MARCA_20261126.md`; el botón principal usa Azul Real `#1c58d7`.

El antiguo árbol consultaba `ims_cm_carpeta`: eran carpetas internas, no carpetas Google. Por eso podía mostrar DEMO aunque Drive tenía meses y clientes reales. El paso 4 consulta ahora Drive desde sus raíces autorizadas, carga hijos al desplegar y pagina listas de más de 100 carpetas. El árbol es compacto, la selección se resalta y puede abrirse la carpeta en Drive. La organización interna de IMS permanece disponible en un desplegable identificado expresamente.

Raíces verificadas mediante el conector en esta sesión:

- UIO: `12QkkKJ61AisU7vsNDqSuw03LGd4MSZFY`, contiene carpetas 2025 y 2026.
- GYE: `1vClQh7AOD1oeVaThMH-4H6eTROVv3HJr`, contiene carpeta 2026.

El servidor consulta la estructura actual, no una lista de nombres o meses incrustada en el código. No se crean carpetas de prueba, no se mueve ningún archivo ni se cambia la organización de producción en esta sesión.

## Destino efectivo y seguridad

`GET /api/centro/drive/carpetas` exige sesión, módulo de creación habilitado, rol creador y sede autorizada. Solo admite carpetas cuya ascendencia llega a la raíz de esa sede. No devuelve tokens OAuth. Un destino seleccionable necesita que la cuenta Google conectada pueda agregar archivos.

La selección se entrega sellada, vinculada a usuario y sede, con una hora de vigencia. La creación valida esa selección y guarda `destinoDrive` dentro de su resultado auditado; un reintento conserva la idempotencia existente. No hay migración ni cambios de privilegios MySQL.

Antes de copiar INVENTARIOS_UIO se recupera ese destino y se comprueban nuevamente cuenta, sede, ascendencia y permiso de escritura. La copia utiliza su ID real en `parents`. Si se movió la carpeta o cambió la cuenta, falla con diagnóstico; no redirige silenciosamente a otra carpeta.

Los inventarios anteriores sin selección de Drive mantienen el comportamiento previo. La creación de copias sigue dependiendo del proceso de planilla Google y de que el inventario esté preparado; seleccionar una carpeta no confirma que la copia ya exista.

## Configuración necesaria

La cuenta **de la conexión Google del servidor**, que puede ser distinta de la cuenta personal de login, debe tener autorizado **Copiar plantilla operativa** (`plantillasInventario`, scope Drive) y acceso a las raíces. Si falta autorización, la interfaz explica la causa y permite continuar con el registro interno de IMS. No presenta las carpetas internas como si fueran Google.

El árbol y el registro del destino están disponibles para ambas sedes. La copia operativa completa conserva la restricción previa a la plantilla UIO: habilitar una plantilla productiva de GYE continúa requiriendo su validación. Este cambio no elimina esa protección ni afirma que los activadores de Google se copien automáticamente.

## Archivos compartidos que debe cuidar el equipo

- `crear.html`, `crear.mjs`, `destino-drive.mjs`, `interfaz.css`: selector y organización interna.
- `drive-carpetas.mjs`, `crear.mjs` del servidor, `plantilla-operativa.mjs`: validación, selección auditada y destino efectivo.
- `api.mjs`, `politica-ui.mjs`: ruta autenticada, errores controlados y permiso de módulo.
- `centro.html`, `acceso-ims.css`: marca del login; autenticación sin cambios.
- `estaticos.mjs`, `actualizar_piloto.py`, `versiones_test.py`: incluir el nuevo módulo en servicio y comprobación HTTPS.
- `preparar_centro.py`: reconoce la base `b508e0c`; mantiene el bloqueo si otro compañero cambió la revisión activa.

Integrar por commit, sin reemplazar estos archivos por una copia antigua. La revisión incluye los reportes, agenda, manual, carga por operario y sincronización previos por ascendencia.

## Validación

346 pruebas de lógica, 82 pruebas MySQL del Centro y 3 casos de navegador aprobados. Cubren destinos fuera de sede, selección manipulada o caducada, permisos, creación con destino persistido, respeto de la carpeta al copiar, creación CSV anterior y acceso Google. Se añadieron la ruta y el manifest del nuevo recurso al instalador. Las capturas del árbol usan datos sintéticos; la consulta de las raíces reales fue de solo lectura.

Después de instalar: Crear inventario → seleccionar sede → Carpeta destino en Drive → desplegar año/mes/cliente → pulsar la carpeta. Verificar la ruta seleccionada en el resumen. Para crear una subcarpeta Google se puede usar Abrir carpeta en Drive y después Actualizar carpetas; el botón anterior de subcarpeta interna se conserva dentro de Organización interna de IMS.

También aprobaron las 184 pruebas Python del instalador, incluida la comparación independiente de todos los recursos HTTPS. Capturas revisadas: `docs/capturas/acceso-corporativo-20261206.png` y `docs/capturas/arbol-drive-sintetico-20261206.png`. No se ejecutó el instalador contra producción desde esta sesión.
