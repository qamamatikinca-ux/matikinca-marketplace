"use client";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { driverIdentityRequest } from "@/lib/driverIdentityClient";
import { type DriverIdentityState } from "@/lib/driverVerification";
import DriverCameraCheck from "@/components/DriverCameraCheck";
export default function DriverVerificationPanel({ phone, email, disabled, onStatus, onBusy, onEditContacts }: { phone: string; email: string; disabled: boolean; onStatus: (state: DriverIdentityState | null) => void; onBusy: (busy: boolean) => void; onEditContacts: () => void }) {
 const [state, setState] = useState<DriverIdentityState | null>(null), [message, setMessage] = useState("");
 const [busy, setBusy] = useState(false);
 const refresh = useCallback(async () => {
  try { const next: DriverIdentityState = await (await driverIdentityRequest({ action: "status" })).json(); setState(next); onStatus(next); setMessage(""); }
  catch (e) { setMessage(e instanceof Error ? e.message : "Verification could not load."); onStatus(null); }
 }, [onStatus]);
 useEffect(() => { void driverIdentityRequest({ action: "status" }).then(response => response.json()).then((next: DriverIdentityState) => { setState(next); onStatus(next); }).catch(e => { setMessage(e instanceof Error ? e.message : "Verification could not load."); onStatus(null); }); const visible = () => { if (document.visibilityState === "visible") void refresh(); }; window.addEventListener("focus", visible); document.addEventListener("visibilitychange", visible); return () => { window.removeEventListener("focus", visible); document.removeEventListener("visibilitychange", visible); }; }, [refresh, onStatus]);
 async function contactAction() {
  if (busy || disabled) return; setBusy(true); onBusy(true); setMessage("");
  try {
   const { data: { user }, error } = await supabase.auth.getUser();
   if (error || !user || user.is_anonymous) throw new Error("Sign in again to verify your contact details.");
   if (!state?.accountEmail || state.accountEmail.toLowerCase() !== email.trim().toLowerCase()) throw new Error("Use your signed-in account’s email address on your driver profile.");
   const result = await supabase.auth.resend({ type: "signup", email: state.accountEmail, options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=%2Fdriver-profile` } });
   if (result.error) throw new Error("The confirmation email could not be sent. Please retry shortly or contact support.");
   setMessage("Check your email for the confirmation link, then return to your driver profile.");
  } catch (e) { setMessage(e instanceof Error ? e.message : "Contact verification failed. Please retry."); }
  finally { setBusy(false); onBusy(false); }
 }
 const btn = "rounded-full bg-[#f6b800] px-4 py-2 text-sm font-bold text-black disabled:opacity-40";
 return <section className="mt-5 rounded-2xl border border-current/15 p-4" aria-label="Driver verification">
  <h3 className="text-lg font-black">Identity and contact details</h3>
  {state ? <>
   <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
    <div><strong>Email · {state.emailVerified ? "Verified" : "Needs verification"}</strong><p className="mt-1 break-words opacity-70">{email}</p>{!state.emailVerified ? state.accountEmail.toLowerCase() !== email.trim().toLowerCase() ? <p className="mt-2">Use your account email: <strong className="break-all">{state.accountEmail}</strong>. <button type="button" className="underline" disabled={disabled || busy} onClick={onEditContacts}>Edit contact details</button></p> : <button type="button" className={`${btn} mt-2`} disabled={disabled || busy} onClick={() => void contactAction()}>Send confirmation email</button> : null}</div>
    <div><strong>Contact number{state.phoneVerified?" · Verified":""}</strong><p className="mt-1 opacity-70">{phone}</p>{!state.phoneVerified?<p className="mt-1 text-xs opacity-70">Not yet SMS verified.</p>:null}</div>
   </div>
   <DriverCameraCheck state={state} disabled={disabled || busy} onSaved={refresh} onBusy={onBusy} />
  </> : <p className="mt-3 text-sm">Loading verification status…</p>}
  {message ? <p role="status" className="mt-3 text-sm leading-6">{message}</p> : null}
 </section>;
}
