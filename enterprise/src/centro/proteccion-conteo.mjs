import {INV,normalizar} from '../migracion/modelo.mjs';
import {exigir} from './dominio.mjs';

export function proteccionesConteo(sheetId,len,encabezados,usuarios,previas=[]){
 exigir(Number.isInteger(sheetId)&&Number.isInteger(len)&&len>=2&&INV.every((v,i)=>normalizar(v)===normalizar(encabezados[i])),'GOOGLE_CABECERA_DISTINTA','No se reconoce el orden de las 30 columnas de conteo.');
 const lideres=[...new Set(usuarios.filter(u=>['ADMIN','LIDER'].includes(u.rol)).map(u=>u.correo.trim().toLowerCase()))];
 const rango=(a,b)=>({sheetId,startRowIndex:1,endRowIndex:len,startColumnIndex:a,endColumnIndex:b});
 const reglas=[
  {description:'IMS · Estructura y stock',range:{sheetId},unprotectedRanges:[rango(21,30)],editors:{users:[],domainUsersCanEdit:false}},
  {description:'IMS · Ajustes',range:rango(24,25),editors:{users:lideres,domainUsersCanEdit:false}}
 ];
 return reglas.map(regla=>{
  const existentes=previas.filter(x=>x.description===regla.description);
  exigir(existentes.length<=1,'GOOGLE_FORMATO_INVALIDO','Protecciones IMS duplicadas. Revisa la plantilla.');
  const protectedRange={...regla,warningOnly:false};
  if(!existentes.length)return {addProtectedRange:{protectedRange}};
  protectedRange.protectedRangeId=existentes[0].protectedRangeId;
  return {updateProtectedRange:{protectedRange,fields:'range,unprotectedRanges,editors,warningOnly'}};
 });
}

// Aplica solo a una copia nueva creada por IMS. Los originales nunca se modifican.
export async function limitarCopia(json,headers,archivo,propia){
 exigir(propia.ownedByMe===true&&!propia.driveId,'SIN_PERMISO','Se necesita una copia de Mi unidad propiedad de la cuenta conectada.');
 const base='https://www.googleapis.com/drive/v3/files/'+archivo;
 let pagina;
 do{
  const r=await json(base+'/permissions?'+new URLSearchParams({fields:'nextPageToken,permissions(type,role,deleted)',pageSize:'100',...(pagina?{pageToken:pagina}:{})}),{method:'GET',headers});
  exigir(Array.isArray(r.permissions)&&!r.permissions.some(p=>!p.deleted&&['domain','anyone','group'].includes(p.type)&&p.role==='writer'),'SIN_PERMISO','La carpeta otorga edición colectiva. Revisa los permisos antes de cargar stock.');
  pagina=r.nextPageToken;
 }while(pagina);
 if(propia.writersCanShare!==false){
  const r=await json(base+'?fields=writersCanShare',{method:'PATCH',headers,body:JSON.stringify({writersCanShare:false})});
  exigir(r.writersCanShare===false,'SIN_PERMISO','Drive no confirmó la restricción de uso compartido.');
 }
}
