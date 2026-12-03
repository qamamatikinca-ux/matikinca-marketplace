"use client";
import {useEffect,useRef,useState} from "react";
import {useParams} from "next/navigation";
import Link from "next/link";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {supabase} from "@/lib/supabaseClient";
import {loginHref} from "@/lib/auth";
type Candidate={worker_id:string;worker_name:string;thread_id:string|null;source:"award"|"driver_assignment"|"conversation"};
type Request={id:string;worker_id:string;poster_id:string;requested_by:string;worker_name:string;poster_name:string;state:"pending"|"confirmed"|"disputed"|"withdrawn"|"expired";expires_at:string;note:string;requested_at:string;responded_at:string|null};
type Details={listing_id:string;title:string;kind:"job"|"contract";poster_name:string;is_poster:boolean;viewer_id:string;eligible:boolean;candidates:Candidate[];requests:Request[]};
const sourceLabel={award:"Confirmed agreement",driver_assignment:"Assigned driver",conversation:"Accepted conversation"};
export default function CompletionPage(){
 const {id}=useParams<{id:string}>();const {darkMode,toggleTheme}=useLoadLinkTheme();
 const [data,setData]=useState<Details|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[refresh,setRefresh]=useState(0);
 const [selected,setSelected]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false),[check,setCheck]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{let alive=true,serial=0;async function load(){const n=++serial;
  try{const {data:{user},error:authError}=await supabase.auth.getUser();if(authError)throw authError;
   if(!user){window.location.assign(loginHref("/history/completion/"+id));return;}
   const r=await supabase.rpc("loadlink_work_completion_details",{p_listing:id});if(r.error)throw r.error;
   if(alive&&n===serial){const next=r.data as Details;setData(next);setSelected(old=>next.candidates.some(c=>c.worker_id===old)?old:next.is_poster?"":next.viewer_id);setError("");}
  }catch{if(alive&&n===serial)setError("Could not load this work record. Please retry.");}
  finally{if(alive&&n===serial)setLoading(false);}
 }void load();const onFocus=()=>{if(!document.hidden&&!lock.current)void load()};window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onFocus);return()=>{alive=false;window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onFocus);};},[id,refresh]);
 const active=data?.requests.find(r=>r.state==="pending"||r.state==="confirmed");
 async function action(decision?:"confirm"|"dispute"|"withdraw"){
  if(lock.current||!data)return;if(decision&&!active)return;if(!decision&&(!selected||!check))return;
  lock.current=true;setBusy(true);setError("");
  try{
   const r=decision&&active?await supabase.rpc("loadlink_respond_work_completion",{p_request:active.id,p_decision:decision}):await supabase.rpc("loadlink_request_work_completion",{p_listing:id,p_worker:selected,p_note:note.trim()});
   if(r.error)throw r.error;
   setCheck(false);setNote("");setLoading(true);setRefresh(v=>v+1);window.dispatchEvent(new Event("loadlink:content-updated"));
  }catch(e){setError(e&&typeof e==="object"&&"message" in e?String(e.message):"Could not save. Please retry.");}
  finally{lock.current=false;setBusy(false);}
 }
 const back=data?.kind==="contract"?"/history#contracts":"/history#jobs";
 return <main className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f8f9fa] text-black"}`}>
 <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/>
 <div className="mx-auto max-w-xl px-4 py-6 pb-24">
  <Link href={back} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><LoadLinkIcon name="chevronLeft" size={18}/>History</Link>
  <h1 className="mt-3 text-2xl font-bold tracking-tight">Work completion</h1>
  {loading?<p role="status" className="mt-4 text-sm opacity-70">Checking work details…</p>:null}
  {error?<div role="alert" className="mt-4 rounded-xl border border-current/15 p-3 text-sm">{error}<button type="button" onClick={()=>{setLoading(true);setRefresh(v=>v+1)}} className="mt-2 block min-h-11 font-semibold">Retry</button></div>:null}
  {data?<section data-loadlink-native-ui="true" className={`mt-4 rounded-2xl border p-4 sm:p-6 ${darkMode?"border-white/10 bg-[#111]":"border-black/10 bg-white"}`}>
   <p className="text-sm opacity-65">{data.kind==="contract"?"Contract":"Job"}</p><h2 className="mt-1 break-words text-lg font-bold">{data.title}</h2>
   {active?<div className="mt-5 border-t border-current/10 pt-4">
    <h3 className="text-base font-semibold">{active.state==="confirmed"?"Both parties confirmed":active.requested_by===data.viewer_id?"Awaiting their confirmation":"Please confirm completed work"}</h3>
    <dl className="mt-3 grid gap-3 text-sm"><div><dt className="opacity-60">Original poster</dt><dd className="font-semibold">{active.poster_name}</dd></div><div><dt className="opacity-60">Completed by</dt><dd className="font-semibold">{active.worker_name}</dd></div>{active.note?<div><dt className="opacity-60">Completion note</dt><dd className="whitespace-pre-wrap">{active.note}</dd></div>:null}</dl>
    {active.state==="confirmed"?<p className="mt-4 flex items-center gap-2 text-sm font-semibold text-emerald-600"><LoadLinkIcon name="check" size={18}/>Recorded in History</p>:active.requested_by===data.viewer_id?<><p className="mt-4 text-sm opacity-70">No completed-work credit is awarded until they confirm. This request expires after seven days.</p><button disabled={busy||loading} type="button" onClick={()=>void action("withdraw")} className="mt-3 min-h-12 w-full rounded-xl border border-current/15 text-sm font-semibold">Withdraw request</button></>:<><p className="mt-4 text-sm leading-6 opacity-75">Confirm only if this work was actually completed by the named participant.</p><div className="mt-3 grid grid-cols-2 gap-2"><button disabled={busy} type="button" onClick={()=>void action("dispute")} className="min-h-12 rounded-xl border border-current/15 text-sm font-semibold">Not completed</button><button disabled={busy} type="button" onClick={()=>void action("confirm")} className="min-h-12 rounded-xl bg-[#f6b800] px-2 text-sm font-semibold !text-black disabled:opacity-45">{busy?"Saving…":"Confirm work"}</button></div></>}
   </div>:data.eligible?<div className="mt-5 border-t border-current/10 pt-4">
    {data.requests.length?<p className="mb-3 text-sm opacity-75">Previous request: {data.requests[0].state==="expired"?"expired":data.requests[0].state}. A new request requires a fresh confirmation.</p>:null}
    <h3 className="text-base font-semibold">{data.is_poster?"Who completed this work?":"Request confirmation from the poster"}</h3>
    <p className="mt-2 text-sm leading-6 opacity-70">{data.is_poster?"Choose the actual completing participant. Confirmed agreements appear first.":"The original poster must confirm your work before History is updated."}</p>
    {data.candidates.length?<><fieldset className="mt-3 space-y-2"><legend className="sr-only">Completing participant</legend>{data.candidates.map(c=><label key={c.worker_id} className={`flex min-h-14 items-center gap-3 rounded-xl border p-3 ${selected===c.worker_id?"border-[#e6ac00]":"border-current/15"}`}><input type="radio" name="worker" checked={selected===c.worker_id} onChange={()=>{setSelected(c.worker_id);setCheck(false)}} className="accent-[#f6b800]"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{c.worker_name}</span><span className="mt-1 block text-xs opacity-65">{sourceLabel[c.source]}</span></span></label>)}</fieldset>
    <label className="mt-4 block text-sm font-semibold">Completion note (optional)<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1500} rows={3} className="mt-2 w-full rounded-xl border border-current/15 bg-transparent p-3 text-sm font-normal"/></label>
    <label className="mt-3 flex items-start gap-3 text-sm"><input type="checkbox" checked={check} onChange={e=>setCheck(e.target.checked)} className="mt-1 accent-[#f6b800]"/>I confirm the selected participant actually completed this work.</label>
    <button type="button" disabled={!selected||!check||busy||loading} onClick={()=>void action()} className="mt-4 min-h-12 w-full rounded-xl bg-[#f6b800] px-3 text-sm font-semibold !text-black disabled:opacity-40">{busy?"Sending…":"Request completion confirmation"}</button></>:<p className="mt-4 rounded-xl border border-current/15 p-3 text-sm">There is no eligible LoadLink participant for this listing. Work credit cannot be assigned to an unrelated account.</p>}
   </div>:<p className="mt-4 text-sm leading-6 opacity-75">This work is not currently eligible for a new completion request. The scheduled completion date must have arrived and the listing must remain active and approved.</p>}
  </section>:null}
 </div></main>;
}
