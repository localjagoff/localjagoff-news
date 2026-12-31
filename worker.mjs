import {update,config} from './indexer.mjs'
import defaults from './settings.json'
import recordings from './public/audio/editions.json'
const root='https://news.localjagoff.com'
const response=(body,type='application/json; charset=utf-8',status=200,ttl=45)=>new Response(body,{status,headers:{'content-type':type,'cache-control':'public, max-age='+ttl+', must-revalidate','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','strict-transport-security':'max-age=31536000','content-security-policy':"default-src 'self'; connect-src 'self' https://localjagoff.github.io https://api.weather.gov; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}})
export class PittsburghIndex{
 constructor(state,env){this.storage=state.storage;this.env=env}
 async tick(){
 const prior=await this.storage.get('state')||{}
 if(Date.now()-Date.parse(prior.data?.updated)<210000)return
 const {c,ok}=await config(prior.c||defaults)
 const next=await update(c,prior)
 next.data.configHealthy=ok
 next.data.runs=(prior.data?.runs||0)+1
 next.data.brief.recordings=recordings
 next.data.previous=prior.data?.updated
 next.c=c
 await this.storage.put('state',next)
 this.cached=JSON.stringify(next.data)
 }
 async fetch(r){
 if(r.method==='POST'){await this.tick();return new Response('ok')}
 if(!this.cached){const state=await this.storage.get('state');if(!state?.data)return new Response('warming',{status:503});this.cached=JSON.stringify(state.data)}
 return new Response(this.cached)
 }
}
function db(env){return env.FEED.get(env.FEED.idFromName('pittsburgh-v2'))}
async function current(env,ctx){
 const key=root+'/api/news.json',cache=caches.default;
 const hit=await cache.match(key);
 if(hit)return hit
 const res=await db(env).fetch('https://internal/read');
 if(!res.ok)return response('{"error":"first collection pending"}',undefined,503,0)
 const out=response(await res.text())
 ctx.waitUntil(cache.put(key,out.clone()).catch(()=>{}));return out
}
export default {
 async scheduled(event,env,ctx){
 const result=await db(env).fetch('https://internal/tick',{method:'POST'})
 if(!result.ok)throw Error('scheduled collection failed')
 },
 async fetch(request,env,ctx){
 const path=new URL(request.url).pathname;
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405})
 if(path==='/api/news.json'||path==='/api/headlines.json')return current(env,ctx);
 if(path==='/api/briefing.json'){
 const idx=await current(env,ctx);if(!idx.ok)return idx
 return response(JSON.stringify((await idx.json()).brief))
 }
 return env.ASSETS.fetch(request)
 }}
