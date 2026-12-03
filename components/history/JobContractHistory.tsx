"use client";
import Link from "next/link";
import {useEffect,useState,useRef} from "react";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {supabase} from "@/lib/supabaseClient";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {loginHref} from "@/lib/auth";
import CompletedDriverFeedback from "@/components/CompletedDriverFeedback";

type Kind="job"|"contract";
type ClosedItem={
 listing_id:string;thread_id:string|null;closed_by:string;
 title:string;listing_kind:string;city:string;rate:string;
 outcome:"completed"|"cancelled"|"no_agreement";note:string;closed_at:string;
};
const date=(value:string)=>new Date(value).toLocaleDateString("en-ZA",{day:"numeric",month:"short",year:"numeric",timeZone:"Africa/Johannesburg"});
const localDay=(value:Date)=>new Intl.DateTimeFormat("sv-SE",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).format(value);
type Due={id:string;title:string;city:string;work_starts_at:string|null;work_ends_at:string|null};
export default function JobContractHistory({kind}:{kind:Kind}){
 const {darkMode}=useLoadLinkTheme();
 const [rows,setRows]=useState<ClosedItem[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [userId,setUserId]=useState("");
 const [ratingListing,setRatingListing]=useState("");
 const [due,setDue]=useState<Due[]>([]);
 const [refresh,setRefresh]=useState(0);
 const [confirming,setConfirming]=useState("");
 const [actionError,setActionError]=useState("");
 const [busyId,setBusyId]=useState("");
 const inFlight=useRef(false);
 useEffect(()=>{
  let active=true,sequence=0;
  const load=async()=>{
   const id=++sequence;setError("");
   try{
    const {data:{user},error:authError}=await supabase.auth.getUser();
    if(authError)throw authError;
    if(!active||id!==sequence)return;
    if(!user){window.location.assign(loginHref("/history"+(kind==="contract"?"#contracts":"#jobs")));return;}
    setUserId(user.id);
    const [history,pending]=await Promise.all([
     supabase.from("job_closures").select("listing_id,thread_id,closed_by,title,listing_kind,city,rate,outcome,note,closed_at").eq("listing_kind",kind).order("closed_at",{ascending:false}).limit(100),
     supabase.from("job_listings").select("id,title,city,work_starts_at,work_ends_at").eq("user_id",user.id).eq("listing_kind",kind).eq("status","active").eq("moderation_status","approved").not(kind==="contract"?"work_ends_at":"work_starts_at","is",null).order(kind==="contract"?"work_ends_at":"work_starts_at",{ascending:true}).limit(100)
    ]);
    if(history.error)throw history.error;if(pending.error)throw pending.error;
    if(!active||id!==sequence)return;
    setRows((history.data||[]) as ClosedItem[]);
    const recorded=new Set((history.data||[]).map(row=>row.listing_id));
    setDue(((pending.data||[]) as Due[]).filter(row=>{const value=kind==="contract"?row.work_ends_at:row.work_ends_at||row.work_starts_at;return value&&!recorded.has(row.id)&&localDay(new Date(value))<=localDay(new Date());}));
   }catch{if(active&&id===sequence)setError("History could not refresh. Check your connection and try again.")}
   finally{if(active&&id===sequence)setLoading(false)}
  };
  void load();
  const reload=()=>{if(!document.hidden)void load()};
  window.addEventListener("loadlink:content-updated",reload);window.addEventListener("focus",reload);document.addEventListener("visibilitychange",reload);
  return()=>{active=false;window.removeEventListener("loadlink:content-updated",reload);window.removeEventListener("focus",reload);document.removeEventListener("visibilitychange",reload)};
 },[kind,refresh]);
 async function confirm(item:Due){
  if(inFlight.current||!userId)return;inFlight.current=true;setBusyId(item.id);setActionError("");
  try{
   const result=await supabase.from("job_closures").insert({listing_id:item.id,closed_by:userId,thread_id:null,outcome:"completed",note:"Confirmed completed from History."});
   if(result.error){if(result.error.code!=="23505")throw result.error;const existing=await supabase.from("job_closures").select("outcome").eq("listing_id",item.id).maybeSingle();if(existing.error||existing.data?.outcome!=="completed")throw result.error;}
   setConfirming("");setDue(current=>current.filter(row=>row.id!==item.id));window.dispatchEvent(new Event("loadlink:content-updated"));
  }catch{setActionError("Completion could not be saved. Try again; your listing has not been marked completed on this device.")}
  finally{inFlight.current=false;setBusyId("");}
 }
 const complete=rows.filter(item=>item.outcome==="completed"),other=rows.filter(item=>item.outcome!=="completed");
 const surface=darkMode?"border-white/15 bg-[#111]":"border-black/10 bg-white";
 return <section aria-label={kind==="job"?"Job history":"Contract history"} className={`min-w-0 rounded-2xl border p-4 sm:p-6 ${surface}`}>
  <div className="flex items-start justify-between gap-3">
   <div><h2 className="text-xl font-bold tracking-tight">{kind==="job"?"Completed jobs":"Completed contracts"}</h2>
    <p className="mt-1 text-xs leading-5 opacity-60">Only work confirmed complete by the original poster is counted.</p></div>
   {!loading&&!error?<span className="shrink-0 text-sm font-semibold">{complete.length} completed</span>:null}
  </div>
  {!loading&&!error&&due.length?<section className="mt-5 rounded-xl border border-[#e6ac00]/35 bg-[#f6b800]/5 p-3"><h3 className="text-sm font-bold">Ready to confirm ({due.length})</h3><p className="mt-1 text-sm leading-5 opacity-75">Only confirm if the work actually finished.</p>{due.map(item=><div key={item.id} className="mt-3 border-t border-current/10 pt-3"><p className="text-sm font-semibold break-words">{item.title}</p><p className="mt-1 text-xs opacity-65">{item.city}</p>{confirming===item.id?<div className="mt-3"><p className="text-sm">Confirm completed work? This archives the listing.</p><div className="mt-2 flex gap-2"><button type="button" disabled={Boolean(busyId)} onClick={()=>setConfirming("")} className="min-h-11 flex-1 rounded-lg border border-current/15 text-sm font-semibold">Not yet</button><button type="button" disabled={Boolean(busyId)} onClick={()=>void confirm(item)} className="min-h-11 flex-1 rounded-lg bg-[#f6b800] px-3 text-sm font-semibold !text-black">{busyId===item.id?"Saving…":"Confirm"}</button></div>{actionError?<p role="alert" className="mt-2 text-sm text-red-600">{actionError}</p>:null}</div>:<button type="button" onClick={()=>{setConfirming(item.id);setActionError("");}} className="mt-2 min-h-11 w-full rounded-lg border border-current/15 text-sm font-semibold">Review completion</button>}</div>)}</section>:null}
  {loading?<p className="mt-5 text-sm opacity-65">Loading records…</p>:
   error?<div role="alert" className="mt-5 text-sm"><p>{error}</p><button type="button" onClick={()=>{setLoading(true);setRefresh(x=>x+1)}} className="mt-3 flex min-h-11 items-center gap-2 rounded-lg border border-current/15 px-4 font-semibold"><LoadLinkIcon name="refresh" size={16}/>Retry</button></div>:
   !rows.length?<div className="mt-6 border-t border-current/10 pt-5">
     <p className="text-sm font-semibold">{kind==="job"?"No completed jobs yet.":"No completed contracts yet."}</p>
     <p className="mt-1 text-sm leading-6 opacity-60">When the original poster confirms completed {kind==="job"?"work":"contract work"}, the record will appear here.</p>
   </div>:<>
     {!complete.length?<p className="mt-5 border-t border-current/10 pt-5 text-sm opacity-65">No confirmed completed {kind==="job"?"jobs":"contracts"} yet. The original poster must confirm completed work before it appears here.</p>:null}
     <div className="mt-5 divide-y divide-current/10 border-t border-current/10">{complete.map(item=><article key={item.listing_id} className="py-4">
       <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="break-words text-sm font-bold">{item.title}</h3>
         <p className="mt-1 text-xs opacity-60">{[item.city,date(item.closed_at)].filter(Boolean).join(" · ")}</p></div>
        <span className="shrink-0 rounded-full bg-[#269c58] px-2.5 py-1.5 text-[10px] font-black uppercase text-white">Completed</span>
       </div>
       <p className="mt-2 text-xs opacity-60">Confirmed by the original poster · Recorded on LoadLink</p>
       <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Record details</summary>
        <div className="mt-3 space-y-2 border-l-2 border-[#f6b800] pl-3 text-xs leading-5">
         {item.rate?<p><strong>Advertised rate:</strong> {item.rate}</p>:null}
         {item.note?<p className="whitespace-pre-wrap"><strong>Poster note:</strong> {item.note}</p>:null}
         {item.thread_id?<Link href={`/messages?thread=${encodeURIComponent(item.thread_id)}`} className="flex min-h-11 items-center gap-2 font-semibold">View conversation</Link>:null}
         {item.closed_by===userId?<div>
          <button type="button" onClick={()=>setRatingListing(v=>v===item.listing_id?"":item.listing_id)} className="min-h-11 rounded-lg border border-current/15 px-3 font-semibold">Rate assigned driver</button>
          {ratingListing===item.listing_id?<CompletedDriverFeedback listingId={item.listing_id} onDone={()=>setRatingListing("")}/>:null}
         </div>:null}
        </div>
       </details>
      </article>)}</div>
     {other.length?<details className="mt-4 border-t border-current/10 pt-4">
      <summary className="cursor-pointer text-xs font-bold opacity-65">Other closed records ({other.length}) · Not verified completed work</summary>
      <div className="mt-3 divide-y divide-current/10">{other.map(item=><div key={item.listing_id} className="py-3">
       <p className="text-sm font-semibold">{item.title}</p><p className="mt-1 text-xs opacity-60">{date(item.closed_at)} · {item.outcome==="cancelled"?"Cancelled":"Closed without agreement"} · Not counted as completed</p>
      </div>)}</div>
     </details>:null}
   </>}
 </section>;
}