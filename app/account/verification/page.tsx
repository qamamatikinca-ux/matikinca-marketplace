"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import TurnstileChallenge from "@/components/TurnstileChallenge";
import AuthShell from "@/components/AuthShell";
import {supabase} from "@/lib/supabaseClient";
import {safeNextPath} from "@/lib/auth";
import {mailErrorMessage,confirmationAccepted} from "@/lib/authMailFeedback";
export default function AccountContactVerification(){
 const [verified,setVerified]=useState<boolean|null>(null),[email,setEmail]=useState(""),[next,setNext]=useState("/account/settings"),[error,setError]=useState(""),[message,setMessage]=useState(""),[captcha,setCaptcha]=useState(""),[resetKey,setResetKey]=useState(0),[sending,setSending]=useState(false);
 const lock=useRef(false),cooldown=useRef(0);
 async function refresh(){setError("");try{const {data:{user},error}=await supabase.auth.getUser();if(error||!user||user.is_anonymous)throw Error("Sign in to view your email verification status.");setEmail(user.email||"");setVerified(Boolean(user.email&&user.email_confirmed_at))}catch(e){setVerified(null);setError(e instanceof Error?e.message:"Email verification unavailable.")}}
 useEffect(()=>{setNext(safeNextPath(new URLSearchParams(location.search).get("next"),"/account/settings"));void refresh()},[]);
 async function resend(){if(lock.current||!captcha||!email||verified!==false)return;if(Date.now()<cooldown.current){setMessage("Please wait one minute before requesting another confirmation.");return;}lock.current=true;setSending(true);setMessage("");try{const {error}=await supabase.auth.resend({type:"signup",email,options:{captchaToken:captcha,emailRedirectTo:location.origin+"/auth/callback?next="+encodeURIComponent("/account/verification?next="+encodeURIComponent(next))}});if(error)throw error;cooldown.current=Date.now()+60000;setMessage(confirmationAccepted)}catch(e){setMessage(mailErrorMessage(e,"confirmation"))}finally{lock.current=false;setCaptcha("");setResetKey(v=>v+1);setSending(false)}}
 return <AuthShell title="Email verification" description="Confirm your email address before posting. Identity and document verification are handled separately.">
 {error?<p role="alert" className="text-sm text-red-500">{error} <button onClick={()=>void refresh()}>Retry</button> <Link href="/login">Sign in</Link></p>:null}
 {verified!==null?<div className="grid gap-5"><section className="border-b border-current/15 pb-4"><h2 className="font-semibold">Email address</h2><p className="text-sm">{email}</p><p className="text-sm font-medium">{verified?"Verified":"Not verified"}</p>{!verified?<div className="mt-3 grid gap-2"><TurnstileChallenge onToken={setCaptcha} resetKey={resetKey}/><button type="button" disabled={sending||!captcha||!email} onClick={()=>void resend()} className="min-h-11 rounded-lg border border-current/20 px-3 disabled:opacity-50">{sending?"Requesting…":"Resend confirmation"}</button><button type="button" onClick={()=>void refresh()}>Check again</button></div>:null}</section>
 {verified?<Link href={next} className="rounded-lg bg-[#f6b800] p-3 text-center font-semibold !text-black">Continue</Link>:null}</div>:!error?<p role="status">Checking email status…</p>:null}
 {message?<p role="status" className="mt-3 text-sm">{message}</p>:null}<Link className="mt-5 block text-sm underline" href="/verification-status">Identity and document verification</Link><Link className="mt-3 block text-sm underline" href="/forgot-password">Reset password</Link>
 </AuthShell>
}
