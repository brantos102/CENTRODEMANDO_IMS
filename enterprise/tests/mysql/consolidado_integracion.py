"""El consolidado de indicadores contra MySQL real, con el esquema de la operacion.

    IMS_MYSQL_PRUEBAS=1 MYSQL_DATABASE=centromando_ims_pruebas_consolidado \
      python3 tests/mysql/consolidado_integracion.py

Usa exclusivamente una base de pruebas propia, que crea y destruye. No toca la
base de la operacion, ni instala unidades de systemd, ni reinicia nada.
"""
import os
import re
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ/'deploy'))
import preparar_consolidado as pc
import preparar_centro as pcen

DB = os.environ.get('MYSQL_DATABASE', '')
INDICADORES = 'ims_indicadores_pruebas'
# El esquema real de la operacion, en el orden en que se aplica.
ESQUEMA = ['001_snapshot_staging.sql', '002_conteo_operativo.sql', '003_autenticacion.sql',
           '004_detalle_linea.sql', '005_migracion_operativa.sql', '006_conteos_comparten_origen.sql',
           '007_operacion_nativa.sql', '009_series_hallazgos.sql', '011_creacion_erp.sql',
           '013_centro_mando.sql', '015_layout_ocupacion.sql', '016_evidencias_drive.sql',
           '017_administracion_ui.sql', '018_orden_inventario.sql', '019_origen_google.sql',
           '020_acceso_google.sql', '021_reportes_clientes.sql']

if os.environ.get('IMS_MYSQL_PRUEBAS') != '1' or not re.fullmatch(r'centromando_ims_pruebas(?:_[a-z0-9_]+)?', DB):
    raise SystemExit('Solo base sintetica propia: exporta IMS_MYSQL_PRUEBAS=1 y MYSQL_DATABASE=centromando_ims_pruebas_*')


def mysql(sql, falla=False, juego='utf8mb4'):
    """juego='latin1' instala desde un cliente que NO habla utf8mb4, que es lo
    que pasa cuando el entorno del servidor no trae una configuracion regional
    UTF-8. El SQL que se instala tiene que bastarse solo: si no fija utf8mb4 el
    mismo, los nombres de columna con tilde (N de linea, POSICION) se crean mal
    y el procedimiento queda inservible con un error de colaciones."""
    p = subprocess.run(['mysql', '--batch', '--skip-column-names', '--default-character-set=' + juego],
                       input=sql, text=True, capture_output=True)
    if falla:
        assert p.returncode != 0, 'se esperaba que MySQL rechazara esto'
    else:
        assert p.returncode == 0, p.stderr
    return p.stdout.strip()


def preparar_base():
    mysql('DROP DATABASE IF EXISTS `%s`; CREATE DATABASE `%s` CHARACTER SET utf8mb4;' % (DB, DB))
    # El mismo ajuste de sedes que hace el despliegue: Argentina declara MATRIZ
    # y el DDL de Ecuador trae UIO y GYE en sus CHECK.
    for nombre in ESQUEMA:
        ddl = pcen.aplicar_sedes_ddl((RAIZ/'sql'/nombre).read_text(encoding='utf-8'), ['MATRIZ'])
        mysql('USE `%s`;\n' % DB + ddl)


def sql_de_las_vistas():
    texto = pc.vistas_indicadores((RAIZ/'sql/consultas/consolidado_indicadores_v1.sql').read_text(encoding='utf-8'), INDICADORES)
    return texto


def kpis_de_la_aplicacion(lineas_sql):
    """Los mismos KPI calculados por src/dominio/analisis-wms.mjs, para
    comparar: la vista SQL no puede decir una efectividad y la pantalla otra."""
    import json
    guion = ("import('" + str(RAIZ/'src/dominio/analisis-wms.mjs') + "').then(async m=>{"
             "const filas=JSON.parse(await new Promise(r=>{let s='';process.stdin.on('data',d=>s+=d);process.stdin.on('end',()=>r(s))}));"
             "console.log(JSON.stringify(m.analisisWms(filas)));});")
    r = subprocess.run(['node', '--input-type=module', '-e', guion],
                       input=json.dumps(lineas_sql), text=True, capture_output=True)
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def sql_del_consolidado():
    """El mismo SQL que instalaria el despliegue, apuntado a la base de pruebas."""
    texto = pc.sql_consolidado((RAIZ/'sql/consultas/consolidado_mysql_completo_v2.sql').read_text(encoding='utf-8'), DB)
    # La base de indicadores tambien se desvia, para no tocar la real si existe.
    return texto.replace('ims_indicadores', INDICADORES)


