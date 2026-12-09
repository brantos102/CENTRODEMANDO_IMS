import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
function escenario(){
 const props={},triggers=[],deleted=[];let count=0,abc=true,falla=false;
 const ss={getId:()=> 'copia'},prop={getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v};
 const trigger=(name,event,id='copia')=>({getHandlerFunction:()=>name,getEventType:()=>event,getTriggerSourceId:()=>id});
 const c=vm.createContext({Date,Error,JSON,CONTEO_CFG:{PROP_ACTIVADO_POR:'owner',PROP_ACTIVADO_EN:'date'},SpreadsheetApp:{getActiveSpreadsheet:()=>ss},Session:{getEffectiveUser:()=>({getEmail:()=> 'owner@test.invalid'})},PropertiesService:{getScriptProperties:()=>prop},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},verificarAccesos_:()=>({ok:abc,maestroMsg:'ABC'}),claveProp_:(k,s)=>k+':'+s.getId(),ejecutarPipeline_:()=>{count++;if(falla)throw Error('fallo');return {ejecutado:true}},ScriptApp:{EventType:{ON_CHANGE:'CHANGE',ON_EDIT:'EDIT',CLOCK:'CLOCK'},getProjectTriggers:()=>triggers,deleteTrigger:t=>{deleted.push(t);triggers.splice(triggers.indexOf(t),1)},newTrigger:name=>{let event;const b={forSpreadsheet:()=>b,onChange:()=>{event='CHANGE';return b},onEdit:()=>{event='EDIT';return b},timeBased:()=>b,everyMinutes:n=>{assert.equal(n,30);event='CLOCK';return b},create:()=>triggers.push(trigger(name,event))};return b}}});
 vm.runInContext(readFileSync(new URL('../tools/plantilla/ActivacionSegura.gs',import.meta.url),'utf8'),c);return {c,props,triggers,deleted,trigger,abc:v=>abc=v,falla:()=>falla=true,count:()=>count};
}
test('activación repetida conserva tres gatillos propios y otros ajenos',()=>{const f=escenario();f.triggers.push(f.trigger('otroProceso','CLOCK'));assert.equal(f.c.activarArchivoIMS().estado,'ACTIVADO');assert.equal(f.c.activarArchivoIMS().estado,'ACTIVADO');assert.equal(f.triggers.length,4);assert.equal(f.deleted.length,0);assert.equal(f.count(),2);});
test('no duplica activación de otra cuenta ni anuncia éxito sin ABC',()=>{const f=escenario();f.props.owner='otro@test.invalid';assert.equal(f.c.activarArchivoIMS().estado,'PENDIENTE');assert.equal(f.triggers.length,0);delete f.props.owner;f.abc(false);assert.equal(f.c.activarArchivoIMS().estado,'PENDIENTE');assert.equal(f.triggers.length,0);});
test('solo quita duplicados compatibles y deja estado pendiente si falla inicialización',()=>{const f=escenario();f.triggers.push(f.trigger('alRegistrarConteo','EDIT'),f.trigger('alRegistrarConteo','EDIT'),f.trigger('alRegistrarConteo','EDIT','otroArchivo'));f.falla();assert.equal(f.c.activarArchivoIMS().estado,'PENDIENTE');assert.equal(f.deleted.length,1);assert.equal(f.props.date,undefined);assert.equal(JSON.parse(f.props['IMS_ACTIVACION:copia']).estado,'PENDIENTE');});
