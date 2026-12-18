# Alta de clientes Depot desde IMS

Cambio construido sobre 7b36f07420f9487db852e3992014e409393bdbe5: conserva las mejoras de consolidado, calendario, tablas y captura manual de esa revisión. La instalación de esta rama no ejecuta el consolidado ni cambia su temporizador.

## Uso administrativo

Centro de Mando → Conexiones ERP · Stock → Administrar conexiones ERP · Nuevo cliente.

1. Seleccionar UIO y escribir MIRGOR como nombre IMS y el código exacto de Depot.
2. Introducir usuario y contraseña de Depot para Quito directamente en el formulario.
3. Probar conexión: comprobar cliente, sede y filas devueltas.
4. Registrar conexión validada. El cliente se reutiliza por nombre exacto normalizado o se crea si no existe.
5. Repetir para GYE con el acceso de Guayaquil. No se presupone que ambas sedes comparten credenciales.

La validación es de lectura, asíncrona y dura como máximo diez minutos para registrar. Si Depot no devuelve stock, devuelve otros códigos o hay incidencias de formato, se rechaza el alta. Las cuentas que necesitan varios códigos requieren revisión separada. No se permiten URLs arbitrarias.

Registrar una conexión no importa existencias, no crea un inventario ni modifica estados. Después se usa la consulta ERP y el flujo existente de creación de inventarios.

## Persistencia y permisos

Solo ADMIN con acceso a la sede, sesión vigente y CSRF válido. Las conexiones nuevas se guardan cifradas con AES-256-GCM y la clave privada existente de IMS, en ims_cm_conector / ERP_REGISTRO_V1. No hay tabla nueva ni modificación del registro del entorno. Las conexiones del entorno se conservan y se combinan con las nuevas al iniciar y consultar ERP.

La contraseña nunca se devuelve al navegador, no se guarda en localStorage y no se escribe en auditoría. La auditoría registra actor, cliente, sede y referencia. El registro se serializa mediante bloqueo de fila, rechaza duplicados y permite recuperar la misma confirmación sin repetir el alta.

La interfaz ofrece alta, no reemplazo ni eliminación de conexiones. Una reversión a la versión anterior conserva el registro cifrado, pero esa versión no utiliza las conexiones registradas por esta funcionalidad.

## Verificación y cierre para otro chat

Pruebas de permisos, código incorrecto, sedes, cifrado, conservación de cuenta previa, duplicados, reintento, expiración y recarga en MySQL sintético. Prueba del formulario en Chromium con Depot simulado. No se han utilizado credenciales reales de MIRGOR ni se han enviado correos.

La cuenta MIRGOR en producción queda pendiente de que el administrador valide y registre cada sede tras instalar. La instalación remota debe confirmarse con su salida y revisión de /salud; publicar el código no equivale a instalarlo.

## Diagnóstico de conexión

El detalle separa autenticación, consulta de stock, códigos recibidos y validación de campos/filas. No incluye contraseña, token ni cuerpo de respuesta. El formulario borra la contraseña después de probarla. Un fallo de datos no demuestra que la contraseña sea incorrecta.

Según administración, la base SQL esperada es GTWV400 para UIO y GGTWV400 para GYE. El conector HTTP utiliza respectivamente q_apidepot y g_apidepot en ec.itsanet.com; no acepta un parámetro de base SQL. Administración confirmó https://ec.itsanet.com/g_apidepot como API de GYE. La base interna detrás de esa API no se ha verificado desde IMS. No se cambiaron destinos ni se añadieron parámetros SQL supuestos.
