import {cleanFrames,kinds,sources,browsers,type Source,type Kind,type Frame} from "@/lib/monitoring/events";
let budgetStart=0,count=0,blockedUntil=0;
export async function sendDiagnostic(source:Source,kind:Kind,frames:Frame[]=[],browser="unknown"){
 if(!sources.includes(source)||!kinds.includes(kind))return {accepted:false};
 const raw=process.env.NEXT_PUBLIC_SENTRY_DSN||"";
 if(!raw||Date.now()<blockedUntil)return {accepted:false};
 try{
  const dsn=new URL(raw);
  if(dsn.protocol!=="https:"||!/^o\d+\.ingest\.de\.sentry\.io$/.test(dsn.hostname)||!/^\/[0-9]+$/.test(dsn.pathname)||! /^[a-f0-9]{32}$/i.test(dsn.username)||dsn.password||dsn.port||dsn.search||dsn.hash)return {accepted:false};
  const now=Date.now();if(now-budgetStart>=60000){budgetStart=now;count=0}if(count>=20)return {accepted:false};count++;
  const id=crypto.randomUUID().replace(/-/g,"");
  const safeFrames=cleanFrames(frames);
  const event={event_id:id,timestamp:new Date(now).toISOString(),type:"error",platform:"javascript",level:"error",sdk:{name:"loadlink.diagnostics",version:"1.1.0"},message:source==="connection-test"?"LoadLink Sentry connection verification":"LoadLink "+source+" ("+kind+")",environment:process.env.VERCEL_ENV==="production"?"production":"preview",release:(process.env.VERCEL_GIT_COMMIT_SHA||"").match(/^[a-f0-9]{40}$/)?.[0],logger:"loadlink.monitor",tags:{source,browser:(browsers as readonly string[]).includes(browser)?browser:"unknown"},fingerprint:["loadlink",source,kind,...(safeFrames.length?[safeFrames.at(-1)!.filename,String(safeFrames.at(-1)!.lineno)]:[])],exception:{values:[{type:kind,value:source==="connection-test"?"LoadLink Sentry connection verification":"LoadLink "+source+" ("+kind+")",...(safeFrames.length?{stacktrace:{frames:safeFrames}}:{})}]}};
  const payload=JSON.stringify(event);
  const envelope=[JSON.stringify({event_id:id,dsn:raw,sent_at:new Date(now).toISOString(),sdk:{name:"loadlink.diagnostics",version:"1.1.0"}}),JSON.stringify({type:"event",length:new TextEncoder().encode(payload).length,content_type:"application/json"}),payload,""].join("\n");
  const response=await fetch(dsn.origin+"/api"+dsn.pathname+"/envelope/",{method:"POST",headers:{"Content-Type":"application/x-sentry-envelope","X-Sentry-Auth":"Sentry sentry_version=7, sentry_key="+dsn.username+", sentry_client=loadlink.diagnostics/1.1.0"},body:envelope,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(2000)});
  if(!response.ok){blockedUntil=now+60000;return {accepted:false,status:response.status}}
  const receipt=await response.json().catch(()=>null) as {id?:string}|null;
  const rateLimited=Boolean(response.headers.get("x-sentry-rate-limits"));
  return {accepted:receipt?.id===id&&!rateLimited,eventId:id,status:response.status,receiptMatched:receipt?.id===id,rateLimited};
 }catch{blockedUntil=Date.now()+60000;return {accepted:false}}
}
