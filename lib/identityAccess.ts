import {supabase} from "@/lib/supabaseClient";
export type IdentityAccess={basic:boolean;full:boolean;status:string;legalName?:string;contactNumber?:string;contactLocked?:boolean};
export type IdentityLevel="basic"|"full";
export async function getMyIdentityAccess():Promise<IdentityAccess>{
 const {data,error}=await supabase.rpc("loadlink_my_identity_access");
 if(error||!data||typeof data!=="object")throw new Error("Your verification could not be checked. Please retry.");
 return {basic:data.basic===true,full:data.full===true,status:String(data.status||"not_started"),legalName:String(data.legal_name||""),contactNumber:String(data.contact_number||""),contactLocked:data.contact_locked===true};
}
export function identityLevelReady(access:IdentityAccess,level:IdentityLevel){return level==="full"?access.full:access.basic||access.full;}
