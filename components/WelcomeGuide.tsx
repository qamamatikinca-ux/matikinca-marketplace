"use client";
import {useEffect,useRef,useState} from "react";
import {usePathname,useRouter} from "next/navigation";
import LoadLinkLogo from "@/components/LoadLinkLogo";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import {GUIDE,GUIDE_EVENT,GUIDE_METADATA,getStep,parseGuide,readGuide,saveGuide,stepNumber,startStep,targetPath,type GuideState,type TourStep} from "@/lib/welcomeGuide";
const NEW_ACCOUNT_AFTER=Date.parse("2027-01-01T22:00:00Z");
const AUTO_ROUTES=new Set(["/","/jobs","/contracts","/drivers","/driver-portal","/services","/list-your-vehicle","/search"]);
const PUBLIC_TOUR_ROUTES=new Set([...AUTO_ROUTES,"/packages","/tools","/history","/help"]);
function targetFor(step:TourStep):HTMLElement|null{
 const visible=(e:HTMLElement)=>e.getClientRects().length>0&&e.getBoundingClientRect().width>4&&e.getBoundingClientRect().height>4&&!e.closest("[data-ll-tour-ui], [hidden], [aria-hidden=true]");
 if(step.text){
  const value=step.text.toLowerCase();
  const candidates=Array.from(document.querySelectorAll<HTMLElement>('main h1,main h2,main h3,main a,main button,main [role="tab"]')).filter(visible);
  const exact=candidates.find(e=>e.textContent?.trim().toLowerCase()===value);
  if(exact)return exact;
  const prefix=candidates.find(e=>e.textContent?.trim().toLowerCase().startsWith(value));
  if(prefix)return prefix;
 }
 if(step.selector){const e=Array.from(document.querySelectorAll<HTMLElement>(step.selector)).find(visible);if(e)return e;}
 return null;
}
export default function WelcomeGuide(){
 const account=useLoadLinkAccount(),pathname=usePathname(),router=useRouter(),dialog=useRef<HTMLDialogElement>(null),coach=useRef<HTMLElement>(null),highlight=useRef<HTMLElement|null>(null),lastScrolled=useRef("");
 const user=account.user&&!account.user.is_anonymous?account.user:null,id=user?.id||"guest";
 const dealerReady=account.dealer?.verification_status==="approved"&&account.profile?.subscription_plan==="dealer";
 const [record,setRecord]=useState<GuideState|null>(null),[invite,setInvite]=useState(false),[collapsed,setCollapsed]=useState(false),[obscured,setObscured]=useState(false),[hasTarget,setHasTarget]=useState(false);
 useEffect(()=>{
  if(!account.ready)return;
  function sync(){
   const local=readGuide(id),remote=parseGuide(user?.user_metadata?.[GUIDE_METADATA]);let next=local||remote;
   if(!next&&id!=="guest"){try{const carry=parseGuide(JSON.parse(sessionStorage.getItem("loadlink-guide-signin")||"null"));if(carry&&user&&Date.parse(user.created_at)>=NEW_ACCOUNT_AFTER){next=carry;sessionStorage.removeItem("loadlink-guide-signin");saveGuide(id,carry);if(carry.status!=="active")void supabase.auth.updateUser({data:{[GUIDE_METADATA]:carry}});}}catch{}}
   setRecord(next);
  }
  sync();window.addEventListener(GUIDE_EVENT,sync);window.addEventListener("storage",sync);
  return()=>{window.removeEventListener(GUIDE_EVENT,sync);window.removeEventListener("storage",sync);};
 },[account.ready,id,user?.user_metadata]);
 useEffect(()=>{
  setInvite(false);
  if(!account.ready||!AUTO_ROUTES.has(pathname)||readGuide(id)||parseGuide(user?.user_metadata?.[GUIDE_METADATA])||(user&&Date.parse(user.created_at)<NEW_ACCOUNT_AFTER))return;
  function maybe(){
   try{if(sessionStorage.getItem("loadlink-guide-invite:"+id))return;}catch{}
   if(readGuide(id)||document.querySelector('[data-loadlink-cookie-panel="true"],dialog[open],[role="dialog"][aria-modal="true"]')||document.activeElement?.matches("input,textarea,select,[contenteditable=true]"))return;
   try{sessionStorage.setItem("loadlink-guide-invite:"+id,"1");}catch{}
   setInvite(true);
  }
  const t=window.setInterval(maybe,1600);return()=>window.clearInterval(t);
 },[account.ready,id,pathname,user?.created_at,user?.user_metadata]);
 useEffect(()=>{const d=dialog.current;if(invite&&d&&!d.open){try{d.showModal();}catch{setInvite(false);}}else if(!invite&&d?.open)d.close();},[invite]);
 function terminal(status:"skipped"|"complete",role=record?.role){const value:GuideState={status,role,step:record?.step};saveGuide(id,value);if(user)void supabase.auth.updateUser({data:{[GUIDE_METADATA]:value}});setInvite(false);}
 const active=Boolean(record?.status==="active"&&record.role&&record.mode==="tour"&&record.target&&record.until&&record.until>Date.now());
 const role=record?.role,number=role?stepNumber(record?.step,role):1,total=role?GUIDE[role].steps.length:1;
 const step=role?getStep(role,number,Boolean(user),dealerReady):null;
 const onPage=active&&step&&record?.target&&targetPath(record.target)===pathname;
 const resumable=active&&!onPage&&(PUBLIC_TOUR_ROUTES.has(pathname)||pathname.startsWith("/listing/")||["/messages","/my-posts","/driver-profile","/dealer/apply","/services/manage"].includes(pathname));
 const stepKey=role+":"+number+":"+pathname;
 function go(n:number){if(!role)return;if(n<1){router.push("/start");return;}if(n>total){terminal("complete",role);return;}const href=startStep(id,role,n,Boolean(user),dealerReady);setCollapsed(false);router.push(href);}
 function showTarget(){if(!step)return;const e=targetFor(step);if(e){e.scrollIntoView({behavior:"smooth",block:"start"});}}
 useEffect(()=>{setCollapsed(false);setHasTarget(false);},[stepKey]);
 useEffect(()=>{
  if(!onPage&&!resumable){setObscured(false);return;}
  function check(){
   const actual=document.activeElement;
   const otherModal=Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"],dialog[open]')).some(x=>!x.closest("[data-ll-tour-ui]")&&x.getClientRects().length>0);
   setObscured(Boolean(otherModal||(actual?.matches("input,textarea,select,[contenteditable=true]")&&!actual.closest("[data-ll-tour-ui]"))));
  }
  check();document.addEventListener("focusin",check);document.addEventListener("focusout",check);
  const t=window.setInterval(check,450);
  return()=>{clearInterval(t);document.removeEventListener("focusin",check);document.removeEventListener("focusout",check);};
 },[onPage,resumable,stepKey]);
 useEffect(()=>{
  if(!onPage||!step||collapsed||obscured)return;
  let stopped=false;
  function locate(){
   if(stopped)return;
   const target=targetFor(step!);
   if(highlight.current!==target){highlight.current?.removeAttribute("data-ll-tour-focus");highlight.current=target;target?.setAttribute("data-ll-tour-focus","true");setHasTarget(Boolean(target));}
   if(target&&lastScrolled.current!==stepKey){lastScrolled.current=stepKey;target.scrollIntoView({behavior:"auto",block:"start"});}
  }
  const frame=window.setTimeout(locate,250),timer=window.setInterval(locate,500);
  return()=>{stopped=true;clearTimeout(frame);clearInterval(timer);highlight.current?.removeAttribute("data-ll-tour-focus");highlight.current=null;};
 },[onPage,stepKey,collapsed,obscured]);
 useEffect(()=>{
  const root=document.documentElement;if((onPage||resumable)&&!obscured){root.setAttribute("data-ll-tour-active","true");return()=>root.removeAttribute("data-ll-tour-active");}
 },[onPage,resumable,obscured]);
 useEffect(()=>{
  if(!onPage||collapsed||obscured||!coach.current)return;
  const root=document.documentElement,el=coach.current;
  function size(){root.style.setProperty("--ll-tour-panel-height",Math.ceil(el.getBoundingClientRect().height+20)+"px");}
  size();const observer=new ResizeObserver(size);observer.observe(el);return()=>{observer.disconnect();root.style.removeProperty("--ll-tour-panel-height");};
 },[onPage,collapsed,obscured,stepKey]);
 return <>
 <dialog ref={dialog} className="ll-tour-invite" data-ll-tour-ui onCancel={e=>{e.preventDefault();terminal("skipped");}} aria-labelledby="ll-tour-invite-title">
  <LoadLinkLogo showGlow={false} className="ll-tour-logo"/><h2 id="ll-tour-invite-title">First time on LoadLink?</h2><p>Take a short tour of the features you’ll actually use. You can leave at any point.</p><button type="button" className="ll-tour-primary" onClick={()=>{setInvite(false);router.push("/start");}}>Take a tour</button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>Not now</button>
 </dialog>
 {onPage&&step&&role&&!obscured&&(collapsed?<aside className="ll-tour-mini" data-ll-tour-ui aria-label="Paused tour"><button className="ll-tour-mini-main" onClick={()=>setCollapsed(false)}>Resume tour <small>{number} of {total}</small></button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")} aria-label="End tour">Close</button></aside>:<aside ref={coach} className="ll-tour-coach" data-ll-tour-ui aria-label="LoadLink guided tour">
 <div className="ll-tour-coach-head"><span>Step {number} of {total}</span><div><button type="button" className="ll-tour-text" onClick={()=>setCollapsed(true)}>Minimise</button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>End tour</button></div></div>
 <div className="ll-tour-progress" role="progressbar" aria-label="Tour progress" aria-valuenow={number} aria-valuemin={0} aria-valuemax={total}><i style={{width:(number/total*100)+"%"}}/></div>
 <h2>{step.title}</h2><p>{step.instruction}</p>
 <div className="ll-tour-coach-links">{hasTarget&&<button type="button" onClick={showTarget}>Show me on this page</button>}{step.action&&<button type="button" onClick={()=>{if(!user&&step.action!.href==="/messages")router.push("/login?next=%2Fmessages");else router.push(step.action!.href);}}>{step.action.label}</button>}</div>
 <div className="ll-tour-coach-footer"><button type="button" className="ll-tour-secondary" onClick={()=>go(number-1)}>{number===1?"Change purpose":"Back"}</button><button type="button" className="ll-tour-primary" onClick={()=>go(number+1)}>{number===total?"Finish tour":"Next"}</button></div>
 </aside>)}
 {resumable&&role&&!obscured&&<aside className="ll-tour-mini" data-ll-tour-ui aria-label="Paused tour"><button className="ll-tour-mini-main" onClick={()=>go(number)}>Resume tour <small>{number} of {total}</small></button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>End tour</button></aside>}
 </>;
}
