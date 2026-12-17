#!/usr/bin/env python3
"""Prepara el consolidado de indicadores para la operación declarada.

El consolidado vive aparte del IMS: su propia base `ims_indicadores`, con una
tabla que un lector consulta y un procedimiento que la reemplaza entera. Este
tutor no toca SQL ni servicios: solo redacta el SQL y las unidades de systemd
que el instalador aplica, y se niega si algo no corresponde a esta operación.

La base de datos y la zona horaria son de cada operación. El archivo SQL del
repositorio trae la base de Ecuador; aquí se comprueba que sea la declarada y,
si no, se reescribe, de modo que una instalación nunca apunte por descuido a la
base de otra operación.
"""
import argparse
import re
import sys
from pathlib import Path

VERSION = 'v2'
PROCEDIMIENTO = 'actualizar_consolidado_' + VERSION
# La tabla conserva la marca con la que nacio aunque el procedimiento avance de
# version: es el mismo objeto, con los mismos consumidores de indicadores. El
# procedimiento lleva la suya, y comprueba la de la tabla antes de reemplazarla.
MARCA_TABLA = 'IMS_CONSOLIDADO_MYSQL_V1'
MARCA_PROCEDIMIENTO = 'IMS_CONSOLIDADO_MYSQL_' + VERSION.upper()
TABLA = 'ims_indicadores.inventarios_consolidado'
UNIDAD = 'ims-indicadores-consolidado'
# La base del codigo. Toda referencia a un esquema del IMS dentro del SQL tiene
# que ser a esta o a la declarada; cualquier otra detiene la preparacion.
BASE_CODIGO = 'centromando_ims_ensayo'
BASE = re.compile(r'^centromando_ims(?:_[a-z0-9_]+)?$')
ZONA = re.compile(r'^[A-Za-z][A-Za-z0-9+_-]*(?:/[A-Za-z0-9+_-]+){1,2}$')
HORA = re.compile(r'^([01]\d|2[0-3]):([0-5]\d)$')
# Todo lo que escribe, cambia estructura o reparte permisos. CREATE DATABASE
# queda aparte porque no lleva esquema delante: se comprueba por su nombre.
ESCRITURAS = (r'\b(?:INSERT\s+INTO|REPLACE\s+INTO|DELETE\s+FROM|UPDATE|TRUNCATE(?:\s+TABLE)?'
              r'|DROP\s+(?:TABLE|VIEW|PROCEDURE|FUNCTION|TRIGGER|INDEX|EVENT)(?:\s+IF\s+EXISTS)?'
              r'|ALTER\s+(?:TABLE|VIEW|PROCEDURE|FUNCTION|EVENT)'
              r'|CREATE\s+(?:OR\s+REPLACE\s+)?(?:TEMPORARY\s+)?(?:TABLE|VIEW|PROCEDURE|FUNCTION|TRIGGER|INDEX|EVENT)(?:\s+IF\s+NOT\s+EXISTS)?'
              r'|RENAME\s+TABLE|LOAD\s+DATA(?:\s+\w+)*\s+INTO\s+TABLE)\s+')


def exigir(ok, mensaje):
    if not ok:
        raise SystemExit('Detenido: ' + mensaje)


def sql_consolidado(texto, base):
    """El SQL del repositorio, apuntado a la base declarada."""
    exigir(BASE.fullmatch(base) and len(base) <= 64, 'la base debe ser centromando_ims o centromando_ims_*')
    exigir(re.match(r'(?:\s*--[^\n]*\n)*\s*SET NAMES utf8mb4;', texto),
           'el SQL tiene que fijar utf8mb4 antes de nada: con un cliente en latin1 los nombres de columna con tilde se crean mal')
    exigir('CREATE DATABASE IF NOT EXISTS ims_indicadores' in texto, 'el SQL no crea la base de indicadores')
    exigir('CREATE PROCEDURE IF NOT EXISTS ims_indicadores.' + PROCEDIMIENTO in texto, 'el SQL no define ' + PROCEDIMIENTO)
    exigir(texto.rstrip().endswith('CALL ims_indicadores.' + PROCEDIMIENTO + '();'), 'el SQL no termina con su primera carga')
    exigir("COMMENT='" + MARCA_TABLA + "'" in texto, 'la tabla no lleva la marca ' + MARCA_TABLA)
    exigir("COMMENT '" + MARCA_PROCEDIMIENTO + "'" in texto, 'el procedimiento no lleva la marca ' + MARCA_PROCEDIMIENTO)
    exigir("<>'" + MARCA_TABLA + "'" in texto, 'el procedimiento no comprueba que la tabla sea suya antes de reemplazarla')
    # Ninguna escritura fuera de la base de indicadores. Toda escritura tiene
    # que nombrar su esquema: una tabla a secas se resolveria contra la base de
    # la conexion, que es justamente la de la operacion.
    for m in re.finditer(ESCRITURAS, texto, re.IGNORECASE):
        resto = texto[m.end():m.end()+120].lstrip()
        objetivo = re.match(r'`?([a-z_][a-z0-9_]*)`?\s*\.', resto)
        exigir(objetivo and objetivo.group(1) == 'ims_indicadores',
               m.group(0).split()[0].upper() + ' sobre ' + (objetivo.group(1) if objetivo else resto.split()[0] if resto.split() else '?')
               + ': el consolidado solo escribe en ims_indicadores')
    for prohibido in (r'DROP\s+(?:DATABASE|SCHEMA)', r'\bGRANT\b', r'\bREVOKE\b', r'SET\s+GLOBAL', r'CREATE\s+USER'):
        exigir(not re.search('(?i)' + prohibido, texto), 'el consolidado no reparte permisos ni borra bases')
    for m in re.finditer(r'(?i)CREATE\s+DATABASE(?:\s+IF\s+NOT\s+EXISTS)?\s+`?([a-z_][a-z0-9_]*)`?', texto):
        exigir(m.group(1) == 'ims_indicadores', 'solo se crea la base ims_indicadores, no ' + m.group(1))
    esquemas = {m.group(1) for m in re.finditer(r'\b(centromando_ims(?:_[a-z0-9_]+)?)\.', texto)}
    exigir(esquemas <= {BASE_CODIGO, base}, 'el SQL nombra bases ajenas: ' + ', '.join(sorted(esquemas - {BASE_CODIGO, base})))
    exigir(esquemas, 'el SQL no lee ninguna tabla de la operacion')
    return texto.replace(BASE_CODIGO + '.', base + '.') if base != BASE_CODIGO else texto


