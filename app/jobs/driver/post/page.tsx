"use client";
import {requestEmailOptIn} from "@/lib/emailOptIn";
import {requireVerifiedContacts} from "@/lib/contactVerificationClient";
import LoadLinkTruckProgress from "@/components/LoadLinkTruckProgress";
import PostingPartySetup, {type PostingParty,type PostingSetupStage,clearPostingPartyChoice} from "@/components/PostingPartySetup";
import {PostingSelect, VEHICLE_OPTIONS, DRIVER_ROLES} from "@/components/PostingSelect";

import {getMyIdentityAccess,identitySubmissionReady,type IdentityAccess} from "@/lib/identityAccess";

import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";

import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { supabase } from "@/lib/supabaseClient";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import {SOUTH_AFRICAN_PROVINCES,resolveSelectedSouthAfricanPlace,type SelectedSouthAfricanPlace} from "@/lib/southAfricaLocations";
import { loginHref } from "@/lib/auth";

type VacancyInput = {
  title:string; company_name:string; city:string; province:string; locationChoice?:SelectedSouthAfricanPlace|null;
  employment_type:"permanent"|"fixed_term"|"temporary"|"contract";
  licence_code:string; requires_prdp:boolean; min_years_experience:string;
  vehicle_type:string; pay_terms:string; starts_on:string; duration:string; description:string;
};
const EMPTY:VacancyInput={title:"",company_name:"",city:"",province:"",
  employment_type:"contract",licence_code:"EC",requires_prdp:true,min_years_experience:"0",
  vehicle_type:"",pay_terms:"",starts_on:"",duration:"",description:""};
const LICENSES=["B","EB","C1","C","EC1","EC"];
const LICENSE_LABELS:Record<string,string>={"B":"Code B (08) — Light vehicles","EB":"Code EB — Light vehicle with trailer","C1":"Code C1 (10) — Medium goods vehicles","C":"Code C — Heavy rigid vehicles","EC1":"Code EC1 — Medium vehicle combinations","EC":"Code EC (14) — Heavy vehicle combinations"};
function vacancyRequestId(){
  if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
  const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}
