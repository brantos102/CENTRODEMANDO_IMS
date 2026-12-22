import os
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools'))
import limpiar_vscode as v


class Versiones(unittest.TestCase):
    def test_filtros(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            p = base / ('Stable-'+'a'*40)
            (p/'server').mkdir(parents=True)
            (p/'server/node').touch()
            (p/'server/product.json').write_text(v.json.dumps(dict(commit='a'*40)))
            (base/('Stable-'+'b'*40)).symlink_to(p)
            self.assertEqual(v.versiones(base), [p])
            self.assertFalse(v.antigua(p))
            for x in [p, *p.rglob('*')]:
                os.utime(x, (1, 1))
            self.assertTrue(v.antigua(p))
            pid = p/'pid.txt'
            pid.write_text(str(os.getpid()))
            for x in (pid, p):
                os.utime(x, (1, 1))
            self.assertFalse(v.antigua(p))
