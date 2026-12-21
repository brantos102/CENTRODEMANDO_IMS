export function letraABC(v){
 const letra=String(v??'').trim().toUpperCase();
 return ['A','B','C'].includes(letra)?letra:'';
}
// Una consulta por cliente, sin el límite de 300 filas del visor.
export async function completarABC(c,sede,filas){
 const pendientes=new Map();
 for(const f of filas){
  f.abc=letraABC(f.abc);
  if(f.abc)continue;
  const id=f.clienteId??f.cliente_id;
  if(!pendientes.has(id))pendientes.set(id,[]);
  pendientes.get(id).push(f);
 }
 for(const [cliente,lista] of pendientes){
  const [rows]=await c.execute(`SELECT t.sku,t.abc FROM ims_cm_codigo t
    JOIN ims_op_cliente cli ON cli.id=? AND t.cliente=TRIM(cli.nombre) COLLATE utf8mb4_0900_bin
    WHERE t.sede=? AND TRIM(t.abc)<>''`,[cliente,sede]);
  const mapa=new Map(rows.map(r=>[r.sku,r.abc.trim()]));
  for(const f of lista)f.abc=letraABC(mapa.get(f.sku))||'C';
 }
}