function DriverVacancyForm(){
  const router=useRouter();const query=useSearchParams();const {darkMode,toggleTheme}=useLoadLinkTheme();
  const term=query.get("term")==="contract"?"contract":"job";
  const submitLock=useRef(false);const requestId=useRef("");
  const [step,setStep]=useState(1);const [form,setForm]=useState<VacancyInput>(EMPTY);
  const [published,setPublished]=useState(false);const [ready,setReady]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [identityNeeded,setIdentityNeeded]=useState<IdentityAccess|null>(null);
  const [accountId,setAccountId]=useState("");const [party,setParty]=useState<PostingParty|null>(null);const [setupStage,setSetupStage]=useState<PostingSetupStage>("loading");
  const update=<K extends keyof VacancyInput>(key:K,value:VacancyInput[K])=>setForm(s=>({...s,[key]:value}));
  const page=darkMode?"bg-black text-white":"bg-[#f6f7f8] text-black";
  const surface=darkMode?"border-white/15 bg-[#101010]":"border-black/10 bg-white";
  const input=`mt-2 h-12 w-full rounded-[15px] border px-4 text-base font-normal outline-none focus:border-[#f6b800] ${darkMode?"border-white/20 bg-[#181818] text-white":"border-black/15 bg-[#fafafa] text-black"}`;
  useEffect(()=>{let active=true;requestId.current="";setReady(false);setPublished(false);setForm(EMPTY);setParty(null);setIdentityNeeded(null);setStep(1);(async()=>{const {data:{user}}=await supabase.auth.getUser();
    if(!active)return;if(!user){router.replace(loginHref(`/jobs/driver/post?term=${term}`));return;}
    setAccountId(user.id);const key=`loadlink-driver-vacancy-draft:${user.id}:${term}`;
    try{const draft=JSON.parse(localStorage.getItem(key)||"null");if(draft){setForm({...EMPTY,...(draft.form||draft)});setStep(Math.min(4,Math.max(1,Number(draft.step)||1)));if(typeof draft.requestId==="string"&&/^[0-9a-f-]{36}$/i.test(draft.requestId))requestId.current=draft.requestId;}}catch{}
    requestId.current ||= vacancyRequestId();
    const {data:profile}=await supabase.from("profiles").select("company_name,full_name").eq("id",user.id).maybeSingle();
    if(!active)return;setForm(s=>({...s,company_name:s.company_name||String(profile?.company_name||profile?.full_name||"")}));
    setReady(true);
  })();return()=>{active=false}},[router,term]);
  useEffect(()=>{if(accountId&&ready&&!published)try{localStorage.setItem(`loadlink-driver-vacancy-draft:${accountId}:${term}`,JSON.stringify({form,step,requestId:requestId.current}));}catch{}},[accountId,term,form,step,ready,published]);
  useEffect(()=>{const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{if(accountId&&session?.user.id!==accountId)window.location.reload();});return()=>subscription.unsubscribe();},[accountId]);
  function validate(current:number){
    if(current===1&&(!form.company_name.trim()||!form.title.trim()||form.title.trim().length<5||!form.city.trim()||!form.province.trim()||!resolveSelectedSouthAfricanPlace(form.city,form.province,form.locationChoice)))return "Choose a driver position and a recognised South African city or town.";
    if(current===2&&(!form.licence_code||!Number.isInteger(Number(form.min_years_experience))||Number(form.min_years_experience)<0||Number(form.min_years_experience)>60))return "Confirm the licence and valid experience requirement.";
    if(current===3&&form.description.trim().length<20)return "Describe the duties and employment requirements (at least 20 characters).";
    return "";
  }
  function next(){const problem=validate(step);if(problem){setError(problem);return;}setError("");setStep(s=>Math.min(4,s+1))}
  async function submit(event:FormEvent){event.preventDefault();if(submitLock.current||busy||published||!accountId||!party||identityNeeded)return;
    for(const stage of [1,2,3]){const problem=validate(stage);if(problem){setStep(stage);setError(problem);return;}}
    submitLock.current=true;setBusy(true);setError("");
    try{
      const {data:{user}}=await supabase.auth.getUser();if(!user||user.id!==accountId)throw Error("Sign in again to publish.");
      await requireVerifiedContacts([party.contact],true);
      const identity=await getMyIdentityAccess();if(!identitySubmissionReady(identity,term==="contract"?"full":"basic")){setIdentityNeeded(identity);return;}setIdentityNeeded(null);
      requestId.current ||= vacancyRequestId();
      const location=resolveSelectedSouthAfricanPlace(form.city,form.province,form.locationChoice);
      if(!location)throw Error("Choose a recognised South African city or town.");
      const payload={id:requestId.current,user_id:user.id,poster_kind:party.kind,listing_term:term,title:form.title.trim(),company_name:form.company_name.trim(),
        city:location.name,province:location.province,employment_type:form.employment_type,
        licence_code:form.licence_code,requires_prdp:form.requires_prdp,min_years_experience:Number(form.min_years_experience),
        vehicle_type:form.vehicle_type.trim(),pay_terms:form.pay_terms.trim(),starts_on:form.starts_on||null,
        duration:form.duration.trim(),description:form.description.trim()};
      let confirmedId="";
      const result=await supabase.from("driver_vacancies").insert(payload).select("id").single();
      if(!result.error&&result.data?.id)confirmedId=String(result.data.id);
      else {
        const existing=await supabase.from("driver_vacancies").select("id").eq("id",requestId.current).eq("user_id",user.id).maybeSingle();
        if(!existing.error&&existing.data?.id)confirmedId=String(existing.data.id);
        else throw new Error("Your submission could not be confirmed. Your draft is saved; retry without creating a new opportunity.");
      }
      setPublished(true);try{localStorage.removeItem(`loadlink-driver-vacancy-draft:${user.id}:${term}`);}catch{}
      requestEmailOptIn(); window.setTimeout(()=>router.replace(`/jobs/driver/${confirmedId}`),450);
    }catch(e){setError(e instanceof Error?e.message:"Could not submit this driver opportunity. Your draft is saved.");}
    finally{submitLock.current=false;setBusy(false)}
  }
  const field=(label:string,key:keyof VacancyInput,placeholder="",type="text")=><label className="block text-xs font-bold">{label}<input className={input} type={type} value={String(form[key])} placeholder={placeholder} onChange={e=>update(key as keyof VacancyInput,e.target.value as never)} /></label>;
  return <main className={`min-h-screen ${page}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/>
    <section className="mx-auto max-w-3xl px-4 py-10 sm:px-5">
      <Link href={term==="contract"?"/contracts/post":"/jobs/list"} className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold"><span aria-hidden="true">←</span> Posting choices</Link>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Post a driver {term==="contract"?"contract":"job"}</h1>
      <p className="mt-2 mb-5 text-sm opacity-70">Hire a driver for your truck or fleet.</p>
          {!((!party||identityNeeded)&&setupStage==="received")?<LoadLinkTruckProgress step={(!party||identityNeeded)?(0+(setupStage==="details"?3:setupStage==="identity"?2:1)):(step+3)} total={7} complete={published} label={published?"Submitted":(!party||identityNeeded)?(setupStage==="details"?"Posting details":setupStage==="identity"?"Identity":"Posting account"): ["Role & location","Qualifications","Work & payment","Review"][step-1]} />:null}
      {ready&&(!party||identityNeeded)?<PostingPartySetup onStage={setSetupStage} darkMode={darkMode} level={term==="contract"?"full":"basic"} onReady={next=>{setParty(next);update("company_name",next.name);setIdentityNeeded(null);setError("");}}/>:<form onSubmit={submit} className={`space-y-5 rounded-[18px] border p-5 sm:p-7 ${surface}`}>
        {!ready?<p role="status">Loading your account…</p>:step===1?<div className="grid gap-4">
          <h2 className="text-xl font-black">Who are you hiring?</h2>
          <label className="block text-xs font-bold">{party?.kind==="organisation"?"Organisation":"Employer"}<input className={input} value={form.company_name} readOnly/></label>
          <button type="button" onClick={()=>{clearPostingPartyChoice();setSetupStage("loading");setParty(null);}} className="text-left text-xs font-semibold">Change posting account</button>
          <label className="block text-xs font-bold">Driver position<PostingSelect required className={input} value={form.title} onChange={value=>update("title",value)} options={DRIVER_ROLES}/></label>
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-xs font-bold">City or operating area<SouthAfricaLocationInput value={form.city} className={input} darkMode={darkMode} allowAllSouthAfrica={false} placesOnly onChange={(value,selected)=>{setForm(old=>({...old,city:value,province:selected?.province||"",locationChoice:selected?.kind==="place"?{name:selected.name,province:selected.province}:null}));}}/></label><label className="block text-xs font-bold">Province<PostingSelect required value={form.province} onChange={value=>setForm(old=>({...old,province:value,locationChoice:old.locationChoice?.province===value?old.locationChoice:null}))} options={SOUTH_AFRICAN_PROVINCES} className={input}/></label></div>
          <label className="block text-xs font-bold">Engagement type<select className={input} value={form.employment_type} onChange={e=>update("employment_type",e.target.value as VacancyInput["employment_type"])}>
            <option value="permanent">Permanent employment</option><option value="fixed_term">Fixed-term employment</option>
            <option value="temporary">Temporary work</option><option value="contract">Contract engagement</option>
          </select></label>
        </div>:step===2?<div className="grid gap-4">
          <h2 className="text-xl font-black">Driver qualifications</h2>
          <label className="block text-xs font-bold">Required driving licence<select className={input} value={form.licence_code} onChange={e=>update("licence_code",e.target.value)}>
            {LICENSES.map(x=><option key={x} value={x}>{LICENSE_LABELS[x]}</option>)}</select></label>
          <label className="flex items-center gap-3 rounded-xl border border-current/15 p-3 text-sm font-semibold"><input type="checkbox" checked={form.requires_prdp} onChange={e=>update("requires_prdp",e.target.checked)}/>Professional Driving Permit (PrDP) required</label>
          {field("Minimum years of experience","min_years_experience","3","number")}
          <label className="block text-xs font-bold">Vehicle type or configuration<PostingSelect value={form.vehicle_type} onChange={value=>update("vehicle_type",value)} options={VEHICLE_OPTIONS} className={input}/></label>
          <p className="text-xs opacity-65">Driver credentials are reviewed through existing LoadLink Driver Profiles. Uploading a document does not automatically verify it.</p>
        </div>:step===3?<div className="grid gap-4">
          <h2 className="text-xl font-black">Work and payment arrangements</h2>
          {field("Start date (optional)","starts_on","","date")}
          {term==="contract"?field("Contract duration","duration","e.g. 12 months"):null}
          {field("Salary / rate and payment basis","pay_terms","e.g. R18,000/month plus applicable allowances")}
          <label className="block text-xs font-bold">Role, routes, responsibilities and conditions<textarea className={`${input} min-h-44 py-3`} value={form.description} onChange={e=>update("description",e.target.value)} placeholder="What will the driver do? State vehicle duties, route, working conditions, and any relevant requirements."/></label>
        </div>:<div className="grid gap-3">
          <h2 className="text-xl font-black">Review driver opportunity</h2>
          {([["Position",form.title],["Poster",form.company_name],["Location",form.city+", "+form.province],["Licence",form.licence_code],["PrDP",form.requires_prdp?"Required":"Not specified as required"],["Experience",form.min_years_experience+" years"],["Vehicle",form.vehicle_type||"Not specified"],["Pay",form.pay_terms||"To be discussed"],["Duties",form.description]] as const).map(([label,value])=><div key={label} className="border-b border-current/10 py-2 text-sm"><span className="font-semibold opacity-55">{label}:</span> <span className="font-medium">{value}</span></div>)}
          <p className="text-xs opacity-65">This advert will identify you or your organisation as the poster. It is not an endorsement or employment guarantee from LoadLink.</p>
        </div>}
        {error?<p role="alert" className="rounded-xl border border-red-500/30 p-3 text-xs font-bold text-red-600">{error}</p>:null}
        <div className="flex gap-3">{step>1?<button type="button" className="h-12 rounded-xl border border-current/20 px-5 text-sm font-bold" onClick={()=>{setStep(s=>s-1);setError("")}}>Back</button>:null}
          {step<4?<button className="h-12 flex-1 rounded-xl bg-[#f6b800] px-5 text-sm font-bold text-black" type="button" onClick={next} disabled={!ready}>Continue</button>
          :<button className="h-12 flex-1 rounded-xl bg-[#f6b800] px-5 text-sm font-bold text-black disabled:opacity-50" type="submit" disabled={busy||published}>{published?"Submitted":busy?"Submitting…":"Submit driver opportunity"}</button>}
        </div>
      {step===1?<SensitiveInformationNotice purpose="listing"/>:null}
          </form>}
    </section>
  </main>;
}
export default function DriverVacancyPostPage(){return <Suspense fallback={<p>Loading…</p>}><DriverVacancyForm/></Suspense>}

