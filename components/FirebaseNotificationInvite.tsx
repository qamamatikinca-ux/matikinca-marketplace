"use client";
import {useEffect,useRef,useState} from "react";
import {usePathname} from "next/navigation";
import Link from "next/link";
import {isAuthenticatedUser} from "@/lib/auth";
import {isSupabaseConfigured,supabase} from "@/lib/supabaseClient";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {PUSH_PROMPT_KEY,canInvitePush,isPushInviteRoute} from "@/lib/firebase/invitePolicy";
import {savedPush} from "@/lib/firebase/local";

const dismissedInMemory=new Set<string>();
function wasDismissed(id:string){try{return dismissedInMemory.has(id)||localStorage.getItem(PUSH_PROMPT_KEY+":"+id)==="dismissed"}catch{return dismissedInMemory.has(id)}}
function dismissFor(id:string){dismissedInMemory.add(id);try{localStorage.setItem(PUSH_PROMPT_KEY+":"+id,"dismissed")}catch{}}
function needsAppleInstall(){
 const apple=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1);
 return apple&&!window.matchMedia("(display-mode: standalone)").matches&&!(navigator as Navigator & {standalone?:boolean}).standalone;
}
export default function FirebaseNotificationInvite(){
 const path=usePathname();
 const {darkMode}=useLoadLinkTheme();
 const [userId,setUserId]=useState<string|null>(null),[open,setOpen]=useState(false),[install,setInstall]=useState(false),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const activeId=useRef<string|null>(null),sdk=useRef<typeof import("@/lib/firebase/client")|null>(null);
 useEffect(()=>{
  if(!isSupabaseConfigured)return;
  let alive=true;
  const apply=(user:Parameters<typeof isAuthenticatedUser>[0])=>{if(!alive)return;const id=isAuthenticatedUser(user)?user.id:null;activeId.current=id;setUserId(id);setOpen(false);setNotice("")};
  void supabase.auth.getUser().then(({data})=>apply(data.user)).catch(()=>{});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{if(activeId.current!==session?.user.id)apply(session?.user)});
  return()=>{alive=false;subscription.unsubscribe()};
 },[]);
 useEffect(()=>{
  setOpen(false);setNotice("");if(!userId||!isPushInviteRoute(path)||wasDismissed(userId))return;
  let alive=true;let timer:number|undefined;const controller=new AbortController();
  const evaluate=async()=>{
   if(!alive||wasDismissed(userId))return;
   if(document.visibilityState!=="visible"||document.querySelector('[data-loadlink-cookie-panel="true"],[aria-modal="true"]')){timer=window.setTimeout(()=>void evaluate(),1500);return}
   try{
    const response=await fetch("/api/push/firebase",{cache:"no-store",signal:controller.signal});if(!response.ok||!(await response.json()).available||!alive)return;
    const appleInstall=needsAppleInstall();
    if(!appleInstall){
     const m=await import("@/lib/firebase/client");sdk.current=m;const state=await m.firebaseState();
     if(state!=="disabled")return;
    }
    if(!alive||activeId.current!==userId)return;
    if(document.querySelector('[data-loadlink-cookie-panel="true"],[aria-modal="true"]')){timer=window.setTimeout(()=>void evaluate(),1500);return}
    if(canInvitePush({ready:true,authenticated:true,dismissed:wasDismissed(userId),subscribed:savedPush()?.userId===userId,blocked:!appleInstall&&"Notification" in window&&Notification.permission==="denied",route:path,cookieOpen:false})){setInstall(appleInstall);setOpen(true)}
   }catch{/* Do not prompt when the notification service is unavailable. */}
  };
  timer=window.setTimeout(()=>void evaluate(),2200);
  const sync=()=>{if(wasDismissed(userId)||savedPush()?.userId===userId)setOpen(false)};
  window.addEventListener("storage",sync);
  return()=>{alive=false;controller.abort();window.removeEventListener("storage",sync);if(timer!==undefined)clearTimeout(timer)};
 },[userId,path]);
 function dismiss(){if(userId)dismissFor(userId);setOpen(false)}
 async function enable(){
  if(!userId||busy||!sdk.current)return;
  const id=userId;setBusy(true);setNotice("");
  try{
   // Already loaded SDK: permission request occurs directly in the click gesture.
   const result=await sdk.current.enableFirebasePush();
   if(activeId.current!==id)return;
   if(result==="enabled"||result==="blocked"){dismissFor(id);setOpen(false)}
   else setNotice("You can enable notifications later in Settings.");
  }catch{if(activeId.current===id)setNotice("Notifications couldn't be enabled. Try again or use Settings.")}
  finally{setBusy(false)}
 }
 if(!open||!userId)return null;
 return <aside data-loadlink-push-invite="v1" role="region" aria-labelledby="ll-push-invite-title" className={`fixed inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[95] mx-auto max-w-[360px] rounded-[20px] border p-4 shadow-[0_12px_40px_rgba(0,0,0,.18)] sm:inset-x-auto sm:right-5 sm:bottom-5 ${darkMode?"border-white/15 bg-[#151515] text-white":"border-black/10 bg-white text-[#171717]"}`}>
  <div className="flex items-start gap-3">
   <img src="/images/loadlink-app-icon-192.png" alt="LoadLink" width={44} height={44} className="h-11 w-11 shrink-0 rounded-[10px] object-contain"/>
   <div className="min-w-0 flex-1">
    <h2 id="ll-push-invite-title" className="text-[15px] font-semibold leading-tight">Stay in the loop</h2>
    <p className={`mt-1.5 text-[13px] leading-[1.5] ${darkMode?"text-white/75":"text-black/65"}`}>{install?"Add LoadLink to your Home Screen to receive notifications on this device.":"Get notified about messages, account updates and new jobs or contracts you choose to follow."}</p>
    {install?<p className="mt-2 text-xs">In Safari, tap Share, then Add to Home Screen. Open LoadLink from your Home Screen to enable alerts.</p>:null}
   </div>
  </div>
  <div className="mt-4 flex items-center gap-2">
   <button type="button" onClick={dismiss} disabled={busy} className={`min-h-11 flex-1 rounded-xl border px-3 text-xs font-semibold ${darkMode?"border-white/20":"border-black/12"}`}>Not now</button>
   {install?<button type="button" onClick={dismiss} className="min-h-11 flex-1 rounded-xl bg-[#f6b800] px-3 text-xs font-semibold text-black">Got it</button>:<button type="button" onClick={()=>void enable()} disabled={busy} className="min-h-11 flex-1 rounded-xl bg-[#f6b800] px-3 text-xs font-semibold text-black disabled:opacity-60">{busy?"Enabling…":"Enable notifications"}</button>}
  </div>
  {notice?<p className="mt-2 text-xs" role="status">{notice}</p>:null}
  <p className={`mt-3 text-[11px] leading-relaxed ${darkMode?"text-white/60":"text-black/55"}`}>Manage your alerts anytime in <Link href="/account/settings#notifications" onClick={dismiss} className="font-semibold underline">Settings</Link>.</p>
 </aside>;
}
