# Convergencia Ecuador - Argentina (18/12/2026)

Medido sobre el repositorio `brantos102/INVT_ITSANET` (renombrado a
`CENTRODEMANDO_IMS`), con todas las ramas remotas traidas.
Argentina = `migracion/sede-unica-argentina` en `3e19162`.

## 1. Donde esta Ecuador de verdad

`codigo-en-vivo` (la rama por defecto del repositorio) **no tiene nada de
esto**: esta 0 commits adelante y 150 detras de Argentina, y ni siquiera
contiene el directorio `enterprise/`. Todo el trabajo de Ecuador vive en
ramas sin fusionar.

La punta real es una pila, cada rama contenida en la siguiente
(verificado con `git merge-base --is-ancestor`):

```
mejoras/conteo-sheets-operativo   (ECU +74)
  mejoras/posicion-unica          (ECU +75)
    mejoras/acumulado-lider       (ECU +76)
      mejoras/series-adicionales  (ECU +77)
        soporte/reconciliar-c1    (ECU +78)  <- punta real, 18/12/2026, beb14ea
```

Argentina esta **36 commits adelante** de esa punta y **78 detras**.

Ramas vivas fuera de la pila:

| rama | ECU adelante | ultima fecha | nota |
|---|---|---|---|
| `mejoras/movil-handheld` | 63 | 17/12 | terminal movil, separada de la pila |
| `mejoras/alta-erp-administrador` | 26 | 13/12 | alta de credenciales ERP desde la interfaz |
| `mejoras/consolidado-mysql-completo` | 13 | 11/12 | ya portado a Argentina |
| `mejoras/integracion-consolidado-mezzanine` | 13 | 10/12 | |
| `mejoras/mezzanine-pasillos` | 7 | 09/12 | |

Once ramas mas estan en 0 adelante (ya absorbidas por la pila):
sincronizacion-google-acceso, reportes-trazabilidad-exportacion,
reportes-diarios-clientes, panel-ocultar-fila, marca-arbol-drive,
manual-carga-operarios, historial-conteo-colaborativo,
eventos-detalle-cronograma, entregas-metricas-google,
cronograma-compacto-hoy, carpetas-espejo-visor.

## 2. Superficie de choque, medida (no estimada)

Base comun: `98ddad8` del 08/12/2026.
Desde esa base Ecuador toca **197** archivos y Argentina **150**; **51** son
los mismos.

Se hizo un **merge de ensayo** de `soporte/reconciliar-c1` sobre Argentina en
un worktree aparte (abortado y eliminado despues; el arbol de trabajo quedo
limpio). Resultado: **30 archivos en conflicto**, con estos marcadores:

| archivo | conflictos |
|---|---|
| `enterprise/public/app.mjs` | 7 |
| `enterprise/src/centro/servicio.mjs` | 6 |
| `enterprise/public/centro.html` | 3 |
| `enterprise/src/centro/trabajos.mjs` | 3 |
| `enterprise/src/http/api.mjs` | 3 |
| `enterprise/src/mysql/operacion-nativa.mjs` | 3 |
| `comprobar_operacion.py`, `centro.mjs`, `index.html`, `sesiones.mjs`, `dominio.mjs`, `recordatorios.mjs` | 2 cada uno |
| otros 18 archivos | 1 cada uno |

Ecuador ademas **agrega 92 archivos** que Argentina no tiene; esos entran sin
conflicto. Los relevantes:
`public/erp-alta.mjs`, `src/conexiones/alta-admin.mjs`,
`src/centro/asignaciones.mjs`, `src/centro/plazos.mjs`,
`src/centro/consolidado-visor.mjs`, `src/centro/consulta-clientes.mjs`,
`src/centro/cronograma-google.mjs`, `src/centro/auxiliares-google.mjs`,
`src/centro/avance-agenda.mjs`, `src/centro/agenda-diagnostico.mjs`,
`src/centro/trabajador-diagnostico.mjs`, `src/dominio/filtros-planilla.mjs`,
`src/mysql/series-acumuladas.mjs`, `sql/ampliar_stock.sql`,
`sql/consultas/consolidado_mysql_incremental_v4.sql`.

## 3. Trabajo construido dos veces

Mientras Argentina avanzaba, Ecuador implemento en paralelo lo mismo, con
otro diseno. No son copias: son dos implementaciones distintas del mismo
requerimiento, y hay que elegir una.

