import {supabase} from "@/lib/supabaseClient";
export type RecruitmentInboxRow={id:string;name:string;title:string;status:string;updated_at:string};
export async function loadRecruitmentInbox(uid:string):Promise<RecruitmentInboxRow[]>{
 const {data,error}=await supabase.from("driver_vacancy_applications").select("id,vacancy_id,driver_user_id,profile_snapshot,status,created_at,updated_at").order("updated_at",{ascending:false}).limit(150);
 if(error)throw error;
 const apps=data||[];if(!apps.length)return [];
 const {data:vacancies,error:ve}=await supabase.from("driver_vacancies").select("id,user_id,title,company_name").in("id",Array.from(new Set(apps.map(a=>a.vacancy_id))));if(ve)throw ve;
 const map=new Map((vacancies||[]).map(v=>[v.id,v]));
 return apps.flatMap(a=>{const v=map.get(a.vacancy_id);if(a.driver_user_id!==uid&&v?.user_id!==uid)return [];return [{id:a.id,name:v?.user_id===uid?a.profile_snapshot?.driver_name||"Driver applicant":v?.company_name||"Employer",title:v?.title||"Driver opportunity",status:a.status,updated_at:a.updated_at||a.created_at}]});
}
