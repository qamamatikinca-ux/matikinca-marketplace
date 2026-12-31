"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import type { CSSProperties } from "react";

type Choices={jobs:boolean;contracts:boolean;driver_jobs:boolean;marketing:boolean;province:string};
const empty:Choices={jobs:false,contracts:false,driver_jobs:false,marketing:false,province:"All South Africa"};
const provinces=["All South Africa","Eastern Cape","Free State","Gauteng","KwaZulu-Natal","Limpopo","Mpumalanga","North West","Northern Cape","Western Cape"];
const options=[["driver_jobs","Professional driver jobs","New approved driver vacancies in your preferred area."],["jobs","Transport jobs","New loads and transport work for your fleet."],["contracts","Contracts","New longer-term logistics opportunities."],["marketing","LoadLink news and promotions","Occasional product updates, industry news and genuine offers."]] as const;
const card:CSSProperties={background:"var(--ll-email-bg,#fff)",color:"var(--ll-email-fg,#181818)",border:"1px solid #d8d8d8",borderRadius:18,padding:22,boxShadow:"0 10px 40px #0002",fontFamily:"inherit"};
const button:CSSProperties={background:"#eeb52d",color:"#171717",border:"1px solid #e1a51c",borderRadius:10,padding:"12px 16px",fontWeight:700,cursor:"pointer"};
function PreferenceForm({initial,onDone,modal}:{initial:Choices;onDone:()=>void;modal:boolean}){
 const [value,setValue]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState("");
 async function save(choice:Choices){
  setBusy(true);setError("");
  const {error}=await supabase.rpc("loadlink_save_email_preferences",{p_jobs:choice.jobs,p_contracts:choice.contracts,p_driver_jobs:choice.driver_jobs,p_marketing:choice.marketing,p_province:choice.province});
  setBusy(false);if(error){setError("Could not save your preferences. Please try again.");return;}onDone();
 }
 return <section aria-label="Email preferences" style={card}>
 <div style={{height:5,width:44,background:"#eeb52d",borderRadius:3,marginBottom:12}}/>
 <h2 style={{fontSize:23,lineHeight:1.2,margin:"0 0 8px",fontWeight:800}}>Stay one step ahead.</h2>
 <p style={{fontSize:14,lineHeight:1.5,margin:"0 0 17px",opacity:.8}}>Choose what LoadLink can send to your email. Get up to two relevant opportunity emails a day in total, plus an occasional promotional email if you choose news and promotions.</p>
 <div style={{display:"grid",gap:10}}>{options.map(([key,label,description])=><label key={key} style={{display:"flex",alignItems:"flex-start",gap:11,cursor:"pointer",padding:"9px 0",borderBottom:"1px solid #9993"}}><input type="checkbox" checked={value[key]} onChange={e=>setValue(v=>({...v,[key]:e.target.checked}))} style={{width:20,height:20,flexShrink:0,accentColor:"#eeb52d",marginTop:3}}/><span><strong style={{display:"block",fontSize:15}}>{label}</strong><small style={{display:"block",opacity:.75,fontSize:12,lineHeight:1.4,marginTop:3}}>{description}</small></span></label>)}</div>
 <label style={{display:"block",fontWeight:700,fontSize:13,marginTop:14}}>Preferred area<select value={value.province} onChange={e=>setValue(v=>({...v,province:e.target.value}))} style={{display:"block",width:"100%",marginTop:7,padding:11,border:"1px solid #bdbdbd",borderRadius:9,background:"var(--ll-email-bg,#fff)",color:"inherit",fontSize:16}}>{provinces.map(p=><option key={p}>{p}</option>)}</select></label>
 <p style={{fontSize:12,lineHeight:1.5,opacity:.75,margin:"13px 0"}}>Optional. Promotional emails are limited to one per week. Your normal LoadLink notifications and essential account emails are separate. Change your choices or unsubscribe anytime.</p>
 {error&&<p role="alert" style={{color:"#b42318",fontSize:13}}>{error}</p>}
 <div style={{display:"flex",gap:10,flexWrap:"wrap"}}><button disabled={busy} onClick={()=>void save(value)} style={{...button,flex:1}}>{busy?"Saving…":"Save email preferences"}</button>{modal&&<button disabled={busy} onClick={()=>void save(empty)} style={{...button,background:"transparent",borderColor:"#aaa",color:"inherit"}}>Not now</button>}</div>
 </section>
}
export function EmailPreferencesPrompt(){
 const pathname=usePathname();
 const [open,setOpen]=useState(false);
 useEffect(()=>{
  setOpen(false);
  if(!/^\/(complete-profile|driver-profile|jobs\/driver\/post|jobs\/list|contracts\/post|list-your-vehicle|services\/(manage|profile)|dealer|dealership)(\/|$)/.test(pathname||""))return;
  let cancelled=false;
  const check=async()=>{const {data:{user}}=await supabase.auth.getUser();if(!user||cancelled)return;const {data,error}=await supabase.from("loadlink_email_preferences").select("user_id").eq("user_id",user.id).maybeSingle();if(!cancelled&&!error&&!data)setOpen(true);};
  const timer=setTimeout(()=>void check(),1000);
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{if(event==="SIGNED_OUT")setOpen(false);if(event==="SIGNED_IN")setTimeout(()=>void check(),0);});
  return()=>{cancelled=true;clearTimeout(timer);subscription.unsubscribe();};
 },[pathname]);
 if(!open)return null;
 return <div className="ll-email-pref" style={{position:"fixed",bottom:"max(14px,env(safe-area-inset-bottom))",right:14,left:"auto",width:"min(420px,calc(100vw - 28px))",zIndex:10001,maxHeight:"85dvh",overflowY:"auto"}}><style>{'html[data-loadlink-theme="dark"] .ll-email-pref{--ll-email-bg:#181818;--ll-email-fg:#f3f3f3}'}</style><PreferenceForm initial={empty} modal onDone={()=>setOpen(false)}/></div>;
}
export function EmailPreferencesSettings(){
 const [state,setState]=useState<Choices|null>(null),[error,setError]=useState(""),[saved,setSaved]=useState(false);
 useEffect(()=>{let active=true;(async()=>{const {data:{user}}=await supabase.auth.getUser();if(!active)return;if(!user){setError("Sign in to manage your email preferences.");return;}const {data,error}=await supabase.from("loadlink_email_preferences").select("jobs,contracts,driver_jobs,marketing,province").eq("user_id",user.id).maybeSingle();if(!active)return;if(error){setError("Unable to load your preferences.");return;}setState(data||empty);})();return()=>{active=false;};},[]);
 return <main className="ll-email-pref" style={{maxWidth:540,margin:"35px auto",padding:"0 16px"}}><style>{'html[data-loadlink-theme="dark"] .ll-email-pref{--ll-email-bg:#181818;--ll-email-fg:#f3f3f3}'}</style><a href="/account/settings" style={{display:"inline-block",marginBottom:17,fontWeight:600}}>← Account settings</a>{error?<p role="alert">{error} <a href="/login">Sign in</a></p>:state?<><PreferenceForm initial={state} modal={false} onDone={()=>setSaved(true)}/>{saved&&<p role="status" style={{padding:14,fontWeight:700}}>Your email preferences have been saved.</p>}</>:<p>Loading preferences…</p>}</main>
}
