-- Definir @correo en la conexión local antes de consultar. Solo lectura.
START TRANSACTION READ ONLY;
WITH cuenta AS (
 SELECT u.actor_id,p.rol FROM ims_auth_usuario u JOIN ims_cm_perfil p ON p.actor_id=u.actor_id
 WHERE u.correo=@correo
), vigente AS (
 SELECT a.resultado FROM ims_cm_auditoria a JOIN cuenta u ON a.tipo=CONCAT('lectura:',u.actor_id)
 ORDER BY a.creado_en DESC,a.operacion_id DESC LIMIT 1
)
SELECT u.rol,s.sede,COALESCE(c.nombre,'SIN CLIENTE VIGENTE') AS cliente,
 COUNT(DISTINCT CASE WHEN COALESCE(n.borrador,0)=0 THEN i.id END) AS inventarios_visibles
FROM cuenta u
LEFT JOIN ims_cm_acceso s ON s.actor_id=u.actor_id
LEFT JOIN vigente v ON TRUE
LEFT JOIN ims_op_cliente c ON JSON_CONTAINS(v.resultado,JSON_QUOTE(c.id),'$.clientes')
LEFT JOIN ims_op_linea l ON l.cliente_id=c.id
LEFT JOIN ims_op_inventario i ON i.id=l.inventario_id AND i.sede=s.sede
LEFT JOIN ims_nat_inventario n ON n.inventario_id=i.id
GROUP BY u.rol,s.sede,c.id,c.nombre;
ROLLBACK;
