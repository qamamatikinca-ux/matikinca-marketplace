"use client";
import {useEffect,useState,useRef} from "react";
import Link from "next/link";
import {usePathname} from "next/navigation";
import LoadLinkIcon from "@/components/LoadLinkIcon";

import LoadLinkTruckProgress from "@/components/LoadLinkTruckProgress";
import PassportCountrySelect from "@/components/PassportCountrySelect";
import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";
import {supabase} from "@/lib/supabaseClient";
import {getMyIdentityAccess,identityLevelReady,type IdentityAccess,type IdentityLevel} from "@/lib/identityAccess";
export default function IdentityRequirementPanel({level,access,onReady,embedded=false}:{level:IdentityLevel;access?:IdentityAccess|null;onReady:()=>void;embedded?:boolean}){
 const pathname=usePathname();
 const [returnPath,setReturnPath]=useState(pathname);
 useEffect(()=>{setReturnPath(window.location.pathname+window.location.search+window.location.hash);},[pathname]);
 const readyRef=useRef(onReady);readyRef.current=onReady;
 const [name,setName]=useState(""),[type,setType]=useState("south_african_id"),[number,setNumber]=useState(""),[issuer,setIssuer]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [finished,setFinished]=useState(false);
 const [confirmed,setConfirmed]=useState(false);
 async function save(){
  if(busy)return;setBusy(true);setMessage("");
  try{
   const current=await getMyIdentityAccess();if(identityLevelReady(current,level)){setFinished(true);onReady();return;}
   if(level==="full"){setMessage("Your application has not yet been approved.");return;}
   if(!confirmed||!name.trim()||(type==="south_african_id"?!/^\d{13}$/.test(number):!/^[A-Z0-9]{4,20}$/.test(number)||!/^[A-Z]{2}$/.test(issuer))){setMessage("Enter your legal name and valid identity details.");return;}
   const result=await supabase.rpc("loadlink_submit_basic_identity",{p_name:name.trim(),p_type:type,p_number:number,p_issuer:type==="south_african_id"?"ZA":issuer});
   if(result.error)throw result.error;
   if(result.data?.basic!==true)throw Error("Identity details were not confirmed as saved.");
   setNumber("");setIssuer("");setFinished(true);onReady();
  }catch(e){const code=(e as {code?:string})?.code;setMessage(code==="22023"?"Check your identity number and document details.":code==="28000"?"Confirm your account email first.":code==="55000"?"Contact LoadLink support to correct your identity details.":"Your details could not be saved. Please retry.");}finally{setBusy(false);}
 }
 useEffect(()=>{if(level!=="full"||!["pending","under_review"].includes(access?.status||""))return;let active=true;const refresh=()=>void getMyIdentityAccess().then(value=>{if(active&&value.full){setFinished(true);readyRef.current();}}).catch(()=>{});const timer=window.setInterval(refresh,15000);window.addEventListener("focus",refresh);return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);};},[level,access?.status]);
 if(finished)return null;
 const pending=access?.status==="pending"||access?.status==="under_review";
 return <section data-loadlink-native-ui="true" data-loadlink-simple-form="true" className={embedded?"min-w-0":"mx-auto max-w-lg rounded-2xl border border-current/10 bg-current/[.025] p-5 sm:p-6"} aria-label="Identity details">
 {!embedded&&<LoadLinkTruckProgress step={pending?2:1} total={2} complete={pending} scope="Document submission" label={pending?"Received":level==="full"?"Identity details":"Your details"}/>}
 <div className="flex items-start gap-3">
  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#f6b800]/15 text-[#b88900]"><LoadLinkIcon name={pending?"check":"lock"} size={22}/></span>
  <div className="min-w-0">
   <h2 className="text-lg font-bold leading-6">{level==="full"?(pending?"Documents received":"Confirm your identity"): "Confirm your identity details"}</h2>
   <p className="mt-1 text-sm leading-6 opacity-75">{level==="full"?(pending?"Your submission is complete. Approval is checked before public actions.":"Complete this once to use your posting account. Your documents are reviewed privately."): "Enter your legal name and ID or passport number once. We’ll reuse these details for future posts."}</p>
  </div>
 </div>
 {level==="full"?<>
  {!pending?<div className="mt-4 divide-y divide-current/10 rounded-xl border border-current/10 px-3"><div className="flex items-center gap-3 py-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-current/5 text-xs font-semibold">1</span><span className="text-sm font-medium">Your legal name and ID details</span></div><div className="flex items-center gap-3 py-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-current/5 text-xs font-semibold">2</span><span className="text-sm font-medium">Identity document and selfie</span></div></div>:null}
  <Link href={pending?"/verification-status":`/verify?return=${encodeURIComponent(returnPath)}`} className="mt-5 flex min-h-12 w-full items-center justify-center rounded-xl bg-[#f6b800] px-4 text-sm font-semibold !text-black">{pending?"View submission":"Continue to identity details"}</Link>
  <p className="mt-3 flex items-start gap-2 text-xs leading-5 opacity-70"><LoadLinkIcon name="lock" size={15}/>Your ID documents and selfie stay private.</p>
  {!embedded?<Link href="/" className="mt-2 flex min-h-11 items-center justify-center text-sm font-medium">Continue browsing</Link>:null}
 </>:<>
 <label className="mt-3 block text-sm font-semibold">Full legal name<input className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={name} onChange={e=>setName(e.target.value)} autoComplete="name" maxLength={160}/></label>
 <label className="mt-3 block text-sm font-semibold">Document type<select className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={type} onChange={e=>{setType(e.target.value);setNumber("");setIssuer("");}}><option value="south_african_id">South African ID</option><option value="passport">Passport (South African or foreign national)</option></select></label>
 <label className="mt-3 block text-sm font-semibold">{type==="south_african_id"?"ID number":"Passport number"}<input className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={number} onChange={e=>setNumber(type==="south_african_id"?e.target.value.replace(/\D/g,"").slice(0,13):e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,20))} key={type} data-loadlink-numeric-keypad={type==="south_african_id"?"true":"false"} type={type==="south_african_id"?"tel":"text"} maxLength={type==="south_african_id"?13:20} inputMode={type==="south_african_id"?"numeric":"text"} autoComplete="off" spellCheck={false}/></label>
 {type==="passport"?<label className="mt-3 block text-sm font-semibold">Passport issuing country<PassportCountrySelect className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={issuer} onChange={setIssuer}/></label>:null}
 <label className="mt-3 flex items-start gap-2 text-xs leading-5"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1 accent-[#f6b800]"/>I confirm these details are correct. For security, changes must be requested through LoadLink support.</label><button type="button" onClick={()=>void save()} disabled={busy||!confirmed||!name.trim()||!number} className="mt-4 min-h-11 w-full rounded-lg bg-[#f6b800] px-4 text-sm font-semibold !text-black disabled:opacity-45">{busy?"Saving…":"Save identity details"}</button><SensitiveInformationNotice/></>}
 {message?<p role="alert" className="mt-3 text-sm">{message}</p>:null}</section>;
}
