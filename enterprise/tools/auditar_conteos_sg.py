"""Consulta local de solo lectura. El actor de sincronización no identifica al editor en Sheets."""
import hashlib
import json
import subprocess
import uuid

SQL = """
SET SESSION time_zone='-05:00';
START TRANSACTION READ ONLY;
SELECT JSON_OBJECT('grupo',e.operacion_id,'actor',e.actor_id,'inv',i.id)
FROM ims_nat_evento e JOIN ims_op_inventario i ON i.id=e.inventario_id
WHERE i.codigo_operativo='261214_SG' AND e.tipo='conteo_grupo';
SELECT JSON_OBJECT('inv',i.id,'sede',i.sede,'estado',i.estado,'archivo',g.archivo,
 'linea',l.id,'sku',l.sku,'posicion',d.posicion,
 'actual',JSON_ARRAY(l.conteo_1,l.conteo_2,l.conteo_final),
 'fechaEC',o.creado_en,'usuarioIMS',u.nombre,'actor',o.actor_id,'op',o.operacion_id,
 'version',JSON_UNQUOTE(JSON_EXTRACT(a.antes,'$.version')),
 'etapa',JSON_EXTRACT(o.resultado,'$.etapa'),
 'cantidad',JSON_UNQUOTE(JSON_EXTRACT(o.resultado,'$.cantidad')),
 'origen',JSON_UNQUOTE(JSON_EXTRACT(o.resultado,'$.origen')))
FROM ims_op_inventario i JOIN ims_op_linea l ON l.inventario_id=i.id
LEFT JOIN ims_op_detalle_linea d ON d.linea_id=l.id
LEFT JOIN ims_cm_origen_google g ON g.inventario_id=i.id
LEFT JOIN ims_op_operacion o ON o.linea_id=l.id AND o.inventario_id=i.id
LEFT JOIN ims_op_auditoria a ON a.actor_id=o.actor_id AND a.operacion_id=o.operacion_id
LEFT JOIN ims_auth_usuario u ON u.actor_id=o.actor_id
WHERE i.codigo_operativo='261214_SG'
AND ((l.sku='69078668670' AND d.posicion='BM-G-58-3')
 OR (l.sku='66261199711' AND d.posicion='BM-I-63-2')
 OR (l.sku='66252846559' AND d.posicion='BM-I-70-1'))
ORDER BY i.id,l.id,o.creado_en;
COMMIT;
"""

def estable(tipo, clave):
    datos = json.dumps(['ims-import-v1', tipo, clave], separators=(',', ':'))
    b = bytearray(hashlib.sha256(datos.encode()).digest()[:16])
    b[6] = (b[6] & 15) | 128
    b[8] = (b[8] & 63) | 128
    return str(uuid.UUID(bytes=bytes(b)))

def main():
    salida = subprocess.check_output(['sudo','mysql','--default-character-set=utf8mb4',
                                      '-NBr','centromando_ims_ensayo','-e',SQL], text=True)
    grupos = {}
    lineas = set()
    for fila in salida.splitlines():
        r = json.loads(fila)
        llave = (r['inv'], r.pop('actor'))
        if 'grupo' in r:
            grupos.setdefault(llave, []).append(r['grupo'])
            continue
        lineas.add(r['linea'])
        op = r.pop('op')
        clave = [r.pop('archivo'), r['linea'], r['etapa'], r['cantidad'], r.pop('version')]
        if not op:
            r['origen'] = 'Sin operación registrada en IMS'
        elif op == estable('conteo-google', clave):
            r['origen'] = 'Sincronización desde Google'
        elif any(op == estable('captura-grupo',[g,r['linea']]) for g in grupos.get(llave, [])):
            r['origen'] = 'Captura agrupada IMS'
        elif not r['origen']:
            r['origen'] = 'Operación sin canal identificado'
        print(json.dumps(r, ensure_ascii=False))
    print('Líneas encontradas:', len(lineas), 'de 3 esperadas. No se hicieron cambios.')

if __name__ == '__main__':
    main()
