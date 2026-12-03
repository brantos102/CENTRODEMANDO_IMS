import importlib.util
import io
import json
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch, MagicMock
spec=importlib.util.spec_from_file_location('smtp_ims',Path(__file__).parents[1]/'tools/enviar_smtp.py')
smtp=importlib.util.module_from_spec(spec);spec.loader.exec_module(smtp)
class SMTPTest(TestCase):
 def datos(self,port):
  return {'config':{'puerto':port,'host':'smtp.sintetico.invalid','usuario':'demo','password':'SINTETICA','remitente':'avisos@sintetico.invalid'},'mensaje':{'id':'prueba','destinatarios':['lider@sintetico.invalid'],'asunto':'Inventario','texto':'Revisa la agenda'}}
 def test_starttls_antes_de_autenticar_y_puerto_real(self):
  for port in (587,2525):
   server=MagicMock();server.send_message.return_value={}
   with patch.object(smtp.sys,'stdin',io.TextIOWrapper(io.BytesIO(json.dumps(self.datos(port)).encode()))),patch.object(smtp.smtplib,'SMTP',return_value=server) as client,patch('builtins.print'):
    smtp.main();client.assert_called_once_with('smtp.sintetico.invalid',port,timeout=20)
   self.assertEqual([c[0] for c in server.mock_calls],['ehlo','starttls','ehlo','login','send_message','quit'])
   self.assertEqual(str(server.send_message.call_args.args[0]['From']),'ITSANET IMS <avisos@sintetico.invalid>')
 def test_no_autentica_si_falla_tls(self):
  server=MagicMock();server.starttls.side_effect=RuntimeError('TLS no disponible')
  with patch.object(smtp.sys,'stdin',io.TextIOWrapper(io.BytesIO(json.dumps(self.datos(2525)).encode()))),patch.object(smtp.smtplib,'SMTP',return_value=server):
   with self.assertRaises(RuntimeError):smtp.main()
  server.login.assert_not_called();server.send_message.assert_not_called()
