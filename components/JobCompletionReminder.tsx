"use client";
import {useEffect,useState} from "react";
import {usePathname,useSearchParams} from "next/navigation";
import {supabase} from "@/lib/supabaseClient";
import Link from "next/link";
type Due={id:string;title:string;listing_kind:"job"|"contract";work_starts_at:string|null;work_ends_at:string|null};
function zaDate(value:string){try{return new Intl.DateTimeFormat("sv-SE",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(value))}catch{return "9999-12-31"}}
function today(){return new Intl.DateTimeFormat("sv-SE",{timeZone:"Africa/Johannesburg",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date())}
export default function JobCompletionReminder(){
 const pathname=usePathname();
 const searchParams=useSearchParams();
 // The query can change without the pathname changing. An existing chat
 // must never receive the new-enquiry reminder.
 const newChatEntry=pathname==="/messages" && searchParams.has("listing") && !searchParams.has("thread") && !searchParams.has("conversation");
 const reminderRoute=pathname==="/" ? "home" : newChatEntry ? "new-enquiry" : "";
 const [readyRoute,setReadyRoute]=useState("");
 useEffect(()=>{
  setReadyRoute("");
  if(!reminderRoute)return;
  const timer=window.setTimeout(()=>setReadyRoute(reminderRoute),reminderRoute==="home"?9000:1200);
  return()=>window.clearTimeout(timer);
 },[reminderRoute]);
 const eligible=Boolean(reminderRoute&&readyRoute===reminderRoute);
 const [item,setItem]=useState<Due|null>(null);
 const [poster,setPoster]=useState("");
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{
  if(!eligible){setItem(null);return;}
  let active=true;
  const check=async()=>{
   try{
    const {data:{user}}=await supabase.auth.getUser();
    if(!active||!user)return;
    // Jobs may be confirmed after their work date; contracts only after
    // their recorded end date. This mirrors the actual job_closures RLS rule.
    const [jobs,contracts,jobRequests,contractRequests]=await Promise.all([
     supabase.from("job_listings").select("id,title,listing_kind,work_starts_at,work_ends_at")
      .eq("user_id",user.id).eq("status","active").eq("moderation_status","approved").eq("listing_kind","job")
      .not("work_starts_at","is",null).order("work_starts_at",{ascending:true}).limit(75),
     supabase.from("job_listings").select("id,title,listing_kind,work_starts_at,work_ends_at")
      .eq("user_id",user.id).eq("status","active").eq("moderation_status","approved").eq("listing_kind","contract")
      .not("work_ends_at","is",null).order("work_ends_at",{ascending:true}).limit(75),
     supabase.rpc("loadlink_my_work_confirmations",{p_kind:"job"}),
     supabase.rpc("loadlink_my_work_confirmations",{p_kind:"contract"})
    ]);
    if(jobs.error)throw jobs.error;
    if(contracts.error)throw contracts.error;
    if(jobRequests.error||contractRequests.error)throw jobRequests.error||contractRequests.error;
    const pending=new Set([...(jobRequests.data||[]),...(contractRequests.data||[])].filter((r:{state:string})=>r.state==="pending"||r.state==="confirmed").map((r:{listing_id:string})=>r.listing_id));
    const date=today();
    const candidate=([...(jobs.data||[]),...(contracts.data||[])] as Due[])
     .filter(j=>{
      const due=j.listing_kind==="contract" ? j.work_ends_at : j.work_ends_at||j.work_starts_at;
      return due&&!pending.has(j.id)&&zaDate(due)<=date;
     })
     .sort((a,b)=>String(a.work_ends_at||a.work_starts_at).localeCompare(String(b.work_ends_at||b.work_starts_at)))
     .find(j=>{try{return localStorage.getItem(`loadlink-due-dismiss:${user.id}:${j.id}:${date}`)!=="1"
      &&localStorage.getItem(`loadlink-due-complete:${user.id}:${j.id}`)!=="1"}catch{return true}});
    if(active){setPoster(user.id);setItem(candidate||null);}
   }catch{/* A reminder must never interrupt ordinary browsing. */}
  };
  void check();
  const onFocus=()=>{if(!document.hidden)void check();};
  window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onFocus);
  return()=>{active=false;window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onFocus);};
 },[eligible,refresh]);
 function dismiss(){
  if(item)try{localStorage.setItem(`loadlink-due-dismiss:${poster}:${item.id}:${today()}`,"1")}catch{}
  setItem(null);setRefresh(x=>x+1);
 }
 if(!eligible||!item)return null;
 return <aside role="region" aria-label="Job completion reminder"
  className="fixed bottom-[max(92px,env(safe-area-inset-bottom))] right-3 z-[1000] w-[min(345px,calc(100vw-24px))] overflow-y-auto rounded-2xl border border-black/10 bg-white p-4 text-black shadow-lg"
  style={{maxHeight:"min(68dvh,520px)"}}>
   <div className="flex items-start justify-between gap-3">
    <div><h2 className="text-base font-semibold">{`Was this ${item.listing_kind} completed?`}</h2></div>
    <button type="button" onClick={dismiss} aria-label="Dismiss job reminder" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-black/10 text-lg">×</button>
   </div>
   <p className="mt-2 line-clamp-2 text-xs font-semibold text-black/65">{item.title}</p>
   <p className="mt-3 text-xs leading-5 text-black/60">Choose the completing participant and request their confirmation.</p>
   <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" onClick={dismiss} className="min-h-11 rounded-xl border border-black/12 text-xs font-bold">Not yet</button><Link href={"/history/completion/"+item.id} onClick={dismiss} className="flex min-h-11 items-center justify-center rounded-xl bg-[#f6b800] px-3 text-xs font-semibold text-black">Review completion</Link></div>
  </aside>;
}
