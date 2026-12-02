"use client";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import {validateApplicationCv,uploadApplicationCv,removeApplicationCv,downloadApplicationCv} from "@/lib/applicationCv";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { supabase } from "@/lib/supabaseClient";
import { loginHref } from "@/lib/auth";
type Vacancy={
  id:string;user_id:string;listing_term:string;title:string;company_name:string;city:string;province:string;
  employment_type:string;licence_code:string;requires_prdp:boolean;min_years_experience:number;vehicle_type:string;
  pay_terms:string;starts_on:string|null;duration:string;description:string;status:string;created_at:string;moderation_status?:string;moderation_notes?:string|null;
};
type DriverProfile={
  id:string;full_name:string;licence_code:string;years_experience:number;vehicle_types:string[]|null;
  status:string;prdp_expires_at:string|null;prdp_expiry:string|null;
};
type Application={id:string;status:string;created_at:string;message:string;cv_attached:boolean};
export default function DriverVacancyDetail(){
 const params=useParams();const router=useRouter();const {darkMode,toggleTheme}=useLoadLinkTheme();
 const id=String(params.id||"");const [vacancy,setVacancy]=useState<Vacancy|null>(null);
 const [profile,setProfile]=useState<DriverProfile|null>(null);const [userId,setUserId]=useState("");
 const [application,setApplication]=useState<Application|null>(null);
 const [message,setMessage]=useState("");const [cv,setCv]=useState<File|null>(null);const [cvBusy,setCvBusy]=useState(false);const [cvError,setCvError]=useState("");const fileInput=useRef<HTMLInputElement>(null);const submitting=useRef(false);const selection=useRef(0);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 const page=darkMode?"bg-black text-white":"bg-[#f4efe3] text-black";
 const surface=darkMode?"border-white/15 bg-[#111]":"border-black/10 bg-white";
 useEffect(()=>{let active=true;(async()=>{setLoading(true);
  const [v,{data:{user}}]=await Promise.all([supabase.from("driver_vacancies").select("*").eq("id",id).maybeSingle(),supabase.auth.getUser()]);
  if(!active)return;setVacancy(v.data as Vacancy|null);if(v.error)setError(v.error.message);
  if(user){setUserId(user.id);
    const {data:p}=await supabase.from("driver_profiles").select("id,full_name,licence_code,years_experience,vehicle_types,status,prdp_expires_at,prdp_expiry").eq("user_id",user.id).maybeSingle();
    if(!active)return;setProfile(p as DriverProfile|null);
    const {data:a}=await supabase.from("driver_vacancy_applications").select("id,status,created_at,message,cv_attached").eq("vacancy_id",id).eq("driver_user_id",user.id).maybeSingle();
    if(active)setApplication(a as Application|null);
  }
  if(active)setLoading(false);
 })();return()=>{active=false}},[id]);
 async function chooseCv(file:File|null){
  const request=++selection.current;setCv(null);setCvError("");if(!file){setCvBusy(false);return;}
  setCvBusy(true);try{await validateApplicationCv(file);if(request===selection.current)setCv(file);}
  catch(e){if(request===selection.current){setCvError(e instanceof Error?e.message:"Could not read this CV.");if(fileInput.current)fileInput.current.value="";}}
  finally{if(request===selection.current)setCvBusy(false);}
 }
 async function apply(e:FormEvent){e.preventDefault();if(busy||submitting.current||cvBusy||cvError||!vacancy)return;
  if(!userId){router.push(loginHref(`/jobs/driver/${id}`));return}
  if(!profile){router.push("/driver-profile");return}
  if(vacancy.moderation_status!=="approved"){setError("This opportunity is not currently available.");return;}
  const fresh=await supabase.from("driver_profiles").select("status").eq("id",profile.id).eq("user_id",userId).maybeSingle();if(fresh.error||fresh.data?.status!=="approved"){setError("Complete your driver profile verification before sending an application. Your CV and message are still here.");return;}
  submitting.current=true;setBusy(true);setError("");
  const applicationId=crypto.randomUUID();
  let uploadAttempted=false;
  try{
    if(cv){uploadAttempted=true;await uploadApplicationCv(userId,applicationId,cv);}
    const {data,error:dbError}=await supabase.from("driver_vacancy_applications").insert({
      id:applicationId,vacancy_id:id,driver_user_id:userId,driver_profile_id:profile.id,message:message.trim(),cv_attached:Boolean(cv)
    }).select("id,status,created_at,message,cv_attached").single();
    if(dbError)throw Error(dbError.code==="23505"?"You have already applied for this opportunity.":"Could not submit your application. Please try again.");
    setApplication(data as Application);setMessage("");setCv(null);
  }catch(e){
    // A lost response may still mean an application was created. Check before cleanup.
    const {data:existing,error:lookupError}=await supabase.from("driver_vacancy_applications").select("id,status,created_at,message,cv_attached").eq("vacancy_id",id).eq("driver_user_id",userId).maybeSingle();
    if(existing){setApplication(existing as Application);setCv(null);setMessage("");}
    if(uploadAttempted&&!lookupError&&existing?.id!==applicationId)await removeApplicationCv(userId,applicationId);
    if(!existing)setError(e instanceof Error?e.message:"Could not submit. Please try again.");
  }finally{setBusy(false);submitting.current=false;}
 }
 async function withdraw(){if(!application||busy)return;if(!window.confirm("Withdraw this application? The employer will see the withdrawn status."))return;setBusy(true);setError("");
  const {data,error:dbError}=await supabase.from("driver_vacancy_applications").update({status:"withdrawn"}).eq("id",application.id).select("id,status,created_at,message,cv_attached").single();
  if(dbError)setError(dbError.message);else setApplication(data as Application);setBusy(false);
 }
 async function shareOpportunity(){setError("");if(vacancy?.moderation_status!=="approved"||vacancy.status!=="open"){setError("This post is private until approval. We will notify you when sharing is available.");return;}const {data,error}=await supabase.from("driver_vacancies").select("moderation_status,status").eq("id",id).maybeSingle();if(error||data?.moderation_status!=="approved"||data?.status!=="open"){setError("This opportunity cannot be shared right now.");return;}try{const url=window.location.origin+"/jobs/driver/"+encodeURIComponent(id);if(navigator.share)await navigator.share({title:vacancy.title,url});else{await navigator.clipboard.writeText(url);setError("Link copied.");}}catch{setError("Unable to share. Try again.");}}
 const exactLicence=profile?.licence_code?.trim().toUpperCase()===vacancy?.licence_code?.trim().toUpperCase();
 const exp=(profile?.years_experience||0)>=(vacancy?.min_years_experience||0);
 const currentPrdp=profile?.prdp_expires_at||profile?.prdp_expiry;
 const prdpOk=!vacancy?.requires_prdp||(Boolean(currentPrdp)&&currentPrdp! >=new Date().toISOString().slice(0,10));
 return <main className={`min-h-screen ${page}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/>
 <section className="mx-auto max-w-4xl px-4 py-10">
   <Link href="/jobs?category=professional-driver" className="text-sm font-semibold">Back to driver opportunities</Link>
   {loading?<p className="mt-8">Loading…</p>:!vacancy?<p className="mt-8" role="alert">This vacancy is unavailable.</p>:<>
    <div className={`mt-5 rounded-2xl border p-6 ${surface}`}>
      <p className="text-xs font-bold uppercase opacity-55">{vacancy.listing_term==="contract"?"Driver contract":"Driver job"}</p>
      <h1 className="mt-2 text-3xl font-black tracking-tight">{vacancy.title}</h1>
      <p className="mt-2 text-sm opacity-65">{vacancy.company_name} · {vacancy.city}{vacancy.province?", "+vacancy.province:""}</p>
      <dl className="mt-5 grid gap-4 sm:grid-cols-2">
       {([["Driving licence",vacancy.licence_code],["Minimum experience",vacancy.min_years_experience+" years"],["Professional permit",vacancy.requires_prdp?"PrDP required":"Check vacancy conditions"],["Vehicle",vacancy.vehicle_type||"See job description"],["Employment type",vacancy.employment_type.replace("_"," ")],["Salary / terms",vacancy.pay_terms||"Discuss with employer"],["Start date",vacancy.starts_on||"To be agreed"],["Contract duration",vacancy.duration||"Not specified"]] as const).map(([label,value])=><div key={label}><dt className="text-xs font-semibold opacity-55">{label}</dt><dd className="mt-1 text-sm font-bold">{value}</dd></div>)}
      </dl>
      <h2 className="mt-7 text-lg font-black">Responsibilities and requirements</h2>
      <p className="mt-2 whitespace-pre-wrap text-sm leading-7">{vacancy.description}</p>
      <p className="mt-5 text-xs opacity-60">LoadLink provides the application record. The employer remains responsible for recruitment, document checks and employment decisions.</p>
    </div>
    {vacancy.user_id===userId?<div className={`mt-4 rounded-2xl border p-5 ${surface}`}><h2 className="font-black">Your opportunity</h2><p className="mt-1 text-sm opacity-65">{vacancy.moderation_status==="approved"?"Review applicants and their submitted professional profiles.":vacancy.moderation_status==="rejected"?(vacancy.moderation_notes||"Your submission needs changes."):"Submission complete. Your private copy is available here."}</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={()=>void shareOpportunity()} className="min-h-12 rounded-xl bg-[#f6b800] px-5 text-sm font-semibold text-black">Share post</button>{vacancy.moderation_status==="approved"?<Link className="inline-flex min-h-12 items-center rounded-xl border border-current/15 px-5 text-sm font-semibold" href="/messages/recruitment">Review applications</Link>:null}</div>{error?<p role="status" className="mt-3 text-sm">{error}</p>:null}</div>
    :<div className={`mt-4 rounded-2xl border p-5 sm:p-6 ${surface}`}>
      <h2 className="text-xl font-black">Apply with LoadLink Profile</h2>
      {application?<div className="mt-3"><p className="text-sm font-semibold">Your application: <strong>{application.status.replaceAll("_"," ")}</strong></p><p className="mt-1 text-xs opacity-65">Submitted {new Date(application.created_at).toLocaleDateString("en-ZA")}</p>{application.cv_attached?<button type="button" className="mt-3 block text-sm font-semibold" onClick={()=>void downloadApplicationCv(userId,application.id).catch(()=>setError("Your CV is unavailable."))}>Download submitted CV (PDF)</button>:null}<Link href="/messages/recruitment" className="mt-3 block text-sm font-semibold">View application conversation</Link>{!["withdrawn","hired","unsuccessful"].includes(application.status)?<button onClick={()=>void withdraw()} disabled={busy} className="mt-3 rounded-xl border border-current/20 px-4 py-2 text-xs font-bold">Withdraw application</button>:null}</div>
      :vacancy.status!=="open"||vacancy.moderation_status!=="approved"?<p className="mt-2 text-sm">This vacancy is closed for applications.</p>
      :!userId?<Link className="mt-3 inline-flex rounded-xl bg-[#f6b800] px-4 py-3 text-sm font-bold text-black" href={loginHref(`/jobs/driver/${id}`)}>Sign in to apply</Link>
      :!profile?<div><p className="mt-2 text-sm">Complete your existing Driver Profile to apply.</p><Link className="mt-3 inline-flex rounded-xl bg-[#f6b800] px-4 py-3 text-sm font-bold text-black" href="/driver-profile">Complete Driver Profile</Link></div>
      :<form onSubmit={apply} className="mt-4 space-y-3">
        <p className="text-sm">You are submitting your saved driver details. Review these before applying.</p>
        <div className="grid gap-2 rounded-xl border border-current/15 p-4 text-sm">
         <p><strong>Name:</strong> {profile.full_name}</p><p><strong>Licence:</strong> {profile.licence_code} {exactLicence?"(corresponds)":"(different to requested)"}</p>
         <p><strong>Experience:</strong> {profile.years_experience} years {exp?"(meets minimum)":"(below stated minimum)"}</p>
         <p><strong>PrDP:</strong> {vacancy.requires_prdp?(prdpOk?"Expiry record appears current":"Needs review"):"Not stated as required"}</p>
         <p><strong>Profile status:</strong> {profile.status}</p>
        </div>
        <label className="block text-sm font-bold">Message to employer (optional)<textarea className={`mt-2 min-h-24 w-full rounded-xl border border-current/20 bg-transparent p-3 text-sm`} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)} placeholder="Introduce yourself and your availability."/></label>
        <div className="rounded-xl border border-current/15 p-4">
          <label htmlFor="application-cv" className="block text-sm font-bold">Attach your CV (optional)</label>
          <p className="mt-1 text-xs opacity-65">PDF, up to 5 MB. Shared only with the receiving employer. Do not include your ID number, banking details or unrelated private information.</p>
          <input ref={fileInput} id="application-cv" type="file" accept=".pdf,application/pdf" disabled={busy||cvBusy} className="mt-3 block w-full min-w-0 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#f6b800] file:px-3 file:py-2 file:font-semibold file:text-black" onChange={e=>void chooseCv(e.target.files?.[0]||null)}/>
          {cvBusy?<p role="status" className="mt-2 text-xs">Checking PDF…</p>:null}
          {cv?<p className="mt-2 break-all text-xs font-semibold">{cv.name}</p>:null}
          {cv||cvError?<button type="button" disabled={busy} className="mt-2 text-xs font-semibold" onClick={()=>{if(fileInput.current)fileInput.current.value="";void chooseCv(null);}}>Remove CV</button>:null}
          {cvError?<p role="alert" className="mt-2 text-xs text-red-600">{cvError}</p>:null}
        </div>
        <p className="text-xs opacity-60">Your professional profile snapshot, message and optional CV are shared with the receiving employer. Private ID and licence scans are not sent automatically.</p>
        <button type="submit" disabled={busy||cvBusy||Boolean(cvError)} className="min-h-12 rounded-xl bg-[#f6b800] px-6 text-sm font-black text-black disabled:opacity-45">{busy?"Submitting…":"Submit driver application"}</button>
      </form>}
      {error?<p className="mt-3 text-sm text-red-600" role="alert">{error}</p>:null}
    </div>}
   </>}
 </section></main>
}
