# Respuesta visible al crear carpetas

Base: 98ddad80e0d543d5497cab38e4fd6a7edb409dcf.

Se añade un estado junto al botón Crear aquí en Drive e IMS. El botón cambia inmediatamente a Creando carpeta y evita otro clic mientras espera. La confirmación o el error con su código aparece bajo el botón, además del mensaje superior existente. Se preservan la operación idempotente, el resguardo local y la recuperación del guardado; no se crean reintentos con un ID diferente.

No se ha confirmado la causa del fallo en producción: el usuario informa que no aparece ningún mensaje. En prueba con Google simulado se comprueban creación de carpeta y subcarpeta, espejo SQL y un rechazo 403 visible. Esto no acredita permisos, disco ni conexión de la cuenta productiva. El servidor reportó previamente 97% de uso de disco; debe resolverse, sin atribuirle este fallo sin un error concreto.

Archivos compartidos: enterprise/public/destino-drive.mjs; enterprise/tests/browser/centro.browser.mjs; enterprise/deploy/preparar_centro.py (acepta revisión base). No se modificaron inventarios, cantidades, permisos Google ni rutas productivas. Esta publicación no crea FLUKE en producción.
