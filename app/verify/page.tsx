"use client";

import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";

import DocumentUpload from "@/components/DocumentUpload";
import LoadLinkIcon from "@/components/LoadLinkIcon";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import SubmissionSuccess from "@/components/SubmissionSuccess";
import { supabase } from "@/lib/supabaseClient";
import { isAuthenticatedUser, loginHref } from "@/lib/auth";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type Step = "documents" | "done";

export default function VerifyPage() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [step, setStep] = useState<Step>("documents");
  const [accountCheck,setAccountCheck]=useState<"loading"|"guest"|"ready"|"verified"|"pending"|"unavailable"|"error">("loading");
  const [retry,setRetry]=useState(0);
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
        const {data:{session},error:sessionError}=await supabase.auth.getSession();
        if(sessionError)throw sessionError;
        if(!active)return;
        if(!isAuthenticatedUser(session?.user)){setAccountCheck("guest");return;}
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
        setFullName(String(user.user_metadata?.full_name||user.user_metadata?.name||""));
        setMessage(result.data?.rejection_reason||"");
        setAccountCheck("ready");
      }catch{if(active)setAccountCheck("error");}
    }
    void load();
    return()=>{active=false;};
  },[retry]);

  async function upload(file: File, userId: string, label: string) {
    const ext = file.name.split(".").pop()?.toLowerCase() || "bin";
    const path = `${userId}/${label}-${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("verification-documents").upload(path, file, { upsert: false });
    if (error) throw error;
    return path;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || accountCheck !== "ready") return;
    if(idType==="south_african_id" && !/^\d{13}$/.test(documentNumber)){setMessage("Enter your 13-digit South African ID number.");return;}
    if(idType==="passport" && (!/^[A-Z0-9]{4,20}$/.test(documentNumber)||!/^[A-Z]{2}$/.test(issuer))){setMessage("Enter your passport number and two-letter issuing country code.");return;}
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
      const { error } = await supabase.rpc("loadlink_submit_manual_identity", {
        p_full_name: fullName.trim(),
        p_id_type: idType,
        p_document_number: documentNumber,
        p_issuer: idType==="south_african_id"?"ZA":issuer,
        p_id_path: idPath,
        p_selfie_path: selfiePath,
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
  const input = `mt-2 h-13 w-full rounded-2xl border px-4 text-[15px] font-semibold outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/12 bg-white/[.04] text-white" : "border-black/12 bg-white text-black"}`;


  return (
    <main className={`min-h-screen ${page}`}>
      <SubmissionSuccess open={submissionSuccess} title="Verification sent" />
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

      <section className="mx-auto max-w-3xl px-4 py-7 sm:px-5 md:py-10">
        <h1 className="mb-5 text-2xl font-bold tracking-tight sm:text-3xl">{accountCheck==="verified"?"Identity verified":accountCheck==="pending"?"Verification received":"Verify your identity"}</h1>
        <section className={`rounded-2xl border p-5 sm:p-7 ${surface}`}>
          {accountCheck==="loading"?<p role="status" className="text-sm">Checking your account…</p>:null}
          {accountCheck==="guest"?<><p className="text-sm">Sign in to continue.</p><Link href={loginHref("/verify")} className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Sign in</Link></>:null}
          {accountCheck==="verified"?<><p className="flex items-center gap-2 text-sm font-semibold text-emerald-600"><LoadLinkIcon name="check" size={18}/>Your identity is already verified.</p><Link href="/" className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Continue to LoadLink</Link></>:null}
          {accountCheck==="pending"?<><p className="text-sm leading-6">Your documents are with our team for review. We will notify you if more information is required.</p><Link href="/" className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Continue to LoadLink</Link></>:null}
          {accountCheck==="unavailable"?<><p className="text-sm leading-6">Confirm your account email to continue with identity verification.</p><Link href="/" className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Continue to LoadLink</Link></>:null}
          {accountCheck==="error"?<><p role="alert" className="text-sm">Your account could not be checked.</p><button type="button" onClick={()=>{setAccountCheck("loading");setRetry(v=>v+1)}} className="mt-4 min-h-12 w-full rounded-xl border border-current/20 text-sm font-semibold">Try again</button></>:null}
          <div>
            {accountCheck === "ready" && step === "documents" ? <form onSubmit={submit} className="mt-6 grid gap-5"><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-black">Full legal name<input required className={input} value={fullName} onChange={(event) => setFullName(event.target.value)} /></label><label className="block text-sm font-black">Document type<select className={input} value={idType} onChange={(event) => {setIdType(event.target.value);setDocumentNumber("");setIssuer("");}}><option value="south_african_id">South African ID</option><option value="passport">Passport</option></select></label></div><label className="block text-sm font-semibold">{idType==="south_african_id"?"South African ID number":"Passport number"}<input required className={input} value={documentNumber} onChange={event=>setDocumentNumber(idType==="south_african_id"?event.target.value.replace(/\D/g,"").slice(0,13):event.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,20))} inputMode={idType==="south_african_id"?"numeric":"text"} autoComplete="off" spellCheck={false} maxLength={idType==="south_african_id"?13:20}/></label>{idType==="passport"?<label className="block text-sm font-semibold">Issuing country code<input required className={input} value={issuer} onChange={e=>setIssuer(e.target.value.toUpperCase().replace(/[^A-Z]/g,"").slice(0,2))} placeholder="e.g. ZA" maxLength={2} autoComplete="off"/></label>:null}<p className="text-sm leading-6 opacity-70">Your ID and selfie will be reviewed privately by LoadLink. This is not an automated government identity check.</p><DocumentUpload label="Identity document" required fileName={idFile?.name} disabled={busy} accept="image/jpeg,image/png,image/webp,application/pdf" onFile={setIdFile} /><DocumentUpload label="Clear selfie showing your face" required fileName={selfie?.name} disabled={busy} accept="image/jpeg,image/png,image/webp" hint="Choose JPG, PNG or WEBP" onFile={setSelfie} /><button disabled={busy} className="h-13 w-full rounded-2xl bg-[#f6b800] font-semibold !text-black disabled:opacity-50">{busy ? "Submitting…" : "Submit for verification"}</button>{message ? <p role="status" className="text-sm leading-5">{message}</p> : null}<SensitiveInformationNotice /></form> : null}


          </div>
        </section>

      </section>
    </main>
  );
}
