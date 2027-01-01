"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import {EMAIL_OPT_IN_EVENT,EMAIL_OPT_IN_PENDING} from "@/lib/emailOptIn";
type Choices={jobs:boolean;contracts:boolean;driver_jobs:boolean;marketing:boolean;province:string};
const empty:Choices={jobs:false,contracts:false,driver_jobs:false,marketing:false,province:"All South Africa"};
const provinces=["All South Africa","Eastern Cape","Free State","Gauteng","KwaZulu-Natal","Limpopo","Mpumalanga","North West","Northern Cape","Western Cape"];
const options=[["driver_jobs","Driver vacancies"],["jobs","Transport jobs"],["contracts","Contract opportunities"],["marketing","News and promotions"]] as const;
async function save(choice:Choices){
 const {error}=await supabase.rpc("loadlink_save_email_preferences",{p_jobs:choice.jobs,p_contracts:choice.contracts,p_driver_jobs:choice.driver_jobs,p_marketing:choice.marketing,p_province:choice.province});
 if(error)throw error;
}
const css=`
.ll-email-pref{--em-bg:#fff;--em-fg:#171717;--em-muted:#666;--em-line:#ddd;color:var(--em-fg);font-family:inherit}
html[data-loadlink-theme=dark] .ll-email-pref{--em-bg:#171717;--em-fg:#f4f4f4;--em-muted:#b6b6b6;--em-line:#454545}
dialog.ll-email-pref{position:fixed!important;inset:0!important;margin:auto!important;padding:0!important;width:min(420px,calc(100vw - 28px))!important;max-height:calc(100dvh - 32px)!important;max-width:none!important;background:var(--em-bg)!important;color:var(--em-fg)!important;border:1px solid var(--em-line)!important;border-radius:14px!important;box-shadow:0 16px 70px #0004!important;overflow:hidden!important}
dialog.ll-email-pref:not([open]){display:none!important}dialog.ll-email-pref::backdrop{background:#0006;backdrop-filter:blur(3px)}
.ll-email-inner{display:flex;flex-direction:column;max-height:calc(100dvh - 34px);min-height:0}
.ll-email-head{padding:22px 20px 12px}
.ll-email-head h2{font-size:23px!important;font-weight:750!important;line-height:1.2!important;letter-spacing:-.025em!important;margin:0 0 10px!important;color:var(--em-fg)!important}
.ll-email-head p,.ll-email-note{font-size:13px!important;line-height:1.5!important;color:var(--em-muted)!important;margin:0!important}
.ll-email-fields{overflow:auto;overscroll-behavior:contain;min-height:0;padding:0 20px 10px}
.ll-email-option{display:flex!important;align-items:center;gap:11px;min-height:43px;border-bottom:1px solid var(--em-line);font-size:14px!important;font-weight:600!important;color:var(--em-fg)!important}
.ll-email-option input{appearance:auto!important;accent-color:#eeb52d;width:18px!important;height:18px!important;min-width:18px;margin:0!important;box-shadow:none!important}
.ll-email-area{display:block;font-size:13px;font-weight:600;margin:13px 0 10px}
.ll-email-area select{display:block;width:100%;min-height:42px;margin-top:6px;padding:8px 10px;border:1px solid var(--em-line);border-radius:8px;background:var(--em-bg);color:var(--em-fg);font-size:16px}
.ll-email-footer{flex-shrink:0;padding:12px 20px 19px;display:grid;gap:5px;border-top:1px solid var(--em-line);background:var(--em-bg)}
.ll-email-save,.ll-email-decline{min-height:44px!important;width:100%;padding:9px 14px!important;border-radius:8px!important;font-size:14px!important;font-weight:650!important;line-height:1.25!important;letter-spacing:0!important;text-transform:none!important;box-shadow:none!important}
.ll-email-save{background:#edb83d!important;color:#171717!important;border:1px solid #edb83d!important}
.ll-email-decline{background:transparent!important;color:var(--em-fg)!important;border:0!important}
.ll-email-error{font-size:13px;color:#ba3426;padding:0 20px 8px}
.ll-email-settings{max-width:540px;margin:24px auto;padding:0 16px}.ll-email-settings .ll-email-inner{max-height:none;border:1px solid var(--em-line);border-radius:12px;background:var(--em-bg)}
`;
function PreferenceForm({initial,onDone,modal}:{initial:Choices;onDone:()=>void;modal:boolean}){
 const [value,setValue]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState(""),[expanded,setExpanded]=useState(!modal);
 async function submit(choice:Choices){
  if(busy)return;setBusy(true);setError("");
  try{await save(choice);onDone();}catch{setError("Could not save your choices. Please try again.");}finally{setBusy(false);}
 }
 return <div className="ll-email-inner">
 <header className="ll-email-head"><h2>{expanded?"Email preferences":"Email updates from LoadLink?"}</h2><p>{expanded?"Choose the emails you want. Up to two opportunity emails a day and one promotional email a week.":"Receive relevant jobs, contracts or occasional offers in your inbox. This is optional."}</p></header>
 {expanded&&<div className="ll-email-fields">{options.map(([key,label])=><label key={key} className="ll-email-option"><input type="checkbox" checked={value[key]} onChange={e=>setValue(v=>({...v,[key]:e.target.checked}))}/>{label}</label>)}
 <label className="ll-email-area">Preferred province<select value={value.province} onChange={e=>setValue(v=>({...v,province:e.target.value}))}>{provinces.map(p=><option key={p}>{p}</option>)}</select></label>
 <p className="ll-email-note">Your account emails and in-app notifications are separate. Change these choices in Settings at any time.</p></div>}
 {error&&<p role="alert" className="ll-email-error">{error}</p>}
 <footer className="ll-email-footer"><button type="button" disabled={busy} className="ll-email-save" onClick={()=>expanded?void submit(value):setExpanded(true)}>{busy?"Saving…":expanded?"Save preferences":"Choose updates"}</button>{modal&&<button type="button" disabled={busy} className="ll-email-decline" onClick={()=>void submit(empty)}>Not now</button>}</footer></div>
}
export function EmailPreferencesPrompt(){
 const pathname=usePathname(),dialog=useRef<HTMLDialogElement>(null);
 const [open,setOpen]=useState(false),[pending,setPending]=useState(false);
 useEffect(()=>{function sync(){try{const stamp=Number(sessionStorage.getItem(EMAIL_OPT_IN_PENDING));setPending(Boolean(stamp&&Date.now()-stamp<10*60*1000));}catch{setPending(false);}}function event(){setPending(true);}sync();window.addEventListener(EMAIL_OPT_IN_EVENT,event);return()=>window.removeEventListener(EMAIL_OPT_IN_EVENT,event);},[]);
 function clear(){try{sessionStorage.removeItem(EMAIL_OPT_IN_PENDING);}catch{}setPending(false);setOpen(false);}
 useEffect(()=>{
  if(!pending||open)return;
  let cancelled=false,busy=false,timer:number|undefined;
  const check=async()=>{
   if(cancelled||busy||document.querySelector('dialog[open],[role="dialog"][aria-modal="true"],[data-ll-tour-ui].ll-tour-coach,[data-loadlink-cookie-panel="true"]')||document.activeElement?.matches("input,textarea,select,[contenteditable=true]"))return;
   busy=true;
   try{const {data:{user}}=await supabase.auth.getUser();if(!user||user.is_anonymous||cancelled)return;
   const {data,error}=await supabase.from("loadlink_email_preferences").select("user_id").eq("user_id",user.id).maybeSingle();if(cancelled||error)return;if(data){clear();return;}setOpen(true);}finally{busy=false;}
  };
  // Let submission feedback and navigation finish before asking for optional consent.
  const start=window.setTimeout(()=>{void check();timer=window.setInterval(check,2000);},4200);
  return()=>{cancelled=true;window.clearTimeout(start);window.clearInterval(timer);};
 },[pending,open,pathname]);
 useEffect(()=>{const d=dialog.current;if(open&&d&&!d.open){try{d.showModal();}catch{clear();}}else if(!open&&d?.open)d.close();},[open]);
 if(!open)return null;
 return <><style>{css}</style><dialog ref={dialog} className="ll-email-pref" aria-label="Optional email updates" onCancel={e=>{e.preventDefault();clear();}}><PreferenceForm initial={empty} modal onDone={clear}/></dialog></>;
}
export function EmailPreferencesSettings(){
 const [state,setState]=useState<Choices|null>(null),[error,setError]=useState(""),[saved,setSaved]=useState(false);
 useEffect(()=>{let active=true;(async()=>{const {data:{user}}=await supabase.auth.getUser();if(!active)return;if(!user||user.is_anonymous){setError("Sign in to manage your email preferences.");return;}const {data,error}=await supabase.from("loadlink_email_preferences").select("jobs,contracts,driver_jobs,marketing,province").eq("user_id",user.id).maybeSingle();if(!active)return;if(error){setError("Unable to load your preferences.");return;}setState(data||empty);})();return()=>{active=false;};},[]);
 return <main className="ll-email-pref ll-email-settings"><style>{css}</style><a href="/account/settings#notifications" className="mb-4 inline-block text-sm font-semibold">← Notifications</a>{error?<p role="alert">{error}</p>:state?<><PreferenceForm initial={state} modal={false} onDone={()=>setSaved(true)}/>{saved&&<p role="status" className="mt-3 text-sm font-semibold">Email preferences saved.</p>}</>:<p>Loading preferences…</p>}</main>
}
