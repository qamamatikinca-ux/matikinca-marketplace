"use client";
import Link from "next/link";
import { useEffect,useState } from "react";
import { useParams,useRouter } from "next/navigation";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { supabase } from "@/lib/supabaseClient";
import { loginHref } from "@/lib/auth";
type EventData={template_key:string;created_at:string;destination:string|null;details:Record<string,unknown>;current:Record<string,unknown>};
const labels:Record<string,string>={listing_title:"Listing",reference:"Reference",ticket_number:"Case number",status:"Status",amount_cents:"Amount",refund_amount_cents:"Refund amount",currency:"Currency",plan:"Package",appointment_time:"Appointment",appointment_type:"Appointment type",expiry_date:"Expiry",renewal_date:"Renewal",description:"Description",total:"Quote total",location:"Location",vehicle:"Vehicle",category:"Category"};
const names:Record<string,string>={"payment_pending":"Payment pending","payment_proof_received":"Payment proof received","payment_receipt":"Verified payment receipt","payment-received-review":"Payment received, under review","payment-failure":"Payment update","refund-processed":"Refund processed","quote-ready":"Your dealership quote","appointment-confirmed":"Appointment confirmed","appointment-changed-or-cancelled":"Appointment update","trade-in-request-received":"Trade-in request","trade-in-decision-or-offer":"Trade-in update","new-dealership-or-vehicle-enquiry":"Dealership enquiry","report-received":"Your report","report-outcome":"Report update","package-activated-or-renewed":"Your package","package-cancelled-or-expired":"Package status","renewal-reminder":"Package renewal"};
function human(value:unknown){return String(value??"").replaceAll("_"," ").replaceAll("-"," ");}
function display(k:string,v:unknown,currency:string){
 if(k==="amount_cents"||k==="refund_amount_cents"||k==="total"){const n=Number(v)/(k==="total"?1:100);if(Number.isFinite(n)){try{return new Intl.NumberFormat("en-ZA",{style:"currency",currency}).format(n);}catch{return n.toFixed(2);}}}
 if(["appointment_time","expiry_date","renewal_date"].includes(k)&&/^\d{4}-\d{2}-\d{2}/.test(String(v))){const dt=new Date(String(v));if(!Number.isNaN(dt.getTime()))return dt.toLocaleString("en-ZA",{timeZone:"Africa/Johannesburg",dateStyle:"medium",timeStyle:"short"});}
 return (k==="status"||k==="appointment_type")?human(v):String(v);
}
export default function EmailEventPage(){
 const params=useParams<{id:string}>();const id=String(params.id||"");const router=useRouter();const {darkMode,toggleTheme}=useLoadLinkTheme();
 const [event,setEvent]=useState<EventData|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{let active=true;void(async()=>{try{
  const {data:{user}}=await supabase.auth.getUser();if(!active)return;
  if(!user){router.replace(loginHref("/account/email-event/"+encodeURIComponent(id)));return;}
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))throw Error("This email record is unavailable.");
  const {data,error}=await supabase.rpc("loadlink_my_email_event",{p_id:id});if(error||!data)throw Error("This email record is unavailable to your account.");
  if(!active)return;const row=data as EventData;
  // Server only chooses from typed, same-site destinations. No user-supplied redirects.
  if(row.destination&&/^\/(?:submissions\/[a-f0-9-]{36}|jobs\/driver\/[a-f0-9-]{36}|support\/cases(?:\?case=[a-f0-9-]{36})?|my-posts|jobs\?category=professional-driver|driver-profile|dealer|verification-status|complete-profile|account\/activity|messages)$/i.test(row.destination)){router.replace(row.destination);return;}
  setEvent(row);setLoading(false);
 }catch(e){if(active){setError(e instanceof Error?e.message:"Could not open your email update.");setLoading(false);}}})();return()=>{active=false};},[id,router]);
 const surface=darkMode?"border-white/15 bg-[#111]":"border-black/10 bg-white";
 const details={...(event?.details||{}),...(event?.current||{})};
 const currency=String(details.currency||"ZAR");
 const related=event?.template_key.startsWith("payment")||event?.template_key==="refund-processed"?["/account/packages","Billing history"]:event?.template_key.startsWith("package")||event?.template_key==="renewal-reminder"?["/packages/manage","Manage package"]:event?.template_key==="new-dealership-or-vehicle-enquiry"?["/dealer","Dealership workspace"]:event?.template_key.startsWith("job-or-contract-")?["/history","View work history"]:["/support/cases","Contact support"];
 return <main className={darkMode?"min-h-screen bg-black text-white":"min-h-screen bg-[#f8f9fa] text-black"}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><section className="mx-auto max-w-2xl px-4 py-8"><p className="text-xs font-bold tracking-wider text-[#a87a00]">LOADLINK CUSTOMER UPDATE</p><h1 className="mt-2 text-2xl font-black">{event?(names[event.template_key]||human(event.template_key)):"Your email update"}</h1>{loading?<p role="status" className="mt-6">Opening your record securely…</p>:error?<p role="alert" className="mt-6">{error}</p>:event?<><p className="mt-2 text-sm opacity-70">This is the record associated with your email. Where available, the latest recorded details are shown.</p><dl className={"mt-5 rounded-xl border p-4 divide-y divide-current/10 "+surface}>{Object.entries(labels).filter(([k])=>details[k]!==undefined&&details[k]!==null&&details[k]!=="").map(([k,label])=><div key={k} className="flex justify-between gap-3 py-3"><dt className="text-sm opacity-65">{label}</dt><dd className="text-right text-sm font-semibold break-words">{display(k,details[k],currency)}</dd></div>)}</dl><Link className="mt-5 inline-flex rounded-xl bg-[#f6b800] px-5 py-3 text-sm font-bold !text-black" href={related[0]}>{related[1]}</Link></>:null}</section></main>;
}
