"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import HomeLogoLink from "@/components/HomeLogoLink";
import { syncAccountState } from "@/lib/accountState";
import { isAuthenticatedUser, safeNextPath } from "@/lib/auth";
import { isFourDigitCode, markSecurityCodeVerified } from "@/lib/securityCode";
import { supabase } from "@/lib/supabaseClient";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type Mode = "checking" | "verify" | "error";
type CodeStatus = { enabled?: boolean };
type VerifyResult = { ok?: boolean; reason?: string; attempts_remaining?: number; needs_setup?: boolean };

export default function SecurityCodePage() {
  const router = useRouter();
  const { darkMode } = useLoadLinkTheme();
  const [mode, setMode] = useState<Mode>("checking");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function nextPath() {
    return safeNextPath(new URLSearchParams(window.location.search).get("next"), "/");
  }

  async function enter() {
    const { data: { session } } = await supabase.auth.getSession();
    markSecurityCodeVerified(session);
    await syncAccountState().catch(() => undefined);
    router.replace(nextPath());
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session || !isAuthenticatedUser(session.user)) {
        router.replace(`/login?next=${encodeURIComponent(nextPath())}`);
        return;
      }
      const { data, error } = await supabase.rpc("loadlink_security_code_status").abortSignal(AbortSignal.timeout(9000));
      if (!active) return;
      if (error) {
        setMode("error");
        setMessage("This sign-in step is temporarily unavailable.");
        return;
      }
      if (!((data || {}) as CodeStatus).enabled) {
        await enter();
        return;
      }
      setMode("verify");
    })().catch(()=>{if(active){setMode("error");setMessage("Could not check your sign-in PIN. Please try again.");}});
    return () => { active = false; };
  }, [router]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !isFourDigitCode(code)) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.rpc("loadlink_verify_security_code", { p_code: code });
      if (error) throw error;
      const result = (data || {}) as VerifyResult;
      if (result.ok || result.needs_setup || result.reason === "setup_required") {
        await enter();
        return;
      }
      setCode("");
      setMessage(
        result.reason === "locked"
          ? "Too many attempts. Try again in 15 minutes or use email recovery."
          : typeof result.attempts_remaining === "number"
            ? `Incorrect code. ${result.attempts_remaining} attempt${result.attempts_remaining === 1 ? "" : "s"} left.`
            : "Incorrect code.",
      );
    } catch {
      setMessage("The code could not be checked right now.");
    } finally {
      setBusy(false);
    }
  }

  // Never paint the security-code page until LoadLink has confirmed that this
  // account actually has a code enabled. Normal sign-in flow now performs the
  // same status check before routing here, so accounts without a code never see
  // this screen or a flash of it.
  if (mode === "checking") return null;

  return <main data-ll-pin-flow data-theme={darkMode?"dark":"light"} className="ll-pin-page"><section className="ll-pin-card"><header><HomeLogoLink theme={darkMode?"dark":"light"} showGlow={false} logoClassName="w-[152px]"/></header><h1>Enter your sign-in PIN</h1><p>Use the four-digit PIN you set in LoadLink. It is not an email verification code.</p>
  {mode==="verify"?<form className="ll-pin-form" onSubmit={submit}><label className="ll-pin-field">4-digit PIN<input aria-label="4-digit PIN" type="password" autoComplete="off" inputMode="numeric" maxLength={4} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,4))}/></label><button className="ll-pin-primary" disabled={busy||code.length!==4}>{busy?"Checking…":"Continue"}</button><button type="button" className="ll-pin-text" onClick={()=>router.push("/auth/code-recovery?intent=recover&next="+encodeURIComponent(nextPath()))}>Forgot PIN? Recover by email</button></form>:<button className="ll-pin-primary" onClick={()=>window.location.reload()}>Try again</button>}{message&&<p role="alert" className="ll-pin-feedback">{message}</p>}</section></main>;
}