actor, cli, carpeta = str(uuid4()), str(uuid4()), str(uuid4())
archivo = 'drive_' + uuid4().hex
# Seis inventarios. Solo ENTREGADO, EN_PROCESO y EN_VALIDACION entran al corte;
# el cancelado y el borrador quedan fuera.
ESTADOS = ['ENTREGADO', 'ENTREGADO', 'EN_PROCESO', 'EN_VALIDACION', 'CANCELADO', 'EN_PROCESO']
HISTORICO = 0          # el unico sin ims_nat_inventario: viene de la planilla
BORRADOR = 5
invs = [str(uuid4()) for _ in range(len(ESTADOS))]

# Una fila por caso, con lo que el corte debe calcular. inv es el indice del
# inventario; depot es el stock teorico; esperado es RESULTADO UNIDADES.
CASOS = [
    dict(inv=0, c1='9',     c2='8',  c3='10', depot='10',          esperado='CORRECTO',
         nota='C1 y C2 difieren, manda C3'),
    dict(inv=1, c1='NULL',  c2='NULL', c3='NULL', depot='10',      esperado='PENDIENTE',
         nota='sin C1 no hay resultado, y un nulo no equivale a cero'),
    dict(inv=1, c1='9',     c2='9',  c3='10', depot='10',          esperado='FALTANTE',
         nota='C1 igual a C2 manda sobre C3'),
    dict(inv=2, c1='0',     c2='NULL', c3='NULL', depot='0',       esperado='CORRECTO',
         nota='cero contado contra stock cero'),
    dict(inv=3, c1='1.125', c2='NULL', c3='NULL', depot='24.000000000', esperado='FALTANTE',
         nota='decimal exacto sin redondeo'),
    dict(inv=3, c1='30',    c2='NULL', c3='NULL', depot='24',      esperado='SOBRANTE',
         nota='mas fisico que teorico'),
    dict(inv=3, c1='7',     c2='NULL', c3='NULL', depot='5', categoria='DIF_INV',
         esperado='SOBRANTE', en_indicadores=False,
         nota='DIF_INV se consolida pero no cuenta para los indicadores'),
    dict(inv=4, c1='1',     c2='NULL', c3='NULL', depot='10',      esperado=None,
         nota='inventario CANCELADO'),
    dict(inv=5, c1='1',     c2='NULL', c3='NULL', depot='10',      esperado=None,
         nota='borrador sin activar'),
]
lineas = [str(uuid4()) for _ in CASOS]
EN_CORTE = [l for l, c in zip(lineas, CASOS) if c['esperado']]
FUERA = [l for l, c in zip(lineas, CASOS) if not c['esperado']]


def sembrar():
    s = ['USE `%s`;' % DB,
         "INSERT INTO ims_op_actor VALUES ('%s',1);" % actor,
         "INSERT INTO ims_op_cliente VALUES ('%s','PRUEBA CONSOLIDADO');" % cli,
         "INSERT INTO ims_cm_carpeta VALUES ('%s',NULL,'MATRIZ','Carpeta sintetica');" % carpeta]
    for k, inv in enumerate(invs):
        s += ["INSERT INTO ims_op_inventario VALUES ('%s','MATRIZ','00%d','%s');" % (inv, k, ESTADOS[k]),
              "INSERT INTO ims_op_inventario_cliente VALUES ('%s','%s');" % (inv, cli)]
        if k != HISTORICO:
            s += ["INSERT INTO ims_nat_inventario(inventario_id,creador_id,borrador,fecha_inicio) VALUES ('%s','%s',%d,'2026-12-11');"
                  % (inv, actor, int(k == BORRADOR))]
    for j, (lid, caso) in enumerate(zip(lineas, CASOS)):
        inv = invs[caso['inv']]
        s += ["INSERT INTO ims_op_linea(id,inventario_id,cliente_id,sku,fila_origen,conteo_1,conteo_2,conteo_final,observacion,origen_drive) VALUES ('%s','%s','%s','0000%d',%d,%s,%s,%s,'nota %d','%s');"
              % (lid, inv, cli, j, j + 1, caso['c1'], caso['c2'], caso['c3'], j, archivo),
              "INSERT INTO ims_op_detalle_linea(linea_id,posicion,descripcion,serie,lote,unidad) VALUES ('%s','AV-01-0%d','Descripcion con enie n',' 00003','L-7','UN');"
              % (lid, j)]
        if caso['inv'] == HISTORICO:
            # Linea de planilla: sus atributos viven en JSON y su numero trae .0
            s += ["INSERT INTO ims_cm_linea_historica VALUES ('%s',%s,0,'2025-01-01','2025-01-02','{\"numero\":\"%d.0\",\"abc\":\"A\",\"motivo\":\"OMISION DE CONTEO\"}');"
                  % (lid, caso['depot'], j + 1)]
        else:
            s += ["INSERT INTO ims_nat_linea(linea_id,inventario_id,numero,depot,ajuste,motivo,justificacion,categoria) VALUES ('%s','%s',%d,%s,0,'CODIGO CRUZADO','PENDIENTE GESTION ADM','%s');"
                  % (lid, inv, j + 1, caso['depot'], caso.get('categoria', ''))]
    mysql('\n'.join(s))


