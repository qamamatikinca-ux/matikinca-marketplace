"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {loginHref} from "@/lib/auth";
import {supabase} from "@/lib/supabaseClient";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import DriverHistory from "@/components/history/DriverHistory";
import DriverAssignmentRecords from "@/components/history/DriverAssignmentRecords";

type Profile={id:string;full_name:string;status:string};
type Assignment={assignment_id:string;listing_id:string;job_title:string;listing_kind:string;closed_at:string;rating:number|null};
export default function DriverHistoryOverview(){
 const {darkMode}=useLoadLinkTheme();
 const [profile,setProfile]=useState<Profile|null>(null);
 const [records,setRecords]=useState<Assignment[]>([]);
 const [docCount,setDocCount]=useState(0);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [expanded,setExpanded]=useState(false);
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{let active=true;setError("");setLoading(true);(async()=>{
  const {data:{user},error:authError}=await supabase.auth.getUser();if(authError)throw authError;
  if(!active)return;
  if(!user){window.location.assign(loginHref("/history"));return;}
  const [p,a]=await Promise.all([
   supabase.from("driver_profiles").select("id,full_name,status").eq("user_id",user.id).maybeSingle(),
   supabase.rpc("loadlink_my_driver_completed_jobs")
  ]);
  if(!active)return;
  if(p.error||a.error)throw p.error||a.error;
  setProfile((p.data||null) as Profile|null);
  setRecords((a.data||[]) as Assignment[]);
  if(!p.data?.id)setDocCount(0);
  if(p.data?.id){
   const d=await supabase.from("driver_documents").select("id",{count:"exact",head:true}).eq("profile_id",p.data.id);
   if(d.error)throw d.error;
   if(active)setDocCount(d.count||0);
  }
  if(active)setLoading(false);
 })().catch(e=>{if(active){setError(e instanceof Error?e.message:"Could not load driver records.");setLoading(false)}});
  if(window.location.hash==="#driver-assignments")setExpanded(true);
  return()=>{active=false;};
 },[refresh]);
 const surface=darkMode?"border-white/15 bg-[#111]":"border-black/10 bg-white";
 return <section id="driver-records" aria-label="Driver history" className={`rounded-2xl border p-4 sm:p-6 ${surface}`}>
  <h2 className="text-xl font-bold tracking-tight">Driver history</h2>
  <p className="mt-1 text-xs leading-5 opacity-60">Completed assignments are counted only when the original poster confirms the job or contract.</p>
  {loading?<p className="mt-3 text-sm opacity-60">Loading driver records…</p>:error?<p role="alert" className="mt-3 text-sm text-red-600">Driver records could not load. <button type="button" onClick={()=>setRefresh(x=>x+1)} className="ml-2 min-h-11 font-semibold">Retry</button></p>:
   !profile&&!records.length?<p className="mt-3 text-sm opacity-60">Completed driver assignments and driver documents will appear here when available.</p>:
   <div className="mt-4 space-y-2 text-sm">
    {profile?<p className="font-semibold">{profile.full_name} <span className="font-normal opacity-60">· {docCount} document{docCount===1?"":"s"} recorded</span></p>:null}
    <p className="font-bold">{records.length} verified completed {records.length===1?"assignment":"assignments"}</p>
   </div>}
  {!error?<div className="mt-4 flex flex-wrap gap-4">
   {profile?<Link href="/driver-profile" className="inline-flex min-h-11 items-center rounded-lg border border-current/15 px-3 text-sm font-semibold">Driver profile</Link>:null}
   <button type="button" onClick={()=>setExpanded(x=>!x)} aria-expanded={expanded} className="text-xs font-bold underline underline-offset-4">{expanded?"Hide driver details":"Open driver records & documents"}</button>
  </div>:null}
  {!error&&expanded?<div className="mt-6 border-t border-current/10 pt-6">
   <DriverHistory/>
   <DriverAssignmentRecords/>
  </div>:null}
 </section>;
}
