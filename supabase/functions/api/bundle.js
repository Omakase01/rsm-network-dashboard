import{Buffer as bt}from"node:buffer";
globalThis.Buffer||(globalThis.Buffer=bt);
var pe={};
try{pe=Deno.env.toObject()}catch{for(let t of["SUPABASE_URL","SUPABASE_SERVICE_ROLE_KEY","FORTIGATE_INGEST_TOKEN","FORTIGATE_INGEST_TOKEN_SHA256","DASHBOARD_PASSWORD","DASHBOARD_PASSWORD_SHA256"]){let o=Deno.env.get(t);
o&&(pe[t]=o)}}
globalThis.__ENV=pe;
import{timingSafeEqual as yo}from"node:crypto";
import{Buffer as ue}from"node:buffer";
var xe=()=>String(globalThis.__ENV.SUPABASE_URL||"").replace(/\/+$/,""),he=()=>String(globalThis.__ENV.SUPABASE_SERVICE_ROLE_KEY||"");
async function te(e,t={},o=2e4){if(!xe()||!he())throw new Error("Supabase store not configured");
let n=new AbortController,r=setTimeout(()=>n.abort(),o);
try{let a=await fetch(`${xe()}/rest/v1/${e}`,{...t,headers:{apikey:he(),Authorization:`Bearer ${he()}`,...t.headers||{}},signal:n.signal}),i=await a.text();
if(!a.ok)throw new Error(`store ${a.status}: ${i.slice(0,300)}`);
return i?JSON.parse(i):null}finally{clearTimeout(r)}}
async function St(e){let t=new Blob([e]).stream().pipeThrough(new CompressionStream("gzip")),o=new Uint8Array(await new Response(t).arrayBuffer());
return Buffer.from(o).toString("base64")}
async function C(e,t,o={}){let n=typeof t=="string"?t:Buffer.isBuffer(t)?t.toString("utf8"):String(t),r=new Date,a=o.contentType||"application/json",i={path:e,body:n,size:Buffer.byteLength(n,"utf8"),content_type:a,uploaded_at:r.toISOString()};
return e.startsWith("live/")&&(i.body_gz=await St(n)),await te("store_docs?on_conflict=path",{method:"POST",headers:{"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify([i])}),{pathname:e,url:"",downloadUrl:"",contentType:a,uploadedAt:r}}
async function k(e){let t=await te(`store_docs?path=eq.${encodeURIComponent(e)}&select=body,size,content_type,uploaded_at&limit=1`),o=t&&t[0];
return o?{stream:new Response(o.body).body,pathname:e,size:o.size,contentType:o.content_type,uploadedAt:new Date(o.uploaded_at),statusCode:200}:null}
async function Be(e){let t=await te(`store_docs?path=eq.${encodeURIComponent(e)}&select=body_gz,uploaded_at&limit=1`),o=t&&t[0];
return!o||!o.body_gz?null:{bytes:new Uint8Array(Buffer.from(o.body_gz,"base64")),uploadedAt:o.uploaded_at}}
async function M(e={}){let t=Math.max(1,Math.min(Number(e.limit)||1e3,1e3)),o=Math.max(0,Number(e.cursor)||0),n=String(e.prefix||""),a=(await te(`store_docs?path=like.${encodeURIComponent(n+"*")}&select=path,size,uploaded_at&order=path.asc&limit=${t+1}&offset=${o}`)||[]).filter(u=>u.path.startsWith(n)),i=a.length>t;
return{blobs:a.slice(0,t).map(u=>({pathname:u.path,size:u.size,uploadedAt:new Date(u.uploaded_at),url:"",downloadUrl:""})),hasMore:i,cursor:i?String(o+t):void 0}}
var Me=()=>String(globalThis.__ENV.SUPABASE_URL||"").replace(/\/+$/,""),ye=()=>String(globalThis.__ENV.SUPABASE_SERVICE_ROLE_KEY||"");
var He={days:[0,1,2,3,4,5],start:"08:00",end:"17:00"},G=()=>!!(Me()&&ye());
function je(e={}){return{apikey:ye(),Authorization:`Bearer ${ye()}`,"Content-Type":"application/json",...e}}
async function Pe(e,t={},o=15e3){let n=new AbortController,r=setTimeout(()=>n.abort(),o);
try{let a=await fetch(`${Me()}/rest/v1/${e}`,{...t,signal:n.signal}),i=await a.text();
if(!a.ok)throw new Error(`Supabase ${a.status}: ${i.slice(0,300)}`);
return i?JSON.parse(i):null}finally{clearTimeout(r)}}
async function J(e,t,o){for(let n=0;n<t.length;n+=1e3)await Pe(`${e}?on_conflict=${encodeURIComponent(o)}`,{method:"POST",headers:je({Prefer:"resolution=merge-duplicates,return=minimal"}),body:JSON.stringify(t.slice(n,n+1e3))});
return t.length}
async function oe(e,t){return Pe(`rpc/${e}`,{method:"POST",headers:je(),body:JSON.stringify(t)},25e3)}
function me(){let e=new Date(Date.now()+252e5);
return{date:e.toISOString().slice(0,10),hour:e.getUTCHours()}}
function Ie(e,t,o){let n=o&&Array.isArray(o.days)?o:He,r=(new Date(`${e}T00:00:00Z`).getUTCDay()+6)%7;
return n.days.includes(r)&&t>=parseInt(n.start,10)&&t<parseInt(n.end,10)}
var $e=e=>/^\d{2}:\d{2}:\d{2}$/.test(String(e||""))?e:null;
async function ne(e,t="recent"){if(!G()||!e||e.schema!=="hourly-usage"||!Array.isArray(e.devices))return{skipped:!0};
let o=String(e.date),n=me(),r=t==="all"||e.complete||o<n.date,a=h=>r||Number(h)>=n.hour-1,i=e.workHours||He,l=Object.entries(e.providers||{}).map(([h,E])=>({name:h,category:String(E&&E[0]||"\u0E2D\u0E37\u0E48\u0E19 \u0E46"),nonwork:!!(E&&E[1]),updated_at:new Date().toISOString()})),u=[],m=[],f=[],s=[],d=r||new Date().getUTCMinutes()%10===0;
for(let h of e.devices){let E=String(h.k||h.mac||(h.ips||[])[0]||"");
if(E){u.push({tracking_key:E,mac:h.mac||null,last_ips:(h.ips||[]).slice(0,10),hostnames:(h.hosts||[]).slice(0,10),last_date:o,updated_at:new Date().toISOString()});
for(let[c,p]of Object.entries(h.h||{}))!a(c)||!Array.isArray(p)||m.push({day:o,hour:Number(c),tracking_key:E,bytes:Math.round(Number(p[0])||0),sessions:Math.round(Number(p[1])||0),first_seen:$e(p[2]),last_seen:$e(p[3]),is_work:Ie(o,Number(c),i)});
if(d){let c=new Map;
for(let[p,b]of Object.entries(h.p||{})){if(!h.h||!h.h[p])continue;
let _=Number(p),S=Ie(o,_,i);
for(let[A,y]of Object.entries(b||{})){let T=Math.round(Number(y)||0);
if(!T)continue;
let w=c.get(A)||{day:o,tracking_key:E,provider:A,bytes:0,off_hours_bytes:0,first_hour:_,last_hour:_};
w.bytes+=T,S||(w.off_hours_bytes+=T),w.first_hour=Math.min(w.first_hour,_),w.last_hour=Math.max(w.last_hour,_),c.set(A,w)}}
f.push(...c.values())}
for(let[c,p]of Object.entries(h.b||{})){if(!a(c))continue;
let b=new Map;
for(let[_,S]of Object.entries(p||{})){let[A="",y="",T=""]=_.split("\t"),w=`${A}\t${y}`,g=b.get(w)||{day:o,hour:Number(c),tracking_key:E,host:A,category:y,action:T,hits:0};
g.hits+=Number(S)||0,b.set(w,g)}
s.push(...b.values())}}}
return l.length&&await J("providers",l,"name"),u.length&&await J("devices",u,"tracking_key"),m.length&&await J("device_hourly",m,"day,hour,tracking_key"),f.length&&await J("provider_daily",f,"day,tracking_key,provider"),s.length&&await J("blocked_hourly",s,"day,hour,tracking_key,host,category"),await J("sync_log",[{day:o,source:r?"full":"recent",complete:!!e.complete,devices:u.length,synced_at:new Date().toISOString()}],"day"),{date:o,mode:r?"all":"recent",deviceHours:m.length,providerRows:f.length,blockedRows:s.length}}
async function re(e){return!G()||!e||!e.date?{skipped:!0}:(await J("daily_reports",[{day:e.date,uploaded_at:e.uploadedAt||new Date().toISOString(),people:Array.isArray(e.people)?e.people.length:0,payload:e}],"day"),{date:e.date})}
import{timingSafeEqual as Tt}from"node:crypto";
var Et=/^\d{4}-\d{2}-\d{2}$/,At=/^live\/(\d{4}-\d{2}-\d{2})\.json$/,Ge=4*1024*1024;
function N(e,t,o){return e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.setHeader("X-Content-Type-Options","nosniff"),e.status(t).end(JSON.stringify(o))}
function Ot(e){let t=globalThis.__ENV.FORTIGATE_INGEST_TOKEN||"",o=String(e.headers.authorization||""),n=o.startsWith("Bearer ")?o.slice(7):"";
if(!t||!n)return!1;
let r=Buffer.from(t,"utf8"),a=Buffer.from(n,"utf8");
return r.length===a.length&&Tt(r,a)}
function ze(e){if(!Et.test(String(e||"")))return!1;
let t=new Date(`${e}T00:00:00Z`);
return!Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===e}
async function ge(e,t){if(e.method==="GET"){if(e.query?.health==="1")return N(t,200,{ok:!0,route:"live-snapshot",blobConfigured:!!globalThis.__ENV.BLOB_READ_WRITE_TOKEN,ingestTokenConfigured:!!globalThis.__ENV.FORTIGATE_INGEST_TOKEN,region:globalThis.__ENV.VERCEL_REGION||"unknown"});
try{let o=String(e.query?.date||"");
if(o){if(!ze(o))return N(t,400,{error:"Invalid date"});
let i=await k(`live/${o}.json`,{access:"private"});
if(!i)return N(t,404,{error:"Live snapshot not found",date:o});
let l=await new Response(i.stream).text();
return t.setHeader("Content-Type","application/json; charset=utf-8"),t.setHeader("Cache-Control","private, no-store, max-age=0"),t.setHeader("X-Content-Type-Options","nosniff"),t.status(200).end(l)}
let{blobs:n}=await M({prefix:"live/",limit:1e3}),r=(n||[]).map(i=>At.exec(i.pathname)?.[1]).filter(Boolean).sort((i,l)=>l.localeCompare(i)),a=[...new Set(r)];
return N(t,200,{dates:a,count:a.length,storage:"private"})}catch(o){return console.error("FortiGate live snapshot read failed:",o),N(t,500,{error:"Could not read live snapshot"})}}
if(e.method!=="POST")return t.setHeader("Allow","GET, POST"),N(t,405,{error:"Method not allowed"});
if(!Ot(e))return N(t,401,{error:"Unauthorized"});
try{let o=e.body&&typeof e.body=="object"?e.body:{};
if(Number(e.headers["content-length"]||0)>Ge)return N(t,413,{error:"Snapshot exceeds 4 MiB limit"});
if(!ze(o.date))return N(t,400,{error:"date must be YYYY-MM-DD"});
if(Number(o.schemaVersion)!==2||!Array.isArray(o.devices)||!Array.isArray(o.services))return N(t,400,{error:"Invalid MAC-centric snapshot schema"});
if(o.devices.length>1e4)return N(t,413,{error:"Too many devices in snapshot"});
let r={...o,live:!0,lastUpdated:new Date().toISOString(),storagePath:`live/${o.date}.json`},a=JSON.stringify(r);
if(Buffer.byteLength(a,"utf8")>Ge)return N(t,413,{error:"Serialized snapshot exceeds 4 MiB limit"});
let i=await C(`live/${o.date}.json`,a,{access:"private",addRandomSuffix:!1,allowOverwrite:!0,contentType:"application/json"});
return N(t,200,{ok:!0,date:o.date,macCount:Number(r.macCount||0),sessionCount:Number(r.sessionCount||0),bytes:Number(r.bytes||0),lastUpdated:r.lastUpdated,pathname:i.pathname})}catch(o){return console.error("FortiGate live snapshot write failed:",o),N(t,500,{error:"Could not save live snapshot"})}}
import{timingSafeEqual as Kt}from"node:crypto";
import kt from"node:dns";
import vt from"node:zlib";
var Ye="cache/ip-ptr.json",Nt=336*3600*1e3,Rt=72*3600*1e3,Ct="https://registry.npmjs.org/@ip-location-db/asn/latest",Dt="package/asn-ipv4-num.csv",xt=168*3600*1e3,Ue=60,Le=4e4,Bt=12,It=/^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/,$t=[[/facebook|meta platforms|fbcdn|instagram|whatsapp/i,"Facebook / Instagram","Social Media",!0],[/bytedance|tiktok|byteplus|byteoversea|ibytedtos|tiktokcdn/i,"TikTok","Social Media",!0],[/twitter|x corp|twimg/i,"X (Twitter)","Social Media",!0],[/youtube|googlevideo|ytimg/i,"YouTube","Video Streaming",!0],[/netflix|nflxvideo|nflxso/i,"Netflix","Video Streaming",!0],[/twitch|ttvnw/i,"Twitch","Video Streaming",!0],[/disney|bamtech|bamgrid/i,"Disney+","Video Streaming",!0],[/spotify|joox/i,"","Music Streaming",!0],[/valve|steam|riot games|riotgames|roblox|epic games|epicgames|garena|blizzard|activision|electronic arts|ubisoft|sony interactive|playstation|nintendo|mihoyo|cognosphere|hoyoverse|krafton|moonton|supercell|nexon|ncsoft|level infinite|netease game/i,"","Games",!0],[/shopee|lazada/i,"","Online Shopping",!0],[/discord/i,"Discord","Chat",!0],[/^line |line corp|line plus|ly corporation|naver|line-apps|\.line\.me/i,"LINE","Chat",!1],[/google|1e100\.net|gstatic/i,"Google","Google",!1],[/microsoft|msedge|windowsupdate|azure|msft|office|outlook|live\.com/i,"Microsoft","Microsoft / Windows",!1],[/zoom/i,"Zoom","Meeting",!1],[/apple|icloud|aaplimg/i,"Apple","Apple",!1],[/amazon|aws/i,"Amazon AWS","Cloud / CDN",!1],[/cloudflare|akamai|fastly|edgecast|edgio|cdn77|bunny|limelight|stackpath|cdnetworks|tencent|alibaba|taobao|datapacket|digitalocean|g-core|gcore|zscaler/i,"","Cloud / CDN",!1],[/advanced wireless|\bawn\b|awn-|sbn-|sbn\.co\.th|aisfibre|^ais |ais-/i,"AIS (cache/CDN \u0E43\u0E19\u0E44\u0E17\u0E22)","ISP \u0E44\u0E17\u0E22 / Cache",!1],[/triple t|3bb|jasmine|jastel/i,"3BB (cache/CDN \u0E43\u0E19\u0E44\u0E17\u0E22)","ISP \u0E44\u0E17\u0E22 / Cache",!1],[/true internet|truenet|true-|true move|totalaccess|total access|dtac/i,"True / dtac (cache/CDN \u0E43\u0E19\u0E44\u0E17\u0E22)","ISP \u0E44\u0E17\u0E22 / Cache",!1],[/national telecom|tot public|cat telecom|\bntplc\b/i,"NT (cache/CDN \u0E43\u0E19\u0E44\u0E17\u0E22)","ISP \u0E44\u0E17\u0E22 / Cache",!1],[/cs loxinfo|symphony|internet thailand|ntt/i,"","ISP \u0E44\u0E17\u0E22 / Cache",!1]],Mt=new Set(["co.th","ac.th","go.th","in.th","or.th","net.th","mi.th","com.sg","com.au","co.uk","co.jp","ne.jp","com.cn","com.hk","com.tw","com.my","com.vn","com.ph","co.id","co.kr","net.au","com.br"]),Ht=new kt.promises.Resolver({timeout:2500,tries:1});
function Z(e,t,o){return e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.setHeader("X-Content-Type-Options","nosniff"),e.status(t).end(JSON.stringify(o))}
function jt(e){let t=e.split(".").map(Number);
return(t[0]<<24>>>0)+(t[1]<<16)+(t[2]<<8)+t[3]}
function Q(e){let[t,o]=e.split(".").map(Number);
return t===10||t===127||t===0||t===172&&o>=16&&o<=31||t===192&&o===168||t===169&&o===254||t===100&&o>=64&&o<=127||t>=224}
function _e(e){let t=String(e||"").toLowerCase().replace(/\.$/,"").replace(/\.in-addr\.arpa$/,"").split(".").filter(Boolean);
if(t.length<2||t.every(n=>/^\d+$/.test(n)))return"";
let o=t.slice(-2).join(".");
return Mt.has(o)&&t.length>=3?t.slice(-3).join("."):o}
function we(e,t){for(let[o,n,r,a]of $t)if(e&&o.test(e)||t&&o.test(t))return{provider:n||t||_e(e),category:r,nonwork:a};
return{provider:t||_e(e)||"",category:t?"\u0E2D\u0E37\u0E48\u0E19 \u0E46":"\u0E44\u0E21\u0E48\u0E17\u0E23\u0E32\u0E1A",nonwork:!1}}
var se=null,ae=null;
function Pt(e,t){let o=0;
for(;o+512<=e.length;){let n=e.toString("utf8",o,o+100).replace(/\0[\s\S]*$/,"");
if(!n)break;
let r=e.toString("utf8",o+345,o+500).replace(/\0[\s\S]*$/,""),a=parseInt(e.toString("utf8",o+124,o+136).replace(/\0[\s\S]*$/,"").trim()||"0",8)||0,i=r?`${r}/${n}`:n;
if(o+=512,i===t)return e.subarray(o,o+a);
o+=Math.ceil(a/512)*512}
return null}
function Gt(e){let t=e.split(`\n`),o=new Uint32Array(t.length),n=new Uint32Array(t.length),r=new Uint32Array(t.length),a=[],i=new Map,l=0;
for(let u of t){if(!u)continue;
let m=u.indexOf(","),f=u.indexOf(",",m+1),s=u.indexOf(",",f+1);
if(s<0)continue;
let d=u.slice(s+1).trim();
d.startsWith('"')&&d.endsWith('"')&&(d=d.slice(1,-1).replace(/""/g,'"'));
let h=i.get(d);
h===void 0&&(h=a.length,a.push(d),i.set(d,h)),o[l]=Number(u.slice(0,m)),n[l]=Number(u.slice(m+1,f)),r[l]=h,l++}
return{starts:o.subarray(0,l),ends:n.subarray(0,l),idx:r.subarray(0,l),orgs:a,loadedAt:Date.now()}}
async function ie(){return se&&Date.now()-se.loadedAt<xt?se:(ae||(ae=(async()=>{let e=await(await fetch(Ct)).json(),t=Buffer.from(await(await fetch(e.dist.tarball)).arrayBuffer()),o=Pt(vt.gunzipSync(t),Dt);
if(!o)throw new Error("asn csv not found in package");
let n=Gt(o.toString("utf8"));
return n.version=e.version,se=n,n})().finally(()=>{ae=null})),ae)}
function be(e,t){if(!e)return"";
let o=jt(t),n=0,r=e.starts.length-1,a=-1;
for(;n<=r;){let i=n+r>>1;
e.starts[i]<=o?(a=i,n=i+1):r=i-1}
return a>=0&&e.ends[a]>=o?e.orgs[e.idx[a]]:""}
async function zt(e,t){let o;
try{return await Promise.race([e,new Promise((n,r)=>{o=setTimeout(()=>r(new Error("timeout")),t)})])}finally{clearTimeout(o)}}
async function Ut(e){try{let t=await zt(Ht.reverse(e),2500);
return t&&t[0]||""}catch{return""}}
async function Lt(){try{let e=await k(Ye,{access:"private"});
if(e&&e.stream){let t=JSON.parse(await new Response(e.stream).text());
if(t&&t.ips)return t}}catch(e){console.error("ptr cache read failed",e&&e.message)}
return{v:1,ips:{}}}
async function Yt(e,t,o){let n=new Array(e.length),r=0;
return await Promise.all(Array.from({length:Math.min(t,e.length)},async()=>{for(;r<e.length;){let a=r++;
n[a]=await o(e[a])}})),n}
async function Se(e,t){if(e.method!=="GET")return t.setHeader("Allow","GET"),Z(t,405,{error:"Method not allowed"});
if(e.query?.health==="1"){let f=null;
try{let s=await ie();
f={ranges:s.starts.length,version:s.version}}catch(s){f={error:s.message}}
return Z(t,200,{ok:!0,route:"ip-info",asn:f})}
let o=[...new Set(String(e.query?.ips||"").split(",").map(f=>f.trim()).filter(f=>It.test(f)))];
if(!o.length)return Z(t,400,{error:"ips=1.2.3.4,5.6.7.8 required"});
if(o.length>Ue)return Z(t,413,{error:`max ${Ue} ips per request`});
let n=o.filter(f=>!Q(f)),[r,a]=await Promise.all([ie().catch(f=>(console.error("asn db load failed",f&&f.message),null)),Lt()]),i=Date.now(),l=f=>f&&i-f.t<(f.ptr?Nt:Rt),u=n.filter(f=>!l(a.ips[f]));
if(u.length){let f=await Yt(u,Bt,async d=>[d,await Ut(d)]);
for(let[d,h]of f)a.ips[d]={ptr:h,t:i};
let s=Object.keys(a.ips);
s.length>Le&&s.sort((d,h)=>a.ips[d].t-a.ips[h].t).slice(0,s.length-Le).forEach(d=>delete a.ips[d]);
try{await C(Ye,JSON.stringify(a),{access:"private",allowOverwrite:!0,addRandomSuffix:!1,contentType:"application/json"})}catch(d){console.error("ptr cache write failed",d&&d.message)}}
let m={};
for(let f of o){if(Q(f)){m[f]={ip:f,ptr:"",domain:"",org:"",provider:"\u0E23\u0E30\u0E1A\u0E1A\u0E20\u0E32\u0E22\u0E43\u0E19",category:"Internal / LAN",nonwork:!1};
continue}
let s=a.ips[f]&&a.ips[f].ptr||"",d=be(r,f);
m[f]={ip:f,ptr:s,domain:_e(s),org:d,...we(s,d)}}
return Z(t,200,{results:m,ptrLookups:u.length,asnDb:r?r.version:null})}
var Jt=/^\d{4}-\d{2}-\d{2}$/,Ft=/^(\d{4}-\d{2}-\d{2})T(\d{2}):00$/,Wt=/^usage\/(\d{4}-\d{2}-\d{2})\.json$/,Ke=/^live\/(\d{4}-\d{2}-\d{2})\.json$/,Je=4*1024*1024,Vt=744,Fe=1048576,Ze={days:[0,1,2,3,4,5],dayNames:["\u0E08","\u0E2D","\u0E1E","\u0E1E\u0E24","\u0E28","\u0E2A"],start:"08:00",end:"17:00"};
function v(e,t,o){return e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.setHeader("X-Content-Type-Options","nosniff"),e.status(t).end(JSON.stringify(o))}
function Xt(e){let t=globalThis.__ENV.FORTIGATE_INGEST_TOKEN||"",o=String(e.headers.authorization||""),n=o.startsWith("Bearer ")?o.slice(7):"";
if(!t||!n)return!1;
let r=Buffer.from(t,"utf8"),a=Buffer.from(n,"utf8");
return r.length===a.length&&Kt(r,a)}
function Qe(e){if(!Jt.test(String(e||"")))return!1;
let t=new Date(`${e}T00:00:00Z`);
return!Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===e}
function We(e){let t=Ft.exec(String(e||""));
if(!t||!Qe(t[1]))return null;
let o=Number(t[2]);
return o>24?null:Date.parse(`${t[1]}T00:00:00Z`)/36e5+o}
var ce=e=>new Date(e*36e5).toISOString().slice(0,10),qe=e=>new Date(e*36e5).getUTCHours(),Ve=e=>`${ce(e)} ${String(qe(e)).padStart(2,"0")}:00`;
function Zt(e,t,o){let n=(new Date(`${e}T00:00:00Z`).getUTCDay()+6)%7;
return(o.days||[]).includes(n)&&t>=parseInt(o.start,10)&&t<parseInt(o.end,10)}
async function et(e){let t=await k(e,{access:"private"});
return t?JSON.parse(await new Response(t.stream).text()):null}
async function tt(e,t,o){let n=new Array(e.length),r=0;
return await Promise.all(Array.from({length:Math.min(t,e.length)},async()=>{for(;r<e.length;){let a=r++;
n[a]=await o(e[a])}})),n}
async function Te(e,t){let o=[],n;
do{let r=await M({prefix:e,limit:1e3,cursor:n});
for(let a of r.blobs||[]){let i=t.exec(a.pathname);
i&&o.push(i[1])}
n=r.hasMore?r.cursor:void 0}while(n);
return[...new Set(o)].sort()}
var Xe="\u0E2D\u0E37\u0E48\u0E19 \u0E46 (\u0E44\u0E21\u0E48\u0E21\u0E35\u0E23\u0E32\u0E22\u0E25\u0E30\u0E40\u0E2D\u0E35\u0E22\u0E14)";
function Qt(e,t){let o=String(e.date),n=s=>String(s).padStart(2,"0"),r={};
(e.activityByHour||[]).forEach(s=>{r[parseInt(String(s.hour),10)]=Number(s.bytes)||0});
let a=(s,d)=>{let h=[];
for(let c=s;c<=d;c++)h.push([c,r[c]||1]);
let E=h.reduce((c,[,p])=>c+p,0)||1;
return h.map(([c,p])=>[c,p/E])},i=s=>{let d=/^(\d{4}-\d{2}-\d{2}) (\d{2})/.exec(String(s||""));
return d?d[1]<o?0:d[1]>o?23:Number(d[2]):null},l=new Map,u=s=>{if(!l.has(s))if(Q(s))l.set(s,{name:"\u0E23\u0E30\u0E1A\u0E1A\u0E20\u0E32\u0E22\u0E43\u0E19",category:"Internal / LAN",nonwork:!1});else{let d=be(t,s),h=we("",d);
l.set(s,{name:h.provider||d||"\u0E44\u0E21\u0E48\u0E17\u0E23\u0E32\u0E1A",category:h.category,nonwork:!!h.nonwork})}
return l.get(s)},m={[Xe]:["\u0E2D\u0E37\u0E48\u0E19 \u0E46",!1]},f=[];
for(let s of e.devices||[]){let d=(s.ips||[]).filter(Boolean),h=s.internal===!0||s.internal!==!1&&(!!s.mac||d.some(y=>/^\d+\.\d+\.\d+\.\d+$/.test(y)&&Q(y))),E=Number(s.bytes)||0,c=i(s.first_seen),p=i(s.last_seen);
if(!h||!E||c==null||p==null||p<c)continue;
let b={};
for(let[y,T]of a(c,p)){let w=n(y);
b[w]=[Math.round(E*T),Math.round((Number(s.sessions)||0)*T),y===c?String(s.first_seen).slice(11,19):`${w}:00:00`,y===p?String(s.last_seen).slice(11,19):`${w}:59:59`]}
let _={},S=(y,T,w)=>{!b[y]||!w||(_[y]=_[y]||{},_[y][T]=(_[y][T]||0)+w)},A=0;
for(let y of s.activities||[]){let T=y.destination_ip,w=Number(y.bytes)||0;
if(!T||!w||!/^\d+\.\d+\.\d+\.\d+$/.test(T))continue;
let g=u(T);
m[g.name]=[g.category,g.nonwork];
let O=Math.max(c,i(y.first_seen)??c),R=Math.min(p,i(y.last_seen)??p);
for(let[F,W]of a(O,Math.max(O,R)))S(n(F),g.name,Math.round(w*W));
A+=w}
if(E>A)for(let[y,T]of a(c,p))S(n(y),Xe,Math.round((E-A)*T));
f.push({k:s.tracking_key||s.mac||d[0],mac:s.mac||null,ips:d.slice(0,10),hosts:(s.hostnames||[]).slice(0,5),h:b,p:_,b:{}})}
return{schema:"hourly-usage",version:1,legacy:!0,date:o,first:e.start?`${o} ${e.start}`:"",last:e.end?`${o} ${e.end}`:"",lines:e.logLinesRead||0,complete:!1,generatedAt:e.lastUpdated,workHours:Ze,providers:m,devices:f}}
async function qt(e){let t=null;
try{t=await ie()}catch(o){console.error("asn load failed:",o&&o.message)}
return tt(e,4,async o=>{try{let n=await et(`live/${o}.json`);
return n&&Array.isArray(n.devices)?Qt({...n,date:o},t):null}catch(n){return console.error("legacy read failed:",o,n&&n.message),null}})}
function eo(e,t,o,n,r,a){let i=new Map(o.filter(Boolean).map(c=>[c.date,c])),l=[...i.values()].sort((c,p)=>String(p.date).localeCompare(String(c.date)))[0],u=l&&l.workHours||Ze,m={};
i.forEach(c=>Object.assign(m,c.providers||{}));
let f=new Map,s=new Map;
for(let c=e;c<t;c++){let p=ce(c),b=i.get(p);
if(!b)continue;
let _=qe(c),S=String(_).padStart(2,"0"),A=Zt(p,_,u);
for(let y of b.devices||[]){let T=y.h&&y.h[S],w=y.b&&y.b[S];
if(!T&&!w)continue;
let g=f.get(y.k);
if(g||(g={tracking_key:y.k,mac:y.mac||null,ips:new Set,hostnames:new Set,bytes:0,sessions:0,work_bytes:0,off_hours_bytes:0,off_hours_sessions:0,off_hours_first:"",off_hours_last:"",first_seen:"",last_seen:"",nonwork_bytes:0,nonwork_off_hours_bytes:0,providers:new Map,blocked:new Map,hourly:[],nw_min:[]},f.set(y.k,g)),(y.ips||[]).forEach(O=>g.ips.add(O)),(y.hosts||[]).forEach(O=>g.hostnames.add(O)),y.fp&&Object.keys(y.fp).length&&(g.device_info={...g.device_info||{},...y.fp}),T){let[O,R,F,W]=T,L=`${p} ${F||`${S}:00:00`}`,j=`${p} ${W||`${S}:59:59`}`;
g.bytes+=O,g.sessions+=R,g.hourly.push({t:`${p} ${S}:00`,bytes:O}),(!g.first_seen||L<g.first_seen)&&(g.first_seen=L),j>g.last_seen&&(g.last_seen=j),A?g.work_bytes+=O:(g.off_hours_bytes+=O,g.off_hours_sessions+=R,(!g.off_hours_first||L<g.off_hours_first)&&(g.off_hours_first=L),j>g.off_hours_last&&(g.off_hours_last=j));
let Y=y.m&&y.m[S]||{};
for(let[K,X]of Object.entries(y.p&&y.p[S]||{})){let[wt,De]=m[K]||["\u0E2D\u0E37\u0E48\u0E19 \u0E46",!1],P=Y[K],fe=P&&P[1]?`${p} ${P[1]}:00`:L,de=P&&P[2]?`${p} ${P[2]}:59`:j,B=g.providers.get(K);
B||(B={name:K,category:wt,nonwork:!!De,bytes:0,off_hours_bytes:0,first_seen:fe,last_seen:de,minutes:0},g.providers.set(K,B)),B.bytes+=X,P&&(B.minutes=(B.minutes||0)+(Number(P[0])||0)),fe<B.first_seen&&(B.first_seen=fe),de>B.last_seen&&(B.last_seen=de),A||(B.off_hours_bytes+=X),De&&(g.nonwork_bytes+=X,A||(g.nonwork_off_hours_bytes+=X)),s.set(K,(s.get(K)||0)+X)}}
for(let[O,R]of Object.entries(y.m&&y.m[S]||{}))Array.isArray(R)&&g.nw_min.push([`${p} ${S}:00`,O,Number(R[0])||0,R[1]||"",R[2]||"",Number(R[3])||0]);
for(let[O,R]of Object.entries(w||{})){let[F="",W="",L=""]=O.split("\t"),j=`${F}\t${W}`,Y=g.blocked.get(j);
Y||(Y={host:F,category:W,action:L,count:0,off_hours_count:0},g.blocked.set(j,Y)),Y.count+=R,A||(Y.off_hours_count+=R)}}}
let d={bytes:0,work_bytes:0,off_hours_bytes:0,nonwork_bytes:0,nonwork_off_hours_bytes:0},h=[...f.values()].map(c=>{let p=[...c.providers.values()].sort((_,S)=>S.bytes-_.bytes),b=[...c.blocked.values()].sort((_,S)=>S.count-_.count);
return Object.keys(d).forEach(_=>{d[_]+=c[_]}),{tracking_key:c.tracking_key,mac:c.mac,ips:[...c.ips].slice(0,10),hostnames:[...c.hostnames].slice(0,10),device_info:c.device_info||{},bytes:c.bytes,sessions:c.sessions,work_bytes:c.work_bytes,first_seen:c.first_seen,last_seen:c.last_seen,off_hours_bytes:c.off_hours_bytes,off_hours_sessions:c.off_hours_sessions,off_hours_first:c.off_hours_first,off_hours_last:c.off_hours_last,nonwork_bytes:c.nonwork_bytes,nonwork_off_hours_bytes:c.nonwork_off_hours_bytes,nonwork_providers:p.filter(_=>_.nonwork).slice(0,20),top_providers:p.slice(0,15),blocked:b.slice(0,30),blocked_count:b.reduce((_,S)=>_+S.count,0),hourly:c.hourly,nonwork_minutes:c.nw_min}}).sort((c,p)=>p.nonwork_bytes+p.off_hours_bytes-(c.nonwork_bytes+c.off_hours_bytes)||p.bytes-c.bytes),E={};
for(let c=Math.floor(e/24)*24;c<t;c+=24){let p=ce(c),b=i.get(p);
E[p]=b?{hourly:!0,approx:!!b.legacy,first:b.first,last:b.last,lines:b.lines,complete:!!b.complete,generatedAt:b.generatedAt}:{hourly:!1,legacy:n.has(p)}}
return{reportType:"range-usage",schemaVersion:1,windowStart:Ve(e),windowEnd:Ve(t),hours:t-e,generatedAt:new Date().toISOString(),workHours:u,dataCoverage:E,classification:l&&l.classification||"",thresholds:{offHoursBytes:r,nonworkBytes:a},totals:{people:h.length,...d,off_hours_people:h.filter(c=>c.off_hours_bytes>=r).length,nonwork_people:h.filter(c=>c.nonwork_bytes>=a).length},providers:[...s.entries()].sort((c,p)=>p[1]-c[1]).slice(0,40).map(([c,p])=>({name:c,bytes:p,category:(m[c]||[""])[0],nonwork:!!(m[c]||[])[1]})),people:h}}
async function Ee(e,t){if(e.method==="GET")try{if(e.query?.health==="1")return v(t,200,{ok:!0,route:"usage",blobConfigured:!!globalThis.__ENV.BLOB_READ_WRITE_TOKEN});
if(e.query?.dates==="1"){let[s,d]=await Promise.all([Te("usage/",Wt),Te("live/",Ke)]);
return v(t,200,{dates:s,legacyDates:d.filter(h=>!s.includes(h))})}
let o=We(e.query?.start),n=We(e.query?.end);
if(o==null||n==null)return v(t,400,{error:"start / end \u0E15\u0E49\u0E2D\u0E07\u0E40\u0E1B\u0E47\u0E19 YYYY-MM-DDTHH:00"});
if(n<=o)return v(t,400,{error:"\u0E40\u0E27\u0E25\u0E32\u0E2A\u0E34\u0E49\u0E19\u0E2A\u0E38\u0E14\u0E15\u0E49\u0E2D\u0E07\u0E2B\u0E25\u0E31\u0E07\u0E40\u0E27\u0E25\u0E32\u0E40\u0E23\u0E34\u0E48\u0E21"});
if(n-o>Vt)return v(t,400,{error:"\u0E40\u0E25\u0E37\u0E2D\u0E01\u0E0A\u0E48\u0E27\u0E07\u0E44\u0E14\u0E49\u0E44\u0E21\u0E48\u0E40\u0E01\u0E34\u0E19 31 \u0E27\u0E31\u0E19"});
let r=Math.max(0,Number(e.query?.offMb??5))*Fe,a=Math.max(0,Number(e.query?.nwMb??1))*Fe,i=[];
for(let s=Math.floor(o/24)*24;s<n;s+=24)i.push(ce(s));
let[l,u]=await Promise.all([tt(i,8,s=>et(`usage/${s}.json`).catch(()=>null)),Te("live/",Ke).catch(()=>[])]),m=new Set(u),f=i.filter((s,d)=>!l[d]&&m.has(s));
if(f.length&&e.query?.legacy!=="0"){let s=await qt(f);
f.forEach((d,h)=>{s[h]&&(l[i.indexOf(d)]=s[h])})}
return v(t,200,eo(o,n,l,m,r,a))}catch(o){return console.error("usage report failed:",o),v(t,500,{error:"\u0E2A\u0E23\u0E49\u0E32\u0E07\u0E23\u0E32\u0E22\u0E07\u0E32\u0E19\u0E44\u0E21\u0E48\u0E2A\u0E33\u0E40\u0E23\u0E47\u0E08"})}
if(e.method!=="POST")return t.setHeader("Allow","GET, POST"),v(t,405,{error:"Method not allowed"});
if(!Xt(e))return v(t,401,{error:"Unauthorized"});
try{if(Number(e.headers["content-length"]||0)>Je)return v(t,413,{error:"\u0E40\u0E01\u0E34\u0E19 4 MiB"});
let o=e.body&&typeof e.body=="object"?e.body:{};
if(o.schema!=="hourly-usage"||!Qe(o.date)||!Array.isArray(o.devices))return v(t,400,{error:"Invalid hourly-usage payload"});
if(o.devices.length>5e3)return v(t,413,{error:"Too many devices"});
let n=JSON.stringify({...o,receivedAt:new Date().toISOString()});
if(Buffer.byteLength(n,"utf8")>Je)return v(t,413,{error:"\u0E40\u0E01\u0E34\u0E19 4 MiB"});
let r=await C(`usage/${o.date}.json`,n,{access:"private",addRandomSuffix:!1,allowOverwrite:!0,contentType:"application/json"});
return v(t,200,{ok:!0,date:o.date,devices:o.devices.length,pathname:r.pathname})}catch(o){return console.error("usage write failed:",o),v(t,500,{error:"Could not save usage data"})}}
import{timingSafeEqual as to}from"node:crypto";
var rt="mapping/owners.json",ot=1024*1024,oo=5e3,nt={"9c:c7:d3:f2:d5:d2":{owner_name:"\u0E1B\u0E31\u0E0D\u0E0D\u0E32\u0E01\u0E23 \u0E0A\u0E30\u0E2D\u0E38\u0E48\u0E21\u0E1B\u0E23\u0E30\u0E42\u0E04\u0E19",employee_id:"RDC0783"}};
function H(e,t,o){return e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.setHeader("X-Content-Type-Options","nosniff"),e.status(t).end(JSON.stringify(o))}
function no(e){let t=globalThis.__ENV.FORTIGATE_INGEST_TOKEN||"",o=String(e.headers.authorization||""),n=o.startsWith("Bearer ")?o.slice(7):"";
if(!t||!n)return!1;
let r=Buffer.from(t,"utf8"),a=Buffer.from(n,"utf8");
return r.length===a.length&&to(r,a)}
function Ae(e){let t=String(e??"").replace(/[^0-9a-f]/gi,"").toLowerCase();
return t.length===12?t.match(/../g).join(":"):""}
function le(e,t){return String(e??"").replace(/[\u0000-\u001f\u007f]/g,"").trim().slice(0,t)}
async function ro(e){let t=e.body;
if(t==null){let o=[],n=0;
for await(let r of e){if(n+=r.length,n>ot)throw new Error("too_large");
o.push(r)}
t=Buffer.concat(o).toString("utf8")}
if(Buffer.isBuffer(t)&&(t=t.toString("utf8")),typeof t=="string"){if(Buffer.byteLength(t)>ot)throw new Error("too_large");
return JSON.parse(t)}
return t}
function so(e){let t={},o=(n,r,a)=>{let i=Ae(n),l=le(r,120),u=le(a,40);
i&&(l||u)&&(t[i]={owner_name:l,employee_id:u})};
if(Array.isArray(e?.rows))for(let n of e.rows)o(n?.mac,n?.owner_name,n?.employee_id);else if(e?.owners&&typeof e.owners=="object")for(let[n,r]of Object.entries(e.owners))o(n,r?.owner_name,r?.employee_id);
return t}
async function ao(){try{let e=await k(rt,{access:"private"});
if(e&&e.stream)return JSON.parse(await new Response(e.stream).text())}catch(e){console.error("owners read failed",e&&e.message)}
return{updatedAt:null,count:Object.keys(nt).length,owners:nt,source:"seed"}}
async function Oe(e,t){if(e.method==="GET"){if(e.query?.health==="1")return H(t,200,{ok:!0,route:"owners",blobConfigured:!!globalThis.__ENV.BLOB_READ_WRITE_TOKEN,ingestTokenConfigured:!!globalThis.__ENV.FORTIGATE_INGEST_TOKEN});
let o=await ao();
try{let n=await k("config/owner-aliases.json",{access:"private"}),r=n&&n.stream?JSON.parse(await new Response(n.stream).text()):null,a={...o.owners||{}},i=0;
for(let[l,u]of Object.entries(r&&r.aliases||{})){let m=Ae(l);
if(!m||a[m]||!u)continue;
let f=le(u.owner_name,120),s=le(u.employee_id,40);
!f&&!s||(a[m]={owner_name:f,employee_id:s,alias_of:Ae(u.alias_of)||""},i++)}
return H(t,200,{...o,owners:a,aliases:i})}catch(n){return console.error("owner aliases read failed",n&&n.message),H(t,200,o)}}
if(e.method==="POST"){if(!no(e))return H(t,401,{ok:!1,error:"unauthorized"});
let o;
try{o=await ro(e)}catch(i){let l=i&&i.message==="too_large";
return H(t,l?413:400,{ok:!1,error:l?"body_too_large":"invalid_json"})}
let n=so(o),r=Object.keys(n).length;
if(r===0)return H(t,400,{ok:!1,error:"no_valid_rows"});
if(r>oo)return H(t,413,{ok:!1,error:"too_many_rows"});
let a=JSON.stringify({updatedAt:new Date().toISOString(),count:r,owners:n});
return await C(rt,a,{access:"private",allowOverwrite:!0,addRandomSuffix:!1,contentType:"application/json"}),H(t,200,{ok:!0,count:r})}
return t.setHeader("Allow","GET, POST"),H(t,405,{ok:!1,error:"method_not_allowed"})}
var st=/^reports\/(\d{4}-\d{2}-\d{2})-mac-(\d+)\.json$/;
function V(e,t,o){e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.setHeader("X-Content-Type-Options","nosniff"),e.status(t).end(JSON.stringify(o))}
async function io(e){let{blobs:t}=await M({prefix:`reports/${e}-mac-`,limit:100});
return(t||[]).filter(n=>st.test(n.pathname)).sort((n,r)=>Number(r.uploadedAt||0)-Number(n.uploadedAt||0))[0]||null}
async function ke(e,t){if(e.method!=="GET")return t.setHeader("Allow","GET"),V(t,405,{error:"Method not allowed"});
try{let o=String(e.query?.date||"");
if(o){if(!/^\d{4}-\d{2}-\d{2}$/.test(o))return V(t,400,{error:"Invalid date"});
let a=await io(o);
if(!a)return V(t,404,{error:"Report not found",date:o});
let i=await k(a.pathname,{access:"private"});
if(!i)return V(t,404,{error:"Report not found",date:o});
let l=await new Response(i.stream).text();
return t.setHeader("Content-Type","application/json; charset=utf-8"),t.setHeader("Cache-Control","private, no-store, max-age=0"),t.setHeader("X-Content-Type-Options","nosniff"),t.status(200).end(l)}
let{blobs:n}=await M({prefix:"reports/",limit:1e3}),r=new Map;
for(let a of n||[]){let i=st.exec(a.pathname);
if(!i)continue;
let l=i[1],u=r.get(l);
(!u||Number(a.uploadedAt||0)>Number(u.uploadedAt||0))&&r.set(l,a)}
return V(t,200,{dates:[...r.keys()].sort((a,i)=>i.localeCompare(a)),count:r.size,storage:"private"})}catch(o){return console.error("FortiGate report read failed:",o),V(t,500,{error:"Could not read reports from private storage"})}}
var co=/^\d{4}-\d{2}-\d{2}$/,at=366;
function z(e,t,o){return e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.setHeader("X-Content-Type-Options","nosniff"),e.status(t).end(JSON.stringify(o))}
function it(e){if(!co.test(String(e||"")))return!1;
let t=new Date(`${e}T00:00:00Z`);
return!Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===e}
var D=e=>Number(e)||0;
async function ve(e,t){if(e.method!=="GET")return t.setHeader("Allow","GET"),z(t,405,{error:"Method not allowed"});
if(e.query?.health==="1")return z(t,200,{ok:!0,route:"history",supabaseConfigured:G()});
if(!G())return z(t,503,{error:"\u0E22\u0E31\u0E07\u0E44\u0E21\u0E48\u0E44\u0E14\u0E49\u0E15\u0E31\u0E49\u0E07\u0E04\u0E48\u0E32 Supabase (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY)"});
let o=String(e.query?.from||""),n=String(e.query?.to||""),r=e.query?.key?String(e.query.key).slice(0,100):null;
if(!it(o)||!it(n))return z(t,400,{error:"from / to \u0E15\u0E49\u0E2D\u0E07\u0E40\u0E1B\u0E47\u0E19 YYYY-MM-DD"});
if(n<o)return z(t,400,{error:"\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E2A\u0E34\u0E49\u0E19\u0E2A\u0E38\u0E14\u0E15\u0E49\u0E2D\u0E07\u0E44\u0E21\u0E48\u0E01\u0E48\u0E2D\u0E19\u0E27\u0E31\u0E19\u0E17\u0E35\u0E48\u0E40\u0E23\u0E34\u0E48\u0E21"});
let a=(Date.parse(n)-Date.parse(o))/864e5+1;
if(a>at)return z(t,400,{error:`\u0E40\u0E25\u0E37\u0E2D\u0E01\u0E0A\u0E48\u0E27\u0E07\u0E44\u0E14\u0E49\u0E44\u0E21\u0E48\u0E40\u0E01\u0E34\u0E19 ${at} \u0E27\u0E31\u0E19`});
try{let[i,l,u]=await Promise.all([r?Promise.resolve(null):oe("history_summary",{p_from:o,p_to:n}),oe("history_providers",{p_from:o,p_to:n,p_key:r,p_limit:40}),oe("history_daily",{p_from:o,p_to:n,p_key:r})]),m=(i||[]).map(s=>({tracking_key:s.tracking_key,mac:s.mac,active_days:D(s.active_days),bytes:D(s.bytes),work_bytes:D(s.work_bytes),off_hours_bytes:D(s.off_hours_bytes),sessions:D(s.sessions),nonwork_bytes:D(s.nonwork_bytes),nonwork_off_hours_bytes:D(s.nonwork_off_hours_bytes),first_day:s.first_day,last_day:s.last_day})),f=m.reduce((s,d)=>(["bytes","work_bytes","off_hours_bytes","nonwork_bytes","nonwork_off_hours_bytes"].forEach(h=>{s[h]+=d[h]}),s),{bytes:0,work_bytes:0,off_hours_bytes:0,nonwork_bytes:0,nonwork_off_hours_bytes:0});
return z(t,200,{reportType:"history",from:o,to:n,days:a,key:r,generatedAt:new Date().toISOString(),totals:{people:m.length,...f},people:m,providers:(l||[]).map(s=>({name:s.provider,category:s.category,nonwork:!!s.nonwork,bytes:D(s.bytes),devices:D(s.devices)})),daily:(u||[]).map(s=>({day:s.day,devices:D(s.devices),bytes:D(s.bytes),off_hours_bytes:D(s.off_hours_bytes)}))})}catch(i){return console.error("history query failed:",i&&i.message),z(t,500,{error:"\u0E14\u0E36\u0E07\u0E02\u0E49\u0E2D\u0E21\u0E39\u0E25\u0E22\u0E49\u0E2D\u0E19\u0E2B\u0E25\u0E31\u0E07\u0E44\u0E21\u0E48\u0E2A\u0E33\u0E40\u0E23\u0E47\u0E08"})}}
import{timingSafeEqual as lo}from"node:crypto";
var uo=/^\d{4}-\d{2}-\d{2}$/,ct=4*1024*1024;
function I(e,t,o){return e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.setHeader("X-Content-Type-Options","nosniff"),e.status(t).end(JSON.stringify(o))}
function fo(e){let t=globalThis.__ENV.FORTIGATE_INGEST_TOKEN||"",o=String(e.headers.authorization||""),n=o.startsWith("Bearer ")?o.slice(7):"";
if(!t||!n)return!1;
let r=Buffer.from(t,"utf8"),a=Buffer.from(n,"utf8");
return r.length===a.length&&lo(r,a)}
function po(e){if(!uo.test(String(e||"")))return!1;
let t=new Date(`${e}T00:00:00Z`);
return!Number.isNaN(t.getTime())&&t.toISOString().slice(0,10)===e}
async function Ne(e,t){if(e.method==="GET"&&e.query?.health==="1")return I(t,200,{ok:!0,route:"daily-report",blobConfigured:!!globalThis.__ENV.BLOB_READ_WRITE_TOKEN,ingestTokenConfigured:!!globalThis.__ENV.FORTIGATE_INGEST_TOKEN});
if(e.method!=="POST")return t.setHeader("Allow","GET, POST"),I(t,405,{error:"Method not allowed"});
if(!fo(e))return I(t,401,{error:"Unauthorized"});
try{if(Number(e.headers["content-length"]||0)>ct)return I(t,413,{error:"Report exceeds 4 MiB limit"});
let n=e.body&&typeof e.body=="object"?e.body:{};
if(n.reportType!=="daily-usage"||!Array.isArray(n.people))return I(t,400,{error:"Invalid daily report schema"});
if(!po(n.date))return I(t,400,{error:"date must be YYYY-MM-DD"});
if(n.people.length>5e3)return I(t,413,{error:"Too many rows"});
let r={...n,uploadedAt:new Date().toISOString()},a=JSON.stringify(r);
if(Buffer.byteLength(a,"utf8")>ct)return I(t,413,{error:"Serialized report exceeds 4 MiB limit"});
let i=`reports/${n.date}-mac-${Date.now()}.json`;
return await C(i,a,{access:"private",addRandomSuffix:!1,allowOverwrite:!0,contentType:"application/json"}),I(t,200,{ok:!0,date:n.date,people:n.people.length,pathname:i})}catch(o){return console.error("Daily report write failed:",o),I(t,500,{error:"Could not save daily report"})}}
import{timingSafeEqual as ho}from"node:crypto";
var lt=/^\d{4}-\d{2}-\d{2}$/,ut=7;
function U(e,t,o){return e.setHeader("Content-Type","application/json; charset=utf-8"),e.setHeader("Cache-Control","private, no-store, max-age=0"),e.status(t).end(JSON.stringify(o))}
function ft(e,t="FORTIGATE_INGEST_TOKEN"){let o=globalThis.__ENV[t]||"",n=String(e.headers.authorization||""),r=n.startsWith("Bearer ")?n.slice(7):"";
if(!o||!r)return!1;
let a=Buffer.from(o,"utf8"),i=Buffer.from(r,"utf8");
return a.length===i.length&&ho(a,i)}
async function dt(e){let t=await k(e,{access:"private"});
return t?JSON.parse(await new Response(t.stream).text()):null}
async function Re(e,t){if(e.method==="GET"&&e.query?.health==="1")return U(t,200,{ok:!0,route:"sync-supabase",supabaseConfigured:G(),cronConfigured:!!globalThis.__ENV.CRON_SECRET});
let o,n;
if(e.method==="GET"){if(!ft(e,"CRON_SECRET"))return U(t,401,{error:"Unauthorized"});
let i=me().date;
o=new Date(Date.parse(`${i}T00:00:00Z`)-864e5).toISOString().slice(0,10),n=i}else if(e.method==="POST"){if(!ft(e))return U(t,401,{error:"Unauthorized"});
o=String(e.query?.from||""),n=String(e.query?.to||o)}else return t.setHeader("Allow","GET, POST"),U(t,405,{error:"Method not allowed"});
if(!G())return U(t,503,{error:"Supabase not configured"});
if(!lt.test(o)||!lt.test(n)||n<o)return U(t,400,{error:"from / to must be YYYY-MM-DD"});
let r=[];
for(let i=Date.parse(`${o}T00:00:00Z`);i<=Date.parse(`${n}T00:00:00Z`);i+=864e5)r.push(new Date(i).toISOString().slice(0,10));
if(r.length>ut)return U(t,400,{error:`max ${ut} days per call`});
let a=[];
for(let i of r){let l={date:i};
try{let u=await dt(`usage/${i}.json`).catch(()=>null);
l.usage=u?await ne(u,"all"):"not found";
let{blobs:m}=await M({prefix:`reports/${i}-mac-`,limit:100}),f=(m||[]).sort((s,d)=>new Date(d.uploadedAt)-new Date(s.uploadedAt))[0];
l.report=f?await re(await dt(f.pathname)):"not found"}catch(u){l.error=String(u&&u.message||u).slice(0,200)}
a.push(l)}
return U(t,200,{ok:!0,results:a})}
var mo={live:ge,usage:Ee,owners:Oe,reports:ke,history:ve,"daily-report":Ne,"ip-info":Se,"sync-supabase":Re},pt=["https://omakase01.github.io","http://localhost:8080"],ht={"known-devices":"config/known-devices.json","report-roles":"config/report-roles.json","owner-aliases":"config/owner-aliases.json"},go=7,x=e=>Deno.env.get(e)||"",yt=Deno.env.get("FORTIGATE_INGEST_TOKEN")||crypto.randomUUID()+crypto.randomUUID();
Deno.env.get("FORTIGATE_INGEST_TOKEN")||(globalThis.__ENV.FORTIGATE_INGEST_TOKEN=yt);
function q(e){let t=e.headers.get("origin")||"";
return{"Access-Control-Allow-Origin":pt.includes(t)?t:pt[0],"Access-Control-Allow-Headers":"authorization, content-type, x-client-info, apikey","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Max-Age":"86400",Vary:"Origin"}}
function $(e,t,o){return new Response(JSON.stringify(o),{status:t,headers:{...q(e),"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store, max-age=0"}})}
function ee(e,t){let o=ue.from(e,"utf8"),n=ue.from(t,"utf8");
return o.length===n.length&&yo(o,n)}
var mt=e=>{let t=e.headers.get("authorization")||"";
return t.startsWith("Bearer ")?t.slice(7):""};
async function gt(e){let t=await crypto.subtle.importKey("raw",new TextEncoder().encode(`${Ce()}|${x("SUPABASE_SERVICE_ROLE_KEY")}`),{name:"HMAC",hash:"SHA-256"},!1,["sign"]),o=new Uint8Array(await crypto.subtle.sign("HMAC",t,new TextEncoder().encode(e)));
return ue.from(o).toString("base64url")}
async function _o(){let e=Date.now()+go*864e5;
return{token:`${e}.${await gt(String(e))}`,exp:e}}
async function wo(e){if(!Ce())return!1;
let[t,o]=e.split(".");
return!t||!o||!/^\d+$/.test(t)||Number(t)<Date.now()?!1:ee(o,await gt(t))}
var _t=async e=>ue.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(e)))).toString("hex");
async function bo(e){let t=mt(e);
if(!t)return!1;
if(x("FORTIGATE_INGEST_TOKEN")&&!x("FORTIGATE_INGEST_TOKEN_SHA256")&&ee(t,x("FORTIGATE_INGEST_TOKEN")))return!0;
let o=x("FORTIGATE_INGEST_TOKEN_SHA256").toLowerCase();
return!!o&&ee(await _t(t),o)}
async function So(e){if(x("DASHBOARD_PASSWORD"))return ee(e,x("DASHBOARD_PASSWORD"));
let t=x("DASHBOARD_PASSWORD_SHA256").toLowerCase();
return!!t&&ee(await _t(e),t)}
var Ce=()=>x("DASHBOARD_PASSWORD")||x("DASHBOARD_PASSWORD_SHA256");
async function To(e,t,o,n){let r={};
t.headers.forEach((s,d)=>{r[d.toLowerCase()]=s}),r.authorization=n?`Bearer ${yt}`:"";
let a;
if(t.method==="POST"){let s=await t.text();
if(r["content-length"]=String(new TextEncoder().encode(s).length),(r["content-type"]||"").includes("json"))try{a=JSON.parse(s)}catch{a=s}else a=s}
let i={method:t.method,headers:r,query:Object.fromEntries(o.searchParams),body:a,url:o.pathname+o.search},l=200,u={},m="",f={setHeader(s,d){return u[s]=String(d),f},status(s){return l=s,f},end(s){return m=s??"",f},json(s){return u["Content-Type"]="application/json; charset=utf-8",m=JSON.stringify(s),f}};
return await e(i,f),{status:l,headers:u,body:m,parsed:a}}
Deno.serve(async e=>{if(e.method==="OPTIONS")return new Response("ok",{headers:q(e)});
let t=new URL(e.url),o=t.pathname.replace(/^.*?\/api\/?/,"").replace(/\/+$/,"");
try{if(o===""||o==="health")return $(e,200,{ok:!0,service:"rsm-network-api",ingestTokenConfigured:!!(x("FORTIGATE_INGEST_TOKEN")||x("FORTIGATE_INGEST_TOKEN_SHA256")),dashboardPasswordConfigured:!!Ce()});
if(o==="auth/login"){if(e.method!=="POST")return $(e,405,{error:"Method not allowed"});
let{password:l}=await e.json().catch(()=>({password:""}));
return await new Promise(u=>setTimeout(u,600)),await So(String(l||""))?$(e,200,await _o()):$(e,401,{error:"\u0E23\u0E2B\u0E31\u0E2A\u0E1C\u0E48\u0E32\u0E19\u0E44\u0E21\u0E48\u0E16\u0E39\u0E01\u0E15\u0E49\u0E2D\u0E07"})}
let n=await bo(e),r=n||await wo(mt(e));
if(o==="config"){if(e.method==="GET"){let l=ht[t.searchParams.get("name")||""];
if(!l)return $(e,404,{error:"Unknown config"});
let u=await k(l),m=u?await new Response(u.stream).text():"{}";
return new Response(m,{headers:{...q(e),"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store"}})}
if(e.method==="POST"){if(!n)return $(e,401,{error:"Unauthorized"});
let l=ht[t.searchParams.get("name")||""];
if(!l)return $(e,404,{error:"Unknown config"});
let u=await e.text();
return JSON.parse(u),await C(l,u,{contentType:"application/json"}),$(e,200,{ok:!0,path:l})}}
if(o==="live"&&e.method==="GET"&&t.searchParams.get("date")&&(e.headers.get("accept-encoding")||"").includes("gzip")){let l=t.searchParams.get("date")||"";
if(/^\d{4}-\d{2}-\d{2}$/.test(l)){let u=await Be(`live/${l}.json`);
if(u)return new Response(u.bytes,{headers:{...q(e),"Content-Type":"application/json; charset=utf-8","Content-Encoding":"gzip","Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"}})}}
let a=mo[o];
if(!a)return $(e,404,{error:"Not found",route:o});
let i=await To(a,e,t,n);
if(e.method==="POST"&&i.status===200&&i.parsed&&typeof i.parsed=="object"){let l=i.parsed;
try{o==="usage"&&await ne(l,l.complete?"all":"recent"),o==="daily-report"&&await re({...l,uploadedAt:new Date().toISOString()})}catch(u){console.error("history sync failed",u?.message)}}
return new Response(i.body,{status:i.status,headers:{...q(e),"Content-Type":"application/json; charset=utf-8",...i.headers}})}catch(n){return console.error("api error",o,n?.message),$(e,500,{error:"Server error"})}});