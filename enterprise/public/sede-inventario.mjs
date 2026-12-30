const canon=x=>String(x??'').trim().replace(/\s+/g,' ').toUpperCase();
export function aliasSede(sede,nombre){
 const k=canon(nombre);
 if(['MIRGOR','MIRGOR_UIO'].includes(k))return sede==='UIO'?'MIRGOR_UIO':'MIRGOR';
 if(['SG','SAINT GOBAINT','SAINT GOBAIN'].includes(k))return sede==='UIO'?'SG':'SAINT GOBAINT';
 return String(nombre).trim();
}
export function codigoSede(sede,nombre,codigo){
 const m=/^(\d{6}_)(.*)$/.exec(codigo.trim());
 if(!m)return codigo;
 const alias=aliasSede(sede,nombre);
 const k=canon(m[2]);
 return [canon(nombre),canon(alias)].includes(k)||canon(aliasSede(sede,m[2]))===canon(alias)?m[1]+alias:codigo;
}
