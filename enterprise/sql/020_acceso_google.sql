-- Identidad Google vinculada a usuarios ya existentes. No importa ni activa cuentas.
CREATE TABLE IF NOT EXISTS ims_auth_google (
 actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 subject VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL UNIQUE,
 correo VARCHAR(254) NOT NULL,
 verificado_en TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 FOREIGN KEY (actor_id) REFERENCES ims_auth_usuario(actor_id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS ims_auth_google_sesion (
 sesion_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
 FOREIGN KEY (sesion_hash) REFERENCES ims_auth_sesion(sesion_hash) ON DELETE CASCADE
) ENGINE=InnoDB;
