"""Reconstruye los cortes de un mysqldump IMS en memoria sin ejecutar SQL."""
import argparse
import gzip
import hashlib
import json
import re
import sys
from pathlib import Path

NOMBRES = ('corte', 'fila', 'actual')
PREFIJOS = {f"INSERT INTO `ims_cm_ocupacion_{k}` VALUES ".encode(): k for k in NOMBRES}
# Los delimitadores escapados se protegen antes de separar los campos.
TEXTO = rb"'([^']*)'"
NUMERO = rb"([0-9]+)"
FORMATOS = {
    'corte': [TEXTO, TEXTO, NUMERO, TEXTO, TEXTO],
    'fila': [TEXTO, NUMERO, TEXTO, TEXTO, TEXTO, TEXTO, TEXTO, NUMERO, TEXTO],
    'actual': [TEXTO, TEXTO, TEXTO],
}
PATRONES = {k: re.compile(rb"\(" + b','.join(v) + rb"\)([,;])") for k, v in FORMATOS.items()}


def exigir(ok, mensaje):
    if not ok:
        raise ValueError(mensaje)


def registros(linea, tipo):
    exigir(b'\x01' not in linea and b'\x02' not in linea, 'Caracteres de control inesperados')
    linea = linea.rstrip(b'\r\n').replace(b"\\\\", b"\x01").replace(b"\\'", b"\x02")
    pos = 0
    while pos < len(linea):
        match = PATRONES[tipo].match(linea, pos)
        exigir(match, 'Formato de INSERT no reconocido')
        pos = match.end()
        *campos, fin = match.groups()
        exigir(fin == (b';' if pos == len(linea) else b','), 'INSERT incompleto')
        yield campos


def reconstruir(entrada, inventario=None):
    fechas = {}
    cortes, actuales, contadores = {}, {}, {}
    ultimo = None
    numero_linea = 0
    for linea in entrada:
        if not linea.startswith(b'INSERT '):
            continue
        numero_linea += 1
        tipo = next((v for p, v in PREFIJOS.items() if linea.startswith(p)), None)
        exigir(tipo, 'INSERT ajeno a las tablas de ocupación')
        for r in registros(linea.split(b' VALUES ', 1)[1], tipo):
            if tipo == 'actual':
                sede, clave, _ = r
                exigir(sede not in actuales, 'Sede vigente repetida')
                actuales[sede] = clave
            elif tipo == 'corte':
                clave, sede, cantidad, _, _ = r
                exigir(re.fullmatch(rb'[a-f0-9]{64}', clave) and clave not in cortes,
                       'Identificador de corte inválido o duplicado')
                exigir(0 < int(cantidad) <= 50000, 'Cantidad de filas inválida')
                fechas[clave] = r[4].decode()
                cortes[clave] = (sede, int(cantidad))
            else:
                clave, numero = r[:2]
                exigir(clave in cortes, 'Fila sin cabecera previa')
                if clave not in contadores:
                    contadores[clave] = [0, hashlib.sha256(b'[')]
                n, firma = contadores[clave]
                exigir(int(numero) == n + 1, 'Filas repetidas, ausentes o fuera de orden')
                # JSON.stringify ya escapó los caracteres de control. Deshacer
                # únicamente la capa de escapes de mysqldump.
                dato = r[-1].replace(b'\\"', b'"').replace(b'\x02', b"'").replace(b'\x01', b'\\')
                if n:
                    firma.update(b',')
                firma.update(dato)
                contadores[clave][0] += 1
                if clave != ultimo and len(contadores) % 100 == 0:
                    print('Cortes en lectura:', len(contadores), file=sys.stderr, flush=True)
                ultimo = clave
    exigir(numero_linea and cortes and b'UIO' in actuales, 'Falta información de ocupación UIO')
    for clave, (_, cantidad) in cortes.items():
        exigir(clave in contadores and contadores[clave][0] == cantidad, 'Corte incompleto')
        firma = contadores[clave][1]
        firma.update(b']')
        exigir(firma.hexdigest().encode() == clave, 'Firma de contenido distinta de la original de IMS')
    exigir(set(actuales) == {s for s, _ in cortes.values()}, 'Sedes sin corte vigente')
    for sede, clave in actuales.items():
        exigir(clave in cortes and cortes[clave][0] == sede, 'Corte vigente incorrecto')
    if inventario is not None:
        inventario.update({k.decode(): (fechas[k], n, actuales[sede] == k)
                           for k, (sede, n) in cortes.items() if sede == b'UIO'})
    return {'cortes_verificados': len(cortes), 'filas_verificadas': sum(n for _, n in cortes.values()),
            'filas_vigentes_UIO': cortes[actuales[b'UIO']][1]}


def verificar(ruta, inventario=None):
    esperada = Path(str(ruta) + '.sha256').read_text().split()[0]
    with ruta.open('rb') as f:
        firma = hashlib.sha256()
        for bloque in iter(lambda: f.read(1024 * 1024), b''):
            firma.update(bloque)
        exigir(firma.hexdigest() == esperada, 'SHA-256 del archivo incorrecto')
        f.seek(0)
        with gzip.GzipFile(fileobj=f) as flujo:
            return reconstruir(flujo, inventario)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archivo', type=Path)
    try:
        print(json.dumps(verificar(parser.parse_args().archivo)))
    except (OSError, EOFError, IndexError, ValueError) as error:
        sys.exit('Comprobación detenida: ' + str(error))
