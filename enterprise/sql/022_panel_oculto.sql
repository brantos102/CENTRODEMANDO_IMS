-- Retiro reversible de filas del panel de control.
-- No modifica ims_cm_panel ni ims_cm_panel_google: la fila original se conserva
-- intacta y vuelve a mostrarse en cuanto se borra su marca. panel_id admite
-- tanto el UUID de ims_cm_panel como el id de Drive de las filas del panel vivo.
CREATE TABLE IF NOT EXISTS ims_cm_panel_oculto (
 panel_id VARCHAR(120) PRIMARY KEY,
 actor_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
 cliente VARCHAR(255) NOT NULL DEFAULT '',
 sede VARCHAR(50) NOT NULL DEFAULT '',
 motivo VARCHAR(500) NOT NULL,
 ocultado_en TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
 FOREIGN KEY(actor_id) REFERENCES ims_op_actor(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
