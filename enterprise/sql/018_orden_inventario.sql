CREATE TABLE IF NOT EXISTS ims_cm_orden (
 inventario_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 cuenta_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 registrado_por CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 asunto VARCHAR(500) NOT NULL,
 remitente VARCHAR(254) NOT NULL DEFAULT '',
 enlace VARCHAR(2048) NOT NULL DEFAULT '',
 FOREIGN KEY(inventario_id) REFERENCES ims_op_inventario(id),
 FOREIGN KEY(cuenta_id) REFERENCES ims_op_actor(id),
 FOREIGN KEY(registrado_por) REFERENCES ims_op_actor(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS ims_cm_presencia_linea (
 actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 inventario_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 linea_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 PRIMARY KEY(actor_id,inventario_id),
 FOREIGN KEY(actor_id,inventario_id) REFERENCES ims_cm_presencia(actor_id,inventario_id) ON DELETE CASCADE,
 FOREIGN KEY(linea_id) REFERENCES ims_op_linea(id) ON DELETE CASCADE
) ENGINE=InnoDB;
