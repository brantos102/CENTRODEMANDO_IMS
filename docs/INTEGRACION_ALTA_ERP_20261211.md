# Integración con producción ce65c587

Merge real de ce65c58763516083a24def71021250c721483232 en mejoras/conteo-sheets-operativo. Se conservan alta administrativa, permisos, registro cifrado y pruebas de la revisión de producción. El instalador reconoce esa revisión después de incorporarla, sin saltar la protección.

La lectura de stock mantiene 90 segundos; autenticación, 20. La pantalla administrativa recibe etapas reales del diagnóstico: autenticación, lectura y validación de formato. Muestra tiempo transcurrido sin simular porcentajes. Un timeout identificado se informa como espera agotada, sin atribuirlo a contraseña incorrecta. Otros errores conservan el diagnóstico genérico seguro.

Validación: 396 pruebas Node, 187 Python, tres pruebas de alta (navegador y MySQL), y navegador repetido con comprobación explícita del mensaje de lectura y botón de registro deshabilitado. Datos sintéticos; no se registró MIRGOR en producción.
