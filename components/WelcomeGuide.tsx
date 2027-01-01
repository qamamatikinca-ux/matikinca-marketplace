"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import LoadLinkLogo from "@/components/LoadLinkLogo";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import {GUIDE,GUIDE_EVENT,GUIDE_METADATA,guideHref,parseGuide,readGuide,stepNumber,targetPath,writeGuide,type GuideState} from "@/lib/welcomeGuide";
const NEW_ACCOUNT_AFTER=Date.parse("2027-01-01T22:00:00Z");
const AUTO_ROUTES=new Set(["/","/jobs","/contracts","/drivers","/services","/list-your-vehicle","/search"]);
export default function WelcomeGuide(){
 const account=useLoadLinkAccount(),pathname=usePathname(),router=useRouter(),dialog=useRef<HTMLDialogElement>(null);
 const user=account.user&&!account.user.is_anonymous?account.user:null,id=user?.id||"guest";
 const [record,setRecord]=useState<GuideState|null>(null),[invite,setInvite]=useState(false);
 useEffect(()=>{
  if(!account.ready)return;
  function sync(){
   const local=readGuide(id),remote=parseGuide(user?.user_metadata?.[GUIDE_METADATA]);
   let next=local||remote;
   if(!next&&id!=="guest"){try{const carry=parseGuide(JSON.parse(sessionStorage.getItem("loadlink-guide-signin")||"null"));if(carry&&user&&Date.parse(user.created_at)>=NEW_ACCOUNT_AFTER){next=carry;sessionStorage.removeItem("loadlink-guide-signin");writeGuide(id,carry);if(carry.status!=="active")void supabase.auth.updateUser({data:{[GUIDE_METADATA]:carry}});}}catch{}}
   setRecord(next);
  }
  sync();window.addEventListener(GUIDE_EVENT,sync);window.addEventListener("storage",sync);
  return()=>{window.removeEventListener(GUIDE_EVENT,sync);window.removeEventListener("storage",sync);};
 },[account.ready,id,user?.user_metadata]);
 useEffect(()=>{
  setInvite(false);
  if(!account.ready||!AUTO_ROUTES.has(pathname)||readGuide(id)||parseGuide(user?.user_metadata?.[GUIDE_METADATA])||(user&&Date.parse(user.created_at)<NEW_ACCOUNT_AFTER))return;
  if(user?.is_anonymous)return;
  let stopped=false;
  function maybe(){
   if(stopped)return;
   try{if(sessionStorage.getItem("loadlink-guide-invite:"+id))return;}catch{}
   if(readGuide(id)||document.querySelector('[data-loadlink-cookie-panel="true"],dialog[open],[role="dialog"][aria-modal="true"]')||document.activeElement?.matches("input,textarea,select,[contenteditable=true]"))return;
   try{sessionStorage.setItem("loadlink-guide-invite:"+id,"1");}catch{}
   setInvite(true);
  }
  const t=window.setInterval(maybe,1600);
  return()=>{stopped=true;window.clearInterval(t);};
 },[account.ready,id,pathname,user?.created_at,user?.user_metadata]);
 useEffect(()=>{const d=dialog.current;if(invite&&d&&!d.open){try{d.showModal();}catch{setInvite(false);}}else if(!invite&&d?.open)d.close();},[invite]);
 function decline(){const value:GuideState={status:"skipped"};writeGuide(id,value);if(!user){try{sessionStorage.setItem("loadlink-guide-signin",JSON.stringify(value));}catch{}}if(user)void supabase.auth.updateUser({data:{[GUIDE_METADATA]:value}});setInvite(false);}
 function start(){setInvite(false);router.push("/start");}
 const active=record?.status==="active"&&record.role&&record.target&&record.until&&record.until>Date.now()&&targetPath(record.target)===pathname;
 const current=record?.role?stepNumber(record.step,record.role):1;
 return <>
 <dialog ref={dialog} className="ll-guide-invite" onCancel={e=>{e.preventDefault();decline();}} aria-labelledby="ll-welcome-heading">
 <div className="ll-guide-invite-photo" aria-hidden="true"/>
 <div className="ll-guide-invite-body"><LoadLinkLogo showGlow={false} className="ll-guide-logo" /><h2 id="ll-welcome-heading">New to LoadLink?</h2><p>Find your way around in a short guide tailored to what you do. You can skip it at any time.</p><button className="ll-guide-gold" type="button" onClick={start}>Show me around <span aria-hidden="true">→</span></button><button type="button" className="ll-guide-subtle" onClick={decline}>Not now</button></div>
 </dialog>
 {active&&record?.role&&<aside className="ll-guide-continuation" aria-label="LoadLink guide"><Link href={guideHref(record.role,Math.min(current+1,GUIDE[record.role].steps.length))}>{current===GUIDE[record.role].steps.length?"Return to guide":"Continue guide"} <span aria-hidden="true">→</span></Link><button type="button" aria-label="Hide guide reminder" onClick={()=>writeGuide(id,{status:"active",role:record.role,step:current})}>×</button></aside>}
 </>;
}
