"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import LoadLinkLogo from "@/components/LoadLinkLogo";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import {GUIDE,GUIDE_ROLES,GUIDE_METADATA,isGuideRole,readGuide,saveGuide,startStep,stepNumber,type GuideRole,type GuideState} from "@/lib/welcomeGuide";
export default function StartGuide(){
 const params=useSearchParams(),router=useRouter(),account=useLoadLinkAccount();
 const from=params.get("role"),requested=isGuideRole(from)?from:null;
 const [selected,setSelected]=useState<GuideRole|null>(requested),[resume,setResume]=useState<GuideState|null>(null);
 const user=account.user&&!account.user.is_anonymous?account.user:null,id=user?.id||"guest";
 const dealerReady=account.dealer?.verification_status==="approved"&&account.profile?.subscription_plan==="dealer";
 useEffect(()=>{if(account.ready)setResume(readGuide(id));},[account.ready,id]);
 useEffect(()=>{document.documentElement.setAttribute("data-loadlink-guide-page","true");return()=>document.documentElement.removeAttribute("data-loadlink-guide-page");},[]);
 function launch(role:GuideRole,n=1){router.push(startStep(id,role,n,Boolean(user),dealerReady));}
 function exit(){const state:GuideState={status:"skipped",role:selected||undefined};saveGuide(id,state);if(user)void supabase.auth.updateUser({data:{[GUIDE_METADATA]:state}});router.replace("/");}
 return <main className="ll-tour-page">
 <header className="ll-tour-header"><Link href="/" aria-label="LoadLink home"><LoadLinkLogo className="ll-tour-logo" showGlow={false}/></Link><button type="button" className="ll-tour-text" onClick={exit}>Skip tour</button></header>
 <section className="ll-tour-picker">
  <div className="ll-tour-picker-heading"><h1>How will you use LoadLink?</h1><p>Choose a purpose. We’ll show you around the actual marketplace.</p></div>
  {resume?.status==="active"&&resume.role&&resume.mode==="tour"&&<button type="button" className="ll-tour-resume" onClick={()=>launch(resume.role!,stepNumber(resume.step,resume.role!))}>Resume tour <span>{GUIDE[resume.role].label} · {stepNumber(resume.step,resume.role)} of {GUIDE[resume.role].steps.length}</span></button>}
  <div className="ll-tour-roles" role="radiogroup" aria-label="Choose your purpose">
   {GUIDE_ROLES.map(role=><label key={role} className={selected===role?"ll-tour-role selected":"ll-tour-role"}><span className="ll-tour-role-text"><strong>{GUIDE[role].label}</strong><small>{GUIDE[role].description}</small></span><input type="radio" name="role" checked={selected===role} onChange={()=>setSelected(role)}/><span aria-hidden="true" className="ll-tour-radio"/></label>)}
  </div>
  <div className="ll-tour-picker-footer"><button type="button" className="ll-tour-primary" disabled={!selected||!account.ready} onClick={()=>selected&&launch(selected,requested===selected?stepNumber(params.get("step"),selected):1)}>Start tour</button><p>Optional. Leave at any point and restart from Settings.</p></div>
 </section>
 </main>;
}

