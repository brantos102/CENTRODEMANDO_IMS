# Corrección visual de mezzanine

Base: ed0e25227bd4aa3891b61fca76a9ce505c4d6f3d (revisión activa indicada por el usuario).
Alcance: MZ/MZJV en el perfil UIO/CD_QUITO1, pisos 1 y 2.

La secuencia es A junto a pared, pasillo, B-C, pasillo, D-E y sucesivas.
MZJV A-D y MZ E-P forman una sola secuencia en piso 2; no se reinicia en E.
La primera ancla se conserva. El extremo final se amplía cuando el pasillo
calculado no llega al mínimo visual de 1,20 m. Las profundidades proceden
del catálogo; para anclas sin filas se usa la mayor profundidad conocida del
piso. El espacio restante se reparte entre pasillos con mínimo de 1,20 m: es una representación
visual pendiente de medición, identificada en la ficha y los avisos del modelo.
No se modifica el JSON original del plano ni la base de datos.

Se conserva el comportamiento anterior si no hay A, faltan literales en las
anclas, existen alineaciones distintas o las profundidades no dejan espacio.
Se conserva BM, geometría explícita, códigos, dimensiones originales y conteos.
El avatar prefiere el frente exterior de cada pareja, con separación ajustada
al ancho del pasillo para no colocarse dentro del rack opuesto.

Validación: 367 pruebas Node aprobadas, incluidas regresiones con 16 literales
en ambos pisos y coordenadas compartidas por el usuario, ancho mínimo y ampliación de plataforma,
continuidad D-E entre
naves, frentes transitables, inmutabilidad y protección de BM/espacio insuficiente.
Pendiente revisión visual en el servidor y confirmar ancho real de pasillos.

Publicado en mejoras/mezzanine-pasillos; instalación en servidor pendiente.
Antes de desplegar comparar revisión activa con la
base para preservar cambios de otros colaboradores. La mejora de permisos a
líderes (8e55936) está en otra rama y no se incorpora mediante este cambio.

Instalador: se acepta expresamente ed0e252 como origen, cubierto por 13 pruebas
de despliegue aprobadas. Suite Python general: 183 de 184 aprobadas; una prueba
de traslado se detuvo por menos de 1 GiB libre en este entorno local, sin cambiar
el umbral de seguridad. El instalador vuelve a ejecutar la suite en el servidor.

Revisión móvil: acceso /centro e /ims carga en Chromium emulado a 360 y 390 px,
sin errores JavaScript ni desbordamiento, con sesión/configuración simuladas.
No se ha validado el acceso OAuth real ni un dispositivo físico. En esta base
no hay APK, proyecto iOS ni manifiesto PWA. La oferta actual es web adaptable.

Revisión de amplitud: instalador admite 8a4b5ca como origen. Las plataformas
visuales se amplían con las estanterías para permitir recorrido en piso 2.
El ancho es esquemático, no una certificación de medidas o seguridad física.
