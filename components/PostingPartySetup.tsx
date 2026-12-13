"use client";
import ContactNumberVerification from "@/components/ContactNumberVerification";
import {requireVerifiedContacts} from "@/lib/contactVerificationClient";
import {contactEnforcementEnabled} from "@/lib/contactVerification";
import {useEffect,useState,useRef} from "react";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import Link from "next/link";
import IdentityRequirementPanel from "@/components/IdentityRequirementPanel";
import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";
import {getMyIdentityAccess,identitySubmissionReady,type IdentityAccess,type IdentityLevel} from "@/lib/identityAccess";
import {supabase} from "@/lib/supabaseClient";
export type PostingParty={kind:"individual"|"organisation";name:string;legalName:string;contact:string};
type Org={name:string;registration:string;phone:string;email:string;kind:string};
const empty:Org={name:"",registration:"",phone:"",email:"",kind:"registered_company"};
const validPhone=(v:string)=>/^0[0-9]{9}$/.test(v);
const normalPhone=(v:string)=>v.replace(/^\+27/,"0").replace(/\D/g,"").slice(0,10);
export type PostingSetupStage="loading"|"choose"|"identity"|"details"|"received";
function choiceKey(id:string){return "loadlink-posting-choice:"+id+":"+window.location.pathname+window.location.search;}
export function clearPostingPartyChoice(){try{const suffix=":"+window.location.pathname+window.location.search;for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith("loadlink-posting-choice:")&&k.endsWith(suffix))sessionStorage.removeItem(k);}}catch{}}
export default function PostingPartySetup({level,onReady,onStage,darkMode=false}:{darkMode?:boolean;level:IdentityLevel;onReady:(party:PostingParty)=>void;onStage?:(stage:PostingSetupStage)=>void}){
 const [kind,setKind]=useState<PostingParty["kind"]|"">(""),[stage,setStage]=useState<PostingSetupStage>("loading");
 const [retry,setRetry]=useState(0);const [contactBlocked,setContactBlocked]=useState(false);const [accountId,setAccountId]=useState("");const readyRef=useRef(onReady);readyRef.current=onReady;
 const stageRef=useRef(onStage);stageRef.current=onStage;useEffect(()=>{stageRef.current?.(stage);},[stage]);
 const [identity,setIdentity]=useState<IdentityAccess|null>(null),[org,setOrg]=useState<Org>(empty),[phone,setPhone]=useState(""),[authority,setAuthority]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const field=`mt-2 h-12 min-h-12 w-full rounded-[15px] border px-4 text-base !font-normal outline-none focus:border-[#f6b800] ${darkMode?"border-white/15 bg-[#181818] text-white":"border-black/15 bg-white text-black"}`;
 function applyIdentity(id:IdentityAccess,selected:PostingParty["kind"]|"",_allowBasicPending=false){
  setIdentity(id);const number=normalPhone(id.contactNumber||"");setPhone(number);
  // Existing submissions are not a fresh success event. Reuse available identity and continue.
  if(!identitySubmissionReady(id,level)&&["pending","under_review"].includes(id.status)){setStage("received");return;}
  if(!selected){setStage("choose");return;}
  if(!identitySubmissionReady(id,level)){setStage("identity");return;}
  if(!contactEnforcementEnabled&&selected==="individual"&&id.legalName&&validPhone(number)){readyRef.current({kind:selected,name:id.legalName,legalName:id.legalName,contact:number});return;}
  setStage("details");
 }
 useEffect(()=>{let alive=true;setStage("loading");setError("");void (async()=>{try{
  const {data:{user},error}=await supabase.auth.getUser();if(error||!user)throw Error("Sign in again to continue.");
  if(contactEnforcementEnabled){try{await requireVerifiedContacts([],true);}catch{if(alive){setContactBlocked(true);setStage("loading");}return;}if(alive)setContactBlocked(false);}
  const [id,result]=await Promise.all([getMyIdentityAccess(),supabase.rpc("loadlink_my_posting_organisation")]);if(!alive)return;
  setAccountId(user.id);let saved:PostingParty["kind"]|""="";try{const value=sessionStorage.getItem(choiceKey(user.id));if(value==="individual"||value==="organisation")saved=value;}catch{}
  setKind(saved);if(!result.error&&result.data?.name)setOrg({...empty,...result.data});applyIdentity(id,saved);
 }catch{if(alive)setError("Could not check your account. Please try again.");}})();return()=>{alive=false;};},[level,retry]);
 useEffect(()=>{if(stage!=="received")return;let alive=true;let running=false;const refresh=async()=>{if(running)return;running=true;try{const id=await getMyIdentityAccess();if(alive&&(identitySubmissionReady(id,level)||!["pending","under_review"].includes(id.status)))applyIdentity(id,kind);}catch{}finally{running=false;}};const timer=window.setInterval(refresh,15000);window.addEventListener("focus",refresh);return()=>{alive=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);};},[stage,kind,level]);
 async function check(){if(busy)return;setBusy(true);setError("");try{const id=await getMyIdentityAccess();if(kind&&accountId)try{sessionStorage.setItem(choiceKey(accountId),kind);}catch{}applyIdentity(id,kind,true);}catch{setError("Could not check your account. Please try again.");}finally{setBusy(false);}}
 async function finish(){if(busy||!kind)return;setBusy(true);setError("");try{const id=await getMyIdentityAccess();if(!identitySubmissionReady(id,level)){applyIdentity(id,kind);return;}if(!id.legalName)throw Error("Your legal name is missing. Please contact LoadLink support.");
 if(kind==="individual"){await requireVerifiedContacts([phone],true);if(!validPhone(phone))throw Error("Enter a valid South African contact number.");onReady({kind,name:id.legalName,legalName:id.legalName,contact:phone});return;}
 if(org.name.trim().toLowerCase()===id.legalName.trim().toLowerCase())throw Error("Use the organisation’s registered name, or choose posting for yourself.");
 if(!org.name.trim()||!validPhone(org.phone)||!org.email.trim()||!authority||org.kind==="registered_company"&&!org.registration.trim())throw Error("Complete the required organisation details and confirm your authority.");
 await requireVerifiedContacts([org.phone],true);
 const result=await supabase.rpc("loadlink_save_posting_organisation",{p_name:org.name.trim(),p_kind:org.kind,p_registration:org.registration.trim(),p_phone:org.phone,p_email:org.email.trim(),p_authority:authority});
 if(result.error)throw Error("Check the organisation details and try again.");
 onReady({kind,name:String(result.data.name),legalName:id.legalName,contact:String(result.data.phone)});
 }catch(e){setError(e instanceof Error?e.message:"Could not save your details.");}finally{setBusy(false);}}
 return <section className={`rounded-[18px] border p-5 sm:p-7 ${darkMode?"border-white/15 bg-[#101010]":"border-black/10 bg-white"}`} aria-label="Posting account">
 {contactBlocked?<div className="grid gap-3"><h2 className="text-xl font-semibold">Verify contact details</h2><p className="text-sm opacity-75">Confirm your email and cellphone before posting. Your document submissions stay unchanged.</p><Link href={"/account/verification?next="+encodeURIComponent(typeof window!=="undefined"?window.location.pathname+window.location.search:"/")} className="rounded-lg bg-[#f6b800] px-4 py-3 text-center font-semibold !text-black">Verify contact details</Link><button type="button" onClick={()=>setRetry(x=>x+1)}>Check again</button></div>:stage==="loading"?<div role="status" className="py-3 text-sm">{error?<button type="button" onClick={()=>setRetry(x=>x+1)} className="min-h-11 font-semibold">Try again</button>:"Checking posting account…"}</div>:stage==="received"?<><div className="flex items-center gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f6b800]/15 text-[#b48700]"><LoadLinkIcon name="check" size={20}/></span><h2 className="text-xl font-semibold">Awaiting verification</h2></div><p className="mt-3 text-sm leading-6 opacity-75">Your documents have been received. This posting step requires additional verification before it can continue.</p>{identitySubmissionReady(identity,level)?<button type="button" disabled={busy} onClick={()=>void check()} className="mt-5 min-h-12 w-full rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">{busy?"Checking…":"Continue posting"}</button>:<button type="button" disabled={busy} onClick={()=>void check()} className="mt-5 min-h-12 w-full rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">{busy?"Checking…":"Check verification status"}</button>}<Link href="/verification-status" className="mt-2 flex min-h-11 items-center justify-center text-sm font-semibold">View submitted documents</Link></>:stage==="choose"?<><h2 className="text-xl font-bold">Who are you posting for?</h2><fieldset className="mt-4 grid gap-2"><legend className="sr-only">Posting as</legend>{([{value:"individual",label:"Myself / sole trader"},{value:"organisation",label:"An organisation"}] as const).map(item=><label key={item.value} className="flex min-h-12 items-center gap-3 rounded-lg border border-current/15 px-3 py-3 text-sm font-medium"><input type="radio" name="posting-party" checked={kind===item.value} onChange={()=>setKind(item.value)} className="accent-[#f6b800]"/>{item.label}</label>)}</fieldset><button type="button" disabled={!kind||busy} onClick={()=>void check()} className="mt-5 min-h-12 w-full rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">{busy?"Checking…":"Continue"}</button></>:stage==="identity"?<><button type="button" onClick={()=>{clearPostingPartyChoice();setKind("");setStage("choose");}} className="mb-3 inline-flex min-h-10 items-center text-sm font-semibold">← Back</button><IdentityRequirementPanel embedded level={level} access={identity} onReady={()=>{void check();}}/></>:<>
 <h2 className="text-xl font-semibold">{kind==="organisation"?"Organisation details":"Your posting details"}</h2>
 <p className="mt-2 text-sm opacity-70">{kind==="organisation"?"Representative: ":""}{identity?.legalName}</p>
 {kind==="organisation"?<>
 <label className="mt-4 block text-sm font-semibold">Organisation type<select data-loadlink-native-ui="true" style={{minHeight:48}} className={field} value={org.kind} onChange={e=>setOrg({...org,kind:e.target.value,registration:""})}><option value="registered_company">Registered company</option><option value="nonprofit">Non-profit organisation</option><option value="government">Government / public body</option><option value="other">Other organisation</option></select></label>
 <label className="mt-3 block text-sm font-semibold">Legal organisation name<input className={field} maxLength={160} value={org.name} onChange={e=>setOrg({...org,name:e.target.value})}/></label>
 {org.kind!=="government"?<label className="mt-3 block text-sm font-semibold">Registration number {org.kind==="registered_company"?"":"(if applicable)"}<input className={field} maxLength={40} value={org.registration} onChange={e=>setOrg({...org,registration:e.target.value})} autoComplete="off"/></label>:null}
 <label className="mt-3 block text-sm font-semibold">Business email<input type="email" className={field} maxLength={254} value={org.email} onChange={e=>setOrg({...org,email:e.target.value})}/></label>
 <label className="mt-3 block text-sm font-semibold">Business contact number<input type="tel" inputMode="numeric" data-loadlink-numeric-keypad="true" maxLength={10} className={field} value={org.phone} onChange={e=>setOrg({...org,phone:normalPhone(e.target.value)})}/></label>
 <label className="mt-4 flex items-start gap-3 text-sm"><input type="checkbox" checked={authority} onChange={e=>setAuthority(e.target.checked)} className="mt-1 accent-[#f6b800]"/>I am authorised to post on behalf of this organisation.</label><p className="mt-2 text-xs opacity-70">Organisation information is self-declared, not independently verified.</p>
 </>:<label className="mt-4 block text-sm font-semibold">Contact number<input className={field} type="tel" inputMode="numeric" data-loadlink-numeric-keypad="true" maxLength={10} value={phone} readOnly={identity?.contactLocked} onChange={e=>setPhone(normalPhone(e.target.value))}/></label>}
 <div className="mt-5 flex gap-2"><button type="button" disabled={busy} onClick={()=>{clearPostingPartyChoice();setKind("");setStage("choose");}} className="min-h-12 rounded-xl border border-current/15 px-4 text-sm">Back</button><ContactNumberVerification phone={kind==="organisation"?org.phone:phone}/><button type="button" disabled={busy||kind==="organisation"&&!authority} onClick={()=>void finish()} className="min-h-12 flex-1 rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">{busy?"Saving…":"Continue"}</button></div><SensitiveInformationNotice purpose={kind==="organisation"?"business":"listing"}/>
 </>}{error?<p role="alert" className="mt-3 text-sm text-red-600">{error}</p>:null}</section>;
}
