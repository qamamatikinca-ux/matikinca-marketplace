"use client";

import PassportCountrySelect from "@/components/PassportCountrySelect";
import LoadLinkTruckProgress from "@/components/LoadLinkTruckProgress";
import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";

import DocumentUpload from "@/components/DocumentUpload";
import LoadLinkIcon from "@/components/LoadLinkIcon";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import SubmissionSuccess from "@/components/SubmissionSuccess";
import { supabase } from "@/lib/supabaseClient";
import { isAuthenticatedUser, loginHref, safeNextPath } from "@/lib/auth";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type Step = "details" | "documents" | "done";

export default function VerifyPage() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [step, setStep] = useState<Step>("details");
  const [accountCheck,setAccountCheck]=useState<"loading"|"guest"|"ready"|"verified"|"pending"|"unavailable"|"error">("loading");
  const [retry,setRetry]=useState(0);
  const [returnTo,setReturnTo]=useState("/");
  useEffect(()=>{const params=new URLSearchParams(window.location.search);const path=safeNextPath(params.get("return")||params.get("next")||params.get("returnTo"));if(!/^\/(?:verify|login|signup|auth)(?:[/?#]|$)/.test(path))setReturnTo(path);},[]);
  const continueLabel=returnTo.startsWith("/jobs/list")?"Continue posting job":returnTo.startsWith("/contracts/post")?"Continue posting contract":returnTo.startsWith("/list-your-vehicle")?"Continue listing vehicle":returnTo.startsWith("/dealer")?"Continue dealership setup":returnTo.startsWith("/messages")?(returnTo.includes("application=1")?"Continue application":"Return to messages"):returnTo==="/"?"Continue browsing":"Continue where you left off";
  const [phone,setPhone]=useState("");
  const [lockedName,setLockedName]=useState(false);const [lockedPhone,setLockedPhone]=useState(false);
  const [confirmed,setConfirmed]=useState(false);
  const [fullName, setFullName] = useState("");
  const [idType, setIdType] = useState("south_african_id");
  const [documentNumber, setDocumentNumber] = useState("");
  const [issuer, setIssuer] = useState("");
  const [idFile, setIdFile] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [submissionSuccess, setSubmissionSuccess] = useState(false);

  useEffect(() => {
    let active=true;
    async function load(){
      try{
        const {data:{user},error}=await supabase.auth.getUser();
        if(!active)return;
        if(error)throw error;
        if(!isAuthenticatedUser(user)){setAccountCheck("guest");return;}
        const result=await supabase.from("verification_requests").select("status,rejection_reason").eq("user_id",user.id).maybeSingle();
        if(!active)return;
        if(result.error)throw result.error;
        const status=String(result.data?.status||"");
        if(status==="verified"){setAccountCheck("verified");return;}
        if(["pending","under_review"].includes(status)){setAccountCheck("pending");return;}
        if(!user.email_confirmed_at&&!user.phone_confirmed_at){setAccountCheck("unavailable");return;}
        const [identity,profile]=await Promise.all([supabase.rpc("loadlink_my_identity_access"),supabase.from("profiles").select("phone").eq("id",user.id).maybeSingle()]);
        if(!active)return;
        if(identity.data?.legal_name){setFullName(String(identity.data.legal_name));setLockedName(true);}
        setLockedPhone(identity.data?.contact_locked===true);
        setPhone(String(identity.data?.contact_number||profile.data?.phone||"").replace(/^\+27/,"0").replace(/\D/g,"").slice(0,10));
        setMessage(result.data?.rejection_reason?.includes("previous submission has been closed")?"Please resubmit your documents.":result.data?.rejection_reason||"");
        setAccountCheck("ready");
      }catch{if(active)setAccountCheck("error");}
    }
    const timeout=window.setTimeout(()=>{if(active){active=false;setAccountCheck("error");}},12000);
    void load().finally(()=>window.clearTimeout(timeout));
    return()=>{active=false;window.clearTimeout(timeout);};
  },[retry]);

  async function upload(file: File, userId: string, label: string) {
    const ext = file.name.split(".").pop()?.toLowerCase() || "bin";
    const path = `${userId}/${label}-${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("verification-documents").upload(path, file, { upsert: false });
    if (error) throw error;
    return path;
  }

  function detailsValid(){return confirmed&&/^0\d{9}$/.test(phone)&&fullName.trim().length>=2&&(idType==="south_african_id"?/^\d{13}$/.test(documentNumber):/^[A-Z0-9]{4,20}$/.test(documentNumber)&&/^[A-Z]{2}$/.test(issuer));}
  function advance(event:FormEvent){event.preventDefault();if(!detailsValid()){setMessage("Enter your full legal name and valid document details.");return;}setMessage("");setStep("documents");window.scrollTo({top:0,behavior:"auto"});}
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || accountCheck !== "ready" || step!=="documents") return;
    if(!detailsValid()){setStep("details");setMessage("Check your legal name and identity details.");return;}
    if(idType==="south_african_id" && !/^\d{13}$/.test(documentNumber)){setMessage("Enter your 13-digit South African ID number.");return;}
    if(idType==="passport" && (!/^[A-Z0-9]{4,20}$/.test(documentNumber)||!/^[A-Z]{2}$/.test(issuer))){setMessage("Enter your passport number and choose its issuing country.");return;}
    if (!idFile || !selfie) { setMessage("Add your identity document and a clear selfie."); return; }
    setBusy(true); setMessage("");
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!isAuthenticatedUser(user)) throw new Error("Sign in required");
      const existing=await supabase.from("verification_requests").select("status").eq("user_id",user.id).maybeSingle();
      if(existing.error)throw existing.error;
      if(existing.data?.status==="verified"){setAccountCheck("verified");return;}
      if(["pending","under_review"].includes(String(existing.data?.status))){setAccountCheck("pending");return;}
      if(!user.email_confirmed_at&&!user.phone_confirmed_at){setAccountCheck("unavailable");return;}
      const [idPath, selfiePath] = await Promise.all([
        upload(idFile, user.id, "identity"),
        upload(selfie, user.id, "selfie"),
      ]);
      const { error } = await supabase.rpc("loadlink_submit_identity_with_contact", {
        p_full_name: fullName.trim(),
        p_id_type: idType,
        p_document_number: documentNumber,
        p_issuer: idType==="south_african_id"?"ZA":issuer,
        p_id_path: idPath,
        p_selfie_path: selfiePath,
        p_phone: phone,
      });
      if (error) throw error;
      setDocumentNumber("");setIssuer("");setIdFile(null);setSelfie(null);
      setStep("done");
      setAccountCheck("pending");
      setSubmissionSuccess(true);
      window.setTimeout(() => setSubmissionSuccess(false), 2100);
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      setMessage(code === "55000" ? "Your verification has already been submitted or approved."
        : code === "54000" ? "Too many submissions. Please wait an hour before trying again."
        : code === "22023" ? "Check your legal name and identity document details."
        : "Your verification could not be submitted. Check the files and try again.");
    } finally { setBusy(false); }
  }

  const page = darkMode ? "bg-black text-white" : "bg-[#f8f9fa] text-black";
  const surface = darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white";
  const input = `mt-2 min-h-12 w-full rounded-lg border px-4 text-base !font-normal outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/12 bg-white/[.04] text-white" : "border-black/12 bg-white text-black"}`;


  return (
    <main className={`min-h-screen ${page}`}>
      <SubmissionSuccess open={submissionSuccess} title="Submission complete" />
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

      <section className="mx-auto max-w-lg px-4 py-6 sm:px-5 md:py-10">
        <h1 className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">{accountCheck==="verified"?"Identity verified":accountCheck==="pending"?(step==="done"?"Submission complete":"Verification pending"):"Verify your identity"}</h1>
        <section className={`rounded-xl border p-4 sm:p-6 ${surface}`}>
          {accountCheck==="loading"?<div role="status" aria-label="Checking your account" className="space-y-3"><div className="h-4 w-2/3 animate-pulse rounded bg-current/10"/><div className="h-11 animate-pulse rounded-lg bg-current/5"/></div>:null}
          {accountCheck==="guest"?<><p className="text-sm">Sign in to continue.</p><Link href={loginHref(`/verify?return=${encodeURIComponent(returnTo)}`)} className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Sign in</Link></>:null}
          {accountCheck==="verified"?<><LoadLinkTruckProgress step={2} total={2} complete scope="Identity verification" label="Verified"/><p className="flex items-center gap-2 text-sm font-semibold text-emerald-600"><LoadLinkIcon name="check" size={18}/>Your identity is already verified.</p><Link href={returnTo} className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">{continueLabel}</Link></>:null}
          {accountCheck==="pending"?<div className="space-y-4">{step==="done"?<LoadLinkTruckProgress step={2} total={2} complete scope="Document submission" label="Received"/>:null}<div className="flex items-center gap-3 border-b border-current/10 pb-4"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f6b800]/15 text-[#b48700]"><LoadLinkIcon name="check" size={19}/></span><div><p className="text-sm font-semibold">Documents submitted</p><p className="mt-0.5 text-xs opacity-65">{step==="done"?"Submission complete":"Awaiting review"}</p></div></div><p className="text-sm leading-6 opacity-80">{step==="done"?"Your documents have been received.":"Your existing verification is awaiting review."}</p><Link href={returnTo} className="flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">{continueLabel}</Link><Link href="/verification-status" className="flex min-h-11 items-center justify-center text-sm font-semibold">View submission</Link></div>:null}
          {accountCheck==="unavailable"?<><p className="text-sm leading-6">Confirm your account email to continue with identity verification.</p><Link href={returnTo} className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">{continueLabel}</Link></>:null}
          {accountCheck==="error"?<><p role="alert" className="text-sm">Your account could not be checked.</p><button type="button" onClick={()=>{setAccountCheck("loading");setRetry(v=>v+1)}} className="mt-4 min-h-12 w-full rounded-xl border border-current/20 text-sm font-semibold">Try again</button></>:null}
          <div>
            {accountCheck === "ready" ? <>
              <LoadLinkTruckProgress step={step==="details"?1:2} total={2} label={step==="details"?"Your details":"Documents"} scope="Document submission"/>
              {step==="details"?<form onSubmit={advance} className="grid gap-4">
                <p className="text-sm leading-6 opacity-75">Enter your name exactly as it appears on your identity document.</p>
                <label className="block text-sm font-semibold">Full legal name<input required className={input} autoComplete="name" maxLength={160} readOnly={lockedName} value={fullName} onChange={e=>setFullName(e.target.value)}/></label>
                <label className="block text-sm font-semibold">Identity document<select className={input} value={idType} onChange={e=>{setIdType(e.target.value);setDocumentNumber("");setIssuer("");}}><option value="south_african_id">South African ID (13 digits)</option><option value="passport">Passport (South African or foreign national)</option></select></label>
                <label className="block text-sm font-semibold">{idType==="south_african_id"?"South African ID number":"Passport number"}<input required className={input} value={documentNumber} onChange={e=>setDocumentNumber(idType==="south_african_id"?e.target.value.replace(/\D/g,"").slice(0,13):e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,20))} key={idType} data-loadlink-numeric-keypad={idType==="south_african_id"?"true":"false"} type={idType==="south_african_id"?"tel":"text"} maxLength={idType==="south_african_id"?13:20} pattern={idType==="south_african_id"?"[0-9]{13}":"[A-Za-z0-9]{4,20}"} inputMode={idType==="south_african_id"?"numeric":"text"} autoComplete="off" spellCheck={false}/></label>
                {idType==="passport"?<label className="block text-sm font-semibold">Passport issuing country<PassportCountrySelect className={input} value={issuer} onChange={setIssuer}/></label>:null}
                <label className="block text-sm font-semibold">South African contact number<input required className={input} type="tel" inputMode="tel" maxLength={10} pattern="0[0-9]{9}" autoComplete="tel-national" readOnly={lockedPhone} value={phone} onChange={e=>setPhone(e.target.value.replace(/\D/g,"").slice(0,10))}/></label>
                <p className="text-xs leading-5 opacity-70">Your name and contact number may appear on listings. Your ID and documents stay private.</p>
                <label className="flex items-start gap-3 text-sm leading-5"><input type="checkbox" required checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} className="mt-1 accent-[#f6b800]"/><span>I confirm these details are correct. Contact support to change them later.</span></label>
                {message?<p role="alert" className="text-sm leading-5">{message}</p>:null}
                <button type="submit" className="min-h-12 rounded-xl bg-[#f6b800] font-semibold !text-black">Continue</button>
                <SensitiveInformationNotice/>
              </form>:<form onSubmit={submit} className="grid gap-4">
                <p className="text-sm leading-6 opacity-75">Add a clear copy of your ID and a recent selfie. Our team reviews both privately before approving your profile.</p>
                <DocumentUpload label="Identity document" fileName={idFile?.name} disabled={busy} accept="image/jpeg,image/png,image/webp,application/pdf" onFile={setIdFile}/>
                <DocumentUpload label="Selfie" fileName={selfie?.name} disabled={busy} accept="image/jpeg,image/png,image/webp" hint="Choose a clear photo of your face" onFile={setSelfie}/>
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-sm font-semibold underline underline-offset-2"><LoadLinkIcon name="paperclip" size={18}/>Take a selfie<input type="file" accept="image/*" capture="user" disabled={busy} className="sr-only" onChange={e=>{const file=e.currentTarget.files?.[0];if(file)setSelfie(file);}}/></label>
                {message?<p role="alert" className="text-sm leading-5">{message}</p>:null}
                <div className="grid grid-cols-[1fr_2fr] gap-2"><button type="button" disabled={busy} onClick={()=>{setStep("details");setMessage("");}} className="min-h-12 rounded-xl border border-current/15 text-sm font-semibold">Back</button><button type="submit" disabled={busy} className="min-h-12 rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-50">{busy?"Submitting…":"Submit for review"}</button></div>
                <SensitiveInformationNotice/>
              </form>}
            </>:null}


          </div>
        </section>

      </section>
    </main>
  );
}
