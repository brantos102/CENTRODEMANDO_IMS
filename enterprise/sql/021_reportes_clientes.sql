-- Copias consolidadas de reportes. No modifica inventarios ni capturas.
CREATE TABLE IF NOT EXISTS ims_cm_reporte_cliente (
 cliente_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 estado VARCHAR(20) NOT NULL,
 firma CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 metadatos JSON NOT NULL,
 PRIMARY KEY(cliente_id,estado),
 FOREIGN KEY(cliente_id) REFERENCES ims_op_cliente(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
CREATE TABLE IF NOT EXISTS ims_cm_reporte_bloque (
 cliente_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 estado VARCHAR(20) NOT NULL,
 numero INT UNSIGNED NOT NULL,
 contenido JSON NOT NULL,
 PRIMARY KEY(cliente_id,estado,numero),
 FOREIGN KEY(cliente_id,estado) REFERENCES ims_cm_reporte_cliente(cliente_id,estado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;
