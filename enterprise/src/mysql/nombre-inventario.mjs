import {codigoSede,aliasSede} from '../../public/sede-inventario.mjs';
import {exigirOperacion as exigir} from '../dominio/operacion.mjs';
export async function validarNombreSede(c,sede,nombre,codigo){
 const esperado=codigoSede(sede,nombre,codigo);
 exigir(esperado===codigo,'SOLICITUD_INVALIDA','Revisa la sede. Usa '+esperado+' para '+sede+'.');
 const raiz=codigo.slice(7).trim().toUpperCase();
 const otra=sede==='UIO'?'GYE':'UIO';
 // Las excepciones conocidas tienen prioridad sobre nombres históricos ambiguos.
 if(raiz===aliasSede(sede,nombre).toUpperCase()&&aliasSede(otra,nombre)!==aliasSede(sede,nombre))return;
 const [[ocupado]]=await c.execute("SELECT 1 usado FROM ims_op_inventario WHERE sede=? AND estado='ENTREGADO' AND UPPER(TRIM(SUBSTRING(codigo_operativo,8)))=? LIMIT 1",[otra,raiz]);
 exigir(!ocupado,'SOLICITUD_INVALIDA','La nomenclatura ya se usa en '+otra+'. Sugerencia para '+sede+' · '+codigo+'_'+sede);
}
