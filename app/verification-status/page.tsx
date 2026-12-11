"use client";

import LoadLinkIcon from "@/components/LoadLinkIcon";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { isAuthenticatedUser, loginHref } from "@/lib/auth";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type Status = "not_started" | "phone_verified" | "pending" | "verified" | "rejected" | "under_review" | "more_information_required";

const STATUS_COPY: Record<Status, { title: string; step: number }> = {
  not_started: { title: "Not started", step: 0 },
  phone_verified: { title: "Phone verified", step: 1 },
  pending: { title: "Awaiting review", step: 2 },
  verified: { title: "Verified", step: 3 },
  under_review: { title: "Under review", step: 2 },
  more_information_required: { title: "More information required", step: 2 },
  rejected: { title: "Update required", step: 2 },
};

export default function VerificationStatusPage() {
  const router = useRouter();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [status, setStatus] = useState<Status>("not_started");
  const [reason, setReason] = useState("");
  const [receipt,setReceipt]=useState<{full_name?:string;phone?:string;id_type?:string;id_number_last4?:string;submitted_at?:string;id_document_path?:string;selfie_path?:string;company_document_path?:string}|null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hasLoadedStatus, setHasLoadedStatus] = useState(false);

  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let active = true;

    async function load() {
      try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!active) return;
      if (!isAuthenticatedUser(session?.user)) {
        setHasLoadedStatus(false);
        setLoading(true);
        router.replace(loginHref("/verification-status"));
        return;
      }
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!active) return;
      if (!isAuthenticatedUser(user)) { router.replace(loginHref("/verification-status")); return; }
      const { data, error: queryError } = await supabase.from("verification_requests").select("status,rejection_reason,full_name,phone,id_type,id_number_last4,submitted_at,id_document_path,selfie_path,company_document_path").eq("user_id", user.id).maybeSingle();
      if (queryError) throw queryError;
      if (!active) return;
      setLoadError("");
      setStatus((data?.status || "not_started") as Status);
      setReason(data?.rejection_reason || "");
      setReceipt(data);
      setHasLoadedStatus(true);
      setLoading(false);
      if (!channel) {
        channel = supabase.channel(`verification-${user.id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "verification_requests", filter: `user_id=eq.${user.id}` }, (payload) => {
          const next = payload.new as { status?: string; rejection_reason?: string | null };
          setStatus((next.status || "not_started") as Status);
          setReason(next.rejection_reason || "");
        }).subscribe();
      }
      } catch { if (active) { setLoadError("Your verification status could not refresh. Any previously loaded status is still shown."); setLoading(false); } }
    }

    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [retry, router]);

  const copy = useMemo(() => STATUS_COPY[status] || { title: "Status unavailable", step: 0 }, [status]);
  const page = darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black";
  const card = darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white";
  const muted = darkMode ? "text-white/52" : "text-black/52";
  const actionLabel = ["pending", "under_review"].includes(status) ? "View submitted details" : ["rejected", "more_information_required"].includes(status) ? "Update verification" : "Start verification";

  return (
    <main className={`min-h-screen ${page}`}>
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

      <section className="mx-auto max-w-3xl px-4 py-7 sm:px-5 md:py-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Verification status</h1>
        {loadError ? <div role="alert" className="mt-4 rounded-xl border border-current/20 p-4 text-sm">{loadError}<button type="button" onClick={() => setRetry(value => value + 1)} className="ml-3 font-bold underline">Retry</button></div> : null}

        <section className={`mt-5 overflow-hidden rounded-xl border ${card}`}>
          <div className="p-5 sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-xl font-bold tracking-tight">{loading ? "Checking…" : loadError && !hasLoadedStatus ? "Status could not refresh" : copy.title}</h2>
                {!loading && hasLoadedStatus && ["pending","under_review"].includes(status) ? <p className={`mt-2 text-sm leading-6 ${muted}`}>Your documents have been received. We’ll notify you when the review is complete.</p> : null}
                {!loading && ["rejected", "more_information_required"].includes(status) && reason ? <p className={`mt-2 max-w-xl text-sm font-semibold leading-6 ${muted}`}>{reason}</p> : null}
              </div>
              {!loading ? (hasLoadedStatus ? <StatusMark status={status} /> : null) : <div className="h-10 w-10 shrink-0 animate-spin rounded-full border-2 border-current/10 border-t-[#f6b800]" />}
            </div>

            {hasLoadedStatus ? <div className={`mt-6 grid grid-cols-3 gap-3 border-t pt-5 ${darkMode ? "border-white/10" : "border-black/10"}`} aria-label="Verification progress">
              {[[1, "Phone"], [2, "Documents"], [3, "Approval"]].map(([number, label], index) => {
                const reached = copy.step >= index + 1 || status === "verified";
                return (
                  <div key={String(label)} className="text-center">
                    <div className={`mx-auto flex h-9 w-9 items-center justify-center rounded-full border text-xs font-black ${reached ? "border-[#f6b800] bg-[#f6b800] text-black" : darkMode ? "border-white/12 text-white/30" : "border-black/12 text-black/30"}`}>{reached ? <LoadLinkIcon name="check" size={16}/> : number}</div>
                    <p className={`mt-2 text-[10px] font-semibold uppercase tracking-[.08em] ${reached ? "opacity-75" : "opacity-35"}`}>{label}</p>
                  </div>
                );
              })}
            </div> : null}

            {!loading && receipt ? <section className="mt-6 border-t border-current/10 pt-5"><h3 className="text-lg font-semibold">Submitted information</h3><dl className="mt-3 divide-y divide-current/10">{[["Full name",receipt.full_name],["Contact number",receipt.phone],["Document type",receipt.id_type==="south_african_id"?"South African ID":receipt.id_type==="passport"?"Passport":receipt.id_type],["Document number",receipt.id_number_last4?"Ending in "+receipt.id_number_last4:null],["Submitted",receipt.submitted_at?new Date(receipt.submitted_at).toLocaleString("en-ZA"):null]].filter(([,v])=>Boolean(v)).map(([label,value])=><div key={label} className="py-3"><dt className="text-sm opacity-70">{label}</dt><dd className="mt-1 text-base break-words">{value}</dd></div>)}</dl><h3 className="mt-4 text-lg font-semibold">Documents received</h3><ul className="mt-2 divide-y divide-current/10">{[["Identity document",receipt.id_document_path],["Selfie",receipt.selfie_path],["Company document",receipt.company_document_path]].filter(([,path])=>Boolean(path)).map(([label])=><li className="flex items-center gap-2 py-3 text-sm" key={label}><LoadLinkIcon name="check" size={18}/>{label}</li>)}</ul><p className="mt-3 text-sm opacity-70">Document numbers are masked for your security. Your files are not shared publicly.</p></section>:null}
            {!loading && hasLoadedStatus && status !== "verified" && !["pending","under_review"].includes(status) ? <Link href="/verify" className="mt-6 flex h-12 items-center justify-center rounded-xl bg-[#f6b800] px-5 text-center text-sm font-semibold text-black">{actionLabel}</Link> : null}
            <Link href="/" className={`mt-3 flex h-11 items-center justify-center rounded-xl border text-sm font-semibold ${darkMode ? "border-white/12 text-white/70" : "border-black/12 text-black/70"}`}>Return home</Link>
          </div>
        </section>
      </section>
    </main>
  );
}

function StatusMark({ status }: { status: Status }) {
  const verified = status === "verified";
  const rejected = status === "rejected";
  return <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-base font-black ${verified ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-500" : rejected ? "border-amber-500/30 bg-amber-500/10 text-amber-500" : "border-current/15 opacity-60"}`}>{verified ? <LoadLinkIcon name="check" size={20}/> : rejected ? "!" : "•"}</div>;
}
