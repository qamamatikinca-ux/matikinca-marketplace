"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import LoadLinkLogo from "@/components/LoadLinkLogo";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import {COPY,LANGUAGES,ROLE_COPY,UI,tr,isLanguage,type GuideLanguage} from "@/lib/guideCopy";
import {GUIDE,GUIDE_ROLES,GUIDE_METADATA,ROLE_PREVIEW,getStep,isGuideRole,readGuide,readGuideLanguage,saveGuide,saveGuideLanguage,startStep,stepNumber,type GuideRole,type GuideState} from "@/lib/welcomeGuide";
const icons={driver:"user",transporter:"truck",customer:"warehouse",dealer:"truck",vehicle:"truck",service:"tools",explore:"search"} as const;
export default function StartGuide(){
 const params=useSearchParams(),router=useRouter(),account=useLoadLinkAccount();
 const from=params.get("role"),requested=isGuideRole(from)?from:null;
 const [selected,setSelected]=useState<GuideRole|null>(requested),[resume,setResume]=useState<GuideState|null>(null),[language,setLanguage]=useState<GuideLanguage>("en");
 const user=account.user&&!account.user.is_anonymous?account.user:null,id=user?.id||"guest";
 const dealerReady=account.dealer?.verification_status==="approved"&&account.profile?.subscription_plan==="dealer";
 const t=(key:keyof typeof UI)=>tr(UI[key],language);
 useEffect(()=>{if(account.ready){const state=readGuide(id);setResume(state);const lang=params.get("lang");setLanguage(isLanguage(lang)?lang:state?.language||readGuideLanguage());if(requested)setSelected(requested);}},[account.ready,id]);
 useEffect(()=>{document.documentElement.setAttribute("data-loadlink-guide-page","true");return()=>document.documentElement.removeAttribute("data-loadlink-guide-page");},[]);
 function launch(role:GuideRole,n=1){saveGuideLanguage(language);router.push(startStep(id,role,n,Boolean(user),dealerReady,language));}
 function exit(){const state:GuideState={status:"skipped",role:selected||undefined,language,version:2};saveGuide(id,state);if(user)void supabase.auth.updateUser({data:{[GUIDE_METADATA]:state}});router.replace("/");}
 return <main className="ll-tour-page ll-tour-v2" lang={language}>
 <header className="ll-tour-header"><Link href="/" aria-label="LoadLink home"><LoadLinkLogo className="ll-tour-logo" showGlow={false}/></Link><button type="button" className="ll-tour-text" onClick={exit}>{t("skip")}</button></header>
 <section className="ll-tour-picker">
 <div className="ll-tour-language"><label htmlFor="ll-guide-language">{t("language")}</label><select id="ll-guide-language" value={language} onChange={e=>{if(isLanguage(e.target.value)){setLanguage(e.target.value);saveGuideLanguage(e.target.value);}}}>{LANGUAGES.map(l=><option key={l.code} value={l.code}>{l.label}</option>)}</select></div>
 <div className="ll-tour-picker-heading"><h1>{t("choose")}</h1><p>{t("chooseCopy")}</p></div>
 {resume?.status==="active"&&resume.role&&resume.mode==="tour"&&<button type="button" className="ll-tour-resume" onClick={()=>launch(resume.role!,stepNumber(resume.step,resume.role!))}>{t("resume")} <span>{tr(ROLE_COPY[resume.role][0],language)} · {stepNumber(resume.step,resume.role)}/{GUIDE[resume.role].steps.length}</span></button>}
 <div className="ll-tour-roles" role="radiogroup" aria-label={t("pick")}>
 {GUIDE_ROLES.map(role=><label key={role} className={selected===role?"ll-tour-role selected":"ll-tour-role"}><span className="ll-tour-role-icon"><LoadLinkIcon name={icons[role]} size={21}/></span><span className="ll-tour-role-text"><strong>{tr(ROLE_COPY[role][0],language)}</strong><small>{tr(ROLE_COPY[role][1],language)}</small></span><input type="radio" name="role" checked={selected===role} onChange={()=>setSelected(role)}/><span aria-hidden="true" className="ll-tour-radio"/></label>)}
 </div>
 {selected&&<div className="ll-tour-preview" key={selected}><div><strong>{t("work")}</strong><span>{GUIDE[selected].steps.length} {t("steps")}</span></div><ul>{GUIDE[selected].steps.map((_,i)=><li key={i}><button type="button" onClick={()=>launch(selected,i+1)}>{getStep(selected,i+1,Boolean(user),dealerReady,language).title}<LoadLinkIcon name="chevronRight" size={14}/></button></li>)}</ul></div>}
 <div className="ll-tour-picker-footer"><button type="button" className="ll-tour-primary" disabled={!selected||!account.ready} onClick={()=>selected&&launch(selected,requested===selected?stepNumber(params.get("step"),selected):1)}>{t("start")} <LoadLinkIcon name="chevronRight" size={17}/></button><p>{t("optional")}</p>{language!=="en"&&<p>{t("englishLabels")}</p>}</div>
 </section>
 </main>;
}

