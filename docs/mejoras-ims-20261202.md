# Gestión y actualización de inventarios · 2 de diciembre de 2026

Esta revisión integra la versión activa `f6f0a2d163869485baad5c3960970aae9c07ade1` (entregas y métricas Google) con `ec7f57795da860e30603d906d4134963a3dbb9ba` (ajustes y conteo). Ambas partían de `13c78f5`; sustituir una por otra habría perdido funcionalidad. El diagnóstico posterior del servidor confirmó `ebf871a87b45c4eaac86ba9ba1fa9426508d05be` en el estado registrado y en `/salud`. Esta revisión integra también sus cambios de agenda, indicadores y conciliación DEGSO, conservando ambos historiales de Git. No se dispone de una sesión SSH al servidor `apps` desde el entorno de desarrollo.

## Conteos y ajustes

- Los registros C1/C2/C3 siguen siendo inmutables. Un operario no puede anularlos ni reiniciarlos.
- Un administrador o líder con supervisión del inventario puede anular y reiniciar los tres conteos de una línea. Debe indicar un motivo de diez caracteres o más. El historial conserva cantidades, ajuste anterior, usuario, fecha y versiones. La actualización SQL solo admite el vaciado respaldado por ese evento de auditoría.
- Un ajuste requiere C1, C2 y C3, incluso cuando alguno es cero. La cantidad es el **ajuste total** de la línea: positivo suma, negativo resta. Cambiarlo conserva el anterior en auditoría y no modifica los tres conteos.
- Motivo y justificación se eligen de catálogos cerrados basados en las opciones proporcionadas. Espacios, mayúsculas y acentos se normalizan. El análisis agrupa las variantes reconocidas; los valores históricos desconocidos aparecen juntos como `POR REVISAR`, conservando su texto original.
- El análisis presenta pendiente, faltante, sobrante y correcto, permite abrir SKU/posición en el conteo y acceder al ajuste habilitado. La vista de análisis muestra hasta mil líneas; la tabla de inventario conserva filtros sobre todo el inventario y la exportación incluye todas las líneas autorizadas.
- Se conserva la entrega con diferencias. Una entrega incompleta requiere la confirmación que ya existe en el sistema.
- La opción de anular un inventario creado por error exige código exacto y motivo. Pasa a cancelado y conserva los datos. No se ejecutó ninguna anulación sobre `231126_DEGSO`.

## Selección, planillas y seguimiento

`/ims` sin inventario muestra cliente e inventario base. Las opciones se ordenan por nombre descendente y la creación sugiere `AAMMDD_CLIENTE`, por ejemplo `261201_DEGSO`. Los códigos anteriores se conservan.

La consulta de planillas permite elegir inventarios autorizados de los mismos clientes, consultar sus capturas actuales y las hojas auxiliares disponibles en el respaldo original. Las hojas originales representan el corte migrado, no una consulta en vivo a Google.

El Centro conserva el refresco de su revisión activa cada quince segundos mientras está visible, posponiéndolo cuando se edita un formulario de diálogo. El conteo recibe el progreso compartido con el latido de presencia cada cinco segundos. Se mantienen las mejoras anteriores de ventana integrada, nombres de participantes, advertencia de coincidencia en una posición y atenuación del mapa.

## Google y correo

Con Sheets autorizado, el actor automático configurado y «Actualizar inventarios y cronograma desde Google cada 30 minutos» activado en Conexiones, se ejecuta una única cadena persistente: lectura → incorporación compatible → revisión del cronograma → incorporación del cronograma → publicación. Continúa tras reiniciar y evita solapar otra actualización pendiente. El botón Actualizar métricas usa la misma cadena. Se conserva también la consulta ligera de panel/agenda cada cinco minutos y su solicitud de revisión completa cuando detecta una entrega. Los conflictos quedan para revisión; no se sobrescriben capturas locales.

Los vínculos del panel pueden venir de la columna ID, un enlace, una fórmula HYPERLINK o un chip de archivo. Se conservan las entregas confirmadas por Google incluso si falta la fecha final: esta queda pendiente y puede completarse después. Una entrega con conflictos requiere revisión manual y mantiene sus KPI sin consolidar; la incorporación automática omite capturas de grupos con conflictos. Si las únicas diferencias son cantidades ya registradas, puede reconocer la entrega manteniendo esas capturas y los KPI pendientes. Las anulaciones/reinicios, identidades y stock incompatibles siguen bloqueando la aplicación automática. No se regresa un inventario ya entregado a un estado anterior. Las métricas anuales proceden del panel de Google sin sumar dos veces las importaciones locales. Una línea reiniciada en IMS no se repuebla desde Google.

El ID `1QPDNLYYqLXkOjNyWoL49JepzxW32XaTskLWfSYOfCdE10Dt62FAfhlsD` es un proyecto de Apps Script. La integración usa la API de Sheets y el maestro ya configurado en el código; no usa ese ID como hoja ni instala activadores en Apps Script. Queda pendiente verificar la lectura real de `261201_DEGSO` con la cuenta del servidor.

