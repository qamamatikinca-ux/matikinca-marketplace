"use client";

import LoadLinkImage from "@/components/LoadLinkImage";

import { useEffect, useRef, useState } from "react";
import { dealerFetch, uploadDealerFile } from "@/lib/dealer/client";
import type { DealerProfile, DealerWorkspaceState } from "@/lib/dealer/types";
import { Input, PrimaryButton, SecondaryButton, Textarea } from "./ui";

type DayKey = "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday" | "Sunday";
type DayHours = { closed: boolean; open: string; close: string };
type HoursState = Record<DayKey, DayHours>;
type ShowroomForm = {
  name: string; slug: string; short_bio: string; business_description: string; physical_location: string;
  contact_email: string; phone_number: string; whatsapp_number: string; website_url: string;
  year_established: string; is_public: boolean;
};

const days: DayKey[] = ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
const defaultHours: HoursState = {
  Monday:{closed:false,open:"08:00",close:"17:00"}, Tuesday:{closed:false,open:"08:00",close:"17:00"}, Wednesday:{closed:false,open:"08:00",close:"17:00"},
  Thursday:{closed:false,open:"08:00",close:"17:00"}, Friday:{closed:false,open:"08:00",close:"17:00"}, Saturday:{closed:false,open:"08:00",close:"13:00"}, Sunday:{closed:true,open:"",close:""},
};

function toForm(profile: DealerProfile): ShowroomForm {
  return { name:profile.name,slug:profile.slug,short_bio:profile.short_bio||"",business_description:profile.business_description||"",physical_location:profile.physical_location||"",contact_email:profile.contact_email||"",phone_number:profile.phone_number||"",whatsapp_number:profile.whatsapp_number||"",website_url:profile.website_url||"",year_established:profile.year_established?String(profile.year_established):"",is_public:Boolean(profile.is_public) };
}

function parseHours(raw?: string | null): HoursState {
  if (!raw) return defaultHours;
  try {
    const parsed = JSON.parse(raw) as Partial<HoursState>;
    return days.reduce((acc, day) => ({...acc,[day]:{...defaultHours[day],...(parsed[day]||{})}}), {} as HoursState);
  } catch {
    return defaultHours;
  }
}

function serialiseHours(hours: HoursState) { return JSON.stringify(hours); }

function readableHours(hours: HoursState) {
  const mondayToFridaySame = days.slice(0,5).every((day)=>JSON.stringify(hours[day as DayKey])===JSON.stringify(hours.Monday));
  const rows:string[]=[];
  if (mondayToFridaySame) rows.push(hours.Monday.closed?"Monday–Friday: Closed":`Monday–Friday: ${hours.Monday.open}–${hours.Monday.close}`);
  else days.slice(0,5).forEach((day)=>rows.push(hours[day as DayKey].closed?`${day}: Closed`:`${day}: ${hours[day as DayKey].open}–${hours[day as DayKey].close}`));
  ["Saturday","Sunday"].forEach((day)=>rows.push(hours[day as DayKey].closed?`${day}: Closed`:`${day}: ${hours[day as DayKey].open}–${hours[day as DayKey].close}`));
  return rows.join(" · ");
}

async function imageSize(file:File){return await new Promise<{width:number;height:number}>((resolve,reject)=>{const url=URL.createObjectURL(file);const image=new Image();image.onload=()=>{resolve({width:image.naturalWidth,height:image.naturalHeight});URL.revokeObjectURL(url)};image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error("Image could not be checked."))};image.src=url})}

