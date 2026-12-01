"use client";
import {useState} from "react";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";
import {supabase} from "@/lib/supabaseClient";
import {getMyIdentityAccess,identityLevelReady,type IdentityAccess,type IdentityLevel} from "@/lib/identityAccess";
export default function IdentityRequirementPanel({level,access,onReady}:{level:IdentityLevel;access?:IdentityAccess|null;onReady:()=>void}){
 const [name,setName]=useState(""),[type,setType]=useState("south_african_id"),[number,setNumber]=useState(""),[issuer,setIssuer]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [finished,setFinished]=useState(false);
 async function save(){
  if(busy)return;setBusy(true);setMessage("");
  try{
   const current=await getMyIdentityAccess();if(identityLevelReady(current,level)){setFinished(true);onReady();return;}
   if(level==="full"){setMessage("Your application has not yet been approved.");return;}
   if(!name.trim()||(type==="south_african_id"?!/^\d{13}$/.test(number):!/^[A-Z0-9]{4,20}$/.test(number)||!/^[A-Z]{2}$/.test(issuer))){setMessage("Enter your legal name and valid identity details.");return;}
   const result=await supabase.rpc("loadlink_submit_basic_identity",{p_name:name.trim(),p_type:type,p_number:number,p_issuer:type==="south_african_id"?"ZA":issuer});
   if(result.error)throw result.error;
   if(result.data?.basic!==true)throw Error("Identity details were not confirmed as saved.");
   setNumber("");setIssuer("");setFinished(true);onReady();
  }catch(e){const code=(e as {code?:string})?.code;setMessage(code==="22023"?"Check your identity number and document details.":code==="28000"?"Confirm your account email first.":code==="55000"?"Contact LoadLink support to correct your identity details.":"Your details could not be saved. Please retry.");}finally{setBusy(false);}
 }
 if(finished)return null;
 const pending=access?.status==="pending"||access?.status==="under_review";
 return <section className="mt-4 mx-auto max-w-lg rounded-xl border border-current/10 bg-white/[.04] p-5" aria-label="Identity required">
 {level==="full"?<span className="mb-4 grid h-12 w-12 place-items-center rounded-xl bg-[#f6b800]/15 text-[#b88900]"><LoadLinkIcon name="lock" size={24}/></span>:null}
 <h2 className="text-lg font-semibold">{level==="full"?(pending?"Identity review in progress":"Verify your profile"):"Confirm your identity details"}</h2>
 <p className="mt-1 text-sm leading-6 opacity-75">{level==="full"?(pending?"Your identity is being reviewed. No further documents are needed unless our team contacts you.":"Confirm your identity once to post vehicles and contracts securely."): "Enter your legal name and identity number once. LoadLink validates the format; an independent identity check will be available when the verification provider is connected."}</p>
 {level==="full"?<><a href={`/verify?return=${encodeURIComponent(typeof window==="undefined"?"/":window.location.pathname+window.location.search+window.location.hash)}`} target="_blank" rel="noopener noreferrer" className="mt-4 flex min-h-11 items-center justify-center rounded-lg bg-[#f6b800] px-4 text-sm font-semibold !text-black">{pending?"View application":"Continue to verification"}</a>{pending?<button type="button" onClick={()=>void save()} disabled={busy} className="mt-2 w-full min-h-10 text-sm font-semibold underline underline-offset-2">{busy?"Checking…":"Refresh approval"}</button>:null}<p className="mt-3 text-xs leading-5 opacity-65">Your identity documents are private and never appear on your public profile.</p><a href="/" className="mt-3 inline-block text-sm font-medium underline underline-offset-2">Back to marketplace</a></>:<>
 <label className="mt-3 block text-sm font-semibold">Full legal name<input className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={name} onChange={e=>setName(e.target.value)} autoComplete="name" maxLength={160}/></label>
 <label className="mt-3 block text-sm font-semibold">Document type<select className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={type} onChange={e=>{setType(e.target.value);setNumber("");setIssuer("");}}><option value="south_african_id">South African ID</option><option value="passport">Passport</option></select></label>
 <label className="mt-3 block text-sm font-semibold">{type==="south_african_id"?"ID number":"Passport number"}<input className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={number} onChange={e=>setNumber(type==="south_african_id"?e.target.value.replace(/\D/g,"").slice(0,13):e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,20))} inputMode={type==="south_african_id"?"numeric":"text"} autoComplete="off" spellCheck={false}/></label>
 {type==="passport"?<label className="mt-3 block text-sm font-semibold">Issuing country code<input className="mt-2 min-h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 font-normal" value={issuer} onChange={e=>setIssuer(e.target.value.toUpperCase().replace(/[^A-Z]/g,"").slice(0,2))} placeholder="ZA" maxLength={2} autoComplete="off"/></label>:null}
 <button type="button" onClick={()=>void save()} disabled={busy||!name.trim()||!number} className="mt-4 min-h-11 w-full rounded-lg bg-[#f6b800] px-4 text-sm font-semibold !text-black disabled:opacity-45">{busy?"Saving…":"Save identity details"}</button><SensitiveInformationNotice/></>}
 {message?<p role="alert" className="mt-3 text-sm">{message}</p>:null}</section>;
}
