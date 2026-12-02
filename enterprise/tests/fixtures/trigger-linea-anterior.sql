BEGIN
 IF SUBSTRING_INDEX(USER(),'@',1)='ims_cm_operacion' THEN
  IF NOT EXISTS(SELECT 1 FROM ims_nat_inventario WHERE inventario_id=OLD.inventario_id) THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Historico protegido';
  END IF;
  IF (OLD.conteo_1 IS NOT NULL AND NOT(OLD.conteo_1 <=> NEW.conteo_1)) OR
     (OLD.conteo_2 IS NOT NULL AND NOT(OLD.conteo_2 <=> NEW.conteo_2)) OR
     (OLD.conteo_final IS NOT NULL AND NOT(OLD.conteo_final <=> NEW.conteo_final)) THEN
   SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Conteo registrado protegido';
  END IF;
  IF NOT(OLD.conteo_1 <=> NEW.conteo_1) OR NOT(OLD.conteo_2 <=> NEW.conteo_2) OR NOT(OLD.conteo_final <=> NEW.conteo_final) THEN
   IF NOT EXISTS(SELECT 1 FROM ims_op_inventario i JOIN ims_nat_inventario n ON n.inventario_id=i.id WHERE i.id=OLD.inventario_id AND i.estado='EN_PROCESO' AND n.borrador=0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Inventario cerrado';
   END IF;
  END IF;
 END IF;
END