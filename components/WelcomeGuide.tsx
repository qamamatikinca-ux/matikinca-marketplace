"use client";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {usePathname,useRouter} from "next/navigation";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {LANGUAGES,UI,tr,isLanguage,type GuideLanguage} from "@/lib/guideCopy";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import {GUIDE,GUIDE_EVENT,GUIDE_LANGUAGE_EVENT,GUIDE_METADATA,ROLE_DESTINATIONS,getStep,parseGuide,readGuide,readGuideLanguage,saveGuide,saveGuideLanguage,stepNumber,startStep,targetPath,type GuideRole,type GuideState,type TourStep} from "@/lib/welcomeGuide";
const NEW_ACCOUNT_AFTER=Date.parse("2027-01-01T22:00:00Z");
const AUTO_ROUTES=new Set(["/","/jobs","/contracts","/drivers","/driver-portal","/services","/list-your-vehicle","/search"]);
const PUBLIC_TOUR_ROUTES=new Set([...AUTO_ROUTES,"/packages","/tools","/history","/help"]);
type Spotlight={left:number;top:number;right:number;bottom:number;width:number;height:number};
function targetFor(step:TourStep):HTMLElement|null{
 const visible=(e:HTMLElement)=>e.getClientRects().length>0&&e.getBoundingClientRect().width>4&&e.getBoundingClientRect().height>4&&!e.closest("[data-ll-tour-ui], [hidden], [aria-hidden=true]");
 if(step.selector){
  const match=Array.from(document.querySelectorAll<HTMLElement>(step.selector)).find(visible);
  if(match)return match.closest<HTMLElement>("[data-ll-query-field],[data-ll-location-field]")||match;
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
 const [panelHeight,setPanelHeight]=useState(164),[language,setLanguage]=useState<GuideLanguage>("en"),[finishedRole,setFinishedRole]=useState<GuideRole|null>(null),[expanded,setExpanded]=useState(false);
 const t=(key:keyof typeof UI)=>tr(UI[key],language);
 const [record,setRecord]=useState<GuideState|null>(null),[invite,setInvite]=useState(false),[collapsed,setCollapsed]=useState(false),[obscured,setObscured]=useState(false),[rect,setRect]=useState<Spotlight|null>(null),[missing,setMissing]=useState(false);
 useEffect(()=>{
  if(!account.ready)return;
  function sync(){
   const local=readGuide(id),remote=parseGuide(user?.user_metadata?.[GUIDE_METADATA]);let next=local||remote;
   if(!next&&id!=="guest"){try{const carry=parseGuide(JSON.parse(sessionStorage.getItem("loadlink-guide-signin")||"null"));if(carry&&user&&Date.parse(user.created_at)>=NEW_ACCOUNT_AFTER){next=carry;sessionStorage.removeItem("loadlink-guide-signin");saveGuide(id,carry);if(carry.status!=="active")void supabase.auth.updateUser({data:{[GUIDE_METADATA]:carry}});}}catch{}}
   setRecord(next);setLanguage(next?.language||readGuideLanguage());
  }
  sync();window.addEventListener(GUIDE_EVENT,sync);window.addEventListener("storage",sync);const changeLanguage=()=>setLanguage(readGuideLanguage());window.addEventListener(GUIDE_LANGUAGE_EVENT,changeLanguage);
  return()=>{window.removeEventListener(GUIDE_EVENT,sync);window.removeEventListener("storage",sync);window.removeEventListener(GUIDE_LANGUAGE_EVENT,changeLanguage);};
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
   if(e.key==="Tab"){const buttons=inviteCard.current?.querySelectorAll<HTMLElement>("button,select");if(!buttons?.length)return;if(e.shiftKey&&(document.activeElement===buttons[0]||document.activeElement===inviteCard.current)){e.preventDefault();buttons[buttons.length-1].focus();}else if(!e.shiftKey&&document.activeElement===buttons[buttons.length-1]){e.preventDefault();buttons[0].focus();}}
  }
  window.addEventListener("keydown",key);
  return()=>{window.removeEventListener("keydown",key);if(previous?.isConnected&&previous!==document.body)previous.focus({preventScroll:true});};
 },[invite]);
 function terminal(status:"skipped"|"complete",role=record?.role){const value:GuideState={status,role,step:record?.step,language,version:2};saveGuide(id,value);if(user)void supabase.auth.updateUser({data:{[GUIDE_METADATA]:value}});setInvite(false);if(status==="complete"&&role)setFinishedRole(role);}
 const active=Boolean(record?.status==="active"&&record.role&&record.mode==="tour"&&record.target&&record.until&&record.until>Date.now());
 const role=record?.role,number=role?stepNumber(record?.step,role):1,total=role?GUIDE[role].steps.length:1;
 const step=role?getStep(role,number,Boolean(user),dealerReady,language):null;
 const onPage=active&&step&&record?.target&&targetPath(step.href)===pathname;
 const resumable=active&&!onPage&&(PUBLIC_TOUR_ROUTES.has(pathname)||pathname.startsWith("/listing/")||["/messages","/my-posts","/driver-profile","/dealer/apply","/dealer","/services/manage","/services/request","/account/settings","/account/packages","/notifications","/jobs/list","/contracts/post","/location-settings","/tools/truck-finance","/tools/vehicle-price-guide"].includes(pathname));
 const stepKey=role+":"+number+":"+pathname;
 function go(n:number){if(!role)return;if(n<1){router.push("/start?role="+role+"&lang="+language);return;}if(n>total){terminal("complete",role);return;}const href=startStep(id,role,n,Boolean(user),dealerReady,language);setCollapsed(false);setExpanded(false);setMissing(false);if(targetPath(href)!==pathname||href.split("?")[1]!==location.search.slice(1)&&href.includes("?"))router.push(href,{scroll:false});}
 
 useEffect(()=>{setCollapsed(false);setExpanded(false);setRect(null);setMissing(false);lastScrolled.current="";},[stepKey]);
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
  function schedule(){if(!stopped&&!raf)raf=requestAnimationFrame(locate);}
  function locate(){
   raf=0;if(stopped)return;
   const now=Date.now();
   const target=highlight.current?.isConnected&&now-lastFind<180?highlight.current:targetFor(step!);
   if(now-lastFind>=180)lastFind=now;
   if(highlight.current!==target){highlight.current?.removeAttribute("data-ll-tour-focus");highlight.current=target;target?.setAttribute("data-ll-tour-focus","true");clearBlur();clearBlur=blurOutside(target);settled=false;}
   if(!target){if(!miss)miss=Date.now();if(Date.now()-miss>1400&&!wasMissing){wasMissing=true;setMissing(true);}if(last){last="";setRect(null);}return;}
   miss=0;
   const w=window.innerWidth,h=window.visualViewport?.height||window.innerHeight,r=target.getBoundingClientRect();
   const topLimit=4,bottomLimit=h-4;
   if(!settled){
    if(lastScrolled.current!==stepKey){
     lastScrolled.current=stepKey;
     const header=document.querySelector<HTMLElement>('header[data-loadlink-site-header], [data-loadlink-site-header]');
     const top=Math.max(12,Math.min(h/3,header?.getBoundingClientRect().bottom||80));
     const panel=coach.current?.getBoundingClientRect().height||180;
     const freeBottom=Math.max(top+55,h-panel-22);
     const desired=Math.max(top+8,(freeBottom-r.height+top)/2);
     const delta=r.top-desired;
     if(Math.abs(delta)>14&&!(r.top>=top&&r.bottom<=freeBottom)){
       window.scrollBy({top:delta,behavior:reduced?"auto":"smooth"});
       window.clearTimeout(scrollTimer);scrollTimer=window.setTimeout(()=>{settled=true;schedule();},450);
     }else settled=true;
    }else settled=true;
   }
   const x=Math.max(3,r.left-5),y=Math.max(topLimit,r.top-5),right=Math.min(w-3,r.right+5),bottom=Math.min(bottomLimit,r.bottom+5);
   if(bottom>y+4&&right>x+4){
    lastVisible=Date.now();if(wasMissing){wasMissing=false;setMissing(false);}
    const next={left:Math.round(x),top:Math.round(y),right:Math.round(right),bottom:Math.round(bottom),width:w,height:Math.round(h)};
    const key=JSON.stringify(next);if(key!==last){last=key;setRect(next);}
   }else{if(last){last="";setRect(null);}if(Date.now()-lastVisible>1400&&!wasMissing){wasMissing=true;setMissing(true);}}
  }
  schedule();const look=window.setInterval(schedule,180);
  window.addEventListener("scroll",schedule,{passive:true,capture:true});window.addEventListener("resize",schedule,{passive:true});window.visualViewport?.addEventListener("resize",schedule);
  return()=>{stopped=true;cancelAnimationFrame(raf);clearInterval(look);clearTimeout(scrollTimer);window.removeEventListener("scroll",schedule,true);window.removeEventListener("resize",schedule);window.visualViewport?.removeEventListener("resize",schedule);clearBlur();highlight.current?.removeAttribute("data-ll-tour-focus");highlight.current=null;};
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
 const coachTop=rect&&(rect.width<=720||rect.right>rect.width-420)?(rect.bottom+12+panelHeight<=rect.height-10?rect.bottom+12:rect.top-panelHeight-12>=10?rect.top-panelHeight-12:undefined):undefined;
 const coachStyle=coachTop===undefined?undefined:{top:coachTop,bottom:"auto"};
 function chooseLanguage(value:string){if(isLanguage(value)){setLanguage(value);saveGuideLanguage(value);if(record)saveGuide(id,{...record,language:value,version:2});}}
 function openAction(href:string){if(!user&&["/messages","/dealer","/dealer/apply","/services/manage"].includes(targetPath(href)))router.push("/login?next="+encodeURIComponent(href));else router.push(href);}

 return <>
 {onPage&&!collapsed&&!obscured&&<SpotlightMask rect={rect}/>}
 {invite&&typeof document!=="undefined"&&createPortal(<div className="ll-tour-invite-overlay" data-ll-tour-ui onMouseDown={e=>{if(e.target===e.currentTarget)terminal("skipped");}}><div className="ll-tour-invite-card ll-tour-invite" lang={language} role="dialog" aria-modal="true" aria-labelledby="ll-tour-invite-title" tabIndex={-1} ref={inviteCard}><h2 id="ll-tour-invite-title">{t("invite")}</h2><p>{t("inviteCopy")}</p><div className="ll-tour-language"><label htmlFor="ll-tour-invite-language">{t("language")}</label><select id="ll-tour-invite-language" value={language} onChange={e=>chooseLanguage(e.target.value)}>{LANGUAGES.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select></div><div className="ll-tour-invite-actions"><button type="button" className="ll-tour-secondary" onClick={()=>terminal("skipped")}>{t("notNow")}</button><button type="button" className="ll-tour-primary" onClick={()=>{setInvite(false);router.push("/start?lang="+language);}}>{t("start")}</button></div></div></div>,document.body)}
 {onPage&&step&&role&&!obscured&&(collapsed?<aside className="ll-tour-mini" data-ll-tour-ui lang={language} aria-label={t("resume")}><button className="ll-tour-mini-main" onClick={()=>setCollapsed(false)}>{t("resume")} <small>{number}/{total}</small></button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>{t("end")}</button></aside>:<aside ref={coach} className="ll-tour-coach ll-tour-coach-v2" style={coachStyle} data-ll-tour-ui lang={language} aria-label={t("step")}>
 <div className="ll-tour-coach-head"><span>{t("step")} {number}/{total}</span><div><button type="button" className="ll-tour-text" onClick={()=>setCollapsed(true)}>{t("pause")}</button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>{t("end")}</button></div></div>
 <div className="ll-tour-progress" role="progressbar" aria-label={t("step")} aria-valuenow={number} aria-valuemin={0} aria-valuemax={total}><i style={{width:(number/total*100)+"%"}}/></div>
 <div key={stepKey} className="ll-tour-step-copy" aria-live="polite"><h2>{step.title}</h2><p>{step.instruction}</p>{missing&&<p className="ll-tour-missing">{t("missing")}</p>}{!rect&&!missing&&<span className="ll-tour-loading" aria-live="polite">{t("loading")}</span>}</div>
 {step.detail&&<div className="ll-tour-detail"><button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{t("details")}<LoadLinkIcon name="chevronDown" size={15}/></button>{expanded&&<p>{step.detail}</p>}</div>}
 {step.action&&<div className="ll-tour-coach-links"><button type="button" onClick={()=>openAction(step.action!.href)}>{step.action.label}<LoadLinkIcon name="arrowUpRight" size={14}/></button></div>}
 <div className="ll-tour-coach-footer"><button type="button" className="ll-tour-secondary" onClick={()=>go(number-1)}><LoadLinkIcon name="chevronLeft" size={16}/>{t("back")}</button><button type="button" className="ll-tour-primary" onClick={()=>go(number+1)}>{number===total?t("finish"):t("next")}<LoadLinkIcon name="chevronRight" size={16}/></button></div>
 </aside>)}
 {resumable&&role&&!obscured&&<aside className="ll-tour-mini" data-ll-tour-ui lang={language} aria-label={t("resume")}><button className="ll-tour-mini-main" onClick={()=>go(number)}>{t("resume")} <small>{number}/{total}</small></button><button type="button" className="ll-tour-text" onClick={()=>terminal("skipped")}>{t("end")}</button></aside>}
 {finishedRole&&typeof document!=="undefined"&&createPortal(<div className="ll-tour-invite-overlay" data-ll-tour-ui onMouseDown={e=>{if(e.target===e.currentTarget)setFinishedRole(null);}}><div className="ll-tour-invite-card" lang={language} role="dialog" aria-modal="true" aria-labelledby="ll-tour-complete-title"><div className="ll-tour-complete-icon"><LoadLinkIcon name="check" size={25}/></div><h2 id="ll-tour-complete-title">{t("done")}</h2><p>{t("doneCopy")}</p><div className="ll-tour-invite-actions"><button type="button" className="ll-tour-secondary" onClick={()=>setFinishedRole(null)}>{t("browse")}</button><button type="button" className="ll-tour-primary" onClick={()=>{router.push(ROLE_DESTINATIONS[finishedRole]);setFinishedRole(null);}}>{t("continue")}</button></div></div></div>,document.body)}
 </>;
}
