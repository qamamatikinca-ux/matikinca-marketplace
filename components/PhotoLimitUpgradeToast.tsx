"use client";

import LoadLinkIcon from "@/components/LoadLinkIcon";

import Link from "next/link";
import { useEffect } from "react";

export default function PhotoLimitUpgradeToast({
  open,
  onClose,
  limit = 2,
  plan = "standard",
}: {
  open: boolean;
  onClose: () => void;
  limit?: number;
  plan?: "standard" | "pro" | "dealer";
}) {
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(onClose, 8000);
    return () => window.clearTimeout(timer);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-x-3 bottom-[max(16px,env(safe-area-inset-bottom))] z-[12000] mx-auto max-w-md" role="status" aria-live="polite">
      <div data-loadlink-toast-surface="true" className="loadlink-glass rounded-[22px] border p-4 shadow-[0_20px_60px_rgba(0,0,0,.20)]">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-black text-[#f6b800]">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none">
              <path d="M4 7h16v11H4V7Zm3-3h10v3M8 12h8M12 8v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="ll-toast-title text-sm font-black">{plan === "standard" ? "Standard" : plan === "pro" ? "Pro" : "Dealer"} includes {limit} photos</h2>
            <p className="ll-toast-detail mt-1 text-xs font-semibold leading-5 opacity-60">
              We kept the first {limit} photos. {plan === "dealer" ? "Remove a photo to add another." : "Upgrade for a higher photo allowance."}
            </p>
            <div className="mt-3 flex gap-2">
              <Link href="/packages" className="flex h-10 flex-1 items-center justify-center rounded-[14px] bg-black px-4 text-xs font-black text-white">
                View {plan === "standard" ? "Pro" : plan === "pro" ? "Dealer" : "packages"}
              </Link>
              <button type="button" onClick={onClose} className="h-10 border border-current/15 px-4 text-xs font-black">
                Not now
              </button>
            </div>
          </div>
          <button type="button" onClick={onClose} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-current/15 text-lg opacity-60" aria-label="Dismiss"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-current/10">
          <div className="loadlink-upgrade-toast-timer h-full w-full origin-left bg-[#f6b800]" />
        </div>
      </div>
    </div>
  );
}
