"use client";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {usePathname,useRouter} from "next/navigation";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import {GUIDE,GUIDE_EVENT,GUIDE_METADATA,getStep,parseGuide,readGuide,saveGuide,stepNumber,startStep,targetPath,type GuideState,type TourStep} from "@/lib/welcomeGuide";
const NEW_ACCOUNT_AFTER=Date.parse("2027-01-01T22:00:00Z");
const AUTO_ROUTES=new Set(["/","/jobs","/contracts","/drivers","/driver-portal","/services","/list-your-vehicle","/search"]);
const PUBLIC_TOUR_ROUTES=new Set([...AUTO_ROUTES,"/packages","/tools","/history","/help"]);
type Spotlight={left:number;top:number;right:number;bottom:number;width:number;height:number};
function targetFor(step:TourStep):HTMLElement|null{
 const visible=(e:HTMLElement)=>e.getClientRects().length>0&&e.getBoundingClientRect().width>4&&e.getBoundingClientRect().height>4&&!e.closest("[data-ll-tour-ui], [hidden], [aria-hidden=true]");
 if(step.selector){
  const match=Array.from(document.querySelectorAll<HTMLElement>(step.selector)).find(visible);
  if(!match)return null;
  return match.closest<HTMLElement>("[data-ll-query-field],[data-ll-location-field]")||match;
 }
 if(step.text){
  const value=step.text.toLowerCase();
  const candidates=Array.from(document.querySelectorAll<HTMLElement>('main a,main button,main summary,main h2,main h3')).filter(visible);
  const exact=candidates.find(e=>e.textContent?.trim().toLowerCase()===value);
  if(exact)return exact.closest<HTMLElement>("button,a,summary")||exact;
 }
 return null;
}
function blurOutside(target:HTMLElement|null){
 const nodes:HTMLElement[]=[];
 if(target){
  // Apply blur to sibling branches, never the selected control or its
  // ancestors. This avoids reliance on GPU-heavy full-screen backdrop blur.
  let current:HTMLElement|null=target;
  while(current&&current!==document.body){
   const parent:HTMLElement|null=current.parentElement;
   if(!parent)break;
   for(const child of Array.from(parent.children)){
    if(!(child instanceof HTMLElement)||child===current||child.matches("script,style,link,meta,[data-ll-tour-ui]")||child.querySelector("[data-ll-tour-ui]"))continue;
    child.setAttribute("data-ll-tour-muted","true");nodes.push(child);
   }
   current=parent;
  }
 }
 return ()=>nodes.forEach(el=>el.removeAttribute("data-ll-tour-muted"));
}
function SpotlightMask({rect}:{rect:Spotlight|null}){
 if(!rect)return null;
 const {left:l,top:t,right:r,bottom:b,width:w,height:h}=rect;
 const radius=Math.min(11,(r-l)/2,(b-t)/2);
 const hole=`M ${l+radius} ${t} H ${r-radius} Q ${r} ${t} ${r} ${t+radius} V ${b-radius} Q ${r} ${b} ${r-radius} ${b} H ${l+radius} Q ${l} ${b} ${l} ${b-radius} V ${t+radius} Q ${l} ${t} ${l+radius} ${t} Z`;
 return createPortal(<div className="ll-tour-mask" aria-hidden="true" data-ll-tour-ui><svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none"><path className="ll-tour-mask-fill" d={`M 0 0 H ${w} V ${h} H 0 Z ${hole}`} fillRule="evenodd"/><rect x={l+1} y={t+1} width={r-l-2} height={b-t-2} rx={radius} fill="none" stroke="#eeb939" strokeWidth="2"/></svg></div>,document.body);

}
export default function WelcomeGuide(){
 const account=useLoadLinkAccount(),pathname=usePathname(),router=useRouter(),inviteCard=useRef<HTMLDivElement>(null),coach=useRef<HTMLElement>(null),highlight=useRef<HTMLElement|null>(null),lastScrolled=useRef("");
 const user=account.user&&!account.user.is_anonymous?account.user:null,id=user?.id||"guest";
 const dealerReady=account.dealer?.verification_status==="approved"&&account.profile?.subscription_plan==="dealer";
 const [panelHeight,setPanelHeight]=useState(164);
 const [record,setRecord]=useState<GuideState|null>(null),[invite,setInvite]=useState(false),[collapsed,setCollapsed]=useState(false),[obscured,setObscured]=useState(false),[rect,setRect]=useState<Spotlight|null>(null),[missing,setMissing]=useState(false);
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
 useEffect(()=>{
  if(!invite)return;
  const previous=document.activeElement as HTMLElement|null;
  inviteCard.current?.focus({preventScroll:true});
  function key(e:KeyboardEvent){
   if(e.key==="Escape"){terminal("skipped");return;}
   if(e.key==="Tab"){const buttons=inviteCard.current?.querySelectorAll<HTMLButtonElement>("button");if(!buttons?.length)return;if(e.shiftKey&&(document.activeElement===buttons[0]||document.activeElement===inviteCard.current)){e.preventDefault();buttons[buttons.length-1].focus();}else if(!e.shiftKey&&document.activeElement===buttons[buttons.length-1]){e.preventDefault();buttons[0].focus();}}
  }
  window.addEventListener("keydown",key);
  return()=>{window.removeEventListener("keydown",key);if(previous?.isConnected&&previous!==document.body)previous.focus({preventScroll:true});};
 },[invite]);
 function terminal(status:"skipped"|"complete",role=record?.role){const value:GuideState={status,role,step:record?.step};saveGuide(id,value);if(user)void supabase.auth.updateUser({data:{[GUIDE_METADATA]:value}});setInvite(false);}
 const active=Boolean(record?.status==="active"&&record.role&&record.mode==="tour"&&record.target&&record.until&&record.until>Date.now());
 const role=record?.role,number=role?stepNumber(record?.step,role):1,total=role?GUIDE[role].steps.length:1;
 const step=role?getStep(role,number,Boolean(user),dealerReady):null;
 const onPage=active&&step&&record?.target&&targetPath(step.href)===pathname;
 const resumable=active&&!onPage&&(PUBLIC_TOUR_ROUTES.has(pathname)||pathname.startsWith("/listing/")||["/messages","/my-posts","/driver-profile","/dealer/apply","/services/manage"].includes(pathname));
 const stepKey=role+":"+number+":"+pathname;
 function go(n:number){if(!role)return;if(n<1){router.push("/start");return;}if(n>total){terminal("complete",role);return;}const href=startStep(id,role,n,Boolean(user),dealerReady);setCollapsed(false);setRect(null);setMissing(false);router.push(href);}
 
 useEffect(()=>{setCollapsed(false);setRect(null);setMissing(false);lastScrolled.current="";},[stepKey]);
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
  if(!onPage||!step||collapsed||obscured){setRect(null);return;}
  let stopped=false,raf=0,settled=false,last="",miss=0,scrollTimer=0,lastFind=0,lastVisible=Date.now(),wasMissing=false,clearBlur=()=>{};
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function locate(){
   if(stopped)return;
   const now=Date.now();
   const target=highlight.current?.isConnected&&now-lastFind<220?highlight.current:targetFor(step!);
   if(now-lastFind>=220)lastFind=now;
   if(highlight.current!==target){highlight.current?.removeAttribute("data-ll-tour-focus");highlight.current=target;target?.setAttribute("data-ll-tour-focus","true");clearBlur();clearBlur=blurOutside(target);settled=false;}
   if(!target){if(!miss)miss=Date.now();if(Date.now()-miss>3500&&!wasMissing){wasMissing=true;setMissing(true);}if(last){last="";setRect(null);}raf=requestAnimationFrame(locate);return;}
   miss=0;
   const w=window.innerWidth,h=window.innerHeight,r=target.getBoundingClientRect();
   const topLimit=4,bottomLimit=h-4;
   if(!settled){
    if(lastScrolled.current!==stepKey){
     lastScrolled.current=stepKey;
     const safeTop=w<=720?Math.min(100,h/5):110;
     const freeBottom=h-Math.max(150,coach.current?.getBoundingClientRect().height||164)-25;
     const desired=Math.max(safeTop,(freeBottom-r.height+safeTop)/2);
     const delta=r.top-desired;
     if(Math.abs(delta)>12&&!(r.top>=safeTop&&r.bottom<=freeBottom)){
       window.scrollBy({top:delta,behavior:reduced?"auto":"smooth"});
       window.clearTimeout(scrollTimer);scrollTimer=window.setTimeout(()=>{settled=true;},520);
     }else settled=true;
    }else settled=true;
   }
   const x=Math.max(3,r.left-5),y=Math.max(topLimit,r.top-5),right=Math.min(w-3,r.right+5),bottom=Math.min(bottomLimit,r.bottom+5);
   if(bottom>y+4&&right>x+4){
    lastVisible=Date.now();if(wasMissing){wasMissing=false;setMissing(false);}
    const next={left:Math.round(x),top:Math.round(y),right:Math.round(right),bottom:Math.round(bottom),width:w,height:h};
    const key=JSON.stringify(next);if(key!==last){last=key;setRect(next);}
   }else{if(last){last="";setRect(null);}if(Date.now()-lastVisible>3500&&!wasMissing){wasMissing=true;setMissing(true);}}
   raf=requestAnimationFrame(locate);
  }
  raf=requestAnimationFrame(locate);
  return()=>{stopped=true;cancelAnimationFrame(raf);clearTimeout(scrollTimer);clearBlur();highlight.current?.removeAttribute("data-ll-tour-focus");highlight.current=null;};
 },[onPage,stepKey,collapsed,obscured]);
 useEffect(()=>{
  const root=document.documentElement;if(onPage&&!collapsed&&!obscured){root.setAttribute("data-ll-tour-active","true");return()=>root.removeAttribute("data-ll-tour-active");}
 },[onPage,collapsed,obscured]);
 useEffect(()=>{
  if(!onPage||collapsed||obscured||!coach.current)return;
  const root=document.documentElement,el=coach.current;
  function size(){const height=Math.ceil(el.getBoundingClientRect().height);setPanelHeight(height);root.style.setProperty("--ll-tour-panel-height",(height+20)+"px");}
  size();const observer=new ResizeObserver(size);observer.observe(el);return()=>{observer.disconnect();root.style.removeProperty("--ll-tour-panel-height");};
 },[onPage,collapsed,obscured,stepKey]);
 useEffect(()=>{if(!onPage||collapsed||obscured)return;function escape(e:KeyboardEvent){if(e.key==="Escape")setCollapsed(true);}window.addEventListener("keydown",escape);return()=>window.removeEventListener("keydown",escape);},[onPage,collapsed,obscured]);
 const coachTop=rect&&rect.width<=720?(rect.bottom+12+panelHeight<=rect.height-10?rect.bottom+12:rect.top-panelHeight-12>=10?rect.top-panelHeight-12:undefined):undefined;
 return <>
 {onPage&&!collapsed&&!obscured&&<SpotlightMask rect={rect}/>}
 {invite&&typeof document!=="undefined"&&createPortal(<div className="ll-tour-invite-overlay" data-ll-tour-ui onMouseDown={e=>{if(e.target===e.currentTarget)terminal("skipped");}}><div className="ll-tour-invite-card ll-tour-invite" role="dialog" aria-modal="true" aria-labelledby="ll-tour-invite-title" tabIndex={-1} ref={inviteCard}><h2 id="ll-tour-invite-title">New to LoadLink?</h2><p>We'll show you the features that match what you do.</p><div className="ll-tour-invite-actions"><button type="button" className="ll-tour-secondary" onClick={()=>terminal("skipped")}>Not now</button><button type="button" className="ll-tour-primary" onClick={()=>{setInvite(false);router.push("/start");}}>Take a tour</button></div></div></div>,document.body)}

 {onPage&&step&&role&&!obscured&&(collapsed?<aside className="ll-tour-mini" data-ll-tour-ui aria-label="Paused tour"><button className="ll-tour-mini-main" onClick={()=>setCollapsed(false)}>Resume tour <small>{number} of {total}</small></button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")} aria-label="End tour">Close</button></aside>:<aside ref={coach} className="ll-tour-coach" style={coachTop===undefined?undefined:{top:coachTop,bottom:"auto"}} data-ll-tour-ui aria-label="LoadLink guided tour">
 <div className="ll-tour-coach-head"><span>Step {number} of {total}</span><div><button type="button" className="ll-tour-text" onClick={()=>setCollapsed(true)}>Minimise</button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>End tour</button></div></div>
 
 <div key={stepKey} className="ll-tour-step-copy"><h2>{missing?"Control unavailable":rect?step.title:"Finding your next step…"}</h2><p>{missing?"This control is not currently available. You can move on or end the tour.":rect?step.instruction:"One moment while LoadLink opens the right section."}</p></div>
 <div className="ll-tour-coach-links">{rect&&step.action&&<button type="button" onClick={()=>{if(!user&&step.action!.href==="/messages")router.push("/login?next=%2Fmessages");else router.push(step.action!.href);}}>{step.action.label}</button>}</div>
 <div className="ll-tour-coach-footer"><button type="button" className="ll-tour-secondary" onClick={()=>go(number-1)}>Back</button><button type="button" className="ll-tour-primary" onClick={()=>go(number+1)} disabled={!rect&&!missing}>{number===total?"Finish tour":"Next"}</button></div>
 </aside>)}
 {resumable&&role&&!obscured&&<aside className="ll-tour-mini" data-ll-tour-ui aria-label="Paused tour"><button className="ll-tour-mini-main" onClick={()=>go(number)}>Resume tour <small>{number} of {total}</small></button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>End tour</button></aside>}
 </>;
}
