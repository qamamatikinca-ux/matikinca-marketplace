"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import TurnstileChallenge from "@/components/TurnstileChallenge";
import AuthShell from "@/components/AuthShell";
import ContactNumberVerification from "@/components/ContactNumberVerification";
import {supabase} from "@/lib/supabaseClient";
import {safeNextPath} from "@/lib/auth";
import {contactRequest} from "@/lib/contactVerificationClient";
import {contactEnforcementEnabled,contactPostingReady,type ContactStatus} from "@/lib/contactVerification";
export default function AccountContactVerification(){
 const [status,setStatus]=useState<ContactStatus|null>(null),[email,setEmail]=useState(""),[next,setNext]=useState("/account/settings"),[error,setError]=useState(""),[number,setNumber]=useState(""),[message,setMessage]=useState(""),[captcha,setCaptcha]=useState(""),[resetKey,setResetKey]=useState(0),[sending,setSending]=useState(false);
 async function refresh(){setError("");try{const {data:{user}}=await supabase.auth.getUser();if(!user)throw Error("Sign in to verify your contact details.");setEmail(user.email||"");setStatus(await contactRequest(""))}catch(e){setError(e instanceof Error?e.message:"Contact verification unavailable.")}}
 useEffect(()=>{setNext(safeNextPath(new URLSearchParams(location.search).get("next"),"/account/settings"));void refresh()},[]);
 async function resend(){if(sending||!captcha)return;setSending(true);setMessage("");try{const {error}=await supabase.auth.resend({type:"signup",email,options:{captchaToken:captcha,emailRedirectTo:location.origin+"/auth/callback?next="+encodeURIComponent("/account/verification?next="+encodeURIComponent(next))}});if(error)throw error;setMessage("If confirmation is needed, check your inbox for the email.")}catch{setMessage("Unable to send confirmation. Try again later.")}finally{setCaptcha("");setResetKey(v=>v+1);setSending(false)}}
 return <AuthShell title="Contact verification" description="Confirm your email and cellphone separately from identity and document verification.">
 {!contactEnforcementEnabled?<p className="text-sm">Contact verification is being configured. Document verification has not changed.</p>:null}
 {error?<p role="alert" className="text-sm text-red-500">{error} <button onClick={()=>void refresh()}>Retry</button></p>:null}
 {status?<div className="grid gap-5"><section className="border-b border-current/15 pb-4"><h2 className="font-semibold">Email address</h2><p className="text-sm">{email}</p><p className="text-sm font-medium">{status.emailVerified?"Verified":"Not verified"}</p>{!status.emailVerified?<div className="mt-3 grid gap-2"><TurnstileChallenge onToken={setCaptcha} resetKey={resetKey}/><button type="button" disabled={sending||!captcha} onClick={()=>void resend()} className="min-h-11 rounded-lg border border-current/20 px-3 disabled:opacity-50">{sending?"Requesting…":"Resend confirmation"}</button></div>:null}</section>
 <section><h2 className="font-semibold">Profile cellphone</h2>{status.phone?<><p className="text-sm">{status.phone}</p><ContactNumberVerification phone={status.phone} onVerified={()=>void refresh()}/></>:<Link className="text-sm underline" href="/account/settings">Add a cellphone number</Link>}</section>
 {status.whatsapp&&status.whatsapp!==status.phone?<section><h2 className="font-semibold">WhatsApp number</h2><p className="text-sm">{status.whatsapp}</p><ContactNumberVerification phone={status.whatsapp} label="WhatsApp number" onVerified={()=>void refresh()}/></section>:null}
 <section className="border-t border-current/15 pt-4"><h2 className="font-semibold">Additional contact number</h2><input aria-label="Additional cellphone number" value={number} onChange={e=>setNumber(e.target.value)} inputMode="tel" autoComplete="tel" className="mt-2 min-h-12 w-full rounded-lg border border-current/20 bg-transparent px-3" placeholder="0821234567"/><ContactNumberVerification phone={number}/></section>
 {contactPostingReady(status)?<Link href={next} className="rounded-lg bg-[#f6b800] p-3 text-center font-semibold !text-black">Continue</Link>:null}</div>:null}
 {message?<p role="status" className="mt-3 text-sm">{message}</p>:null}<Link className="mt-5 block text-sm underline" href="/verification-status">Identity and document verification</Link><Link className="mt-3 block text-sm underline" href="/forgot-password">Reset password</Link>
 </AuthShell>
}
