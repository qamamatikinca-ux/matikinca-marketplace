import {supabase} from "@/lib/supabaseClient";
import {contactEnforcementEnabled,normaliseVerificationPhone,contactPostingReady,type ContactStatus} from "@/lib/contactVerification";
export async function contactRequest(phone:string,action?:"send"|"check",code?:string){
 const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error("Sign in to verify your contact details.");
 const response=await fetch("/api/account/contact-verification"+(action?"":"?phone="+encodeURIComponent(phone)),{method:action?"POST":"GET",headers:{Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},body:action?JSON.stringify({phone,action,code}):undefined,cache:"no-store"});
 const result=await response.json();if(!response.ok)throw Error(result.error||"Verification unavailable.");return result;
}
export async function requireVerifiedContacts(numbers:string[],posting=false){
 if(!contactEnforcementEnabled)return;
 const current=await supabase.auth.getUser();if(current.error||!current.data.user?.email_confirmed_at)throw Error("Verify your email before continuing.");
 if(posting&&!contactPostingReady(await contactRequest("") as ContactStatus))throw Error("Verify your profile contact details before posting.");
 for(const number of new Set(numbers.filter(n=>n.trim()).map(normaliseVerificationPhone))){
 if(!number||!(await contactRequest(number)).requestedVerified)throw Error("Verify each cellphone or WhatsApp number before continuing.");
 }
}
