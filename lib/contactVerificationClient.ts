import {supabase} from "@/lib/supabaseClient";
// Cellphone numbers remain ordinary contact details. Only posting requires confirmed email.
export async function requireVerifiedContacts(_numbers:string[],posting=false){
 if(!posting)return;
 const {data,error}=await supabase.auth.getUser();
 if(error||!data.user||data.user.is_anonymous)throw Error("Sign in before continuing.");
 if(!data.user.email_confirmed_at)throw Error("Verify your email before continuing.");
}
