"use client";
import {useEffect,useState,useRef} from "react";
import LoadLinkTruckProgress from "@/components/LoadLinkTruckProgress";
import Link from "next/link";
import IdentityRequirementPanel from "@/components/IdentityRequirementPanel";
import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";
import {getMyIdentityAccess,identityLevelReady,type IdentityAccess,type IdentityLevel} from "@/lib/identityAccess";
import {supabase} from "@/lib/supabaseClient";
export type PostingParty={kind:"individual"|"organisation";name:string;legalName:string;contact:string};
type Org={name:string;registration:string;phone:string;email:string;kind:string};
const empty:Org={name:"",registration:"",phone:"",email:"",kind:"registered_company"};
const validPhone=(v:string)=>/^0[0-9]{9}$/.test(v);
const normalPhone=(v:string)=>v.replace(/^\+27/,"0").replace(/\D/g,"").slice(0,10);
export type PostingSetupStage="loading"|"choose"|"identity"|"details"|"received";
function choiceKey(id:string){return "loadlink-posting-choice:"+id+":"+window.location.pathname+window.location.search;}
function defaultChoiceKey(id:string){return "loadlink-posting-default:"+id;}
function rememberChoice(id:string,kind:PostingParty["kind"]){try{sessionStorage.setItem(choiceKey(id),kind);localStorage.setItem(defaultChoiceKey(id),kind);}catch{}}
export function clearPostingPartyChoice(){try{const suffix=":"+window.location.pathname+window.location.search;for(let i=sessionStorage.length-1;i>=0;i--){const k=sessionStorage.key(i);if(k?.startsWith("loadlink-posting-choice:")&&k.endsWith(suffix))sessionStorage.setItem(k,"choose");}}catch{}}
export default function PostingPartySetup({level,onReady,onStage,darkMode=false}:{darkMode?:boolean;level:IdentityLevel;onReady:(party:PostingParty)=>void;onStage?:(stage:PostingSetupStage)=>void}){
 const [kind,setKind]=useState<PostingParty["kind"]|"">(""),[stage,setStage]=useState<PostingSetupStage>("loading");
 const savedOrgRef=useRef<Org|null>(null);
 const [retry,setRetry]=useState(0);const [accountId,setAccountId]=useState("");const readyRef=useRef(onReady);readyRef.current=onReady;
 const stageRef=useRef(onStage);stageRef.current=onStage;useEffect(()=>{stageRef.current?.(stage);},[stage]);
 const [identity,setIdentity]=useState<IdentityAccess|null>(null),[org,setOrg]=useState<Org>(empty),[phone,setPhone]=useState(""),[authority,setAuthority]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const field=`mt-2 h-12 min-h-12 w-full rounded-[15px] border px-4 text-base !font-normal outline-none focus:border-[#f6b800] ${darkMode?"border-white/15 bg-[#181818] text-white":"border-black/15 bg-white text-black"}`;
 function applyIdentity(id:IdentityAccess,selected:PostingParty["kind"]|"",allowBasicPending=false,reuseOrganisation=true){
  setIdentity(id);const number=normalPhone(id.contactNumber||"");setPhone(number);
  if(!id.full&&["pending","under_review"].includes(id.status)&&(!identityLevelReady(id,level)||!allowBasicPending)){setStage("received");return;}
  if(!selected){setStage("choose");return;}
  if(!identityLevelReady(id,level)){setStage("identity");return;}
  if(selected==="individual"&&id.legalName&&validPhone(number)){readyRef.current({kind:selected,name:id.legalName,legalName:id.legalName,contact:number});return;}
  const savedOrg=savedOrgRef.current;
  if(selected==="organisation"&&reuseOrganisation&&id.legalName&&savedOrg?.name&&validPhone(savedOrg.phone)&&savedOrg.email){readyRef.current({kind:selected,name:savedOrg.name,legalName:id.legalName,contact:savedOrg.phone});return;}
  setStage("details");
 }
 useEffect(()=>{let alive=true;setStage("loading");setError("");void (async()=>{try{
  const {data:{user},error}=await supabase.auth.getUser();if(error||!user)throw Error("Sign in again to continue.");
  const [id,result]=await Promise.all([getMyIdentityAccess(),supabase.rpc("loadlink_my_posting_organisation")]);if(!alive)return;
  setAccountId(user.id);if(result.error)throw Error("Could not check saved organisation");const existing=result.data?.name?{...empty,...result.data} as Org:null;savedOrgRef.current=existing;if(existing)setOrg(existing);
  let saved:PostingParty["kind"]|""="";let forceChoice=false;try{const current=sessionStorage.getItem(choiceKey(user.id));forceChoice=current==="choose";const value=current||localStorage.getItem(defaultChoiceKey(user.id));if(value==="individual"||value==="organisation")saved=value;}catch{}
  if(!forceChoice&&!saved&&identityLevelReady(id,level)&&!existing)saved="individual";
  if(saved&&!forceChoice)try{sessionStorage.setItem(choiceKey(user.id),saved);}catch{}
  setKind(saved);applyIdentity(id,saved);
 }catch{if(alive)setError("Could not check your account. Please try again.");}})();return()=>{alive=false;};},[level,retry]);
 useEffect(()=>{if(stage!=="received")return;let alive=true;let running=false;const refresh=async()=>{if(running)return;running=true;try{const id=await getMyIdentityAccess();if(alive&&(id.full||!["pending","under_review"].includes(id.status))){const selected=kind||(!savedOrgRef.current&&identityLevelReady(id,level)?"individual":"");setKind(selected);applyIdentity(id,selected);}}catch{}finally{running=false;}};const timer=window.setInterval(refresh,15000);window.addEventListener("focus",refresh);return()=>{alive=false;window.clearInterval(timer);window.removeEventListener("focus",refresh);};},[stage,kind,level]);
 async function check(){if(busy)return;setBusy(true);setError("");try{const id=await getMyIdentityAccess();const selected=kind||(stage==="received"&&!savedOrgRef.current?"individual":"");setKind(selected);if(selected&&accountId)rememberChoice(accountId,selected);applyIdentity(id,selected,true,stage!=="choose");}catch{setError("Could not check your account. Please try again.");}finally{setBusy(false);}}
 async function finish(){if(busy||!kind)return;setBusy(true);setError("");try{const id=await getMyIdentityAccess();if(!identityLevelReady(id,level)){applyIdentity(id,kind);return;}if(!id.legalName)throw Error("Your legal name is missing. Please contact LoadLink support.");
 if(kind==="individual"){if(!validPhone(phone))throw Error("Enter a valid South African contact number.");rememberChoice(accountId,kind);onReady({kind,name:id.legalName,legalName:id.legalName,contact:phone});return;}
 if(org.name.trim().toLowerCase()===id.legalName.trim().toLowerCase())throw Error("Use the organisation’s registered name, or choose posting for yourself.");
 if(!org.name.trim()||!validPhone(org.phone)||!org.email.trim()||!authority||org.kind==="registered_company"&&!org.registration.trim())throw Error("Complete the required organisation details and confirm your authority.");
 const result=await supabase.rpc("loadlink_save_posting_organisation",{p_name:org.name.trim(),p_kind:org.kind,p_registration:org.registration.trim(),p_phone:org.phone,p_email:org.email.trim(),p_authority:authority});
 if(result.error)throw Error("Check the organisation details and try again.");
 rememberChoice(accountId,kind);onReady({kind,name:String(result.data.name),legalName:id.legalName,contact:String(result.data.phone)});
 }catch(e){setError(e instanceof Error?e.message:"Could not save your details.");}finally{setBusy(false);}}
 return <section className={`rounded-[18px] border p-5 sm:p-7 ${darkMode?"border-white/15 bg-[#101010]":"border-black/10 bg-white"}`} aria-label="Posting account">
 {stage==="loading"?<div role="status" className="py-3 text-sm">{error?<button type="button" onClick={()=>setRetry(x=>x+1)} className="min-h-11 font-semibold">Try again</button>:"Checking posting account…"}</div>:stage==="received"?<><LoadLinkTruckProgress step={1} total={1} complete scope="Document submission" label="Received"/><h2 className="text-xl font-bold">We’ve received your documents</h2><p className="mt-2 text-sm leading-6 opacity-70">Your identity is under review. We’ll notify you when the review is complete.</p>{level==="basic"&&identity?.basic?<button type="button" disabled={busy} onClick={()=>void check()} className="mt-5 min-h-12 w-full rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Continue posting</button>:<Link href="/" className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Continue browsing</Link>}<Link href={`/verify?return=${encodeURIComponent(typeof window==="undefined"?"/":window.location.pathname+window.location.search)}`} className="mt-2 flex min-h-11 items-center justify-center text-sm font-semibold">View verification</Link></>:stage==="choose"?<><h2 className="text-xl font-bold">Who are you posting for?</h2><fieldset className="mt-4 grid gap-2"><legend className="sr-only">Posting as</legend>{([{value:"individual",label:"Myself / sole trader"},{value:"organisation",label:"An organisation"}] as const).map(item=><label key={item.value} className="flex min-h-12 items-center gap-3 rounded-lg border border-current/15 px-3 py-3 text-sm font-medium"><input type="radio" name="posting-party" checked={kind===item.value} onChange={()=>setKind(item.value)} className="accent-[#f6b800]"/>{item.label}</label>)}</fieldset><button type="button" disabled={!kind||busy} onClick={()=>void check()} className="mt-5 min-h-12 w-full rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">{busy?"Checking…":"Continue"}</button></>:stage==="identity"?<><button type="button" onClick={()=>{clearPostingPartyChoice();setKind("");setStage("choose");}} className="mb-3 inline-flex min-h-10 items-center text-sm font-semibold">← Back</button><IdentityRequirementPanel embedded level={level} access={identity} onReady={()=>{void check();}}/></>:<>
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
 <div className="mt-5 flex gap-2"><button type="button" onClick={()=>{clearPostingPartyChoice();setKind("");setStage("choose");}} className="min-h-12 rounded-xl border border-current/15 px-4 text-sm">Back</button><button type="button" disabled={busy||kind==="organisation"&&!authority} onClick={()=>void finish()} className="min-h-12 flex-1 rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">{busy?"Saving…":"Continue"}</button></div><SensitiveInformationNotice purpose={kind==="organisation"?"business":"listing"}/>
 </>}{error?<p role="alert" className="mt-3 text-sm text-red-600">{error}</p>:null}</section>;
}
