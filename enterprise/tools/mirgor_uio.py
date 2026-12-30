"""Corrección puntual EC. Simulación por defecto. Ejecutar como usuario de operación."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

INV = 'efa7b088-d551-86ee-822d-4235e4e2024c'
GYE = '328d8805-bd94-83e6-98b7-3257fc3982be'
UIO = '7d764c57-6f03-8e89-a07e-4234006327e9'
DB = 'centromando_ims_ensayo'
W = "inventario_id='"+INV+"'"
I = "id='"+INV+"'"
BASE = ('250805_MIRGOR', 'ENTREGADO', GYE)


def check(ok, msg):
    if not ok:
        raise SystemExit(msg)


class Session:
    def __init__(self):
        self.proc = subprocess.Popen(['sudo', '-n', 'mysql', '--no-defaults',
            '--protocol=SOCKET', '--skip-reconnect', '--batch', '--skip-column-names',
            '--unbuffered', DB], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def query(self, sql):
        self.proc.stdin.write(sql+"; SELECT 'FIN_IMS';\n")
        self.proc.stdin.flush()
        rows = []
        for line in self.proc.stdout:
            if line == 'FIN_IMS\n':
                return rows
            rows.append(line.rstrip('\n').split('\t'))
        raise SystemExit('Conexión interrumpida. Verifica el estado con otra simulación.')

    def close(self):
        self.proc.stdin.close()
        self.proc.wait()


def snapshot(q, lock):
    def rows(table, columns, where=W, order=''):
        return q(f'SELECT {columns} FROM ims_op_{table} WHERE {where} {order}'+lock)
    head = rows('inventario', 'codigo_operativo,estado,sede', I)
    check(len(head)==1 and head[0][2]=='UIO', 'Revisar identificador o sede')
    links = rows('inventario_cliente','cliente_id')
    check(len(links)==1, 'Revisar cliente mixto')
    client = links[0][0]
    check(not q('SELECT 1 FROM ims_nat_inventario WHERE '+W+lock), 'Inventario nativo')
    lines = q('SELECT l.id,l.cliente_id,l.version,h.linea_id FROM ims_op_linea l '
              'LEFT JOIN ims_cm_linea_historica h ON h.linea_id=l.id WHERE l.'+W+' ORDER BY l.id'+lock)
    check(len(lines)==1121 and all(a==d and b==client for a,b,_,d in lines),
          'Se esperaban 1121 líneas históricas del mismo cliente')
    return dict(inventario=INV, cabecera=head[0], cliente=client, lineas=lines,
                permisos=rows('permiso','actor_id,puede_contar,cliente_id',W,'ORDER BY actor_id'))


def huella(datos):
    return hashlib.sha256(json.dumps(datos,sort_keys=True).encode()).hexdigest()


def ejecutar(q, modo, respaldo=None):
    write = modo!='simular'
    lock = ' FOR UPDATE' if write else ''
    q('SET SESSION innodb_lock_wait_timeout=5')
    q('SET SESSION lock_wait_timeout=5')
    q('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ')
    if write:
        check(q("SELECT GET_LOCK('ims_indicadores.consolidado_v1',0)")==[['1']], 'Consolidación en curso')
    q('START TRANSACTION READ WRITE' if write else 'START TRANSACTION READ ONLY')
    check(q("""SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
      AND engine='InnoDB' AND table_name IN ('ims_op_cliente','ims_op_permiso','ims_op_linea',
      'ims_op_inventario','ims_op_inventario_cliente')""")==[['5']], 'Revisar motores')
    check(q('SELECT @@foreign_key_checks,@@session.sql_log_bin')==[['1','1']], 'Revisar integridad y binlog')
    actual = snapshot(q,lock)
    matches = q("SELECT id,nombre FROM ims_op_cliente WHERE UPPER(TRIM(nombre)) IN ('MIRGOR_UIO','MIRGOR') OR id='"+UIO+"'"+lock)
    check([GYE,'MIRGOR'] in matches, 'Revisar cliente de Guayaquil')
    ids = [k for k,n in matches if n=='MIRGOR_UIO']
    check(len(ids)<=1 and all(n in ('MIRGOR','MIRGOR_UIO') and (k!=UIO or n=='MIRGOR_UIO') for k,n in matches), 'Alias ambiguo')
    uid = ids[0] if ids else UIO
    check(re.fullmatch('[0-9a-f-]{36}',uid) and uid!=GYE,'Identidad inválida')
    destino = ('250805_MIRGOR_UIO','EN_PROCESO',uid)
    origen = (*actual['cabecera'][:2],actual['cliente'])
    print('UIO', *origen, 'Históricas',len(actual['lineas']),'Permisos',len(actual['permisos']))
    if modo=='simular' and origen==destino:
        print('Corrección ya presente. Verificar siguiente corte por sede.')
        q('ROLLBACK')
        return
    reversa = modo=='revertir'
    check(origen==(destino if reversa else BASE), 'Estado distinto al previsto. Sin cambios.')
    code,state,target = BASE if reversa else destino
    check(not q("SELECT id FROM ims_op_inventario WHERE sede='UIO' AND UPPER(TRIM(codigo_operativo))='"+code+"'"+lock), 'Código duplicado')
    for table in ['ims_nat_perfil','ims_nat_hallazgo','ims_nat_serie']:
        check(not q('SELECT 1 FROM '+table+' WHERE '+W+lock),'Revisar vínculos en '+table)
    print('Destino UIO',code,state,target)
    if not write:
        q('ROLLBACK')
        print('SIMULACIÓN sin escrituras')
        return
    expected = json.loads(json.dumps(actual))
    expected['cabecera'][:2] = [code,state]
    expected['cliente'] = target
    for row in expected['lineas']:
        row[1] = target
    for row in expected['permisos']:
        row[2] = target
    if reversa:
        data=json.loads(respaldo.read_text())
        check(ids and data['antes']==expected and data['despues']==huella(actual),'El histórico cambió. No revertir automáticamente.')
    else:
        fd,name=tempfile.mkstemp(prefix='ims-antes-mirgor-',suffix='.json',dir=Path.home())
        with os.fdopen(fd,'w') as f:
            json.dump(dict(antes=actual,despues=huella(expected)),f)
            f.flush()
            os.fsync(f.fileno())
        print('Respaldo de campos modificados',name,flush=True)
        if not ids:
            q(f"INSERT INTO ims_op_cliente(id,nombre) VALUES ('{uid}','MIRGOR_UIO')")
    q(f"INSERT INTO ims_op_inventario_cliente(inventario_id,cliente_id) VALUES ('{INV}','{target}')")
    where = W+" AND cliente_id='"+actual['cliente']+"'"
    for table in ['ims_op_linea','ims_op_permiso']:
        q(f"UPDATE {table} SET cliente_id='{target}' WHERE "+where)
    q('DELETE FROM ims_op_inventario_cliente WHERE '+where)
    q(f"UPDATE ims_op_inventario SET codigo_operativo='{code}',estado='{state}' WHERE sede='UIO' AND "+I)
    check(snapshot(q,lock)==expected,'Falló la comprobación. Se revierte.')
    q('COMMIT')
    print('Confirmado. Verificar el próximo corte. La reversión conserva el catálogo de clientes.')


if __name__=='__main__':
    p=argparse.ArgumentParser()
    grupo=p.add_mutually_exclusive_group()
    grupo.add_argument('--aplicar',action='store_true')
    grupo.add_argument('--revertir',type=Path)
    args=p.parse_args()
    check(os.uname().nodename=='apps' and os.getuid()!=0,'Ejecutar desde el usuario de Ubuntu en apps')
    subprocess.run(['sudo','-v'],check=True)
    session=Session()
    try:
        ejecutar(session.query,'revertir' if args.revertir else 'aplicar' if args.aplicar else 'simular',args.revertir)
    finally:
        session.close()  # Desconectar revierte cualquier transacción no confirmada.
