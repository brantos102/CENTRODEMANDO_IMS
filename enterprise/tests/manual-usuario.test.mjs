import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {servirEstatico} from '../src/http/estaticos.mjs';

async function servir(path,method='GET'){
 const r={};
 assert.equal(await servirEstatico({method},{writeHead(status,headers){Object.assign(r,{status,headers});},end(body){r.body=body;}},new URL(path,'https://ims.example')),true);
 return r;
}
test('manual autónomo conserva índice, logo y CSP limitada a su estilo exacto',async()=>{
 const r=await servir('/manual-usuario.html'),html=r.body.toString('utf8'),css=html.match(/<style>([\s\S]*?)<\/style>/)[1];
 assert.equal(r.status,200);assert.match(r.headers['Content-Type'],/text\/html/);
 const hash=createHash('sha256').update(css).digest('base64');
 assert.ok(r.headers['Content-Security-Policy'].includes("style-src 'self' 'sha256-"+hash+"'"));
 assert.doesNotMatch(r.headers['Content-Security-Policy'],/unsafe-inline|unsafe-eval/);
 assert.doesNotMatch(html,/<script|\son\w+=|(?:src|href)=["']https?:/i);
 assert.match(html,/src="data:image\/png;base64,/);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 for(const [,id]of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(id),id);
 const head=await servir('/manual-usuario.html','HEAD');assert.equal(head.body,undefined);assert.equal(head.headers['Content-Length'],r.body.length);
 const app=await servir('/centro');assert.ok(app.headers['Content-Security-Policy'].includes("style-src 'self';"));assert.ok(!app.headers['Content-Security-Policy'].includes('sha256-'));
 const modulo=await servir('/assets/carga-operarios.mjs');assert.match(modulo.headers['Content-Type'],/javascript/);
});

test('manual visual por función con capturas locales y sin instrucciones de publicación',async()=>{
 const html=(await servir('/manual-usuario.html')).body.toString();
 for(const rol of ['admin','lider','operario','auditor']){
  assert.ok(html.includes('href="#guia-'+rol+'"'));
  const guia=html.split('<article class="guia g-'+rol+'">')[1].split('</article>')[0];
  assert.match(guia,/class="foto"/);assert.match(guia,/<output>/);
 }
 assert.equal((html.match(/<figure>/g)||[]).length,8);
 assert.doesNotMatch(html,/GitHub|#publicacion|:unchecked|8 de diciembre de 2026/i);
});
