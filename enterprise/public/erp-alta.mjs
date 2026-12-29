// Solo para presentación. Las referencias y los datos enviados al inventario no cambian.
export function nombreVisibleERP(sede,nombre,codigos){
 return sede==='UIO'&&nombre==='MIRGOR'&&codigos?.length===1&&codigos[0]==='MIRGOR_UIO'?'MIRGOR_UIO':nombre;
}
export function descripcionERP(sede,nombre,codigos){
 if(nombreVisibleERP(sede,nombre,codigos)!==nombre)return 'MIRGOR_UIO';
 return [nombre,...codigos].join(' · ');
}
export async function iniciarAltaERP(sesion,actualizar){
 const root=document.getElementById('erp-alta');
 const api=async(path,body)=>{const r=await fetch('/api/erp/administracion'+path,{method:body?'POST':'GET',credentials:'same-origin',headers:body?{'Content-Type':'application/json','X-IMS-CSRF':sesion.csrf}:{},body:body?JSON.stringify(body):undefined});let d;try{d=await r.json();}catch{throw Error('Respuesta incompleta. Consulta el estado antes de repetir.');}if(!r.ok)throw Error(d.mensaje||'No se pudo completar el alta.');return d;};
 let contexto;try{contexto=await api('');}catch{return;}
 root.hidden=false;
 const $=id=>document.getElementById('alta-'+id),form=$('form'),aviso=$('aviso');let prueba=null,revision=0,ocupado=false;
 $('sede').replaceChildren(...contexto.sedes.map(s=>new Option(s,s)));
 const listar=cs=>{$('lista').replaceChildren(...cs.map(c=>{const li=document.createElement('li');li.textContent=c.sede+' · '+descripcionERP(c.sede,c.clienteNombre,c.codigosCliente);return li;}));};listar(contexto.conexiones);
 const invalidar=()=>{revision++;prueba=null;$('guardar').disabled=true;};
 form.addEventListener('input',invalidar);
 form.addEventListener('submit',async e=>{e.preventDefault();if(ocupado)return;invalidar();const version=revision;ocupado=true;$('campos').disabled=true;$('detalle').hidden=true;$('diagnostico').textContent='';aviso.textContent='Validando acceso y código del cliente en Depot…';
  try{const body={};
   for(const k of ['sede','clienteNombre','codigo','userid','password'])body[k]=$(k).value;
   let r=await api('/probar',body);$('password').value='';
   while(r.estado==='VALIDANDO'){aviso.textContent=({AUTENTICACION:'Autenticando en Depot',LECTURA_STOCK:'Acceso confirmado · leyendo stock (hasta 90 segundos)',FORMATO_STOCK:'Stock recibido · validando códigos y cantidades'}[r.etapa]||'Validación en proceso')+' · '+(r.segundos||0)+' segundos. Espera; no repitas la solicitud.';await new Promise(resolve=>setTimeout(resolve,1500));if(version!==revision)return;r=await api('/'+r.pruebaId);}
   if(r.diagnostico){$('detalle').hidden=false;$('diagnostico').textContent=JSON.stringify(r.diagnostico,null,2);}
   if(r.estado!=='VALIDADA')throw Error(r.mensaje||'No se confirmó la conexión.');
   if(version!==revision)return;prueba=r.pruebaId;$('guardar').disabled=false;aviso.textContent=`Validación correcta: ${r.cliente} · ${r.sede} · código ${r.codigo} · ${r.filas} filas. Pulsa Registrar conexión para habilitarla.`;
  }catch(e){aviso.textContent=e.message;}finally{ocupado=false;$('campos').disabled=false;}
 });
 $('guardar').addEventListener('click',async()=>{if(!prueba||ocupado)return;ocupado=true;$('campos').disabled=true;$('guardar').disabled=true;
  try{const r=await api('/'+prueba,{});aviso.textContent=`Conexión registrada: ${r.clienteNombre} · ${r.sede}. Ya puedes consultar su stock y crear inventarios.`;prueba=null;form.reset();contexto=await api('');listar(contexto.conexiones);await actualizar();}
  catch(e){aviso.textContent=e.message;$('guardar').disabled=false;}
  finally{ocupado=false;$('campos').disabled=false;}
 });
}
