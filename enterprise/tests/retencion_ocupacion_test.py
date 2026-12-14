import unittest
from datetime import datetime
from tools.retencion_ocupacion import elegibles, planificar


class RetencionTest(unittest.TestCase):
    def test_ventanas_y_reanudacion(self):
        referencia = datetime(2026, 12, 14, 20, 38, 4)
        cortes = {
            'a': ('2026-12-01 03:01:00', 2, False),
            'b': ('2026-12-01 04:00:00', 2, False),
            'c': ('2026-12-10 13:04:00', 2, False),
            'd': ('2026-12-10 13:08:00', 2, False),
            'e': ('2026-12-10 14:00:00', 2, False),
            'f': ('2026-12-01 02:00:00', 2, True),
            'g': ('2026-12-14 13:00:00', 2, False),
            'h': ('2026-12-14 13:30:00', 2, False),
            'i': ('2026-11-10 13:00:00', 2, False),
            'j': ('2026-11-10 13:10:00', 2, False),
        }
        plan = planificar(cortes, referencia)
        self.assertEqual([k for k, _, _ in plan], ['a', 'c'])
        vivos = {k: (f, n, 0) for k, f, n in plan}
        vivos['nuevo'] = vivos.pop('a')
        self.assertEqual(elegibles(plan, vivos), plan[1:])
        vivos['c'] = (plan[1][1], 2, 1)
        self.assertEqual(elegibles(plan, vivos), [])
        vivos['c'] = ('2026-12-15 14:00:00.000000', 2, 0)
        self.assertEqual(elegibles(plan, vivos), [])