def vistas_indicadores(texto, base_indicadores='ims_indicadores'):
    """Las vistas de indicadores: solo lectura sobre el corte, nada mas."""
    exigir(re.match(r'(?:\s*--[^\n]*\n)*\s*SET NAMES utf8mb4;', texto),
           'las vistas tienen que fijar utf8mb4 antes de nada, por la misma razon que el consolidado')
    exigir('ims_indicadores.inventarios_consolidado' in texto, 'las vistas no leen el consolidado')
    for prohibido in ('INSERT', 'UPDATE', 'DELETE', 'DROP', 'TRUNCATE', 'ALTER', 'CREATE TABLE', 'CREATE PROCEDURE'):
        exigir(not re.search(r'\b' + prohibido + r'\b', texto), 'las vistas no pueden ' + prohibido)
    exigir(texto.count('CREATE OR REPLACE VIEW') >= 1, 'no hay vistas que instalar')
    for m in re.finditer(r'CREATE OR REPLACE VIEW\s+([a-z_][a-z0-9_]*)\.', texto):
        exigir(m.group(1) == 'ims_indicadores', 'una vista fuera de ims_indicadores: ' + m.group(1))
    return texto if base_indicadores == 'ims_indicadores' else texto.replace('ims_indicadores.', base_indicadores + '.')


def unidades(zona, hora='18:00', mysql='/usr/bin/mysql'):
    """El servicio y el temporizador propios del consolidado.

    Son unidades aparte: no tocan la del IMS, no dependen de ella y
    deshabilitarlas no detiene la aplicacion ni borra la tabla.
    """
    exigir(ZONA.fullmatch(zona), 'zona horaria invalida: ' + zona)
    exigir(HORA.fullmatch(hora), 'hora invalida: ' + hora)
    exigir(mysql.startswith('/') and '"' not in mysql and ' ' not in mysql, 'ruta de mysql invalida')
    servicio = (
        '[Unit]\n'
        'Description=Consolidado MySQL IMS para indicadores\n'
        'After=mysql.service\n'
        '[Service]\n'
        'Type=oneshot\n'
        'User=root\n'
        'ExecStart=' + mysql + ' --batch "--execute=CALL ims_indicadores.' + PROCEDIMIENTO + '()"\n'
        'TimeoutStartSec=30min\n'
        'Nice=10\n')
    temporizador = (
        '[Unit]\n'
        'Description=Consolidar inventarios IMS a las ' + hora + ' de ' + zona + '\n'
        '[Timer]\n'
        'OnCalendar=*-*-* ' + hora + ':00 ' + zona + '\n'
        'Persistent=true\n'
        'AccuracySec=1s\n'
        'Unit=' + UNIDAD + '.service\n'
        '[Install]\n'
        'WantedBy=timers.target\n')
    return {UNIDAD + '.service': servicio, UNIDAD + '.timer': temporizador}


def concesion(lector, base_indicadores='ims_indicadores'):
    """Lectura para quien mira indicadores. Nunca escritura: el procedimiento
    reemplaza la tabla entera y una edicion a mano se perderia sin aviso."""
    exigir(re.fullmatch(r"[a-z][a-z0-9_]{2,31}", lector or ''), 'usuario lector invalido')
    return "GRANT SELECT ON " + base_indicadores + ".* TO '" + lector + "'@'127.0.0.1';"


def main():
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument('--sql', action='store_true', help='SQL del consolidado para la base declarada')
    a.add_argument('--vistas', action='store_true', help='vistas de indicadores sobre el consolidado')
    a.add_argument('--unidades', action='store_true', help='unidades de systemd para la zona declarada')
    a.add_argument('--concesion', metavar='USUARIO', help='GRANT de solo lectura para un usuario lector')
    a.add_argument('--base', default=BASE_CODIGO, help='base de datos de la operacion')
    a.add_argument('--zona', default='America/Guayaquil', help='zona horaria del corte diario')
    a.add_argument('--hora', default='18:00', help='hora local del corte diario')
    a.add_argument('--origen', default=str(Path(__file__).resolve().parent.parent/'sql/consultas'/('consolidado_mysql_completo_' + VERSION + '.sql')))
    args = a.parse_args()
    exigir(args.sql or args.vistas or args.unidades or args.concesion, 'indica --sql, --vistas, --unidades o --concesion')
    if args.sql:
        sys.stdout.write(sql_consolidado(Path(args.origen).read_text(encoding='utf-8'), args.base))
    if args.vistas:
        sys.stdout.write(vistas_indicadores((Path(args.origen).parent/'consolidado_indicadores_v1.sql').read_text(encoding='utf-8')))
    if args.unidades:
        for nombre, cuerpo in unidades(args.zona, args.hora).items():
            sys.stdout.write('== ' + nombre + ' ==\n' + cuerpo)
    if args.concesion:
        sys.stdout.write(concesion(args.concesion) + '\n')


if __name__ == '__main__':
    main()