def filas(columnas='linea_id_ims,`RESULTADO UNIDADES`,`PRODUCTO`,`SERIE`,origen,estado_inventario'):
    salida = mysql("SELECT %s FROM %s.inventarios_consolidado WHERE cliente_id_ims='%s' ORDER BY linea_id_ims;"
                   % (columnas, INDICADORES, cli))
    return {r.split('\t')[0]: r.split('\t')[1:] for r in salida.splitlines()} if salida else {}


def main():
    preparar_base()
    mysql('DROP DATABASE IF EXISTS `%s`;' % INDICADORES)
    sembrar()
    mysql(sql_del_consolidado(), juego='latin1')

    rows = filas()
    assert len(rows) == len(EN_CORTE), 'se esperaban %d filas en el corte: %r' % (len(EN_CORTE), rows)
    for lid, caso in zip(lineas, CASOS):
        if caso['esperado']:
            assert rows[lid][0] == caso['esperado'], '%s (%s): %r' % (lid, caso['nota'], rows.get(lid))
        else:
            assert lid not in rows, 'no debe consolidarse: ' + caso['nota']

    # Historico y nativo conviven y se distinguen por su origen.
    assert rows[lineas[0]][3] == 'HISTORICO', rows[lineas[0]]
    assert rows[lineas[1]][3] == 'NATIVO', rows[lineas[1]]
    assert rows[lineas[1]][4] == 'ENTREGADO'
    assert rows[lineas[3]][4] == 'EN_PROCESO', 'un inventario abierto tambien entra al corte'
    assert rows[lineas[4]][4] == 'EN_VALIDACION'

    # Los ceros a la izquierda del SKU y de la serie no se pierden.
    assert rows[lineas[0]][1] == '00000', 'el SKU conserva sus ceros a la izquierda'
    assert rows[lineas[0]][2] == ' 00003', 'la serie se conserva tal cual, con su espacio'

    # Los decimales pierden solo los ceros finales, sin redondear.
    cant = filas('linea_id_ims,`DEPOT`,`CONTEO FISICO`,`DESFASE`,`N de línea`,`CONTEO No. 1`')
    assert cant[lineas[4]][0] == '24', '24.000000000 se presenta como 24'
    assert cant[lineas[4]][1] == '1.125', '1.125 no se redondea'
    assert cant[lineas[4]][2] == '-22.875', 'la diferencia conserva el decimal exacto'
    assert cant[lineas[0]][3] == '1', 'el numero de linea historico pierde el .0'
    assert cant[lineas[1]][4] == 'NULL', 'una etapa sin capturar no se presenta como cero'
    assert cant[lineas[3]][1] == '0', 'un cero contado es un cero, no un vacio'

    # Motivo y justificacion llegan de cada origen.
    aj = filas('linea_id_ims,`MOTIVO`,`JUSTIFICACION`,`OBSERVACION`,`CLIENTE`,sede')
    assert aj[lineas[0]][0] == 'OMISION DE CONTEO', 'el motivo historico sale del JSON'
    assert aj[lineas[1]][0] == 'CODIGO CRUZADO', 'el motivo nativo sale de ims_nat_linea'
    assert aj[lineas[1]][1] == 'PENDIENTE GESTION ADM'
    assert aj[lineas[1]][2] == 'nota 1', 'la observacion es la de la linea operativa'
    assert aj[lineas[1]][3] == 'PRUEBA CONSOLIDADO'
    assert aj[lineas[1]][4] == 'MATRIZ', 'la sede declarada de la operacion'

    # Fechas: la historica manda; la del panel solo rellena lo que falta.
    mysql("USE `%s`;\nINSERT INTO ims_cm_panel(id,archivo_drive,cliente,sede,fecha_inicio,fecha_fin,estado,datos,origen,origen_fila) VALUES ('%s','%s','PRUEBA CONSOLIDADO','MATRIZ','2026-03-01','2026-03-09','Entregado','{}','prueba',1);"
          % (DB, uuid4(), archivo))
    mysql(sql_del_consolidado())
    f = filas('linea_id_ims,`FECHA INICIO`,`FECHA FINAL`')
    assert f[lineas[0]][0] == '2025-01-01', 'la fecha historica manda sobre la del panel'
    assert f[lineas[0]][1] == '2025-01-02'
    assert f[lineas[1]][0] == '2026-12-11', 'el nativo usa la fecha de su inventario'

    # Dos paneles con fechas distintas para el mismo archivo: no se inventa una.
    mysql("USE `%s`;\nINSERT INTO ims_cm_panel(id,archivo_drive,cliente,sede,fecha_inicio,fecha_fin,estado,datos,origen,origen_fila) VALUES ('%s','%s','PRUEBA CONSOLIDADO','MATRIZ','2026-05-02','2026-05-09','Entregado','{}','prueba',2);"
          % (DB, uuid4(), archivo))
    mysql(sql_del_consolidado())
    assert filas('linea_id_ims,`FECHA INICIO`')[lineas[0]][0] == '2025-01-01', 'la historica sigue mandando'

    # Repetir el corte no duplica filas ni cambia el total.
    antes = mysql('SELECT COUNT(*) FROM %s.inventarios_consolidado;' % INDICADORES)
    mysql(sql_del_consolidado())
    assert mysql('SELECT COUNT(*) FROM %s.inventarios_consolidado;' % INDICADORES) == antes, 'el corte se reemplaza, no se acumula'

    # Una linea corregida despues se refleja en el corte siguiente.
    mysql("USE `%s`;\nUPDATE ims_op_linea SET conteo_1='10' WHERE id='%s';" % (DB, lineas[2]))
    mysql('CALL %s.actualizar_consolidado_v2();' % INDICADORES)
    assert filas()[lineas[2]][0] == 'CORRECTO', 'una correccion posterior cambia el resultado'

    # El procedimiento se niega a reemplazar una tabla que no es suya.
    mysql("ALTER TABLE %s.inventarios_consolidado COMMENT='OTRA COSA';" % INDICADORES)
    mysql('CALL %s.actualizar_consolidado_v2();' % INDICADORES, falla=True)
    assert mysql('SELECT COUNT(*) FROM %s.inventarios_consolidado;' % INDICADORES) == antes, 'una tabla ajena se deja intacta'

    # --- Indicadores -------------------------------------------------------
    # Se reconstruye el corte limpio antes de medir: la comprobacion anterior
    # dejo la tabla marcada como ajena.
    mysql("ALTER TABLE %s.inventarios_consolidado COMMENT='IMS_CONSOLIDADO_MYSQL_V1';" % INDICADORES)
    mysql('CALL %s.actualizar_consolidado_v2();' % INDICADORES)
    mysql(sql_de_las_vistas(), juego='latin1')

    resumen = mysql("SELECT inventario_id_ims,lineas,contadas,pendientes,correctas,faltantes,sobrantes,"
                    "unidades_teoricas,unidades_correctas,efectividad_unidades,efectividad_referencias,"
                    "efectividad_posiciones,avance,referencias,posiciones FROM %s.resumen_inventarios ORDER BY codigo;" % INDICADORES)
    vistas = {r.split('\t')[0]: r.split('\t')[1:] for r in resumen.splitlines()}
    assert len(vistas) == 4, 'un resumen por inventario del corte: %r' % vistas
    # La linea DIF_INV esta en el consolidado y fuera de los indicadores.
    dif = [l for l, c in zip(lineas, CASOS) if c.get('en_indicadores') is False][0]
    assert dif in filas(), 'el consolidado conserva la linea DIF_INV'
    assert mysql("SELECT COUNT(*) FROM %s.lineas_indicadores WHERE linea_id_ims='%s';" % (INDICADORES, dif)) == '0', \
        'los indicadores no cuentan las lineas DIF_INV, igual que la aplicacion'
    # Unidades validadas: solo el teorico de lo contado, no el del inventario.
    for inv_id, v in vistas.items():
        assert int(v[1]) + int(v[2]) == int(v[0]), 'contadas mas pendientes son las lineas'
    pend = mysql("SELECT unidades_teoricas,unidades_validadas FROM %s.resumen_inventarios WHERE pendientes>0 LIMIT 1;" % INDICADORES).split('\t')
    assert pend and pend[0] != pend[1], 'una linea sin contar suma al teorico y no a lo validado: %r' % pend

    # Contra la aplicacion, inventario por inventario.
    crudas = mysql("SELECT inventario_id_ims,sku,posicion,categoria,teorico,fisico,desfase,resultado "
                   "FROM %s.lineas_indicadores ORDER BY inventario_id_ims;" % INDICADORES)
    por_inv = {}
    for fila in crudas.splitlines():
        inv, sku, pos, cat, teorico, fisico, desfase, resultado = fila.split('\t')
        # La aplicacion recalcula desde los conteos; aqui se le da el resultado
        # ya consolidado en la forma que espera resultadoWms.
        por_inv.setdefault(inv, []).append({
            'sku': sku, 'posicion': pos, 'categoria': cat,
            'depot': None if teorico == 'NULL' else teorico,
            'conteo_1': None if fisico == 'NULL' else fisico,
            'conteo_2': None, 'conteo_final': None, 'ajuste': '0'})
    for inv, filas_inv in por_inv.items():
        app = kpis_de_la_aplicacion(filas_inv)
        v = vistas[inv]
        assert v[8] == app['kpis']['efectividadUnidades'], (
            'efectividad de unidades: la vista dice %s y la aplicacion %s' % (v[8], app['kpis']['efectividadUnidades']))
        assert v[9] == app['kpis']['efectividadRef'], (
            'efectividad de referencias: %s contra %s' % (v[9], app['kpis']['efectividadRef']))
        assert v[10] == app['kpis']['efectividadPos'], (
            'efectividad de posiciones: %s contra %s' % (v[10], app['kpis']['efectividadPos']))
        assert int(v[0]) == app['avance']['lineas']
        assert int(v[1]) == app['avance']['contadas']
        # La aplicacion redondea el avance a entero; la vista lo da con un
        # decimal. Se compara al entero, que es lo que ambas afirman.
        assert round(float(v[11])) == app['avance']['porcentaje'], (
            'avance: la vista dice %s y la aplicacion %s' % (v[11], app['avance']['porcentaje']))

    # Los clientes y los ajustes agregan sobre lo mismo.
    cl = mysql('SELECT cliente,inventarios,lineas,contadas,efectividad_unidades FROM %s.resumen_clientes;' % INDICADORES).split('\t')
    assert cl[0] == 'PRUEBA CONSOLIDADO' and int(cl[1]) == 4, cl
    aj_vista = mysql("SELECT motivo,justificacion,lineas FROM %s.resumen_ajustes ORDER BY motivo;" % INDICADORES)
    assert 'CODIGO CRUZADO' in aj_vista, 'las diferencias se agrupan por motivo: %r' % aj_vista

    # Las vistas no tocan nada: son de lectura.
    assert mysql("SELECT COUNT(*) FROM information_schema.VIEWS WHERE TABLE_SCHEMA='%s';" % INDICADORES) == '4'

    # Nada se escribio en la operacion.
    assert mysql("USE `%s`;\nSELECT COUNT(*) FROM ims_op_linea;" % DB) == str(len(CASOS))
    print('consolidado_integracion: OK  (%s filas en el corte, %d casos, 4 vistas contra la aplicacion)' % (antes, len(CASOS)))
    mysql('DROP DATABASE IF EXISTS `%s`; DROP DATABASE IF EXISTS `%s`;' % (INDICADORES, DB))


if __name__ == '__main__':
    main()
