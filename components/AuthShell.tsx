"use client";

import type { ReactNode } from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

export default function AuthShell({
  title,
  description,
  children,
  footer,
  recoveryLocked=false,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  status?: string;
  recoveryLocked?: boolean;
}) {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const page = darkMode ? "bg-[#050505] text-white" : "bg-[#f4efe3] text-black";
  const card = darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white";
  const muted = darkMode ? "text-white/52" : "text-black/52";

  return (
    <main className={`relative min-h-screen ${page}`} data-loadlink-recovery-locked={recoveryLocked?"true":undefined}>
      {recoveryLocked ? <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden"><div className="absolute inset-0 bg-[#f6b800]/5 backdrop-blur-xl"/><img src="/images/loadlink-app-icon-192.png" alt="" className="absolute left-1/2 top-8 h-20 w-20 -translate-x-1/2 opacity-30 blur-[8px]"/></div> : <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />}

      <section className="relative mx-auto flex min-h-[calc(100vh-80px)] max-w-xl items-center px-4 py-8 sm:px-6 md:py-12">
        <div className={`w-full overflow-hidden rounded-[28px] border shadow-[0_18px_55px_rgba(0,0,0,.07)] ${card}`}>
          <div className="p-5 sm:p-7 md:p-8">
            <div className="mb-6">{recoveryLocked?<div className="mb-5 flex items-center gap-3"><img src="/images/loadlink-app-icon-192.png" alt="LoadLink" width={44} height={44} className="rounded-xl"/><span className="text-xs font-semibold tracking-wide opacity-70">Secure account recovery</span></div>:null}
              <h1 className="text-3xl font-black tracking-[-.04em] sm:text-[40px]">{title}</h1>
              {description ? <p className={`mt-2 max-w-xl text-sm font-semibold leading-6 ${muted}`}>{description}</p> : null}
            </div>
            {children}
            {footer ? <div className={`mt-7 border-t pt-5 text-center text-sm ${darkMode ? "border-white/10 text-white/52" : "border-black/10 text-black/52"}`}>{footer}</div> : null}
          </div>
        </div>
      </section>
    </main>
  );
}
