import {createClient} from "@supabase/supabase-js";
import {serverRateLimit} from "@/lib/serverRateLimit";
export const dynamic="force-dynamic";
export const preferredRegion="lhr1";
const fields="id,listing_term,title,company_name,city,province,employment_type,licence_code,requires_prdp,vehicle_type,pay_terms,description";
export async function GET(request:Request){
 const limited=serverRateLimit(request,"public-driver-vacancies",120,60000);if(limited)return limited;
 try{
  const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key)throw Error("Configuration missing");
  const supabase=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const scope=new URL(request.url).searchParams.get("scope");
  let query=supabase.from("driver_vacancies").select(fields+",user_id").eq("status","open").eq("moderation_status","approved");
  if(scope==="job"||scope==="contract")query=query.eq("listing_term",scope);
  const {data,error}=await query.order("created_at",{ascending:false}).limit(200);if(error)throw error;
  const rows=(data||[]) as unknown as (Record<string,unknown>&{user_id:string|null})[];
  const owners=[...new Set(rows.map(row=>row.user_id).filter((id):id is string=>typeof id==="string"))];
  const restricted=new Set<string>();
  if(owners.length){
   const {data:restrictions,error:restrictionError}=await supabase.from("marketplace_user_restrictions").select("user_id,suspended_until").in("user_id",owners).in("status",["suspended","banned"]);
   if(restrictionError)throw restrictionError;
   for(const row of restrictions||[])if(!row.suspended_until||Date.parse(row.suspended_until)>Date.now())restricted.add(row.user_id);
  }
  const published=rows.filter(row=>!row.user_id||!restricted.has(row.user_id)).map(row=>Object.fromEntries(fields.split(",").map(field=>[field,row[field]])));
  return Response.json({rows:published},{headers:{"Cache-Control":"public, s-maxage=15, stale-while-revalidate=15"}});
 }catch{return Response.json({error:"Driver vacancies temporarily unavailable."},{status:503,headers:{"Cache-Control":"no-store"}})}
}
