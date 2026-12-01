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
  const [last4, setLast4] = useState("");
  const [idFile, setIdFile] = useState<File | null>(null);
  const [selfie, setSelfie] = useState<File | null>(null);
  const [company, setCompany] = useState<File | null>(null);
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
        // Existing server requires a confirmed phone. Do not collect evidence
        // from an account that cannot submit until the future provider is available.
        if(!user.phone_confirmed_at||!user.phone){setAccountCheck("unavailable");return;}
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
    if (!idFile || !selfie) { setMessage("Add your identity document and a clear selfie."); return; }
    setBusy(true); setMessage("");
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!isAuthenticatedUser(user)) throw new Error("Sign in required");
      const existing=await supabase.from("verification_requests").select("status").eq("user_id",user.id).maybeSingle();
      if(existing.error)throw existing.error;
      if(existing.data?.status==="verified"){setAccountCheck("verified");return;}
      if(["pending","under_review"].includes(String(existing.data?.status))){setAccountCheck("pending");return;}
      if(!user.phone_confirmed_at||!user.phone){setAccountCheck("unavailable");return;}
      const [idPath, selfiePath, companyPath] = await Promise.all([
        upload(idFile, user.id, "identity"),
        upload(selfie, user.id, "selfie"),
        company ? upload(company, user.id, "company") : Promise.resolve(null),
      ]);
      const { error } = await supabase.rpc("loadlink_submit_my_verification", {
        p_full_name: fullName.trim(),
        p_id_type: idType,
        p_last4: last4,
        p_id_path: idPath,
        p_selfie_path: selfiePath,
        p_company_path: companyPath,
      });
      if (error) throw error;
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

  const page = darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black";
  const surface = darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white";
  const input = `mt-2 h-13 w-full rounded-2xl border px-4 text-[15px] font-semibold outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/12 bg-white/[.04] text-white" : "border-black/12 bg-[#fffdf8] text-black"}`;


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
          {accountCheck==="unavailable"?<><p className="text-sm leading-6">New identity verification is temporarily unavailable. You can continue browsing LoadLink.</p><Link href="/" className="mt-4 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Continue to LoadLink</Link></>:null}
          {accountCheck==="error"?<><p role="alert" className="text-sm">Your account could not be checked.</p><button type="button" onClick={()=>{setAccountCheck("loading");setRetry(v=>v+1)}} className="mt-4 min-h-12 w-full rounded-xl border border-current/20 text-sm font-semibold">Try again</button></>:null}
          <div>
            {accountCheck === "ready" && step === "documents" ? <form onSubmit={submit} className="mt-6 grid gap-5"><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-black">Full legal name<input required className={input} value={fullName} onChange={(event) => setFullName(event.target.value)} /></label><label className="block text-sm font-black">Document type<select className={input} value={idType} onChange={(event) => setIdType(event.target.value)}><option value="south_african_id">South African ID</option><option value="passport">Passport</option></select></label></div><label className="block text-sm font-black">Last four digits of ID or passport<input required className={input} value={last4} onChange={(event) => setLast4(event.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" maxLength={4} /></label><DocumentUpload label="Identity document" required fileName={idFile?.name} disabled={busy} accept="image/jpeg,image/png,image/webp,application/pdf" onFile={setIdFile} /><DocumentUpload label="Clear selfie showing your face" required fileName={selfie?.name} disabled={busy} accept="image/jpeg,image/png,image/webp" hint="Choose JPG, PNG or WEBP" onFile={setSelfie} /><DocumentUpload label="Company registration document" fileName={company?.name} disabled={busy} accept="image/jpeg,image/png,image/webp,application/pdf" onFile={setCompany} /><button disabled={busy} className="h-13 w-full rounded-2xl bg-[#f6b800] font-semibold !text-black disabled:opacity-50">{busy ? "Submitting…" : "Submit for verification"}</button><SensitiveInformationNotice /></form> : null}

            {accountCheck === "ready" && message ? <p role="status" className={`mt-5 rounded-2xl border p-4 text-sm font-semibold leading-6 ${darkMode ? "border-white/10 bg-white/[.03] text-white/68" : "border-black/10 bg-black/[.02] text-black/68"}`}>{message}</p> : null}
          </div>
        </section>

      </section>
    </main>
  );
}
