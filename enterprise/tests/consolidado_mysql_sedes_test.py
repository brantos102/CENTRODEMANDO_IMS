"""Prueba manual aislada: python3 tests/consolidado_mysql_sedes_test.py.
Usa únicamente el contenedor local ims-validation y esquemas de pruebas.
"""
import json
import subprocess
from pathlib import Path
from uuid import uuid4

SQL = Path(__file__).parents[1] / 'sql/consultas/consolidado_mysql_completo_v3.sql'
DB = 'centromando_ims_pruebas_integracion'
TARGET = 'ims_indicadores_pruebas_sedes'

def run(sql, fail=False):
    p = subprocess.run(['docker','exec','-i','ims-validation','sh','-c',
        'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --batch --skip-column-names --default-character-set=utf8mb4'],
        input=sql,text=True,capture_output=True)
    if fail:
        assert p.returncode != 0, 'Se esperaba reversión'
    else:
        assert p.returncode == 0, p.stderr
    return p.stdout.strip()

if __name__ == '__main__':
    actor, cli = str(uuid4()), str(uuid4())
    panel1,panel2=str(uuid4()),str(uuid4())
    archivo='prueba_'+str(uuid4())
    invs = [str(uuid4()) for _ in range(6)]
    lines = [str(uuid4()) for _ in range(7)]
    seed = [f'USE {DB};',f"INSERT INTO ims_op_actor VALUES ('{actor}',1);",f"INSERT INTO ims_op_cliente VALUES ('{cli}','PRUEBA CONSOLIDADO');"]
    for k, inv in enumerate(invs):
        state = ['ENTREGADO','ENTREGADO','EN_PROCESO','EN_VALIDACION','CANCELADO','EN_PROCESO'][k]
        seed += [f"INSERT INTO ims_op_inventario VALUES ('{inv}','UIO','000{k}','{state}');", f"INSERT INTO ims_op_inventario_cliente VALUES ('{inv}','{cli}');"]
        if k:
            seed += [f"INSERT INTO ims_nat_inventario(inventario_id,creador_id,borrador,fecha_inicio) VALUES ('{inv}','{actor}',{int(k==5)},'2026-12-11');"]
    for j,lid in enumerate(lines):
        k=max(0,j-1); inv=invs[k]
        c1,c2,c3=[('9','8','10'),('NULL','NULL','NULL'),('9','9','10'),('0','NULL','NULL'),('NULL','NULL','NULL'),('1','NULL','NULL'),('1','NULL','NULL')][j]
        seed += [f"INSERT INTO ims_op_linea(id,inventario_id,cliente_id,sku,fila_origen,conteo_1,conteo_2,conteo_final,observacion) VALUES ('{lid}','{inv}','{cli}','000007',{j+1},{c1},{c2},{c3},'nota');",f"INSERT INTO ims_op_detalle_linea(linea_id,posicion,descripcion,serie) VALUES ('{lid}','A-01','Descripción ñ','00003');"]
        if not k:
            seed += [f"INSERT INTO ims_cm_linea_historica VALUES ('{lid}',10,0,'2025-01-01','2025-01-02','{{\"numero\":{j+1},\"abc\":\"A\"}}');"]
        else:
            depot=0 if k==2 else 10
            seed += [f"INSERT INTO ims_nat_linea(linea_id,inventario_id,numero,depot,ajuste,justificacion) VALUES ('{lid}','{inv}',1,{depot},0,'');"]
    try:
        seed.append(f"UPDATE ims_op_inventario SET sede='GYE' WHERE id IN ('{invs[1]}','{invs[2]}');")
        run('\n'.join(seed))
        run(SQL.read_text().replace('centromando_ims_ensayo',DB).replace('ims_indicadores',TARGET))
        incremental=SQL.with_name('consolidado_mysql_incremental_v4.sql').read_text()
        run(incremental.replace('centromando_ims_ensayo',DB).replace('ims_indicadores',TARGET))
        q=f"SELECT linea_id_ims,`RESULTADO UNIDADES`,`PRODUCTO`,`SERIE` FROM {TARGET}.inventarios_consolidado WHERE cliente_id_ims='{cli}' ORDER BY linea_id_ims;"
        def corte():
            return run(f"SELECT sede,COUNT(*),MAX(consolidado_en) FROM {TARGET}.inventarios_consolidado_uio WHERE cliente_id_ims='{cli}' GROUP BY sede UNION ALL SELECT sede,COUNT(*),MAX(consolidado_en) FROM {TARGET}.inventarios_consolidado_gye WHERE cliente_id_ims='{cli}' GROUP BY sede;")
        uio,gye=corte().splitlines()
        assert uio.startswith('UIO\t2\t') and gye.startswith('GYE\t1\t') and uio.split()[-1]==gye.split()[-1],(uio,gye)
        estable=corte()
        run(f'CALL {TARGET}.actualizar_consolidado_v4();')
        assert corte()==estable
        rows={r.split('\t')[0]:r.split('\t')[1:] for r in run(q).splitlines()}
        assert len(rows)==5, rows
        assert rows[lines[0]]==['CORRECTO','000007','00003']
        assert rows[lines[1]][0]=='PENDIENTE'
        assert rows[lines[2]][0]=='FALTANTE'
        assert rows[lines[3]][0]=='CORRECTO'
        run(f"UPDATE {DB}.ims_nat_linea SET ajuste=1 WHERE linea_id='{lines[2]}'; CALL {TARGET}.actualizar_consolidado_v4();")
        assert 'FALTANTE' not in run(q)
        numericos=run(f"SELECT `DEPOT`,`CONTEO FISICO`,`AJUSTE` FROM {TARGET}.inventarios_consolidado WHERE linea_id_ims='{lines[2]}';")
        assert numericos=='10\t10\t1',numericos
        run(f"UPDATE {DB}.ims_nat_linea SET ajuste=1.125 WHERE linea_id='{lines[2]}'; CALL {TARGET}.actualizar_consolidado_v4();")
        assert run(f"SELECT `CONTEO FISICO`,`DESFASE` FROM {TARGET}.inventarios_consolidado WHERE linea_id_ims='{lines[2]}';")=='10.125\t0.125'
        run(f"UPDATE {DB}.ims_cm_linea_historica SET datos=JSON_SET(datos,'$.numero',556.0),fecha_inicio=NULL WHERE linea_id='{lines[0]}'; CALL {TARGET}.actualizar_consolidado_v4();")
        assert run(f"SELECT `N de línea`,`FECHA INICIO` FROM {TARGET}.inventarios_consolidado WHERE linea_id_ims='{lines[0]}';")=='556\tNULL'

        run(f"UPDATE {DB}.ims_op_linea SET origen_drive='{archivo}' WHERE id='{lines[0]}'; INSERT INTO {DB}.ims_cm_panel(id,archivo_drive,cliente,sede,fecha_inicio,fecha_fin,estado,datos,origen,origen_fila) VALUES ('{panel1}','{archivo}','PRUEBA','UIO','2025-01-03',NULL,'Entregado','{{}}','PRUEBA',1); CALL {TARGET}.actualizar_consolidado_v4();")
        assert run(f"SELECT `FECHA INICIO` FROM {TARGET}.inventarios_consolidado WHERE linea_id_ims='{lines[0]}';")=='2025-01-03'
        run(f"INSERT INTO {DB}.ims_cm_panel(id,archivo_drive,cliente,sede,fecha_inicio,fecha_fin,estado,datos,origen,origen_fila) VALUES ('{panel2}','{archivo}','PRUEBA','UIO','2025-01-04',NULL,'Entregado','{{}}','PRUEBA',2); CALL {TARGET}.actualizar_consolidado_v4();")
        assert run(f"SELECT `FECHA INICIO` FROM {TARGET}.inventarios_consolidado WHERE linea_id_ims='{lines[0]}';")=='NULL'
        before=run(q); previo=corte()
        run(f"UPDATE {DB}.ims_op_linea SET sku='000008' WHERE id='{lines[2]}';")

        run(f"CREATE TRIGGER {TARGET}.fallo_prueba BEFORE INSERT ON {TARGET}.inventarios_consolidado_gye FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fallo controlado';")
        try:
            run(f'CALL {TARGET}.actualizar_consolidado_v4();',fail=True)
            assert run(q)==before and corte()==previo
        finally:
            run(f'DROP TRIGGER {TARGET}.fallo_prueba;')
        run(f"UPDATE {DB}.ims_op_linea SET sku='000007' WHERE id='{lines[2]}'; CALL {TARGET}.actualizar_consolidado_v4();")
        assert run(q)==before
        run(f"UPDATE {DB}.ims_op_inventario SET estado='EN_VALIDACION' WHERE id='{invs[1]}'; CALL {TARGET}.actualizar_consolidado_v4();")
        assert len(corte().splitlines())==1 and corte().startswith('UIO')
        print('OK: histórico, nativos, estados, ceros, repetidos, C1/C2/C3, correcciones, reversión y repetición.')
    finally:
        ids=','.join("'"+x+"'" for x in lines)
        inv=','.join("'"+x+"'" for x in invs)
        run(f"USE {DB}; DELETE FROM ims_cm_panel WHERE id IN ('{panel1}','{panel2}'); DELETE FROM ims_nat_linea WHERE linea_id IN ({ids}); DELETE FROM ims_cm_linea_historica WHERE linea_id IN ({ids}); DELETE FROM ims_op_detalle_linea WHERE linea_id IN ({ids}); DELETE FROM ims_op_linea WHERE id IN ({ids}); DELETE FROM ims_nat_inventario WHERE inventario_id IN ({inv}); DELETE FROM ims_op_inventario_cliente WHERE inventario_id IN ({inv}); DELETE FROM ims_op_inventario WHERE id IN ({inv}); DELETE FROM ims_op_cliente WHERE id='{cli}'; DELETE FROM ims_op_actor WHERE id='{actor}'; DELETE FROM {TARGET}.inventarios_consolidado WHERE cliente_id_ims='{cli}';")
