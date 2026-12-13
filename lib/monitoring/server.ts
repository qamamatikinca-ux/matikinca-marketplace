import * as Sentry from "@sentry/nextjs";
import {cleanFrames,kinds,sources,browsers,type Source,type Kind,type Frame} from "@/lib/monitoring/events";
let budgetStart=0,count=0,blockedUntil=0,initialised=false;
const verificationMessage="LoadLink Sentry SDK verification";
const verificationReceipts=new Map<string,{sanitized:boolean;statusCode?:number}>();
let monitoringClient:ReturnType<typeof Sentry.getClient>;
export function initializeMonitoring(){
 if(initialised)return;
 const dsn=process.env.NEXT_PUBLIC_SENTRY_DSN||"";
 if(!dsn||!/^https:\/\/[a-f0-9]{32}@o\d+\.ingest\.de\.sentry\.io\/\d+$/i.test(dsn))return;
 const privacyOptions={defaultIntegrations:false as const,sendDefaultPii:false as const,tracesSampleRate:0};
 Sentry.init({dsn,...privacyOptions,environment:process.env.VERCEL_ENV==="production"?"production":"preview",release:(process.env.VERCEL_GIT_COMMIT_SHA||"").match(/^[a-f0-9]{40}$/)?.[0],
 beforeSend(event,hint){
  const source=event.tags?.source,kind=event.exception?.values?.[0]?.type;
  const verification=process.env.VERCEL_ENV==="preview"&&source==="connection-test"&&kind==="Error"&&event.exception?.values?.[0]?.value===verificationMessage;
  if(verification&&event.event_id)verificationReceipts.set(event.event_id,{sanitized:true});
  if((!verification&&event.logger!=="loadlink.monitor")||typeof source!=="string"||!(sources as readonly string[]).includes(source)||typeof kind!=="string"||!(kinds as readonly string[]).includes(kind))return null;
  hint.attachments=[];
  const frames=cleanFrames(event.exception?.values?.[0]?.stacktrace?.frames);
  const browser=event.tags?.browser;
  const message=source==="connection-test"?"LoadLink Sentry SDK verification":"LoadLink "+source+" ("+kind+")";
  return {type:event.type,event_id:event.event_id,message:verification?verificationMessage:undefined,timestamp:event.timestamp,platform:"javascript",level:"error",environment:process.env.VERCEL_ENV==="production"?"production":"preview",release:(process.env.VERCEL_GIT_COMMIT_SHA||"").match(/^[a-f0-9]{40}$/)?.[0],sdk:event.sdk,logger:"loadlink.monitor",tags:{source,browser:typeof browser==="string"&&(browsers as readonly string[]).includes(browser)?browser:"unknown"},fingerprint:["loadlink",source,kind,...(frames.length?[frames.at(-1)!.filename,String(frames.at(-1)!.lineno)]:[])],exception:{values:[{type:kind,value:message,...(frames.length?{stacktrace:{frames}}:{})}]}};
 }});
 initialised=true;
 monitoringClient=Sentry.getClient?.();
 if(process.env.VERCEL_ENV==="preview")monitoringClient?.on("afterSendEvent",(event,response)=>{if(event.event_id&&verificationReceipts.has(event.event_id)){const previous=verificationReceipts.get(event.event_id)!;verificationReceipts.set(event.event_id,{...previous,statusCode:response?.statusCode});}});
}
export async function sendDiagnostic(source:Source,kind:Kind,frames:Frame[]=[],browser="unknown"){
 if(!sources.includes(source)||!kinds.includes(kind)||Date.now()<blockedUntil)return {accepted:false};
 try{
  initializeMonitoring();if(!initialised)return {accepted:false};
  const now=Date.now();if(now-budgetStart>=60000){budgetStart=now;count=0}if(count>=20)return {accepted:false};count++;
  const safeFrames=cleanFrames(frames);
  const eventId=Sentry.captureEvent({level:"error",logger:"loadlink.monitor",tags:{source,browser:(browsers as readonly string[]).includes(browser)?browser:"unknown"},exception:{values:[{type:kind,value:source==="connection-test"?"LoadLink Sentry SDK verification":"LoadLink "+source+" ("+kind+")",...(safeFrames.length?{stacktrace:{frames:safeFrames}}:{})}]}});
  const flushed=await Sentry.flush(3000);
  if(!flushed)blockedUntil=now+60000;
  return {accepted:flushed,eventId,flushed,transport:"official-sentry-sdk"};
 }catch{blockedUntil=Date.now()+60000;return {accepted:false}}
}

export async function verifySentrySdk(){
 if(process.env.VERCEL_ENV!=="preview")return {accepted:false};
 try{
 initializeMonitoring();if(!initialised)return {accepted:false,reason:"missing-configuration"};
 const client=monitoringClient||Sentry.getClient();
 if(!client)return {accepted:false,reason:"no-active-sdk-client"};
 const eventId=crypto.randomUUID().replace(/-/g,"");
 verificationReceipts.set(eventId,{sanitized:false});
 const unsubscribe=client.on("afterSendEvent",(event,response)=>{if(event.event_id===eventId){const previous=verificationReceipts.get(eventId);verificationReceipts.set(eventId,{sanitized:previous?.sanitized===true,statusCode:response?.statusCode});}});
 try{
 client.captureEvent({event_id:eventId,level:"error",logger:"loadlink.monitor",message:verificationMessage,tags:{source:"connection-test",browser:"unknown"},exception:{values:[{type:"Error",value:verificationMessage}]}},{event_id:eventId});
 const flushed=await client.flush(5000);
 const receipt=verificationReceipts.get(eventId),status=receipt?.statusCode;
 return {accepted:flushed&&receipt?.sanitized===true&&typeof status==="number"&&status>=200&&status<300,eventId,flushed,sanitizerPassed:receipt?.sanitized===true,ingestionStatus:status??null,clientPresent:true,dsnProject:client.getDsn()?.projectId??null,transport:"official-sentry-sdk"};
 }finally{if(typeof unsubscribe==="function")unsubscribe();verificationReceipts.delete(eventId)}
 }catch{return {accepted:false,reason:"sdk-verification-failed"}}
}
