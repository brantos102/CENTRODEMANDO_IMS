// Escritura en la transacción del corte. No publica ni cambia capturas.
export const columnasConsolidado=["FECHA INICIO", "FECHA FINAL", "ID", "N de línea", "CLIENTE", "ABC", "PRODUCTO", "DESCRIPCIÓN DEL PRODUCTO", "SERIE", "LOTE", "N DESPACHO", "N PARTIDA", "CAT_LOG", "EST_MER", "POSICIÓN", "UNI", "DEPOT", "CONTEO FISICO", "DESFASE", "RESULTADO UNIDADES", "RESULTADO SERIES", "CONTEO No. 1", "CONTEO No. 2", "CONTEO FINAL", "AJUSTE", "MOTIVO", "JUSTIFICACION", "OBSERVACION", "NUEVA POSICION", "ACTUALIZACION DEPOT"];
export async function guardarConsolidadoTabular(c,id,filas,fecha,firma){
 await c.execute('DELETE FROM ims_consolidado_inventarios WHERE cliente_id_ims=?',[id]);
 const columnas=columnasConsolidado.map(n=>'`'+n+'`').join(',');
 for(let desde=0;desde<filas.length;desde+=100){
  const bloque=filas.slice(desde,desde+100);
  const valores=bloque.flatMap((fila,i)=>[...columnasConsolidado.map((_,j)=>fila[j]==null?null:String(fila[j])),id,desde+i+1,fecha,firma]);
  await c.execute('INSERT INTO ims_consolidado_inventarios ('+columnas+',cliente_id_ims,fila_consolidado,consolidado_en,firma_corte) VALUES '+bloque.map(()=> '('+Array(34).fill('?').join(',')+')').join(','),valores);
 }
}
