"use client";
import ContactNumberVerification from "@/components/ContactNumberVerification";
import {requireVerifiedContacts} from "@/lib/contactVerificationClient";
import {contactEnforcementEnabled} from "@/lib/contactVerification";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";
import DealerVerification from "@/components/dealer/DealerVerification";
import DealerLoading from "@/components/dealer/DealerLoading";
import DealerSellerClassification from "@/components/DealerSellerClassification";
import {dealerFetch} from "@/lib/dealer/client";
import {getLoadLinkIntelligence} from "@/lib/loadlinkIntelligence";
import {supabase} from "@/lib/supabaseClient";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import type {DealerProfile,DealerWorkspaceState} from "@/lib/dealer/types";

const provinces=["Eastern Cape","Free State","Gauteng","KwaZulu-Natal","Limpopo","Mpumalanga","North West","Northern Cape","Western Cape"];
const initial={name:"",legal_name:"",registration_number:"",address:"",city:"",province:"",email:"",phone:"",website:"",representative:"",position:""};
export default function DealerApplication(){
 const {darkMode,toggleTheme}=useLoadLinkTheme();
 const [context,setContext]=useState<DealerWorkspaceState|null>(null),[profile,setProfile]=useState<DealerProfile|null>(null);
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[choice,setChoice]=useState(false),[other,setOther]=useState(false),[busy,setBusy]=useState(false),[form,setForm]=useState(initial),[authority,setAuthority]=useState(false);
 const lock=useRef(false);
 const refresh=useCallback(async()=>{try{
  const {data:{user}}=await supabase.auth.getUser();if(!user||user.is_anonymous){window.location.assign("/login?returnTo=%2Fdealer%2Fapply");return;}
  const data=await dealerFetch<{context:DealerWorkspaceState|null;profile:DealerProfile|null}>("/api/dealer/context");setContext(data.context);setProfile(data.profile);
  if(!data.context){const intel=await getLoadLinkIntelligence();setChoice(!intel.seller_kind);setOther(Boolean(intel.seller_kind&&intel.seller_kind!=="dealership"));}
  setError("");
 }catch(e){setError(e instanceof Error?e.message:"Application could not load.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(!context||!["submitted","under_review"].includes(context.verification_status))return;const t=window.setInterval(()=>{if(!document.hidden)void refresh();},20000);return()=>window.clearInterval(t);},[context?.verification_status,refresh]);
 async function create(e:React.FormEvent){e.preventDefault();if(lock.current||!authority)return;lock.current=true;setBusy(true);setError("");try{
  await requireVerifiedContacts([form.phone],true);
  await dealerFetch("/api/dealer/context",{method:"POST",body:JSON.stringify({action:"create_business_application",...form,authority})});await refresh();
 }catch(e){setError(e instanceof Error?e.message:"Could not save dealership details.");}finally{lock.current=false;setBusy(false);}}
 const field=(key:keyof typeof initial,label:string,options:React.InputHTMLAttributes<HTMLInputElement>={})=><label className="block text-sm font-semibold">{label}<input {...options} value={form[key]} disabled={busy} onChange={e=>setForm(v=>({...v,[key]:e.target.value}))} className="mt-2 min-h-12 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal"/>{key==="phone"?<ContactNumberVerification phone={form.phone}/>:null}</label>;
 const pending=Boolean(context&&["submitted","under_review"].includes(context.verification_status));
 const approved=context?.verification_status==="approved";
 const entitled=Boolean(context&&["active","past_due","grace_period"].includes(context.subscription_status));
 if(loading)return <DealerLoading darkMode={darkMode}/>;
 return <main className={darkMode?"min-h-screen bg-black text-white":"min-h-screen bg-[#f8f9fa] text-black"}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><div className="mx-auto max-w-xl px-4 pb-16 pt-7">
 <Link href="/packages" className="text-sm opacity-70">← Packages</Link>
 <h1 className="mt-5 text-2xl font-bold">Dealership application</h1><p className="mt-2 text-sm opacity-70">Register your dealership to get started.</p>
 {error?<p role="alert" className="mt-4 text-sm text-red-500">{error} <button type="button" className="underline" onClick={()=>void refresh()}>Retry</button></p>:null}
 {choice?<div className="mt-5"><DealerSellerClassification darkMode={darkMode} onSaved={()=>void refresh()}/></div>:other?<p className="mt-5 text-sm">Your account is registered as a fleet or independent seller. <Link href="/packages" className="underline">Return to packages</Link> to manage your listing plan. Contact support if your business classification is incorrect.</p>:context&&profile?<div className="mt-5 grid gap-4">
 <div className="border-b border-current/10 pb-4"><h2 className="text-lg font-semibold">{profile.name}</h2><p className="text-sm opacity-65">{profile.physical_location}</p></div>
 {approved?<><h2 className="text-lg font-semibold">Business approved</h2><p className="text-sm opacity-75">{entitled?"Your dealership package is available.":"Your business is verified. Complete your Dealer package activation to open your workspace."}</p><Link href={entitled?"/dealer":"/packages"} className="flex min-h-12 items-center justify-center rounded-lg bg-[#f6b800] font-semibold !text-black">{entitled?"Open Dealership Centre":"Continue to package"}</Link></>:pending?<><h2 className="text-lg font-semibold">Documents submitted</h2><p className="text-sm leading-6">Your documents have been submitted. We aim to get back to you within 10 minutes.</p><button type="button" className="min-h-11 rounded-lg border border-current/15 font-semibold" onClick={()=>void refresh()}>Check status</button><details><summary className="cursor-pointer text-sm font-semibold">View submitted documents</summary><DealerVerification darkMode={darkMode} context={context} onSubmitted={refresh}/></details></>:<DealerVerification darkMode={darkMode} context={context} onSubmitted={refresh}/>}
 </div>:!error?<form onSubmit={create} className="mt-6 grid gap-4"><h2 className="border-b border-current/10 pb-2 text-lg font-semibold">Business information</h2>{field("name","Dealership trading name",{required:true,maxLength:120})}{field("legal_name","Registered company name",{required:true,maxLength:160})}{field("registration_number","Company registration number",{required:true,maxLength:30,placeholder:"YYYY/NNNNNN/NN"})}{field("address","Physical business address",{required:true,maxLength:180})}{field("city","City or town",{required:true,maxLength:80})}<label className="block text-sm font-semibold">Province<select required disabled={busy} value={form.province} onChange={e=>setForm(v=>({...v,province:e.target.value}))} className="mt-2 min-h-12 w-full rounded-lg border border-current/15 bg-transparent px-3"><option value="">Select province</option>{provinces.map(p=><option key={p}>{p}</option>)}</select></label>{field("email","Business email",{type:"email",required:true,maxLength:160})}{field("phone","Business phone",{type:"tel",required:true,maxLength:24})}{field("website","Website (optional)",{type:"url",maxLength:200})}<h2 className="border-b border-current/10 pb-2 pt-3 text-lg font-semibold">Authorised business representative</h2>{field("representative","Representative name",{required:true,maxLength:160})}{field("position","Position in the business",{required:true,maxLength:100})}<label className="flex gap-3 text-sm"><input type="checkbox" checked={authority} onChange={e=>setAuthority(e.target.checked)} className="accent-[#f6b800]"/>I have authority to register this dealership and confirm the business information is correct.</label><SensitiveInformationNotice purpose="business"/><button type="submit" disabled={busy||!authority} className="min-h-12 rounded-lg bg-[#f6b800] font-semibold !text-black disabled:opacity-40">{busy?"Saving…":"Continue to business documents"}</button></form>:null}
 </div></main>;
}
