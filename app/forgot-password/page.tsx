"use client";

import Link from "next/link";
import {useRouter} from "next/navigation";
import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import AuthShell from "@/components/AuthShell";
import TurnstileChallenge, { loadLinkTurnstileConfigured } from "@/components/TurnstileChallenge";
import { mailErrorMessage, recoveryAccepted } from "@/lib/authMailFeedback";
import { isSupabaseConfigured } from "@/lib/supabaseClient";
import { recoverySupabase, markVerifiedRecoverySession, clearVerifiedRecoverySession } from "@/lib/recoverySupabase";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

export default function ForgotPasswordPage() {
  const router=useRouter();
  const { darkMode } = useLoadLinkTheme();
  const [code,setCode]=useState("");
  const [requestedEmail,setRequestedEmail]=useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldownUntil,setCooldownUntil]=useState(0);
  const [accepted,setAccepted]=useState(false);
  const submitting=useRef(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || busy) return;
    if(Date.now()<cooldownUntil){setMessage("Please wait one minute before requesting another recovery email.");return;}
    setMessage("");
    if (!isSupabaseConfigured) { setMessage("Account recovery is temporarily unavailable."); return; }
    if (!loadLinkTurnstileConfigured || !captchaToken) { setMessage("Complete the security check before requesting a reset link."); return; }
    submitting.current=true;setBusy(true);setAccepted(false);setCode("");clearVerifiedRecoverySession();
    setRequestedEmail(email.trim().toLowerCase());
    try {
      const { error } = await recoverySupabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
        redirectTo: `${window.location.origin}/reset-password?flow=recovery`,
        ...(captchaToken ? { captchaToken } : {}),
      });
      if (error) {
        const safe=mailErrorMessage(error,"recovery");setMessage(safe);
        if(safe===recoveryAccepted){setAccepted(true);setCooldownUntil(Date.now()+60000);}

        return;
      }
      setAccepted(true);setCooldownUntil(Date.now()+60000);setMessage(recoveryAccepted);
    } catch {
      setMessage(mailErrorMessage(null,"recovery"));
    } finally {
      submitting.current=false;setBusy(false);
      setCaptchaToken("");
      setCaptchaResetKey((value) => value + 1);
    }
  }

  async function verifyRecoveryCode(){
    if(busy||!accepted||!requestedEmail||!/^\d{6,8}$/.test(code))return;
    setBusy(true);setMessage("");
    try{const {data,error}=await recoverySupabase.auth.verifyOtp({email:requestedEmail,token:code,type:"recovery"});if(error||!data.session||!data.user?.email_confirmed_at)throw Error();markVerifiedRecoverySession(data.session.access_token);setCode("");router.push("/reset-password?flow=otp");}
    catch{setMessage("Invalid or expired verification code. Request another code if needed.");}finally{setBusy(false);}
  }

  const input = `h-13 w-full rounded-2xl border px-4 text-[15px] font-semibold outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/12 bg-white/[.045] text-white placeholder:text-white/28" : "border-black/12 bg-[#fffdf8] text-black placeholder:text-black/30"}`;

  return (
    <AuthShell title="Reset your password" description="Verify your registered email before choosing a new password." footer={<Link href="/login" className="font-black text-[#b88900]">Return to sign in</Link>}>
      <form onSubmit={submit} className="grid gap-4">
        <label className="grid gap-2"><span className="text-sm font-bold">Email address</span><input className={input} required type="email" inputMode="email" autoCapitalize="none" autoComplete="email" maxLength={254} value={email} disabled={busy} onChange={(event: ChangeEvent<HTMLInputElement>) => {setEmail(event.target.value);setAccepted(false);setCode("");setRequestedEmail("");}} placeholder="you@example.com" /></label>
        <TurnstileChallenge onToken={setCaptchaToken} resetKey={captchaResetKey} darkMode={darkMode} />
        <button disabled={busy || !email.trim() || !captchaToken || !loadLinkTurnstileConfigured} className="h-13 rounded-2xl bg-[#f6b800] px-5 text-sm font-black text-black disabled:opacity-45">{busy ? "Requesting…" : accepted ? "Request another email" : "Send recovery email"}</button>
      </form>
      {accepted?<div className="mt-4 grid gap-3 border-t border-current/10 pt-4"><label className="grid gap-2"><span className="text-sm font-bold">Email verification code</span><input className={input} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,8))} inputMode="numeric" autoComplete="one-time-code" maxLength={8} placeholder="Enter code if provided"/></label><button type="button" onClick={()=>void verifyRecoveryCode()} disabled={busy||!/^\d{6,8}$/.test(code)} className="h-12 rounded-xl bg-[#f6b800] text-sm font-bold text-black disabled:opacity-45">Verify email</button><p className="text-xs opacity-60">If your email contains a secure reset link instead of a code, open that link.</p></div>:null}
      <p className="mt-4 text-sm">Signed up with Google? <Link href="/login" className="font-semibold underline">Continue with Google instead</Link>.</p>
      {message ? <p role="status" aria-live="polite" className={`mt-4 rounded-2xl border px-4 py-3 text-sm font-semibold leading-6 ${darkMode ? "border-white/10 bg-white/[.03] text-white/68" : "border-black/10 bg-black/[.02] text-black/68"}`}>{message}</p> : null}
    </AuthShell>
  );
}
