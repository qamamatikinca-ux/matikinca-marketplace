"use client";
import {browserFamily,errorKind,stackFrames,type Source} from "@/lib/monitoring/events";
const recent=new Map<string,number>();
export function reportBrowserError(source:Exclude<Source,"server-request"|"connection-test">,error:unknown){
 if(typeof window==="undefined"||!process.env.NEXT_PUBLIC_SENTRY_DSN)return;
 try{
  const kind=errorKind(error),frames=stackFrames(error);
  const now=Date.now(),key=source+":"+kind+":"+JSON.stringify(frames.at(-1)||null);
  for(const [k,t] of recent)if(now-t>60000)recent.delete(k);
  if(recent.has(key)||recent.size>=8)return;
  recent.set(key,now);
  void fetch("/api/monitoring/errors",{method:"POST",credentials:"omit",cache:"no-store",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify({source,kind,frames,browser:browserFamily()})}).catch(()=>{});
 }catch{/* Monitoring never interrupts recovery. */}
}
