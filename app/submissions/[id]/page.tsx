"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useParams} from "next/navigation";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import LoadLinkImage from "@/components/LoadLinkImage";
import {supabase} from "@/lib/supabaseClient";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {loginHref,isAuthenticatedUser} from "@/lib/auth";

type Row=Record<string,unknown>;
const groups: [string,[string,string][]][]=[
 ["Listing details",[["Category","listing_kind"],["Location","city"],["Province","province"],["Vehicle group","vehicle_group"],["Price or rate","rate"],["Description","description"]]],
 ["Contact information",[["Posted by","posted_by"],["Phone","contact_number"],["WhatsApp","whatsapp_number"]]],
 ["Vehicle details",[["Year","vehicle_year"],["Make","brand"],["Model","model"],["Body type","body_type"],["Transmission","transmission"],["Fuel","fuel_type"],["Odometer (km)","odometer_km"],["Condition","condition"],["Service history","service_history"],["Previous owners","previous_owners"],["Registration number","registration_number"],["VIN","vin"],["Engine number","engine_number"],["Axle configuration","axle_configuration"],["Gross vehicle mass (kg)","gvm_kg"],["Payload (kg)","payload_kg"]]],
 ["Transport requirements",[["From","route_start"],["To","route_end"],["Distance (km)","route_distance_km"],["Load","load_type"],["Equipment","required_equipment"],["Payment terms","payment_terms"],["Start","work_starts_at"],["End","work_ends_at"]]]
];
const documentFields:[string,string][]=[["Identity document","id_document_path"],["Driver licence","licence_document_path"],["Registration certificate","registration_document_path"],["Proof of ownership","ownership_document_path"],["Roadworthy certificate","roadworthy_document_path"],["Operating licence","operating_licence_document_path"],["Modification proof","modification_document_path"],["Company registration","company_registration_document_path"],["Tax document","tax_document_path"],["Business address","business_address_document_path"],["Representative authority","representative_authority_document_path"],["Face portrait","face_portrait_path"],["Face video","face_video_path"]];
export default function SubmissionReceipt(){
 const params=useParams<{id:string}>();const id=String(params.id||"");
 const {darkMode,toggleTheme}=useLoadLinkTheme();
 const [row,setRow]=useState<Row|null>(null);const [docs,setDocs]=useState<Row|null>(null);
 const [loading,setLoading]=useState(true);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 useEffect(()=>{let active=true;setLoading(true);setRow(null);setDocs(null);setError("");
 void(async()=>{try{
  const {data:{user},error:authError}=await supabase.auth.getUser();if(authError||!isAuthenticatedUser(user)){window.location.replace(loginHref("/submissions/"+encodeURIComponent(id)));return;}
  const {data,error}=await supabase.from("job_listings").select("id,title,listing_kind,city,province,vehicle_group,rate,description,posted_by,contact_number,whatsapp_number,vehicle_year,brand,model,body_type,transmission,fuel_type,odometer_km,condition,service_history,previous_owners,route_start,route_end,route_distance_km,load_type,required_equipment,payment_terms,work_starts_at,work_ends_at,photos,created_at,status,lifecycle_status,moderation_status,moderation_notes,expires_at,stock_status").eq("id",id).eq("user_id",user.id).maybeSingle();
  if(error||!data)throw Error("This submission is not available to your account.");
  if(!active)return;setRow(data as Row);
  if(["vehicle","asset","truck_sale","vehicle_listing"].includes(String(data.listing_kind))){
    const [v,t]=await Promise.all([supabase.from("vehicle_verifications").select("status,"+documentFields.map(x=>x[1]).join(",")).eq("listing_id",id).eq("user_id",user.id).maybeSingle(),supabase.from("truck_listing_details").select("registration_number,vin,engine_number,axle_configuration,gvm_kg,payload_kg").eq("listing_id",id).eq("user_id",user.id).maybeSingle()]);
    if(active&&!v.error)setDocs(v.data as unknown as Row|null);
    if(active&&!t.error&&t.data)setRow({...data,...t.data});
  }
 }catch(e){if(active)setError(e instanceof Error?e.message:"Unable to load your submission.");}finally{if(active)setLoading(false);}})();return()=>{active=false};},[id]);
 const isPublic=row?.moderation_status==="approved"&&row?.status==="active"&&row?.lifecycle_status==="live"&&(!row?.stock_status||["available","reserved"].includes(String(row.stock_status)))&&(!row?.expires_at||new Date(String(row.expires_at)).getTime()>Date.now())&&(!docs||docs.status==="verified");
 async function share(){setNotice("");if(!isPublic){setNotice("This post is private until the required checks are complete. We will notify you when sharing is available.");return;}const {data,error}=await supabase.rpc("loadlink_listing_public_state",{p_listing_id:id});const current=Array.isArray(data)?data[0]:data;if(error||current?.state!=="active"){setNotice("This post is not currently available to share.");return;}const url=window.location.origin+"/listing/"+encodeURIComponent(id);try{if(navigator.share)await navigator.share({title:String(row?.title||"LoadLink listing"),url});else{await navigator.clipboard.writeText(url);setNotice("Link copied.");}}catch{setNotice("Could not share this post. Try again.");}}
 const reviewLabel=isPublic?"Published":row?.moderation_status==="rejected"?"Changes required":row?.moderation_status==="approved"?"Not publicly available":"Awaiting review";
 const surface=darkMode?"border-white/12 bg-[#101010]":"border-black/10 bg-white";
 return <main className={darkMode?"min-h-screen bg-black text-white":"min-h-screen bg-[#f8f9fa] text-black"}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><section className="mx-auto max-w-3xl px-4 py-7">
 <Link href="/my-posts" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold"><LoadLinkIcon name="chevronLeft" size={18}/>My Posts</Link>
 <h1 className="mt-2 text-2xl font-bold tracking-tight">Your post</h1>
 {loading?<p role="status" className="mt-5">Loading submission…</p>:error?<p role="alert" className="mt-5">{error}</p>:row?<div className="mt-5 space-y-4">
 <section className={"rounded-xl border p-4 sm:p-5 "+surface}><h2 className="text-xl font-bold break-words">{String(row.title||"Your listing")}</h2><p className="mt-2 flex items-center gap-2 text-sm font-semibold"><span className={`h-2 w-2 shrink-0 rounded-full ${isPublic?"bg-emerald-500":row.moderation_status==="rejected"?"bg-red-500":"bg-[#f6b800]"}`}/>{reviewLabel}</p><p className="mt-2 text-sm leading-6 opacity-75">{isPublic?"Your listing is available on the marketplace.":row.moderation_status==="rejected"?String(row.moderation_notes||"Please update your submission."):"Your post is private until all required checks are complete and it is published."}</p><div className="mt-4 flex flex-wrap gap-2">{isPublic?<button type="button" onClick={()=>void share()} className="min-h-12 rounded-lg bg-[#f6b800] px-5 text-sm font-semibold !text-black">Share post</button>:null}<Link href="/my-posts" className={`flex min-h-12 flex-1 items-center justify-center rounded-lg px-5 text-sm font-semibold ${isPublic?"border border-current/15":"bg-[#f6b800] !text-black"}`}>Manage post</Link></div>{notice?<p role="status" className="mt-3 text-sm">{notice}</p>:null}</section>
 {Array.isArray(row.photos)&&row.photos.length?<section className={"rounded-xl border p-4 "+surface}><h2 className="mb-3 text-lg font-semibold">Photos</h2><div className="grid grid-cols-2 gap-2">{row.photos.map((src,i)=>typeof src==="string"?<LoadLinkImage key={i} src={src} alt={"Submitted photo "+(i+1)} className="aspect-[4/3] w-full rounded-lg object-cover"/>:null)}</div></section>:null}
 {groups.map(([title,fields])=>{const entries=fields.filter(([,key])=>row[key]!==null&&row[key]!==undefined&&String(row[key]).trim()!=="");return entries.length?<section key={title} className={"rounded-xl border p-5 "+surface}><h2 className="text-lg font-semibold">{title}</h2><dl className="mt-2 divide-y divide-current/10">{entries.map(([label,key])=><div key={key} className="py-3"><dt className="text-sm opacity-70">{label}</dt><dd className="mt-1 whitespace-pre-wrap break-words text-base">{String(row[key])}</dd></div>)}</dl></section>:null})}
 {docs?<section className={"rounded-xl border p-5 "+surface}><h2 className="text-lg font-semibold">Documents received</h2><ul className="mt-2 divide-y divide-current/10">{documentFields.filter(([,key])=>Boolean(docs[key])).map(([label])=><li key={label} className="flex items-center gap-2 py-3 text-sm"><LoadLinkIcon name="check" size={18}/>{label}</li>)}</ul><p className="mt-3 text-sm opacity-70">Your document files are private and are not included in the public listing.</p></section>:null}
 </div>:null}</section></main>
}
