import {publicSupabase} from "@/lib/phase2/supabase";
import {serverRateLimit} from "@/lib/serverRateLimit";
export const dynamic="force-dynamic";
export const preferredRegion="lhr1";
export async function GET(request:Request){
 const limited=serverRateLimit(request,"public-driver-vacancies",120,60000);if(limited)return limited;
 try{
  const requested=new URL(request.url).searchParams.get("scope");
  const scope=requested==="job"||requested==="contract"?requested:"all";
  const {data,error}=await publicSupabase().rpc("loadlink_public_driver_vacancies",{p_scope:scope});
  if(error)throw error;
  return Response.json({rows:data||[]},{headers:{"Cache-Control":"public, s-maxage=15, stale-while-revalidate=15"}});
 }catch{return Response.json({error:"Driver vacancies temporarily unavailable."},{status:503,headers:{"Cache-Control":"no-store"}})}
}