export default function DealerShowroom({darkMode,profile,context,onProfile}:{darkMode:boolean;profile:DealerProfile;context:DealerWorkspaceState;onProfile:(profile:DealerProfile)=>void}){
 const logoRef=useRef<HTMLInputElement>(null),coverRef=useRef<HTMLInputElement>(null),lock=useRef(false);
 const [form,setForm]=useState(()=>toForm(profile)),[hours,setHours]=useState(()=>parseHours(profile.trading_hours));
 const [editing,setEditing]=useState(false),[tab,setTab]=useState<"business"|"contact"|"hours">("business"),[hoursChanged,setHoursChanged]=useState(false);
 const [busy,setBusy]=useState(""),[message,setMessage]=useState(""),[error,setError]=useState("");
 const [base,setBase]=useState(profile);
 const canEdit=context.permissions.includes("showroom.write");
 const canPublish=context.verification_status==="approved"&&["active","past_due","grace_period"].includes(context.subscription_status)&&context.account_status==="active";
 const dirty=JSON.stringify(form)!==JSON.stringify(toForm(base))||hoursChanged;
 useEffect(()=>{if(!editing&&!lock.current){setBase(profile);setForm(toForm(profile));setHours(parseHours(profile.trading_hours));setHoursChanged(false);}},[profile,editing]);
 useEffect(()=>{if(!editing||!dirty)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};const leave=(e:Event)=>{if(!window.confirm("Discard your unsaved showroom changes?"))e.preventDefault();};window.addEventListener("beforeunload",guard);window.addEventListener("loadlink-dealer-before-navigate",leave);return()=>{window.removeEventListener("beforeunload",guard);window.removeEventListener("loadlink-dealer-before-navigate",leave);};},[editing,dirty]);
 const hoursValid=days.every(day=>hours[day].closed||(/^([01]\d|2[0-3]):[0-5]\d$/.test(hours[day].open)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(hours[day].close)&&hours[day].open<hours[day].close));
 const year=Number(form.year_established),yearValid=!form.year_established.trim()||(Number.isInteger(year)&&year>=1800&&year<=new Date().getFullYear()+1);
 const rawHours=hoursChanged?serialiseHours(hours):(base.trading_hours||"");
 const confirmedHours=hoursChanged||Boolean(base.trading_hours?.trim().startsWith("{"));
 const missing=[!form.name.trim()?"Dealership name":"",!form.physical_location.trim()?"Location":"",!profile.profile_image_url?"Profile picture":"",!(form.phone_number.trim()||form.whatsapp_number.trim()||form.contact_email.trim())?"Customer contact":"",!confirmedHours||!rawHours.trim()||!hoursValid?"Opening hours":""].filter(Boolean);
 const live=Boolean(profile.is_public)&&context.showroom_status==="live"&&canPublish;
 function begin(next:"business"|"contact"|"hours"="business"){if(!canEdit||lock.current)return;setBase(profile);setForm(toForm(profile));setHours(parseHours(profile.trading_hours));setHoursChanged(false);setError("");setMessage("");setTab(next);setEditing(true);window.scrollTo({top:0,behavior:"auto"});}
 function close(){if(lock.current)return;if(dirty&&!window.confirm("Discard your unsaved showroom changes?"))return;setEditing(false);setError("");setMessage("");}
 function update<K extends keyof ShowroomForm>(key:K,value:ShowroomForm[K]){setForm(old=>({...old,[key]:value}));}
 function copyWeekdays(){setHoursChanged(true);setHours(old=>({...old,Tuesday:{...old.Monday},Wednesday:{...old.Monday},Thursday:{...old.Monday},Friday:{...old.Monday}}));}
 function changeHours(day:DayKey,patch:Partial<DayHours>){setHoursChanged(true);setHours(old=>({...old,[day]:{...old[day],...patch}}));}
 function invalid(next:"business"|"contact"|"hours",text:string){setTab(next);setError(text);window.scrollTo({top:0,behavior:"auto"});}
 async function save(publish:boolean){
  if(lock.current||!canEdit)return;setError("");setMessage("");
  if(!form.name.trim())return invalid("business","Enter your dealership name.");
  if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug.trim())||form.slug.trim().length<2||form.slug.trim().length>80)return invalid("business","Use a showroom link of 2–80 letters, numbers and single hyphens.");
  if(!yearValid)return invalid("business","Enter a valid establishment year.");
  if(form.contact_email.trim()&&!/^\S+@\S+\.\S+$/.test(form.contact_email.trim()))return invalid("contact","Enter a valid email address.");
  for(const phone of [form.phone_number,form.whatsapp_number])if(phone.trim()&&(!/^\+?[0-9 ()-]{7,24}$/.test(phone.trim())||phone.replace(/\D/g,"").length<7||phone.replace(/\D/g,"").length>15))return invalid("contact","Enter a valid phone or WhatsApp number.");
  if(form.website_url.trim()){try{const u=new URL(form.website_url.trim());if(!["https:","http:"].includes(u.protocol)||!u.hostname||u.username||u.password)throw Error();}catch{return invalid("contact","Enter a website starting with https:// or http://.");}}
  if(hoursChanged&&!hoursValid)return invalid("hours","Closing time must be later than opening time.");
  if(publish&&(!canPublish||missing.length)){setError(!canPublish?"Your verification or subscription does not allow publishing.":("Complete: "+missing.join(", ")));return;}
  if(form.slug.trim()!==base.slug&&!window.confirm("Change your public showroom link?"))return;
  if(base.is_public&&!publish&&!window.confirm("Make your showroom private? Buyers will no longer see it publicly."))return;
  if(JSON.stringify(toForm(profile))!==JSON.stringify(toForm(base))||profile.trading_hours!==base.trading_hours){setError("The saved showroom changed while you were editing. Cancel and reopen the editor to use the latest details.");return;}
  lock.current=true;setBusy("save");
  try{const data=await dealerFetch<{profile:DealerProfile}>("/api/dealer/showroom",{method:"POST",body:JSON.stringify({action:"save",...form,name:form.name.trim(),slug:form.slug.trim(),trading_hours:rawHours,is_public:publish})});
   if(!data.profile?.id||data.profile.id!==profile.id)throw Error("Saved details could not be confirmed. Refresh before retrying.");
   setBase(data.profile);setForm(toForm(data.profile));setHours(parseHours(data.profile.trading_hours));setHoursChanged(false);setEditing(false);onProfile({...profile,...data.profile});setMessage(data.profile.is_public?"Showroom updated.":"Changes saved privately.");
  }catch(e){setError(e instanceof Error?e.message:"Could not save your changes.");}finally{lock.current=false;setBusy("");}
 }
 async function media(kind:"logo"|"cover",file?:File){
  if(!file||lock.current||!canEdit)return;lock.current=true;setBusy(kind);setError("");setMessage("");
  try{if(!file.size||file.size>8*1024*1024)throw Error("Choose a JPG, PNG or WEBP image up to 8 MB.");await imageSize(file);
   const uploaded=await uploadDealerFile({bucket:"dealership-assets",dealershipId:context.dealership_id,file,allowedTypes:["image/jpeg","image/png","image/webp"],maxBytes:8*1024*1024,folder:kind});
   const data=await dealerFetch<{profile:DealerProfile}>("/api/dealer/showroom",{method:"POST",body:JSON.stringify({action:"media",kind,filename:file.name,mime:uploaded.mime,storage_path:uploaded.storage_path})});
   if(!data.profile?.id||data.profile.id!==profile.id)throw Error("Upload could not be confirmed. Refresh before retrying.");
   onProfile({...profile,...data.profile});setMessage(kind==="logo"?"Profile picture updated.":"Cover picture updated.");
  }catch(e){setError(e instanceof Error?e.message:"Image could not be uploaded.");}finally{lock.current=false;setBusy("");}
 }
 const field=(label:string,key:Exclude<keyof ShowroomForm,"is_public">,options:React.InputHTMLAttributes<HTMLInputElement>={})=><label className="ll-showroom-field">{label}<Input darkMode={darkMode} {...options} disabled={!!busy} value={form[key]} onChange={e=>update(key,e.target.value)}/></label>;
 const notice=<>{error?<p className="ll-showroom-error" role="alert">{error}</p>:null}{message?<p role="status" className="ll-showroom-muted">{message}</p>:null}</>;
 if(editing)return <div className="ll-showroom">
  <header className="ll-showroom-heading"><div><h1>Edit showroom</h1><p>{dirty?"Unsaved changes":"Business profile"}</p></div><SecondaryButton darkMode={darkMode} disabled={!!busy} onClick={close}>Cancel</SecondaryButton></header>
  <nav className="ll-dealer-status-nav" aria-label="Showroom editing sections">{(["business","contact","hours"] as const).map((t,i)=><button key={t} type="button" disabled={!!busy} aria-current={tab===t?"page":undefined} onClick={()=>setTab(t)}>{["Business","Contact","Hours"][i]}</button>)}</nav>
  {notice}
  {tab==="business"?<section className="ll-showroom-fields">{field("Dealership name","name",{maxLength:120})}{field("Location","physical_location",{maxLength:200,placeholder:"City, province"})}{field("Short bio","short_bio",{maxLength:120})}<label className="ll-showroom-field">About<Textarea darkMode={darkMode} disabled={!!busy} maxLength={3000} value={form.business_description} onChange={e=>update("business_description",e.target.value)}/></label>{field("Year established","year_established",{inputMode:"numeric",maxLength:4})}{field("Showroom link","slug",{maxLength:80,autoCapitalize:"none",onBlur:()=>update("slug",form.slug.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""))})}<p className="ll-showroom-muted">/dealership/{form.slug}</p></section>:null}
  {tab==="contact"?<section className="ll-showroom-fields">{field("Phone","phone_number",{type:"tel",autoComplete:"tel"})}{field("WhatsApp","whatsapp_number",{type:"tel"})}{field("Email","contact_email",{type:"email",autoComplete:"email"})}{field("Website","website_url",{type:"url",placeholder:"https://yourwebsite.co.za"})}</section>:null}
  {tab==="hours"?<section className="ll-showroom-fields">{!base.trading_hours||!base.trading_hours.trim().startsWith("{")?<p className="ll-showroom-muted">Confirm your opening hours before publishing.</p>:null}<SecondaryButton darkMode={darkMode} disabled={!!busy} onClick={copyWeekdays}>Use Monday hours for weekdays</SecondaryButton>{days.map(day=><div className="ll-showroom-day" key={day}><label><span>{day}</span><span className="ll-showroom-switch"><input type="checkbox" checked={!hours[day].closed} disabled={!!busy} onChange={e=>changeHours(day,{closed:!e.target.checked})}/>{hours[day].closed?"Closed":"Open"}</span></label>{!hours[day].closed?<div className="ll-showroom-times"><Input darkMode={darkMode} disabled={!!busy} type="time" aria-label={day+" opening time"} value={hours[day].open} onChange={e=>changeHours(day,{open:e.target.value})}/><span>to</span><Input darkMode={darkMode} disabled={!!busy} type="time" aria-label={day+" closing time"} value={hours[day].close} onChange={e=>changeHours(day,{close:e.target.value})}/></div>:null}</div>)}{!hoursChanged&&(!base.trading_hours||!base.trading_hours.trim().startsWith("{"))?<SecondaryButton darkMode={darkMode} onClick={()=>setHoursChanged(true)}>Confirm these hours</SecondaryButton>:null}{hoursChanged&&!hoursValid?<p role="alert" className="ll-showroom-error">Check opening and closing times.</p>:null}</section>:null}
  <section className="ll-showroom-visibility"><label><span><strong>Public showroom</strong><small>{canPublish?"Show this dealership to buyers.":"Requires approved verification and eligible subscription."}</small></span><input type="checkbox" checked={form.is_public&&canPublish} disabled={!!busy||!canPublish} onChange={e=>update("is_public",e.target.checked)}/></label>{form.is_public&&canPublish&&missing.length?<p className="ll-showroom-muted">Still needed: {missing.join(", ")}.</p>:null}</section>
  <PrimaryButton className="w-full" disabled={!!busy} onClick={()=>void save(form.is_public&&canPublish)}>{busy==="save"?"Saving…":"Save changes"}</PrimaryButton>
 </div>;
 return <div className="ll-showroom">
  <header className="ll-showroom-heading"><div><h1>Showroom</h1><p>{live?"Live on LoadLink":profile.is_public?"Publishing unavailable":"Private showroom"}</p></div></header>
  <section className="ll-showroom-profile"><div className="ll-showroom-cover">{profile.cover_image_url?<LoadLinkImage src={profile.cover_image_url} alt="Dealership cover" className="h-full w-full object-cover"/>:null}</div><div className="ll-showroom-identity"><div className="ll-showroom-avatar">{profile.profile_image_url?<LoadLinkImage src={profile.profile_image_url} alt="" className="h-full w-full object-cover"/>:profile.name.slice(0,2).toUpperCase()}</div><div className="min-w-0"><h2>{profile.name}</h2><p>{profile.physical_location||"Location not set"}</p></div></div>{profile.short_bio?<p className="ll-showroom-bio">{profile.short_bio}</p>:null}</section>
  <div className="ll-clean-primary">{canEdit?<SecondaryButton darkMode={darkMode} disabled={!!busy} onClick={()=>begin()}>Edit details</SecondaryButton>:null}{live?<a href={`/dealership/${encodeURIComponent(profile.slug)}`} target="_blank" rel="noopener noreferrer" data-dealer-control="secondary" className={canEdit?"":"col-span-2"}>View showroom</a>:null}</div>
  {!live?<p className="ll-showroom-muted">Buyers can view your showroom only when publishing is enabled and your dealership is eligible.</p>:null}
  {notice}
  {canEdit?<section className="ll-clean-section"><h2>Profile photos</h2><input ref={logoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";void media("logo",file);}}/><input ref={coverRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";void media("cover",file);}}/><button type="button" className="ll-clean-row" disabled={!!busy} onClick={()=>logoRef.current?.click()}><span>{busy==="logo"?"Uploading profile picture…":"Change profile picture"}</span><span aria-hidden="true">›</span></button><button type="button" className="ll-clean-row" disabled={!!busy} onClick={()=>coverRef.current?.click()}><span>{busy==="cover"?"Uploading cover…":"Change cover picture"}</span><span aria-hidden="true">›</span></button></section>:null}
  <section className="ll-clean-section"><h2>Business information</h2>{([{tab:"business",label:"Business details",value:profile.business_description||profile.short_bio||"Not added"},{tab:"contact",label:"Contact information",value:profile.phone_number||profile.contact_email||profile.whatsapp_number||"Not added"},{tab:"hours",label:"Opening hours",value:profile.trading_hours?(profile.trading_hours.trim().startsWith("{")?readableHours(parseHours(profile.trading_hours)):profile.trading_hours):"Not set"}] as const).map(item=><button key={item.tab} type="button" className="ll-clean-row" disabled={!canEdit||!!busy} onClick={()=>begin(item.tab)}><span className="min-w-0"><span className="block">{item.label}</span><small className="block truncate">{item.value}</small></span>{canEdit?<span aria-hidden="true">›</span>:null}</button>)}</section>
 </div>;
}
