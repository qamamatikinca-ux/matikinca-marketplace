"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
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
type WorkRequest={id:string;listing_id:string;title:string;poster_name:string;worker_name:string;source:"award"|"driver_assignment"|"conversation";requested_by:string;state:"pending"|"confirmed"|"disputed"|"withdrawn"|"expired"};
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
 const [requests,setRequests]=useState<WorkRequest[]>([]);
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
    const [history,pending,confirmation]=await Promise.all([
     supabase.from("job_closures").select("listing_id,thread_id,closed_by,title,listing_kind,city,rate,outcome,note,closed_at").eq("listing_kind",kind).order("closed_at",{ascending:false}).limit(100),
     supabase.from("job_listings").select("id,title,city,work_starts_at,work_ends_at").eq("user_id",user.id).eq("listing_kind",kind).in("status",["active","filled"]).eq("moderation_status","approved").not(kind==="contract"?"work_ends_at":"work_starts_at","is",null).order(kind==="contract"?"work_ends_at":"work_starts_at",{ascending:true}).limit(100),
     supabase.rpc("loadlink_my_work_confirmations",{p_kind:kind})
    ]);
    if(history.error)throw history.error;if(pending.error)throw pending.error;if(confirmation.error)throw confirmation.error;
    if(!active||id!==sequence)return;
    setRows((history.data||[]) as ClosedItem[]);setRequests((confirmation.data||[]) as WorkRequest[]);
    const recorded=new Set([...(history.data||[]).map(row=>row.listing_id),...((confirmation.data||[]) as WorkRequest[]).filter(row=>row.state==="pending"||row.state==="confirmed").map(row=>row.listing_id)]);
    setDue(((pending.data||[]) as Due[]).filter(row=>{const value=kind==="contract"?row.work_ends_at:row.work_ends_at||row.work_starts_at;return value&&!recorded.has(row.id)&&localDay(new Date(value))<=localDay(new Date());}));
   }catch{if(active&&id===sequence)setError("History could not refresh. Check your connection and try again.")}
   finally{if(active&&id===sequence)setLoading(false)}
  };
  void load();
  const reload=()=>{if(!document.hidden)void load()};
  window.addEventListener("loadlink:content-updated",reload);window.addEventListener("focus",reload);document.addEventListener("visibilitychange",reload);
  return()=>{active=false;window.removeEventListener("loadlink:content-updated",reload);window.removeEventListener("focus",reload);document.removeEventListener("visibilitychange",reload)};
 },[kind,refresh]);
 const complete=rows.filter(item=>item.outcome==="completed"),other=rows.filter(item=>item.outcome!=="completed");
 const surface=darkMode?"border-white/15 bg-[#111]":"border-black/10 bg-white";
 return <section aria-label={kind==="job"?"Job history":"Contract history"} className={`min-w-0 rounded-2xl border p-4 sm:p-6 ${surface}`}>
  <div className="flex items-start justify-between gap-3">
   <div><h2 className="text-xl font-bold tracking-tight">{kind==="job"?"Completed jobs":"Completed contracts"}</h2>
    <p className="mt-1 text-xs leading-5 opacity-60">Work is credited to the selected participant after both parties confirm.</p></div>
   {!loading&&!error?<span className="shrink-0 text-sm font-semibold">{complete.length} completed</span>:null}
  </div>
  {!loading&&!error&&requests.filter(r=>r.state!=="confirmed").length?<section className="mt-5 rounded-xl border border-current/15 p-3"><h3 className="text-sm font-bold">Completion requests</h3>{requests.filter(r=>r.state!=="confirmed").map(r=><Link key={r.id} href={"/history/completion/"+r.listing_id} className="mt-3 flex min-h-12 items-center justify-between gap-3 border-t border-current/10 pt-3"><span className="min-w-0"><span className="block break-words text-sm font-semibold">{r.title}</span><span className="mt-1 block text-xs opacity-70">{r.state==="pending"?(r.requested_by===userId?"Awaiting confirmation":"Your confirmation needed"):r.state==="disputed"?"Not confirmed":r.state==="expired"?"Expired":"Withdrawn"} · {r.worker_name}</span></span><LoadLinkIcon name="chevronRight" size={18}/></Link>)}</section>:null}
  {!loading&&!error&&due.length?<section className="mt-5 rounded-xl border border-[#e6ac00]/35 bg-[#f6b800]/5 p-3"><h3 className="text-sm font-bold">Ready to confirm ({due.length})</h3><p className="mt-1 text-sm leading-5 opacity-75">Select the person who actually completed the work.</p>{due.map(item=><div key={item.id} className="mt-3 border-t border-current/10 pt-3"><p className="text-sm font-semibold break-words">{item.title}</p><p className="mt-1 text-xs opacity-65">{item.city}</p><Link href={"/history/completion/"+item.id} className="mt-2 flex min-h-11 w-full items-center justify-center rounded-lg border border-current/15 text-sm font-semibold">Review completion</Link></div>)}</section>:null}
  {loading?<p className="mt-5 text-sm opacity-65">Loading records…</p>:
   error?<div role="alert" className="mt-5 text-sm"><p>{error}</p><button type="button" onClick={()=>{setLoading(true);setRefresh(x=>x+1)}} className="mt-3 flex min-h-11 items-center gap-2 rounded-lg border border-current/15 px-4 font-semibold"><LoadLinkIcon name="refresh" size={16}/>Retry</button></div>:
   !rows.length?<div className="mt-6 border-t border-current/10 pt-5">
     <p className="text-sm font-semibold">{kind==="job"?"No completed jobs yet.":"No completed contracts yet."}</p>
     <p className="mt-1 text-sm leading-6 opacity-60">When both parties confirm completed {kind==="job"?"work":"contract work"}, the record will appear here.</p>
   </div>:<>
     {!complete.length?<p className="mt-5 border-t border-current/10 pt-5 text-sm opacity-65">No confirmed completed {kind==="job"?"jobs":"contracts"} yet. Both parties must confirm completed work before it appears here.</p>:null}
     <div className="mt-5 divide-y divide-current/10 border-t border-current/10">{complete.map(item=><article key={item.listing_id} className="py-4">
       <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><h3 className="break-words text-sm font-bold">{item.title}</h3>
         <p className="mt-1 text-xs opacity-60">{[item.city,date(item.closed_at)].filter(Boolean).join(" · ")}</p></div>
        <span className="shrink-0 rounded-full bg-[#269c58] px-2.5 py-1.5 text-[10px] font-black uppercase text-white">Completed</span>
       </div>
       <p className="mt-2 text-xs opacity-60">{requests.some(r=>r.listing_id===item.listing_id&&r.state==="confirmed")?"Both parties confirmed · "+requests.find(r=>r.listing_id===item.listing_id&&r.state==="confirmed")?.worker_name:"Poster-confirmed record · No mutual attribution"}</p>
       <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">Record details</summary>
        <div className="mt-3 space-y-2 border-l-2 border-[#f6b800] pl-3 text-xs leading-5">
         {item.rate?<p><strong>Advertised rate:</strong> {item.rate}</p>:null}
         {item.note?<p className="whitespace-pre-wrap"><strong>Poster note:</strong> {item.note}</p>:null}
         {item.thread_id?<Link href={`/messages?thread=${encodeURIComponent(item.thread_id)}`} className="flex min-h-11 items-center gap-2 font-semibold">View conversation</Link>:null}
         {requests.some(r=>r.listing_id===item.listing_id&&r.state==="confirmed")?<Link href={"/history/completion/"+item.listing_id} className="flex min-h-11 items-center font-semibold">View confirmed participants</Link>:null}
         {item.closed_by===userId&&requests.some(r=>r.listing_id===item.listing_id&&r.state==="confirmed"&&r.source==="driver_assignment")?<div>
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