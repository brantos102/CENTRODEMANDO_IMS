SET SESSION lock_wait_timeout=10;
DELIMITER $$
CREATE TRIGGER ims_nat_guard_linea_insert BEFORE INSERT ON ims_op_linea FOR EACH ROW
BEGIN
 IF SUBSTRING_INDEX(USER(),'@',1)='ims_cm_operacion' AND NOT EXISTS(
  SELECT 1 FROM ims_nat_inventario n
  WHERE n.inventario_id=NEW.inventario_id AND (n.borrador=1 OR EXISTS(
   SELECT 1 FROM ims_nat_evento e JOIN ims_op_inventario i ON i.id=e.inventario_id
   JOIN ims_cm_perfil p ON p.actor_id=e.actor_id
   JOIN ims_cm_acceso a ON a.actor_id=p.actor_id AND a.sede=i.sede
   WHERE e.inventario_id=n.inventario_id AND i.estado='EN_PROCESO'
    AND p.rol IN ('ADMIN','LIDER') AND e.tipo='ampliar'
    AND JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.version'))=CAST(n.version AS CHAR)
    AND JSON_CONTAINS(e.resultado,JSON_QUOTE(NEW.id),'$.lineas')
  ))
 ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Stock protegido, falta autorización de ampliación';
 END IF;
END$$
CREATE TRIGGER ims_nat_guard_detalle_insert BEFORE INSERT ON ims_op_detalle_linea FOR EACH ROW
BEGIN
 IF SUBSTRING_INDEX(USER(),'@',1)='ims_cm_operacion' AND NOT EXISTS(
  SELECT 1 FROM ims_nat_inventario n JOIN ims_op_linea l ON l.inventario_id=n.inventario_id
  WHERE l.id=NEW.linea_id AND (n.borrador=1 OR EXISTS(
   SELECT 1 FROM ims_nat_evento e JOIN ims_op_inventario i ON i.id=e.inventario_id
   JOIN ims_cm_perfil p ON p.actor_id=e.actor_id
   JOIN ims_cm_acceso a ON a.actor_id=p.actor_id AND a.sede=i.sede
   WHERE e.inventario_id=n.inventario_id AND i.estado='EN_PROCESO'
    AND p.rol IN ('ADMIN','LIDER') AND e.tipo='ampliar'
    AND JSON_UNQUOTE(JSON_EXTRACT(e.resultado,'$.version'))=CAST(n.version AS CHAR)
    AND JSON_CONTAINS(e.resultado,JSON_QUOTE(NEW.linea_id),'$.lineas')
  ))
 ) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Stock protegido, falta autorización de ampliación';
 END IF;
END$$
DELIMITER ;
