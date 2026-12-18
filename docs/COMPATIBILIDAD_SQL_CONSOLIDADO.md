# Compatibilidad con consolidado SQL existente

La salida SHOW GRANTS compartida identifica tres permisos adicionales a los previstos por el instalador: SELECT, INSERT y DELETE en centromando_ims_ensayo.ims_consolidado_inventarios para ims_cm_operacion@127.0.0.1. No faltan permisos de tabla del perfil completo.

El instalador admite exclusivamente esos permisos opcionales ya existentes tanto al preparar como al verificar la actualización. No crea la tabla, no concede esos permisos, no revoca permisos ni modifica datos del consolidado. Siguen rechazándose UPDATE, ALTER, DROP, INDEX, TRIGGER, permisos globales, otras bases y privilegios ajenos al perfil; los requisitos mínimos y permisos por columna permanecen intactos.

La revisión del esquema, índices, procedimientos y lógica de la mejora SQL queda fuera de esta comparación: el archivo recibido contiene SHOW GRANTS, no su definición SQL.
