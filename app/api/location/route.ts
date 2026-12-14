import {createClient} from "@supabase/supabase-js";
import {NextRequest,NextResponse} from "next/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
function coords(v:unknown):v is {latitude:number;longitude:number}{if(!v||typeof v!=="object")return false;const p=v as Record<string,unknown>;return typeof p.latitude==="number"&&typeof p.longitude==="number"&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&p.latitude>=-35&&p.latitude<=-22&&p.longitude>=16&&p.longitude<=33;}
export async function GET(){return reply({available:!!(process.env.GEOAPIFY_API_KEY&&process.env.UPSTASH_REDIS_REST_URL&&process.env.UPSTASH_REDIS_REST_TOKEN),provider:"geoapify"});}
const budgetScript="local u=tonumber(redis.call('GET',KEYS[1]) or '0'); local g=tonumber(redis.call('GET',KEYS[2]) or '0'); local c=tonumber(ARGV[1]); if u+c>120 or g+c>2000 then return 0 end; redis.call('INCRBY',KEYS[1],c); redis.call('EXPIRE',KEYS[1],86400); redis.call('INCRBY',KEYS[2],c); redis.call('EXPIRE',KEYS[2],86400); return 1";
export async function POST(request:NextRequest){
 const key=process.env.GEOAPIFY_API_KEY,redis=process.env.UPSTASH_REDIS_REST_URL,redisToken=process.env.UPSTASH_REDIS_REST_TOKEN;
 if(!key||!redis||!redisToken)return reply({error:"Live address search is not configured. You can still enter a location manually."},503);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 const token=request.headers.get("authorization")||"";
 if(!url||!anon||!/^Bearer [^ ]+$/.test(token))return reply({error:"Sign in to use live location search."},401);
 try{
 const client=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:token}}});
 const {data:{user},error}=await client.auth.getUser();if(error||!user||user.is_anonymous)return reply({error:"Sign in to use live location search."},401);
 const raw=await request.text();if(raw.length>2048)return reply({error:"Location request is too large."},400);
 let body;try{body=JSON.parse(raw)}catch{return reply({error:"Invalid location request."},400)}
 if(!body||typeof body!=="object")return reply({error:"Invalid location request."},400);
 const op=body.operation;let endpoint:URL;let cost=1;
 if(op==="search"){
 const q=typeof body.query==="string"?body.query.trim():"";if(q.length<3||q.length>180)return reply({results:[]});
 endpoint=new URL("https://api.geoapify.com/v1/geocode/autocomplete");endpoint.searchParams.set("text",q);endpoint.searchParams.set("filter","countrycode:za");endpoint.searchParams.set("limit","6");
 }else if(op==="reverse"&&coords(body.point)){
 endpoint=new URL("https://api.geoapify.com/v1/geocode/reverse");endpoint.searchParams.set("lat",String(body.point.latitude));endpoint.searchParams.set("lon",String(body.point.longitude));endpoint.searchParams.set("limit","1");
 }else if(op==="route"&&coords(body.from)&&coords(body.to)){
 endpoint=new URL("https://api.geoapify.com/v1/routing");endpoint.searchParams.set("waypoints",body.from.latitude+","+body.from.longitude+"|"+body.to.latitude+","+body.to.longitude);endpoint.searchParams.set("mode",body.mode==="truck"?"truck":"drive");endpoint.searchParams.set("units","metric");cost=8;
 }else return reply({error:"Invalid location request."},400);
 const day=new Date().toISOString().slice(0,10);
 const quota=await fetch(redis,{method:"POST",headers:{Authorization:"Bearer "+redisToken,"Content-Type":"application/json"},body:JSON.stringify(["EVAL",budgetScript,2,"ll:geo:user:"+day+":"+user.id,"ll:geo:global:"+day,cost]),cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4000)});
 const quotaBody=await quota.json();if(!quota.ok||quotaBody.result!==1)return reply({error:"Location search limit reached or temporarily unavailable."},429);
 endpoint.searchParams.set("apiKey",key);endpoint.searchParams.set("format","geojson");
 const response=await fetch(endpoint,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(8000)});if(!response.ok)return reply({error:"Location provider is temporarily unavailable."},503);
 const data=await response.json();
 if(op==="route"){const p=data.features?.[0]?.properties;if(!p||!Number.isFinite(p.distance)||!Number.isFinite(p.time)||p.distance<0||p.time<0)return reply({error:"No road route found."},404);return reply({distanceKm:p.distance/1000,durationMinutes:p.time/60,source:"geoapify",mode:body.mode==="truck"?"truck":"drive"});}
 const results=(Array.isArray(data.features)?data.features:[]).slice(0,6).map((f:{properties?:Record<string,unknown>})=>f.properties||{}).filter((p:Record<string,unknown>)=>p.country_code==="za"&&typeof p.formatted==="string"&&coords({latitude:p.lat,longitude:p.lon})).map((p:Record<string,unknown>)=>({label:p.formatted,city:p.city||p.town||p.village||p.suburb||"",province:p.state||"",latitude:p.lat,longitude:p.lon,placeId:p.place_id,source:"geoapify"}));
 return reply({results});
 }catch{return reply({error:"Location search is temporarily unavailable."},503)}
}
