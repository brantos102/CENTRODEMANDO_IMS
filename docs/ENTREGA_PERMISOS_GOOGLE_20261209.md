# Permisos Google · 9 diciembre 2026

Base: 33f0017726b1805cdae8b9373adea1e3a336260a. Rama mejoras/conteo-sheets-operativo.

Se separa PLANILLA_GOOGLE de la exportación global. Admin, coordinador, líder y operario pueden solicitar una planilla del inventario autorizado; siguen siendo obligatorios la sede, la cobertura de todos los clientes, módulo reportes habilitado y acceso al stock teórico. No se concede acceso al consolidado general ni ZIP por este cambio. Se revalida el permiso al ejecutar y consultar el trabajo. Líder y coordinador ya podían crear inventarios: se conserva esa regla.

La gestión de carpetas tiene permiso específico para esos cuatro roles, limitado a la sede y al módulo crear habilitado. Al crear una carpeta nueva, se intenta dar writer a las cuentas IMS activas de esos roles con acceso a esa sede. No se modifican raíces ni carpetas previas. Google hereda estos permisos a sus hijos: los usuarios de la sede podrán acceder a archivos colocados allí, incluso si no tienen una asignación individual en IMS. Esto implementa la petición de acceso por sede; las restricciones de conteo ciego de IMS no restringen por sí solas un archivo compartido en Drive. La cuenta conectada debe tener permisos Google para crear y compartir.

El archivo conserva el mecanismo de editores para creador/equipo activo con cobertura operativa completa. Se incorpora la acción Actualizar permisos del equipo en Google aunque ya exista archivo original; permite conceder accesos del equipo añadido después. No revoca editores existentes. Los resultados de permisos pendientes y las notas de activación se muestran al completar el trabajo. Crear carpeta y confirmar permisos son resultados distintos; una concesión fallida se informa sin crear otra carpeta.

## Pendiente: ACTIVAR ARCHIVO

No se ha ejecutado ni replicado automáticamente la función del menú de la plantilla. No está disponible su implementación activa en el repositorio; los conectores disponibles no permiten inspeccionar/ejecutar ese proyecto Apps Script. Copiar el archivo no instala sus activadores ni autoriza las cuentas. Hasta cotejar ese código y configurar un mecanismo autorizado de ejecución, la activación continúa pendiente en cada copia. No sustituirla por un indicador local que diga activado.

La captura de consola muestra 401 en /api/sesion: no es una respuesta de Drive ni prueba un bloqueo de roles. Puede corresponder a una consulta antes de iniciar sesión o a una sesión vencida. Si ocurre después de entrar, verificar la petición fallida de creación y sesión; no ampliar permisos para corregir un 401.

## Validación y cuidado al integrar

Pruebas sintéticas: 359 Node, 184 Python, integración de líder/operario/ajeno/auditor/stock ciego y editores activos; navegador crea carpeta y subcarpeta, confirma writer y verifica rechazo visible. No se modificaron archivos ni permisos de Google productivo.

Archivos: src/centro/dominio.mjs, servicio.mjs, trabajos.mjs, planilla-google.mjs, drive-carpetas.mjs, equipo-google.mjs; public/operacion.mjs y destino-drive.mjs; preparar_centro.py y pruebas. Integrar por diff, especialmente los permisos por rol y las funciones de compartición, sin reemplazar módulos enteros con versiones antiguas.

Pendientes de producción: instalar y comprobar sesión/conexión Google, revisar activación Apps Script y disco al 97%, retirar los dos inventarios de prueba por sus IDs. No se afirma que estén resueltos.
