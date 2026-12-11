"use client";

import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import AuthLandingShell from "@/components/AuthLandingShell";
import PasswordStrengthMeter, { passwordStrength } from "@/components/PasswordStrengthMeter";
import TurnstileChallenge, { loadLinkTurnstileConfigured } from "@/components/TurnstileChallenge";
import {safeNextPath} from "@/lib/auth";
import { friendlyAuthError, strongPasswordIssue } from "@/lib/authSecurity";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { beginLoadLinkGoogleSignIn } from "@/lib/googleSignIn";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

function duplicateEmailSignal(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  const code = String(value.code || "").toLowerCase();
  const message = String(value.message || "").toLowerCase();
  return /user_already_exists|email_exists|identity_already_exists/.test(code) || /already registered|already exists|already in use/.test(message);
}

export default function SignUpPage() {
  const router = useRouter();
  function profileDestination(){const next=safeNextPath(new URLSearchParams(window.location.search).get("next"),"/");return "/complete-profile?next="+encodeURIComponent(next); }
  const { darkMode } = useLoadLinkTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [verificationCode,setVerificationCode] = useState("");
  const [verifying,setVerifying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  // Respect Supabase's resend throttle and avoid accidental duplicate email requests.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => setResendCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setMessage("");
    if (!isSupabaseConfigured) { setMessage("Secure account creation is temporarily unavailable."); return; }
    const passwordIssue = strongPasswordIssue(password);
    if (passwordIssue) { setMessage(passwordIssue); return; }
    if (!passwordStrength(password).strong) { setMessage("Your password is not strong enough yet. Complete all five password checks."); return; }
    if (password !== confirmPassword) { setMessage("The two passwords do not match."); return; }
    if (!loadLinkTurnstileConfigured) { setMessage("Security verification is temporarily unavailable. Refresh and try again."); return; }
    if (!captchaToken) { setMessage("Complete the security check before creating your account."); return; }

    setBusy(true);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(profileDestination())}`;
      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: { emailRedirectTo: redirectTo, captchaToken },
      });
      if (error) {
        if (duplicateEmailSignal(error)) { setMessage("This email is already in use. Sign in or use Forgot password."); return; }
        throw error;
      }
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setMessage("This email is already in use. Sign in or use Forgot password.");
        return;
      }
      if (data.session) { router.replace(profileDestination()); return; }
      setSent(true);
      setResendCooldown(60);
      setMessage("Your verification code has been requested. Check your inbox and enter the code below to activate your account.");
    } catch (error) {
      setMessage(friendlyAuthError(error, "signup"));
    } finally {
      setBusy(false);
      setCaptchaToken("");
      setCaptchaResetKey((value) => value + 1);
    }
  }

  async function resendConfirmation() {
    if (busy || resendCooldown > 0 || !captchaToken || !isSupabaseConfigured) return;
    setBusy(true);
    setMessage("");
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(profileDestination())}`;
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: email.trim().toLowerCase(),
        options: { emailRedirectTo: redirectTo, captchaToken },
      });
      if (error) throw error;
      setResendCooldown(60);
      setMessage("Another verification code has been requested. Use the newest code from your inbox.");
    } catch (error) {
      setMessage(friendlyAuthError(error, "signup"));
    } finally {
      setBusy(false);
      setCaptchaToken("");
      setCaptchaResetKey((value) => value + 1);
    }
  }

  async function verifyEmailCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(verifying || busy || !/^\\d{6,8}$/.test(verificationCode))return;
    setVerifying(true);setMessage("");
    try {
      const {data,error}=await supabase.auth.verifyOtp({
        email:email.trim().toLowerCase(),
        token:verificationCode,
        type:"signup",
      });
      if(error)throw error;
      if(!data.session)throw new Error("Verification succeeded but the session was not returned. Please sign in.");
      router.replace("/complete-profile");
    }catch(error){
      setMessage(friendlyAuthError(error,"signup"));
    }finally{setVerifying(false);}
  }

  async function continueWithGoogle() {
    if (!isSupabaseConfigured || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await beginLoadLinkGoogleSignIn(profileDestination());
    } catch {
      setBusy(false);
      setMessage("Google sign-up could not start. You can create an account with email, or retry Google.");
    }
  }

  const input = `h-12 w-full rounded-[18px] border px-4 text-[15px] font-semibold outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/12 bg-white/[.045] text-white placeholder:text-white/28" : "border-black/12 bg-white/[.58] text-black placeholder:text-black/30"}`;
  const socialButton = `flex h-12 w-full items-center justify-center gap-3 rounded-full border px-4 text-sm font-black transition active:scale-[.99] disabled:opacity-50 ${darkMode ? "border-white/14 bg-white/[.04] text-white" : "border-black/12 bg-white/[.58] text-black"}`;

  return (
    <AuthLandingShell
      darkMode={darkMode}
      title="Welcome to LoadLink"
      subtitle="Logistics made easier"
      footer={<>Already have an account? <Link href="/login" className="font-black text-[#b88900]">Login</Link></>}
    >
      <button type="button" onClick={() => void continueWithGoogle()} disabled={busy} className={socialButton}><GoogleLogo />Continue with Google</button>
      <div className={`my-5 flex items-center gap-3 text-xs font-semibold ${darkMode ? "text-white/38" : "text-black/38"}`}><span className="h-px flex-1 bg-current opacity-30" />or use email<span className="h-px flex-1 bg-current opacity-30" /></div>

      {sent ? (
        <div className={`rounded-[20px] border p-5 backdrop-blur-xl ${darkMode ? "border-emerald-500/25 bg-emerald-500/[.06]" : "border-emerald-600/20 bg-emerald-50/70"}`}>
          <p className="text-lg font-black">Check your email</p>
          <p className="mt-2 text-sm font-semibold leading-6 opacity-65">We requested a one-time verification code for <strong>{email.trim().toLowerCase()}</strong>. Enter the code below to finish creating your account.</p>
          <p className="mt-3 text-xs font-semibold leading-5 opacity-60">The code expires automatically. Do not share it with anyone. Check spam if needed; you can request a new code after the security cooldown.</p>
          <form onSubmit={(event)=>void verifyEmailCode(event)} className="mt-4 grid gap-2.5">
            <label className="grid gap-2"><span className="text-xs font-black">Verification code</span>
              <input type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,8}" maxLength={8} required
                value={verificationCode} onChange={event=>setVerificationCode(event.target.value.replace(/\\D/g,"").slice(0,8))}
                placeholder="Enter code" className={input+" text-center text-xl tracking-[.2em]"} /></label>
            <button type="submit" disabled={verifying||verificationCode.length<6||busy} className="h-12 rounded-full bg-[#f6b800] px-5 text-sm font-black text-black disabled:opacity-45">{verifying?"Verifying…":"Verify email and continue"}</button>
          </form>
          <div className="mt-4 grid gap-2.5">
            <TurnstileChallenge onToken={setCaptchaToken} resetKey={captchaResetKey} darkMode={darkMode} />
            <button type="button" onClick={() => void resendConfirmation()} disabled={busy || resendCooldown > 0 || !captchaToken} className="h-12 rounded-full bg-[#f6b800] px-5 text-sm font-black text-black disabled:opacity-45">
              {busy ? "Requesting…" : resendCooldown > 0 ? `Resend available in ${resendCooldown}s` : "Resend verification code"}
            </button>
            <button type="button" onClick={() => { setSent(false); setMessage(""); setCaptchaToken(""); setCaptchaResetKey((value) => value + 1); }} className="h-10 text-xs font-black underline underline-offset-4">Use a different email</button>
          </div>
        </div>
      ) : (
        <form onSubmit={createAccount} className="grid gap-3.5">
          <label className="grid gap-1.5"><span className="text-xs font-bold">Email address</span><input className={input} type="email" inputMode="email" autoCapitalize="none" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" maxLength={254} required /></label>
          <div className="grid gap-1.5"><label className="grid gap-1.5"><span className="text-xs font-bold">Create password</span><input className={input} type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" maxLength={128} required /></label><PasswordStrengthMeter password={password} darkMode={darkMode} /></div>
          <label className="grid gap-1.5"><span className="text-xs font-bold">Confirm password</span><input className={input} type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" maxLength={128} required />{confirmPassword ? <span className={`text-[11px] font-bold ${password === confirmPassword ? "text-emerald-500" : "text-red-500"}`}>{password === confirmPassword ? "Passwords match" : "Passwords do not match"}</span> : null}</label>
          <TurnstileChallenge onToken={setCaptchaToken} resetKey={captchaResetKey} darkMode={darkMode} />
          <button type="submit" disabled={busy} className="h-12 rounded-full bg-[#f6b800] px-5 text-sm font-black text-black disabled:opacity-45">{busy ? "Creating securely…" : "Create account"}</button>
        <SensitiveInformationNotice purpose="account" />
          </form>
      )}
      {message ? <p role="status" aria-live="polite" className={`mt-4 rounded-[16px] border px-4 py-3 text-sm font-semibold leading-5 ${darkMode ? "border-white/10 bg-white/[.04] text-white/76" : "border-black/10 bg-white/[.42] text-black/70"}`}>{message}</p> : null}
    </AuthLandingShell>
  );
}

function GoogleLogo() {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48" className="shrink-0"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7A19.9 19.9 0 0 0 24 4C12.9 4 4 12.9 4 24s8.9 20 20 20c11.5 0 19.1-8.1 19.1-19.5 0-1.3-.1-2.7-.4-4Z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8A12 12 0 0 1 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7A19.9 19.9 0 0 0 24 4c-7.7 0-14.3 4.3-17.7 10.7Z"/><path fill="#4CAF50" d="M24 44c5 0 9.6-1.9 13-5l-6-5.1A11.9 11.9 0 0 1 12.9 28.5l-6.5 5A20 20 0 0 0 24 44Z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.3 5.9l6 5.1c-.4.4 6.1-4.5 6.1-14.5 0-1.3-.1-2.7-.4-4Z"/></svg>;
}
