"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isAuthenticatedUser, safeNextPath } from "@/lib/auth";
import { securityCodeVerifiedForSession } from "@/lib/securityCode";
import { supabase } from "@/lib/supabaseClient";

const AUTH_FLOW_PREFIXES = ["/login", "/signup", "/forgot-password", "/reset-password", "/auth/"];

type CodeStatus = { enabled?: boolean };

export default function AuthMfaGate() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!pathname || AUTH_FLOW_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return;
    let active = true;
    let timer: number | undefined;
    let inFlight = false;
    let again = false;

    async function check() {
      const { data: { session } } = await supabase.auth.getSession();
      if (!active || !session || !isAuthenticatedUser(session.user)) return;
      if (securityCodeVerifiedForSession(session)) return;

      const { data, error } = await supabase.rpc("loadlink_security_code_status");
      if (!active || error) return;
      const status = (data || {}) as CodeStatus;

      // The 4-digit code is optional. Only accounts that deliberately enabled it are gated.
      if (!status.enabled) return;

      const next = safeNextPath(`${window.location.pathname}${window.location.search}${window.location.hash}`, "/");
      router.replace(`/auth/mfa?next=${encodeURIComponent(next)}`);
    }

    // Supabase auth callbacks execute under the auth lock. Never call
    // getSession/RPC from inside that callback. Coalesce repeated events.
    const run = async () => {
      if (!active) return;
      if (inFlight) { again = true; return; }
      inFlight = true;
      try { await check(); } catch { /* Next auth/route event retries. */ }
      finally {
        inFlight = false;
        if (active && again) { again = false; schedule(); }
      }
    };
    const schedule = () => {
      if (!active) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), 0);
    };
    schedule();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => schedule());

    return () => {
      active = false;
      window.clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [pathname, router]);

  return null;
}
