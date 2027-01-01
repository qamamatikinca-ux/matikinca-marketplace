import {supabase} from "@/lib/supabaseClient";
export async function serviceAction<T=any>(action:string,data:Record<string,unknown>={}):Promise<T>{
 const r=await supabase.rpc("loadlink_service_ecosystem",{p_action:action,p_data:data});
 if(r.error)throw Error(r.error.message||"Service request failed.");return r.data as T;
}
export function artworkUrl(path?:string|null){return path?supabase.storage.from("loadlink-service-artwork").getPublicUrl(path).data.publicUrl:"";}
export async function uploadServiceFile(file:File,uid:string,bucket:"loadlink-service-documents"|"loadlink-service-artwork"){
 const ex:Record<string,string>={"application/pdf":"pdf","image/png":"png","image/jpeg":"jpg","image/webp":"webp"};
 if(!ex[file.type]||file.size>10*1024*1024||bucket==="loadlink-service-artwork"&&file.type==="application/pdf")throw Error("Use a supported file under 10 MB.");
 const path=uid+"/"+crypto.randomUUID()+"."+ex[file.type];
 const {error}=await supabase.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
 if(error)throw Error("Could not upload "+file.name+". "+error.message);return path;
}
export type Evidence={legal_name:string;legal_type:string;registration:string;documents:Record<string,string>;fuel_type:string;insurance_type:string;operating_notes:string;logo_path?:string;callouts:boolean;reviewed:boolean};
export type ServiceRequest={id:string;category:string;city:string;province:string;summary:string;roadside:boolean;status:string;thread_id?:string;mine:boolean;assigned:boolean;reviewed:boolean;created_at:string};
export type Ad={id:string;days:number;amount_cents:number;reference:string;status:string;starts_at?:string;ends_at?:string;artwork:string;reason?:string};
export type ServiceState={business?:Evidence;verified:boolean;allow_offers:boolean;adverts:Ad[];requests:ServiceRequest[]};
