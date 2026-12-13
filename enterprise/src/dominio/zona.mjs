/* Zona horaria y formato regional de la instalacion.
   La operacion define el dia: un conteo iniciado a las 23:30 pertenece al dia
   local de quien cuenta, no al UTC. Por defecto Ecuador, que es la operacion
   existente y lo que asumen las pruebas. Otra instalacion las declara con
   IMS_ZONA e IMS_LOCALE, por ejemplo America/Argentina/Buenos_Aires y es-AR. */
const ZONA_PREDETERMINADA = 'America/Guayaquil';
const LOCALE_PREDETERMINADO = 'es-EC';

function validarZona(z) {
  const v = String(z ?? ZONA_PREDETERMINADA).trim();
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){1,2}$/.test(v)) {
    throw Error('IMS_ZONA debe ser un identificador IANA, por ejemplo America/Argentina/Buenos_Aires.');
  }
  try { new Intl.DateTimeFormat('en-CA', {timeZone: v}); }
  catch { throw Error('IMS_ZONA no es una zona horaria reconocida: ' + v); }
  return v;
}

function validarLocale(l) {
  const v = String(l ?? LOCALE_PREDETERMINADO).trim();
  if (!/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(v)) {
    throw Error('IMS_LOCALE debe ser una etiqueta BCP 47, por ejemplo es-AR.');
  }
  try { new Intl.DateTimeFormat(v); } catch { throw Error('IMS_LOCALE no reconocido: ' + v); }
  return v;
}

export const ZONA = validarZona(process.env.IMS_ZONA);
export const LOCALE = validarLocale(process.env.IMS_LOCALE);
export const zonaDesde = validarZona;
export const localeDesde = validarLocale;

/** Dia operativo AAAA-MM-DD en la zona de la instalacion. */
export const diaOperativo = (d = new Date(), zona = ZONA) =>
  new Intl.DateTimeFormat('en-CA', {timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit'}).format(d);