Desde el historial puede enviarse un correo de inicio o entrega con enlace al correo asociado y el XLSX actual dentro de un ZIP. El mensaje incluye logo, HTML y alternativa de texto. El correo de entrega exige el estado entregado. Cada envío se registra en la cola y conserva su operación para reintentos. Las descargas XLSX/PDF mantienen las restricciones del perfil; XLSX administrativo incorpora auditoría de ajustes y anulaciones. Los enlaces Sheets existentes corresponden al último consolidado confirmado de clientes.

## Instalación y comprobación

Usar `enterprise/deploy/habilitar_centro.sh REVISION --actualizar-conteo` desde una revisión descargada y comprobada. Prepara una copia aislada, reutiliza la configuración activa, agrega las tablas de orden/presencia, origen/panel Google e identidad Google si faltan y reemplaza exclusivamente el trigger anterior reconocido. El reemplazo conserva una protección temporal y puede reanudarse si se interrumpe.

El instalador comprueba primero la revisión de origen y los módulos, antes de instalar dependencias o ejecutar pruebas; vuelve a comprobarlos bajo el bloqueo de despliegue. Si falla, identifica la revisión, el modo o el módulo concreto. También valida configuración y totales históricos antes de activar el servicio propio; comprueba HTTPS y puede restaurar la unidad anterior si falla la activación. La activación reinicia brevemente el servicio IMS. No reinstala las cuentas ni ejecuta la importación administrativa completa.

Las pruebas se ejecutan sobre MySQL y usuarios sintéticos. Cubren permisos, conteos inmutables, reinicio auditado, ajuste tras C3, entrega incompleta confirmada, incorporación automática, conflictos, referencias Google y correos simulados. La verificación en el servidor y las autorizaciones externas permanecen pendientes de instalación.

Después de instalar, consultar el informe de cierre y Centro → Conexiones → Inventarios. Verificar el último trabajo de lectura e incorporación y buscar `261201_DEGSO` en el historial: si la fuente está entregada, no debe buscarse únicamente bajo el filtro de pendientes/en proceso. Los usuarios pueden usar su cuenta Google cuando administración habilite el acceso. La alternativa local conserva el cambio obligatorio de clave temporal. Ambos métodos respetan las asignaciones de líder/equipo.

## Cantidades exportadas

XLSX, CSV y reportes publicados en Sheets muestran las cantidades exactas sin ceros decimales sobrantes: `165.000000000` → `165`; `165.250000000` → `165.25`. No se redondean fracciones ni se convierten cantidades grandes a coma flotante. Se conservan los SKU, las series y sus ceros iniciales. Los PDF ya eliminaban esos ceros. Los datos internos y los eventos de auditoría conservan su escala original.

## Acceso con Google

1. En Centro → Validación y conexiones → Cuenta y agenda → Cliente OAuth, copiar la URI adicional mostrada para acceso de usuarios: el origen HTTPS público seguido de `/api/sesion/google/callback`.
2. Añadir esa URI exacta en Google Cloud → Clientes → cliente OAuth web existente. Conservar también el callback de correo/calendario. Si la audiencia está en pruebas, añadir los usuarios autorizados; una aplicación interna de Workspace solo admite usuarios de su organización.
3. Marcar «Permitir ingresar con Google a las cuentas ya registradas y activas en IMS» y pulsar «Guardar acceso de usuarios». No requiere volver a autorizar Gmail/Calendar.
4. El botón «Ingresar con Google» aparece en Centro y en el módulo de conteo. El correo verificado debe coincidir exactamente con el registrado en IMS. Se admiten Gmail y Google Workspace; no se crean usuarios ni roles automáticamente.

El inicio usa autorización con PKCE, nonce y estado vinculado al navegador, valida localmente firma/emisor/audiencia/expiración del ID token y vincula el identificador estable de Google. Solo solicita `openid email`, no acceso al buzón. Los tokens de Google no se conservan; se emite una sesión IMS de ocho horas con cookies Secure/HttpOnly. Los intentos de acceso duran diez minutos; si IMS se reinicia durante el ingreso, se debe iniciar otra vez.

Una sesión Google no exige conocer la clave temporal local. No cambia ni habilita esa contraseña: si se usa el acceso local, continúa su cambio obligatorio. Desactivar al usuario o revocar su sesión impide continuar con ambos métodos. El informe operativo reconoce las sesiones Google vigentes para la preparación del equipo.

No se configuró Google Cloud ni se verificó un inicio real con la cuenta de la empresa desde desarrollo; la validación utiliza identidades firmadas y servicios simulados.

## Comprobación de esta integración

- 318 pruebas de Node aprobadas.
- 182 pruebas de Python aprobadas.
- 68 pruebas de integración Centro con MySQL y 19 de sincronización Google aprobadas, con permisos de ejecución restringidos.
- 47 pruebas de navegador Chromium aprobadas, incluidos conteo, ajustes, entregas y botón de Google en escritorio y móvil.

Los ensayos usaron exclusivamente datos sintéticos. No enviaron correos reales ni alteraron las hojas de producción.

## Corrección del bloqueo desde ebf871a

El mensaje genérico de revisión/módulos se debía a que el servidor ya ejecutaba `ebf871a`, mientras `3411d6b` solo reconocía las revisiones integradas previamente. No se cambió el estado privado ni se omitió la protección: se incorporó el commit activo, se verificó su compatibilidad y se añadió como origen admitido. Se conservan las migraciones 018/019/020, los roles, la configuración OAuth y las protecciones de captura.
