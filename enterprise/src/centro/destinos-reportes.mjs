import {normal} from './dominio.mjs';

// Archivos de producción indicados por administración. Nunca se crean sustitutos.
export const DESTINOS_REPORTES = Object.freeze([
 ['CORIVET','1S0-RAMl1xenVyuMMvCSsEiUV8tuJAoQwJj8EzxW0dE4'],
 ['DPW','1VVzsJrnPAZPzlfL08siAX94VXKnDsbpUU3uPfUn-2Ac'],
 ['SG','1qqIXblp0L_kBzCDzxDkvmIDtMN4etDXq3g00eZ4eL64'],
 ['BELIA','14_k2JBRRGnKRV_E_pncsEOVSX_f8vHO2L-t5X2vvEtY'],
 ['HYCITE','1hsxLDyKQ6CGLmjJ9CVAlvSadWIJVYUpQl_UOlf3xZjs'],
 ['DEGSO','1T_buAZnAu0Bgi5g0PKNmaS7G2uRDDy4BVALaJq81Uak'],
 ['MULTIVAC','1Kcv39eEOLtG5z0zqvTwB8Fm0RMB5hyYfEo5_AvZ8aWE'],
 ['LYNX','1xCK-u2uabpTmfwCWY62YDIZIG5U9Kwc1CNChOAkaxg4']
].map(([cliente,archivo])=>Object.freeze({cliente,archivo})));
export const destinoReporte = nombre => DESTINOS_REPORTES.find(r=>normal(r.cliente)===(normal(nombre)==='HYCITE2'?'HYCITE':normal(nombre)));
