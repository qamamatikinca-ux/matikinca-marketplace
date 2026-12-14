import * as Sentry from "@sentry/nextjs";
import {cleanFrames,kinds,sources,browsers,type Source,type Kind,type Frame} from "@/lib/monitoring/events";
let budgetStart=0,count=0,blockedUntil=0,initialised=false;
const verificationMessage="LoadLink Sentry SDK verification";
const receipts=new Map<string,{sanitized:boolean;statusCode?:number}>();
let monitoringClient:ReturnType<typeof Sentry.getClient>;
function diagnosticEvent(id:string,source:Source,kind:Kind,frames:Frame[]=[],browser="unknown"){
 const safeFrames=cleanFrames(frames);
 const message=source==="connection-test"?verificationMessage:"LoadLink "+source+" ("+kind+")";
 return {event_id:id,platform:"javascript",level:"error" as const,environment:process.env.VERCEL_ENV==="production"?"production":"preview",release:(process.env.VERCEL_GIT_COMMIT_SHA||"").match(/^[a-f0-9]{40}$/)?.[0],logger:"loadlink.monitor",message,tags:{source,browser:(browsers as readonly string[]).includes(browser)?browser:"unknown"},fingerprint:["loadlink",source,kind,...(safeFrames.length?[safeFrames.at(-1)!.filename,String(safeFrames.at(-1)!.lineno)]:[])],exception:{values:[{type:kind,value:message,...(safeFrames.length?{stacktrace:{frames:safeFrames}}:{})}]}};
}
export function initializeMonitoring(){
 if(initialised)return;
 const dsn=process.env.NEXT_PUBLIC_SENTRY_DSN||"";
 if(!dsn||!/^https:\/\/[a-f0-9]{32}@o\d+\.ingest\.de\.sentry\.io\/\d+$/i.test(dsn))return;
 const privacyOptions={defaultIntegrations:false as const,sendDefaultPii:false as const,tracesSampleRate:0};
 Sentry.init({dsn,...privacyOptions,environment:process.env.VERCEL_ENV==="production"?"production":"preview",
 beforeSend(event,hint){
  const source=event.tags?.source,kind=event.exception?.values?.[0]?.type;
  if(event.logger!=="loadlink.monitor"||typeof event.event_id!=="string"||typeof source!=="string"||!(sources as readonly string[]).includes(source)||typeof kind!=="string"||!(kinds as readonly string[]).includes(kind))return null;
  hint.attachments=[];
  const safe=diagnosticEvent(event.event_id,source as Source,kind as Kind,cleanFrames(event.exception?.values?.[0]?.stacktrace?.frames),typeof event.tags?.browser==="string"?event.tags.browser:"unknown");
  return {...safe,type:event.type,timestamp:event.timestamp,sdk:event.sdk};
 }});
 monitoringClient=Sentry.getClient?.();
 if(monitoringClient){
  // Defense in depth: rebuild event payload and discard every other envelope item immediately before transmission.
  monitoringClient.on("beforeEnvelope",envelope=>{
   const safeItems:Array<(typeof envelope[1])[number]>=[];
   for(const item of envelope[1]){
    if(item[0].type!=="event")continue;
    const raw=item[1] as unknown as {event_id?:string;logger?:string;tags?:{source?:string;browser?:string};exception?:{values?:{type?:string;stacktrace?:{frames?:unknown}}[]};timestamp?:number;platform?:string};
    const source=raw?.tags?.source,kind=raw?.exception?.values?.[0]?.type;
    if(raw?.logger!=="loadlink.monitor"||typeof raw.event_id!=="string"||typeof source!=="string"||!(sources as readonly string[]).includes(source)||typeof kind!=="string"||!(kinds as readonly string[]).includes(kind))continue;
    const payload={...diagnosticEvent(raw.event_id,source as Source,kind as Kind,cleanFrames(raw.exception?.values?.[0]?.stacktrace?.frames),raw.tags?.browser),timestamp:raw.timestamp};
    const entry=[{type:"event"},payload] as unknown as (typeof envelope[1])[number];safeItems.push(entry);
    if(receipts.has(raw.event_id))receipts.set(raw.event_id,{...receipts.get(raw.event_id),sanitized:true});
   }
   // Discard envelope-level trace/baggage; preserve only routing and event identity.
   const h=envelope[0];envelope[0]={event_id:h.event_id,sent_at:h.sent_at,dsn:h.dsn};envelope[1]=safeItems as typeof envelope[1];
  });
  monitoringClient.on("afterSendEvent",(event,response)=>{if(event.event_id&&receipts.has(event.event_id)){const previous=receipts.get(event.event_id)!;receipts.set(event.event_id,{...previous,statusCode:response?.statusCode});}});
 }
 initialised=true;
}
export async function sendDiagnostic(source:Source,kind:Kind,frames:Frame[]=[],browser="unknown"){
 if(!sources.includes(source)||!kinds.includes(kind)||Date.now()<blockedUntil)return {accepted:false};
 try{
  initializeMonitoring();if(!initialised)return {accepted:false};
  const now=Date.now();if(now-budgetStart>=60000){budgetStart=now;count=0}if(count>=20)return {accepted:false};count++;
  const id=crypto.randomUUID().replace(/-/g,"");
  const safe=diagnosticEvent(id,source,kind,frames,browser);
  const client=monitoringClient;
  if(!client)return {accepted:false,reason:"no-active-sdk-client"};
  client.captureEvent(safe,{event_id:id});
  const flushed=await client.flush(3000);if(!flushed)blockedUntil=now+60000;
  return {accepted:flushed,eventId:id,flushed,transport:"official-sentry-sdk"};
 }catch{blockedUntil=Date.now()+60000;return {accepted:false}}
}
export async function verifySentrySdk(){
 if(process.env.VERCEL_ENV!=="preview")return {accepted:false};
 try{
  initializeMonitoring();const client=monitoringClient;if(!client)return {accepted:false,reason:"no-active-sdk-client"};
  const eventId=crypto.randomUUID().replace(/-/g,"");receipts.set(eventId,{sanitized:false});
  try{
   client.captureEvent(diagnosticEvent(eventId,"connection-test","Error"),{event_id:eventId});
   const flushed=await client.flush(5000);const receipt=receipts.get(eventId),status=receipt?.statusCode;
   return {accepted:flushed&&receipt?.sanitized===true&&typeof status==="number"&&status>=200&&status<300,eventId,flushed,sanitizerPassed:receipt?.sanitized===true,ingestionStatus:status??null,dsnProject:client.getDsn()?.projectId??null,transport:"official-sentry-sdk"};
  }finally{receipts.delete(eventId)}
 }catch{return {accepted:false,reason:"sdk-verification-failed"}}
}
