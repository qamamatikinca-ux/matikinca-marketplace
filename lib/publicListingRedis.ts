// Server-side public catalogue cache. Never import into a client component.
const MAX_BYTES=256*1024;
const TTL_SECONDS=10;
const TIMEOUT_MS=450;
const KEY_PREFIX="loadlink:public:job-listings:v1:";
let retryAfter=0;
function config(){
 if(typeof window!=="undefined")return null;
 const raw=process.env.UPSTASH_REDIS_REST_URL||"",token=process.env.UPSTASH_REDIS_REST_TOKEN||"";
 if(!token||!raw)return null;
 try{const url=new URL(raw);if(url.protocol!=="https:"||!url.hostname.endsWith(".upstash.io")||url.username||url.password||url.pathname!=="/"||url.search||url.hash)return null;return {url:url.origin,token};}catch{return null;}
}
function key(){return KEY_PREFIX+(process.env.VERCEL_ENV==="production"?"production":"preview");}
async function command(args:(string|number)[]):Promise<unknown>{
 const c=config();if(!c||Date.now()<retryAfter)return null;
 try{
  const response=await fetch(c.url,{method:"POST",cache:"no-store",redirect:"error",headers:{Authorization:"Bearer "+c.token,"Content-Type":"application/json"},body:JSON.stringify(args),signal:AbortSignal.timeout(TIMEOUT_MS)});
  if(!response.ok)throw Error("Cache unavailable");
  const text=await response.text();if(Buffer.byteLength(text,"utf8")>MAX_BYTES*2)throw Error("Cache response too large");
  const payload=JSON.parse(text);if(payload.error||!Object.hasOwn(payload,"result"))throw Error("Cache unavailable");return payload.result;
 }catch{retryAfter=Date.now()+60_000;return null;}
}
export async function readPublicListingCache():Promise<unknown>{
 const value=await command(["GET",key()]);
 if(typeof value!=="string"||Buffer.byteLength(value,"utf8")>MAX_BYTES)return null;
 try{return JSON.parse(value)}catch{return null}
}
export async function writePublicListingCache(value:unknown):Promise<void>{
 try{
  const json=JSON.stringify(value);
  // Private/signed media links must never be copied into a shared cache.
  if(!json||Buffer.byteLength(json,"utf8")>MAX_BYTES||/\/storage\/v1\/object\/sign\/|[?&](?:token|signature|x-amz-signature)=/i.test(json))return;
  await command(["SET",key(),json,"EX",TTL_SECONDS]);
 }catch{/* Redis is an optional acceleration layer, not a dependency. */}
}
