import http from 'k6/http';
import crypto from 'k6/crypto';
import { sleep, check } from 'k6';
import { Rate, Trend, Counter } from 'k6/metrics';

const base = 'http://api:8000';
const fills = new Counter('lp_cache_events');
const latency = new Trend('lp_latency', true);
const errors = new Rate('lp_error');
const requests = new Counter('lp_requests');
const limits = {feed:700,search:2000,playlist:1000,favorite:700,profile:700};
const thresholds = {lp_error:['rate<0.01',{threshold:'rate<0.05',abortOnFail:true,delayAbortEval:'10s'}],'lp_error{route:profile}':['rate==0']};
for (const route in limits) thresholds['lp_latency{route:'+route+'}'] = ['p(95)<'+limits[route]];
const peak=Number(__ENV.USERS);
const hold=__ENV.SECONDS_TEST+'s';
const low=Math.min(5,peak);
const stage=(duration,target)=>({duration,target});
const scenario=__ENV.MODE==='Constant'
  ? {executor:'constant-vus',vus:peak,duration:hold}
  : {executor:'ramping-vus',startVUs:1,gracefulRampDown:'25s',stages:__ENV.MODE==='Spike'
    ? [stage('10s',low),stage('2s',peak),stage(hold,peak),stage('3s',low),stage('15s',low),stage('5s',0)]
    : [stage('30s',peak),stage(hold,peak),stage('15s',0)]};
export const options = {
  scenarios:{journey:{...scenario,gracefulStop:'25s'}},
  tags:{run_id:__ENV.RUN_ID}, thresholds
};
export function setup(){
  const f=http.get(base+'/load-fixture').json();
  if(f.mode!=='isolated'||f.users<Number(__ENV.USERS)||!f.playlistId||f.providerDelayMs!==Number(__ENV.DELAY)) throw Error('Wrong fixture');
  if (__ENV.WARM_FEED==='1' && http.get(base+'/api/v1/feed').status!==200) throw Error('Feed warm-up failed');
  return {playlist:f.playlistId, before:http.get(base+'/load-cache').json()};
}
export function teardown({before}){
  const after=http.get(base+'/load-cache').json();
  for(const route of ['feed','search']){
    for(const outcome of ['hit','miss']){
      fills.add(after[route][outcome]-before[route][outcome],{route,outcome});
    }
  }
}
function call(route,path,validate,headers={},body=null){
  const tags={route};
  const r=http.request(body?'PUT':'GET',base+'/api/v1/'+path,body,{headers,timeout:'5s',tags:{route,name:route},redirects:0});
  let ok=false;
  try {ok=r.status>=200&&r.status<300&&validate(r.body ? r.json() : null);} catch (_) {}
  check(r,{[route]:()=>ok});
  requests.add(1,tags);
  errors.add(!ok,tags);
  latency.add(r.timings.duration,tags);
}
export default function({playlist}){
  const user='bench_'+__VU;
  const headers={Authorization:'Bearer '+crypto.sha256(user,'base64rawurl'),'Content-Type':'application/json'};
  const item={id:'fixture-'+user,mediaType:'youtube',title:'Fixture',subtitle:'Load test',imageUrl:'',webUrl:'https://www.youtube.com/watch?v=M7lc1UVf-VE',badge:'TEST',actionLabel:'Open'};
  call('feed',__ENV.REFRESH==='1'?'feed?refresh=true':'feed',b=>b.sections.some(s=>s.items.length));
  if((__ITER+__VU)%2) call('search','search?category=youtube&q=fixture-'+__VU,b=>b.items[0]?.id==='fixture');
  else call('playlist','music/playlist/'+encodeURIComponent(playlist),b=>b.id===playlist&&b.items.length>0);
  call('favorite','me/favorites',b=>b===null,headers,JSON.stringify({liked:true,item}));
  call('profile','me',b=>b.username===user&&b.favorites.length===1&&b.favorites[0].id===item.id,headers);
  sleep(.75);
}