| requerimiento | Ecuador | Argentina |
|---|---|---|
| elegir columnas por tabla | `6b15024` en `public/interfaz.mjs` (generico, por tabla y usuario) | `columnas-conteo.mjs` (presets OPERATIVA/PLANILLA de la tabla de conteo) |
| filtros por columna con multiples valores | `e5fb69e` + `20750c7` en `tablas.mjs` y `src/dominio/filtros-planilla.mjs` | `tablas.mjs` reescrito, panel tipo Excel |
| manual por perfil con capturas | `d2d025f` + `b09b1c1` en `public/manual-usuario.html` | `public/manual.html` + `manual.mjs` + 10 capturas |
| anulacion directa de capturas | `17389e1`, `922c801`, `34bb1c6` | `anular-conteo.mjs` |
| operarios sin correo | `d0b3dfb` | no implementado |
| mapa 3D (pasillos/parejas) | `4940be5` | ya portado (`6eeb6b0`) |
| consolidado MySQL completo | `d5f65bd` | ya portado (`625feed`) |

## 4. Lo que Ecuador ya resolvio y Argentina necesita AHORA

Estos commits atacan exactamente los dos pendientes abiertos de Argentina.

**La extraccion de stock ERP que falla ("No se pudo completar la extraccion"):**

- `48c356a` Distinguir errores de autenticacion, codigo y stock al registrar ERP
- `0aab863` Amplia espera de stock ERP y muestra consulta en proceso
- `62cf074` Integrar espera de 90 segundos y diagnostico ERP para alta y consulta
- `ddf8b8e` Reintentar una lectura de diagnostico ante un 502 rapido sin repetir POST

Es el mismo sintoma que vimos: `src/conexiones/vistas-erp.mjs` anula el
diagnostico y la interfaz no puede decir que fallo. Ecuador ya le puso
nombre al fallo y espera suficiente.

**Credenciales de clientes cargadas por lideres y administradores desde la
interfaz** (requisito pendiente de Argentina):

- `fccdd87` Permitir alta administrativa de conexiones Depot por sede
- `ce65c58` Verificar alta ERP y conservar la revision operativa vigente
- `bde88ef` Integra alta ERP de produccion y progreso real de validacion
- archivos nuevos `public/erp-alta.mjs` y `src/conexiones/alta-admin.mjs`

**Correcciones que tocan lo que Argentina acaba de estrenar:**

- `0ec3acf` Consultar auditoria con FOR SHARE sin requerir UPDATE al anular o crear
- `92838d6` Evitar EAN en cantidades (afecta el conteo por escaneo)
- `7b36f07` Conserva foco al digitar cantidades en tablas ordenadas
- `bb9f4c6` Conservar permisos existentes del consolidado SQL al actualizar
- `c8e7a2e` Recuperar el consolidado tras reversion con systemd

## 5. Lo que NO debe entrar a Argentina

Trece commits de Ecuador son especificos de dos sedes (UIO/GYE) o de plazos
y convocatorias de Ecuador: `2455325`, `fb62efe`, `fccdd87` (la parte por
sede), `428f172`, `fcb6aba`, `4940be5` (ya filtrado al portarlo), `9f14376`,
`320c437`, `f361ba2`, `31c4a3b`, `20d36c9`, `70f81df`, `355d489`.
Argentina es sede unica Matriz y no debe conocer la operacion de Ecuador.

## 6. Camino recomendado

No fusionar la pila completa ahora. Argentina entra a operacion y la revision
`d6c8592b` esta verificada (486 pruebas Node, 235 Python, 18 de navegador).
Un merge de 78 commits con 30 archivos en conflicto, dos de ellos calientes
(`app.mjs` y `servicio.mjs`), se resuelve a ciegas y no se puede validar en
el plazo disponible.

Orden propuesto:

1. **Antes de produccion**, portar solo el bloque ERP del punto 4
   (`48c356a`, `0aab863`, `62cf074`, `ddf8b8e`) mas `0ec3acf` y `92838d6`.
   Son pocos archivos y resuelven un fallo que hoy bloquea crear inventarios.
2. **Enseguida**, el alta de credenciales desde la interfaz
   (`fccdd87`+`ce65c58`+`bde88ef` con los dos archivos nuevos), quitando la
   dimension por sede.
3. **Despues de produccion**, decidir una sola implementacion por cada fila
   del punto 3 y descartar la otra. Lo contrario deja dos selectores de
   columnas y dos manuales en la misma aplicacion.
4. **Luego**, el resto de la pila pieza a pieza, igual que se hizo con el
   mapa 3D, porque Argentina diverge mucho en `enterprise/deploy/`.

Cada pieza se trae con `git cherry-pick -n`, se adapta a sede unica, se
corre la suite completa y se entrega como revision nueva con bundle propio.

## 7. Pendiente de informar a Ecuador

El consolidado (`consolidado_mysql_completo_v2.sql`) instalado desde un
cliente MySQL en latin1 crea nombres de columna con acentos corruptos y un
procedimiento que muere con `Illegal mix of collations ... for operation
'coalesce'`. Argentina ya lo corrigio con `SET NAMES utf8mb4;` al inicio del
archivo mas una guarda en `deploy/preparar_consolidado.py`.
**Ecuador tiene el mismo error latente.**
