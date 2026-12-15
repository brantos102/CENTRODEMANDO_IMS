"""Lee únicamente valores almacenados. Nunca procesa macros ni conexiones de Excel."""
import csv
import io
import re
import sys
import zipfile
from xml.etree import ElementTree as ET

NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'


def xml(z, name):
    data = z.read(name)
    if b'<!DOCTYPE' in data or b'<!ENTITY' in data or b'\0' in data:
        raise ValueError()
    return data


def convertir(raw, salida):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        if len(z.infolist()) > 200 or sum(i.file_size for i in z.infolist()) > 64*1024**2:
            raise ValueError()
        if [n for n in z.namelist() if re.fullmatch(r'xl/worksheets/sheet\d+\.xml', n)] != ['xl/worksheets/sheet1.xml']:
            raise ValueError()
        strings = []
        if 'xl/sharedStrings.xml' in z.namelist():
            strings = [''.join(t.text or '' for t in si.iter(NS+'t'))
                       for si in ET.fromstring(xml(z,'xl/sharedStrings.xml')).findall(NS+'si')]
        writer = csv.writer(salida, delimiter=';')
        count = 0
        for _, row in ET.iterparse(io.BytesIO(xml(z,'xl/worksheets/sheet1.xml'))):
            if row.tag != NS+'row':
                continue
            values = [''] * 25
            seen = set()
            for cell in row.findall(NS+'c'):
                ref = re.fullmatch('([A-Y])[0-9]+', cell.get('r',''))
                if not ref or ref[1] in seen or cell.find(NS+'f') is not None:
                    raise ValueError()
                seen.add(ref[1])
                value = cell.findtext(NS+'v','')
                tipo = cell.get('t','n')
                if tipo == 's':
                    if not value.isdigit():
                        raise ValueError()
                    value = strings[int(value)]
                elif tipo == 'inlineStr':
                    value = ''.join(t.text or '' for t in cell.iter(NS+'t'))
                elif tipo not in ('n','str','b'):
                    raise ValueError()
                if len(value)>2000:
                    raise ValueError()
                values[ord(ref[1])-65] = value
            row.clear()
            if any(values):
                count += 1
                if count>50001 or (count>1 and values[11].strip().upper()!='GUAYAQUIL'):
                    raise ValueError()
                writer.writerow(values)
        if count<2:
            raise ValueError()


if __name__=='__main__':
    import resource
    resource.setrlimit(resource.RLIMIT_AS, (192*1024**2,)*2)
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        convertir(sys.stdin.buffer.read(16*1024**2), sys.stdout)
    except Exception:
        sys.exit(1)
