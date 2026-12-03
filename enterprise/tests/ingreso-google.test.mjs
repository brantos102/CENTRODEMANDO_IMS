import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {verificarIdentidadGoogle,crearIngresoGoogle} from '../src/auth/google.mjs';
import {cifrar} from '../src/centro/conectores.mjs';
const {publicKey,privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...publicKey.export({format:'jwk'}),kid:'sintetica',use:'sig'},now=Date.now();
const claims={iss:'https://accounts.google.com',aud:'cliente.apps.googleusercontent.com',sub:'1234567',email:'operador@gmail.com',email_verified:true,nonce:'NONCE',exp:Math.floor(now/1000)+3600,iat:Math.floor(now/1000)};
const jwt=(c=claims,key=privateKey,h={alg:'RS256',kid:'sintetica'})=>{const a=[h,c].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');return a+'.'+sign('RSA-SHA256',Buffer.from(a),key).toString('base64url');};
const options={keys:[jwk],clienteId:claims.aud,nonce:'NONCE',ahora:now};
test('Google valida firma, emisor, audiencia, expiración, nonce y correo antes de vincular',()=>{
 assert.deepEqual(verificarIdentidadGoogle(jwt(),options),{subject:'1234567',correo:'operador@gmail.com'});
 assert.equal(verificarIdentidadGoogle(jwt({...claims,email:'lider@itsanet.com',hd:'itsanet.com'}),options).correo,'lider@itsanet.com');
 for(const cambio of [{iss:'https://otro.invalid'},{aud:'otro'},{azp:'otro'},{nonce:'otro'},{email_verified:false},{exp:now/1000-1},{iat:now/1000+120},{iat:now/1000-700},{email:'externo@otro.com'},{email:'externo@otro.com',hd:'itsanet.com'},{sub:''}])assert.throws(()=>verificarIdentidadGoogle(jwt({...claims,...cambio}),options));
 const otra=generateKeyPairSync('rsa',{modulusLength:2048});assert.throws(()=>verificarIdentidadGoogle(jwt(claims,otra.privateKey),options));assert.throws(()=>verificarIdentidadGoogle(jwt(claims,privateKey,{alg:'none',kid:'sintetica'}),options));
});
test('inicio Google usa PKCE, nonce, cookie de navegador y solo identidad; rechaza replay y redirección externa',async()=>{
 const clave='c'.repeat(64),app={clienteId:claims.aud,clienteSecreto:'SINTETICO',ingresoUsuarios:true};let reloj=now,llamadas=0;
 const ingreso=crearIngresoGoogle({pool:{execute:async()=>[[{cifrado:cifrar(app,clave)}]]},clave,origin:'https://ims.invalid',ahora:()=>reloj,fetchImpl:async()=>{llamadas++;throw Error('No debe consultar Google');}});
 await assert.rejects(ingreso.iniciar('https://externo.invalid'));await assert.rejects(ingreso.iniciar('//externo.invalid'));
 const a=await ingreso.iniciar('/ims?inventario=demo'),u=new URL(a.url),estado=u.searchParams.get('state');assert.equal(u.searchParams.get('scope'),'openid email');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.ok(u.searchParams.get('nonce'));assert.equal(u.searchParams.get('redirect_uri'),'https://ims.invalid/api/sesion/google/callback');
 await assert.rejects(ingreso.completar({estado,codigo:'code',navegador:'OTRO'}));
 await assert.rejects(ingreso.completar({estado,error:'access_denied',navegador:a.navegador}));await assert.rejects(ingreso.completar({estado,codigo:'code',navegador:a.navegador}));assert.equal(llamadas,0);
 const b=await ingreso.iniciar();reloj+=600001;await assert.rejects(ingreso.completar({estado:new URL(b.url).searchParams.get('state'),codigo:'code',navegador:b.navegador}));assert.equal(llamadas,0);
 app.ingresoUsuarios=false;assert.equal(await ingreso.disponible(),false);await assert.rejects(ingreso.iniciar());
});
