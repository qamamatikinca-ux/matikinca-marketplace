"use client";
import {recoverySupabase} from "@/lib/recoverySupabase";
import {supabase} from "@/lib/supabaseClient";
export type SecurityIntent="setup"|"change"|"disable"|"recover";
export async function sendSecurityProof(captchaToken:string,intent:SecurityIntent="recover",next="/account/settings"){
 const {data:{user},error}=await supabase.auth.getUser();
 if(error||!user?.email||!user.email_confirmed_at||!captchaToken)throw Error("Verify your registered email first.");
 const url=new URL("/auth/code-recovery",window.location.origin);url.searchParams.set("intent",intent);url.searchParams.set("next",next);
 const r=await recoverySupabase.auth.signInWithOtp({email:user.email,options:{shouldCreateUser:false,captchaToken,emailRedirectTo:url.toString()}});
 if(r.error)throw Error("Could not send email verification. Try again shortly.");
}
export async function verifySecurityProof(token:string){
 if(!/^\d{6,8}$/.test(token))throw Error("Enter the verification code from your email.");
 const {data:{user}}=await supabase.auth.getUser();
 if(!user?.email||!user.email_confirmed_at)throw Error("Verify your registered email first.");
 const r=await recoverySupabase.auth.verifyOtp({email:user.email,token,type:"email"});
 if(r.error||r.data.user?.id!==user.id||!r.data.session){await recoverySupabase.auth.signOut({scope:"local"}).catch(()=>{});throw Error("Email verification was not accepted. Check the code or request another.");}
 return recoverySupabase;
}
