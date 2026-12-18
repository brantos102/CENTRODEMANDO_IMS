"""Simular por defecto. Solo UIO, cortes respaldados y una transacción por corte."""
import argparse
from datetime import datetime, timedelta
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
import time

if __package__:
    from .verificar_respaldo_ocupacion import exigir, verificar
else:
    from verificar_respaldo_ocupacion import exigir, verificar


def planificar(cortes, referencia):
    horas, dias, candidatos = set(), set(), []
    for clave, (texto, filas, vigente) in sorted(cortes.items(), key=lambda x: (x[1][0], x[0]), reverse=True):
        fecha = datetime.fromisoformat(texto)
        hora, dia = fecha.replace(minute=0, second=0, microsecond=0), fecha.date()
        edad = referencia - fecha
        if (not vigente and timedelta(days=1) < edad <= timedelta(days=30)
                and (edad > timedelta(days=7) or hora in horas) and dia in dias):
            candidatos.append((clave, fecha.strftime('%Y-%m-%d %H:%M:%S.%f'), filas))
        horas.add(hora)
        dias.add(dia)
    return candidatos[::-1]


def elegibles(plan, vivos):
    return [(k, f, n) for k, f, n in plan if vivos.get(k) == (f, n, 0)]


def consultar(sql):
    r = subprocess.run(['sudo', '-n', 'mysql', '--no-defaults', '--protocol=socket', '--skip-reconnect',
                        '--batch', '--skip-column-names', 'centromando_ims_ensayo'],
                       input="SET time_zone='+00:00';\n"+sql, text=True, stdout=subprocess.PIPE, check=True)
    return r.stdout.strip()


def transaccion(clave, fecha, filas):
    exigir(re.fullmatch('[a-f0-9]{64}', clave) and 0 < filas <= 50000, 'Corte inválido')
    exigir(datetime.strptime(fecha, '%Y-%m-%d %H:%M:%S.%f').strftime('%Y-%m-%d %H:%M:%S.%f') == fecha,
           'Fecha inválida')
    # mysql en lote termina al primer error. Si falla una condición, el cierre
    # de la conexión revierte el corte completo. No deshabilitar FK ni binlog.
    return f"""
SET SESSION innodb_lock_wait_timeout=3;
SET SESSION lock_wait_timeout=3;
SET SESSION group_concat_max_len=67108864;
CREATE TEMPORARY TABLE control_ims (ok INT NOT NULL CHECK (ok=1)) ENGINE=InnoDB;
START TRANSACTION;
SET @id='{clave}', @actual=NULL, @cantidad=NULL;
SELECT filas INTO @cantidad FROM ims_cm_ocupacion_corte
 WHERE id=@id AND sede='UIO' AND obtenido_en='{fecha}' FOR UPDATE;
SELECT SHA2(CONCAT('[',GROUP_CONCAT(datos ORDER BY numero SEPARATOR ','),']'),256)
 INTO @firma FROM ims_cm_ocupacion_fila WHERE corte_id=@id;
INSERT INTO control_ims VALUES (COALESCE(@firma=@id,0));
SELECT corte_id INTO @actual FROM ims_cm_ocupacion_actual WHERE sede='UIO' FOR UPDATE;
INSERT INTO control_ims VALUES (COALESCE(@actual<>@id AND @cantidad={filas},0));
INSERT INTO control_ims SELECT COUNT(*)=0 FROM ims_cm_ocupacion_actual WHERE corte_id=@id;
DELETE FROM ims_cm_ocupacion_fila WHERE corte_id=@id;
SET @n=ROW_COUNT();
INSERT INTO control_ims VALUES (@n={filas});
DELETE FROM ims_cm_ocupacion_corte WHERE id=@id AND sede='UIO';
SET @m=ROW_COUNT();
INSERT INTO control_ims VALUES (@m=1);
COMMIT;
SELECT @n;
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archivo', type=Path)
    parser.add_argument('--utc', required=True, help='Fecha UTC fija de la simulación')
    parser.add_argument('--aplicar', help='Firma del plan previamente revisado')
    parser.add_argument('--limite', type=int, default=5, choices=range(1, 51), metavar='1..50')
    args = parser.parse_args()
    instante = datetime.strptime(args.utc, '%Y-%m-%dT%H:%M:%S')
    cortes = {}
    resumen = verificar(args.archivo, cortes)
    plan = planificar(cortes, instante)
    firma = hashlib.sha256(json.dumps([args.utc, plan]).encode()).hexdigest()
    subprocess.run(['sudo', '-v'], check=True)
    datos = consultar("""SELECT c.id,DATE_FORMAT(c.obtenido_en,'%Y-%m-%d %H:%i:%s.%f'),c.filas,
      EXISTS(SELECT 1 FROM ims_cm_ocupacion_actual a WHERE a.corte_id=c.id)
      FROM ims_cm_ocupacion_corte c WHERE c.sede='UIO'""")
    vivos = {k: (f, int(n), int(v)) for k, f, n, v in (r.split('\t') for r in datos.splitlines())}
    exigir(sum(v for f,n,v in vivos.values()) == 1, 'Revisar corte vigente')
    pendientes = elegibles(plan, vivos)
    print(json.dumps({**resumen, 'firma_plan': firma, 'candidatos_respaldo':len(plan),
                      'pendientes_elegibles':len(pendientes), 'filas_elegibles':sum(r[2] for r in pendientes),
                      'modo':'APLICAR' if args.aplicar else 'SIMULACION'}), flush=True)
    if not args.aplicar:
        return
    exigir(args.aplicar == firma, 'El plan no coincide')
    exigir(consultar("""SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
      AND table_name IN ('ims_cm_ocupacion_corte','ims_cm_ocupacion_fila','ims_cm_ocupacion_actual')
      AND engine='InnoDB'""") == '3', 'Motor no transaccional')
    exigir(consultar("""SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE()
      AND event_object_table IN ('ims_cm_ocupacion_corte','ims_cm_ocupacion_fila')
      AND event_manipulation='DELETE'""") == '0', 'Revisar gatillos de borrado')
    exigir(consultar("""SELECT COUNT(*) FROM information_schema.referential_constraints
      WHERE unique_constraint_schema=DATABASE() AND referenced_table_name IN
      ('ims_cm_ocupacion_corte','ims_cm_ocupacion_fila') AND delete_rule NOT IN ('RESTRICT','NO ACTION')""") == '0',
           'Revisar dependencias')
    for i, (k,f,n) in enumerate(pendientes[:args.limite], 1):
        exigir(shutil.disk_usage('/var/lib/mysql').free >= 15*1024**3, 'Menos de 15 GiB libres')
        exigir(consultar(transaccion(k,f,n)) == str(n), 'Resultado no confirmado. Repetir simulación')
        print(f'Corte {i} confirmado, {n} filas, {f} UTC', flush=True)
        time.sleep(1)


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, subprocess.CalledProcessError) as e:
        sys.exit('Detenido. Revisar antes de continuar. '+str(e))
