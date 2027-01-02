"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import Link from "next/link";
import HomeLogoLink from "@/components/HomeLogoLink";
import TurnstileChallenge from "@/components/TurnstileChallenge";
import {recoverySupabase} from "@/lib/recoverySupabase";
import {supabase} from "@/lib/supabaseClient";
import {clearSecurityCodeMarkers,markSecurityCodeVerified,isFourDigitCode} from "@/lib/securityCode";
import {sendSecurityProof,verifySecurityProof,type SecurityIntent} from "@/lib/securityEmailProof";
import {safeNextPath} from "@/lib/auth";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";

const titles:Record<SecurityIntent,string>={setup:"Set up a sign-in PIN",change:"Change your sign-in PIN",disable:"Turn off your sign-in PIN",recover:"Reset your sign-in PIN"};
function deadline<T>(p:PromiseLike<T>,ms=12000):Promise<T>{return Promise.race([Promise.resolve(p),new Promise<T>((_,reject)=>setTimeout(()=>reject(Error("Connection timed out. Please try again.")),ms))]);}
export default function CodeRecoveryPage(){
 const {darkMode}=useLoadLinkTheme();
 const [intent,setIntent]=useState<SecurityIntent>("recover"),[next,setNext]=useState("/account/settings"),[state,setState]=useState<"checking"|"request"|"sent"|"ready"|"done"|"invalid">("checking"),[email,setEmail]=useState(""),[otp,setOtp]=useState(""),[current,setCurrent]=useState(""),[code,setCode]=useState(""),[confirm,setConfirm]=useState(""),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[captcha,setCaptcha]=useState(""),[captchaReset,setCaptchaReset]=useState(0),[canResend,setCanResend]=useState(true),[returnTo,setReturnTo]=useState("/account/settings");
 const started=useRef(false),lock=useRef(false);
 useEffect(()=>{if(started.current)return;started.current=true;async function prepare(){
  const url=new URL(window.location.href),hash=new URLSearchParams(url.hash.slice(1));const selected=url.searchParams.get("intent");const action:SecurityIntent=selected==="setup"||selected==="change"||selected==="disable"?selected:"recover";setIntent(action);const path=safeNextPath(url.searchParams.get("next"),"/account/settings");setNext(path);
  const main=await deadline(supabase.auth.getSession());const signed=main.data.session?.user;if(signed?.email)setEmail(signed.email);
  const access=hash.get("access_token"),refresh=hash.get("refresh_token");
  if(url.searchParams.has("error")||hash.has("error")){window.history.replaceState({}, "",url.pathname+url.search);setState(signed?"request":"invalid");setMessage("This link expired or was already used. Request a new email.");return;}
  if(access&&refresh&&hash.get("type")==="magiclink"){
   window.history.replaceState({},"",url.pathname+url.search);
   const {data,error}=await deadline(recoverySupabase.auth.setSession({access_token:access,refresh_token:refresh}));
   if(error||!data.session||!data.user?.email_confirmed_at||(signed&&!signed.is_anonymous&&signed.id!==data.user.id)){await recoverySupabase.auth.signOut({scope:"local"}).catch(()=>{});throw Error("This link could not verify your account. Request a new one.");}
   setEmail(data.user.email||"");setState("ready");return;
  }
  setState(signed?.email&&signed.email_confirmed_at?"request":"invalid");
 }void prepare().catch(e=>{setState("invalid");setMessage(e instanceof Error?e.message:"Unable to verify your account.");});},[]);
 useEffect(()=>{if(canResend)return;const timer=setTimeout(()=>setCanResend(true),60000);return()=>clearTimeout(timer);},[canResend]);
 async function send(){if(lock.current||!captcha||!canResend)return;lock.current=true;setBusy(true);setMessage("");try{await deadline(sendSecurityProof(captcha,intent,next));setState("sent");setCanResend(false);setOtp("");}catch(e){setMessage(e instanceof Error?e.message:"Could not send verification.");}finally{setCaptcha("");setCaptchaReset(k=>k+1);setBusy(false);lock.current=false;}}
 async function verify(e:FormEvent){e.preventDefault();if(lock.current||!/^\d{6,8}$/.test(otp))return;lock.current=true;setBusy(true);setMessage("");try{await deadline(verifySecurityProof(otp));setOtp("");setState("ready");}catch(e){setMessage(e instanceof Error?e.message:"Could not verify email.");}finally{setBusy(false);lock.current=false;}}
 const needsCurrent=intent==="change"||intent==="disable",needsNew=intent!=="disable",valid=(!needsCurrent||isFourDigitCode(current))&&(!needsNew||isFourDigitCode(code)&&code===confirm);
 async function submit(e:FormEvent){e.preventDefault();if(state!=="ready"||lock.current||!valid)return;lock.current=true;setBusy(true);setMessage("");try{
  const result=await deadline(recoverySupabase.rpc("loadlink_manage_security_code",{p_action:intent,p_code:needsNew?code:null,p_current_code:needsCurrent?current:null}));if(result.error)throw result.error;
  const data=result.data as {ok?:boolean;reason?:string;attempts_remaining?:number};
  if(!data?.ok){if(data?.reason==="proof_expired"){await recoverySupabase.auth.signOut({scope:"local"}).catch(()=>{});setState(email?"request":"invalid");setMessage("Email verification has expired. Request a new email.");setCanResend(true);return;}setCurrent("");setMessage(data?.reason==="locked"?"Too many attempts. Wait 15 minutes or reset your PIN.":data?.reason==="already_enabled"?"A PIN is already enabled. Choose Change PIN in Settings.":data?.reason==="not_enabled"?"Your PIN is already off. Return to Settings.":typeof data?.attempts_remaining==="number"?"Incorrect PIN. "+data.attempts_remaining+" attempts remaining.":"The PIN could not be changed. Check your current PIN or reset it.");return;}
  const recovered=await recoverySupabase.auth.getSession();const main=await supabase.auth.getSession();const same=Boolean(main.data.session&&main.data.session.user.id===recovered.data.session?.user.id);
  if(intent==="disable")clearSecurityCodeMarkers(main.data.session?.user.id);else if(same)markSecurityCodeVerified(main.data.session);
  await recoverySupabase.auth.signOut({scope:"local"}).catch(()=>{});setCode("");setConfirm("");setCurrent("");setReturnTo(same?next:"/login?next="+encodeURIComponent(next));setState("done");
 }catch{setMessage("Could not save the change. Please try again.");}finally{setBusy(false);lock.current=false;}}
 const field=(label:string,value:string,change:(v:string)=>void)=><label className="ll-pin-field">{label}<input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={value} onChange={e=>change(e.target.value.replace(/\D/g,"").slice(0,4))}/></label>;
 return <main data-ll-pin-flow data-theme={darkMode?"dark":"light"} className="ll-pin-page"><section className="ll-pin-card">
 <header><HomeLogoLink theme={darkMode?"dark":"light"} showGlow={false} logoClassName="w-[152px]"/></header>
 {state==="done"?<><h1>{intent==="disable"?"Sign-in PIN turned off":intent==="setup"?"Sign-in PIN enabled":"Your new PIN is saved"}</h1><p> {intent==="disable"?"You can sign in normally. Your password and account protection remain in place.":"Use your new 4-digit PIN the next time LoadLink asks for it."}</p><Link className="ll-pin-primary" href={returnTo}>Continue to LoadLink</Link></>:<><h1>{titles[intent]}</h1>
 {state==="checking"?<p role="status">Checking your account…</p>:state==="invalid"?<><p>Sign in to request a fresh verification email.</p><Link className="ll-pin-primary" href="/login">Sign in</Link></>:state==="request"||state==="sent"?<>
 <p>{state==="sent"?"Check your inbox and spam folder. Enter the one-time code or open the secure link in the email.":"First, confirm that you have access to the email registered to your account."}</p><p className="ll-pin-email">{email}</p>
 {state==="sent"&&<form onSubmit={verify} className="ll-pin-form"><label className="ll-pin-field">Email verification code<input inputMode="numeric" autoComplete="one-time-code" value={otp} maxLength={8} onChange={e=>setOtp(e.target.value.replace(/\D/g,""))}/></label><button className="ll-pin-primary" disabled={busy||otp.length<6}>{busy?"Checking…":"Verify email"}</button></form>}
 {canResend&&<div className="ll-pin-form"><TurnstileChallenge onToken={setCaptcha} resetKey={captchaReset} darkMode={darkMode}/><button className={state==="request"?"ll-pin-primary":"ll-pin-secondary"} onClick={()=>void send()} disabled={busy||!captcha}>{busy?"Sending…":state==="sent"?"Resend verification email":"Send verification email"}</button></div>}
 {!canResend&&state==="sent"&&<small>Resend available after one minute.</small>}
 </>:<form onSubmit={submit} className="ll-pin-form"><p className="ll-pin-verified">Email verified</p><p>{intent==="disable"?"Enter your existing PIN to confirm that you want to turn it off.":intent==="recover"?"Choose and confirm a new four-digit PIN.": "Choose a four-digit PIN you can remember."}</p>{needsCurrent&&field("Current PIN",current,setCurrent)}{needsNew&&<>{field("New PIN",code,setCode)}{field("Confirm new PIN",confirm,setConfirm)}{confirm&&code!==confirm&&<small>PINs do not match.</small>}</>}<button className="ll-pin-primary" disabled={busy||!valid}>{busy?"Saving…":intent==="disable"?"Turn off PIN":"Save PIN"}</button>{needsCurrent&&<a href={"/auth/code-recovery?intent=recover&next="+encodeURIComponent(next)} className="ll-pin-text">Forgot your PIN? Reset it by email</a>}</form>}
 {message&&<p className="ll-pin-feedback" role="alert">{message}</p>}
 <Link href={intent==="recover"?"/auth/mfa?next="+encodeURIComponent(next):"/account/settings"} className="ll-pin-text">Cancel</Link></>}
 </section></main>;
}
