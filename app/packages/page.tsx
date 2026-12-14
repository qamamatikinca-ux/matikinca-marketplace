"use client";

import DealerSellerClassification from "@/components/DealerSellerClassification";
import { VEHICLE_PLAN_RULES } from "@/lib/vehiclePlanBenefits";
import { useEffect, useMemo, useState } from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import Link from "next/link";
import PlanNavigation from "@/components/PlanNavigation";
import { DEALER_PLAN_BENEFITS } from "@/lib/dealer/access";
import { supabase } from "@/lib/supabaseClient";
import styles from "./Packages.module.css";
import {
  getManualCreditBalance,
  getManualListingProduct,
  startManualListingPayment,
  type ManualCreditBalance,
  type ManualListingProduct,
} from "@/lib/packageAccess";
import {
  getLoadLinkIntelligence,
  getPaystackManagementLink,
  loadLinkHumanError,
  requestLoadLinkPlan,
  startLoadLinkPayment,
  verifyReturnedLoadLinkPayment,
  type LoadLinkIntelligenceState,
} from "@/lib/loadlinkIntelligence";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

import { isManualDailyProduct, MANUAL_DAILY_PRICE_CENTS, MANUAL_DAILY_UNAVAILABLE } from "@/lib/manualPricing";

type SubscriptionPlan = "pro" | "dealer";
type BusyAction = SubscriptionPlan | "manual" | "manage" | "verify" | "test" | "";

const entitledStates = new Set(["active", "trial", "trialing", "grace_period", "cancelled"]);
const paymentStates = new Set(["approved_for_payment", "payment_pending", "payment_failed", "payment_syncing"]);
const manualFallback: ManualListingProduct = {
  code: "manual_listing_credit",
  name: "Daily vehicle listing credit",
  unit_price_cents: MANUAL_DAILY_PRICE_CENTS,
  currency: "ZAR",
  duration_days: 1,
  max_quantity: 100,
};

const planDetails = {
  pro: {
    name: "Pro",
    price: "R399",
    billing: "/ month",
    eyebrow: "Regular",
    description: "For individual owners and operators who advertise vehicles regularly.",
    features: VEHICLE_PLAN_RULES.pro.features,
  },
  dealer: {
    name: "Dealer",
    price: "R2 999",
    billing: "/ month",
    eyebrow: "Dealership",
    description: "For high-volume vehicle owners, fleets and dealerships. Public showroom access requires dealership approval.",
    features: DEALER_PLAN_BENEFITS,
  },
} as const;

function titleCasePlan(plan?: string | null) {
  if (plan === "dealer") return "Dealer";
  if (plan === "pro") return "Pro";
  if (plan === "manual" || plan === "standard") return "Standard";
  return "plan";
}

function money(cents: number) {
  return new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR", minimumFractionDigits: 2 }).format(cents / 100);
}

export default function PackagesPage() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [state, setState] = useState<LoadLinkIntelligenceState | null>(null);
  const [manualProduct, setManualProduct] = useState<ManualListingProduct>(manualFallback);
  const [manualBalance, setManualBalance] = useState<ManualCreditBalance>({ available: 0, reserved: 0, consumed: 0 });
  const [manualDailyReady, setManualDailyReady] = useState(false);
  const [manualQuantity, setManualQuantity] = useState(1);
  const [manualOpen, setManualOpen] = useState(false);
  const [prices, setPrices] = useState<Partial<Record<SubscriptionPlan, number>>>({});
  const [pricesLoading, setPricesLoading] = useState(true);
  const [pricesError, setPricesError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<BusyAction>("");
  const [notice, setNotice] = useState("");
  const [sellerChoice,setSellerChoice]=useState(false);
  const [tester, setTester] = useState(false);

  // The server decides eligibility: knowing an email is not sufficient.
  useEffect(() => {
    let alive = true;
    void supabase.auth.getUser().then(async ({data:{user}}) => {
      if (!user) return;
      const { data, error } = await supabase.rpc("loadlink_test_switch_plan", { p_plan: null });
      if (alive && !error && data && typeof data === "object") setTester((data as {eligible?:boolean}).eligible === true);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    // A previously shipped partner promotion may still be mounted by an older
    // client enhancer. Remove only that exact legacy section, not package content.
    const removeLegacyPartner = () => {
      document.querySelectorAll("h1,h2,h3").forEach((heading) => {
        if (heading.textContent?.trim().toLowerCase() === "become a loadlink partner today.") {
          const section = heading.closest("section,article");
          if (section && section !== document.querySelector("[data-loadlink-packages-page]")) section.remove();
        }
      });
    };
    removeLegacyPartner();
    const handles = [100, 500, 1500, 3500].map(delay => window.setTimeout(removeLegacyPartner, delay));
    return () => handles.forEach(window.clearTimeout);
  }, []);

  const muted = darkMode ? "text-white/55" : "text-black/55";
  const surface = darkMode ? "border-white/10 bg-[#0a0a0a]" : "border-black/10 bg-white";
  const softSurface = darkMode ? "border-white/10 bg-white/[.035]" : "border-black/10 bg-black/[.025]";

  async function refreshAccount() {
    const fresh = await getLoadLinkIntelligence();
    setState(fresh);
    return fresh;
  }

  async function refreshManualBalance() {
    const fresh = await getManualCreditBalance();
    setManualBalance(fresh);
    return fresh;
  }

  useEffect(() => {
    let mounted = true;

    async function load() {
      try {
        const [freshState, product, credits] = await Promise.all([
          getLoadLinkIntelligence(),
          getManualListingProduct().catch(() => null),
          getManualCreditBalance().catch(() => ({ available: 0, reserved: 0, consumed: 0 })),
        ]);
        if (!mounted) return;
        setState(freshState);
        setManualProduct(product || manualFallback);
        setManualDailyReady(isManualDailyProduct(product));
        setManualBalance(credits);
      } catch (error) {
        if (mounted) setNotice(loadLinkHumanError(error, "LoadLink could not read your package status right now."));
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void load();
    const sync = () => void load();
    window.addEventListener("loadlink-account-state-changed", sync);
    return () => {
      mounted = false;
      window.removeEventListener("loadlink-account-state-changed", sync);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    void supabase.from("subscription_plans")
      .select("code,price_cents,currency,billing_interval")
      .eq("is_active", true)
      .in("code", ["pro", "dealer"])
      .then(({ data, error }) => {
        if (!mounted) return;
        const next: Partial<Record<SubscriptionPlan, number>> = {};
        if (!error) {
          for (const row of data || []) {
            const code = String(row.code);
            if ((code === "pro" || code === "dealer") &&
                row.currency === "ZAR" && row.billing_interval === "month" &&
                typeof row.price_cents === "number" && row.price_cents >= 0)
              next[code] = row.price_cents;
          }
        }
        setPrices(next);
        setPricesError(Boolean(error) || next.pro === undefined || next.dealer === undefined);
        setPricesLoading(false);
      });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") !== "return") return;
    const reference = params.get("reference") || params.get("trxref") || "";
    if (!reference) {
      const timer=window.setTimeout(()=>setNotice("LoadLink returned from checkout without a payment reference. Nothing has been activated."),0);
      return ()=>window.clearTimeout(timer);
    }

    let active = true;
    async function verifyReturn() {
      setBusy("verify");
      setNotice("Confirming your payment…");
      try {
        const result = await verifyReturnedLoadLinkPayment(reference) as {
          payment_type?: string;
          result?: { quantity?: number; plan?: string; pending_review?: boolean };
        };
        if (!active) return;
        if (result.result?.pending_review) {
          window.location.replace("/payments/status?reference="+encodeURIComponent(reference)); return;
        }
        if (result.payment_type === "manual_listing_credit") {
          const quantity = Number(result.result?.quantity || 0);
          await refreshManualBalance();
          setNotice(quantity > 0 ? `Payment confirmed. ${quantity} Standard listing ${quantity === 1 ? "credit is" : "credits are"} ready to use.` : "Payment confirmed. Your Standard listing credits are ready to use.");
        } else {
          await refreshAccount();
          setNotice("Payment confirmed. Your LoadLink plan is active.");
        }
        window.history.replaceState({}, "", "/packages");
      } catch (error) {
        if (active) setNotice(loadLinkHumanError(error, "LoadLink is still confirming this payment. Refresh this page to try verification again."));
      } finally {
        if (active) setBusy("");
      }
    }
    void verifyReturn();
    return () => { active = false; };
  }, []);

  const activePlan: SubscriptionPlan | null =
    state?.plan === "dealer" && entitledStates.has(String(state.plan_state))
      ? "dealer"
      : state?.plan === "pro" && entitledStates.has(String(state.plan_state))
        ? "pro"
        : null;

  const pendingPlan: SubscriptionPlan | null =
    state?.plan_request_state === "under_review" && (state.plan_request_plan === "pro" || state.plan_request_plan === "dealer")
      ? state.plan_request_plan
      : null;

  const paymentPlan: SubscriptionPlan | null =
    paymentStates.has(String(state?.plan_request_state)) && (state?.plan_request_plan === "pro" || state?.plan_request_plan === "dealer")
      ? state.plan_request_plan
      : null;

  const manualTotalCents = useMemo(
    () => manualProduct.unit_price_cents * Math.max(1, Math.min(manualProduct.max_quantity, manualQuantity)),
    [manualProduct, manualQuantity],
  );
  const manualCovered = Boolean(activePlan);
  // Everyone can compare all packages. Unavailable actions are disabled, never hidden.
  const showStandard = true;
  const showPro = true;
  const showDealer = true;
  const manualDisabled = Boolean(loading || busy || pendingPlan || manualCovered || !manualDailyReady);

  async function managePlan() {
    if (busy) return;
    setBusy("manage");
    setNotice("");
    try {
      const response = await getPaystackManagementLink();
      window.location.assign(response.link);
    } catch (error) {
      setNotice(loadLinkHumanError(error, "Plan management is not available right now."));
    } finally {
      setBusy("");
    }
  }

  async function actSubscription(plan: SubscriptionPlan) {
    if (busy) return;
    setBusy(plan);
    setNotice("");
    try {
      const fresh = await refreshAccount();
      if (!fresh.authenticated) {
        window.location.assign(`/login?returnTo=${encodeURIComponent("/packages")}`);
        return;
      }
      if (["blocked", "suspended"].includes(String(fresh.account_status))) {
        setNotice(fresh.account_reason || "This account cannot request a plan right now.");
        return;
      }
      if(plan==="dealer"&&!fresh.seller_kind){setSellerChoice(true);return;}
      if(plan==="dealer"&&fresh.seller_kind==="dealership"){const {data:ctx,error}=await supabase.rpc("loadlink_get_my_dealer_context");if(error)throw error;if(!ctx||ctx.verification_status!=="approved"){window.location.assign("/dealer/apply");return;}}
      const freshPending = fresh.plan_request_state === "under_review" && (fresh.plan_request_plan === "pro" || fresh.plan_request_plan === "dealer")
        ? fresh.plan_request_plan
        : null;
      if (freshPending) {
        setNotice(freshPending === plan
          ? `Your ${titleCasePlan(plan)} request is already under review.`
          : `Your ${titleCasePlan(freshPending)} request is already under review. Finish that request before choosing another plan.`);
        return;
      }
      const sameRequest = fresh.plan_request_plan === plan && Boolean(fresh.plan_request_id);
      if (sameRequest && paymentStates.has(String(fresh.plan_request_state)) && fresh.plan_request_id) {
        const payment = await startLoadLinkPayment(fresh.plan_request_id);
        window.location.assign(payment.authorization_url);
        return;
      }
      if (fresh.plan === "dealer" && entitledStates.has(String(fresh.plan_state))) {
        if (plan === "dealer") await managePlan();
        else setNotice("Pro is already included in your Dealer plan.");
        return;
      }
      if (fresh.plan === plan && entitledStates.has(String(fresh.plan_state))) {
        await managePlan();
        return;
      }
      const result = (await requestLoadLinkPlan(plan)) as { message?: string } | null;
      setNotice(result?.message || "Your request has been received. LoadLink will notify you when it is ready.");
      await refreshAccount();
    } catch (error) {
      setNotice(loadLinkHumanError(error, "LoadLink could not submit that plan request right now."));
    } finally {
      setBusy("");
    }
  }

  async function switchTestPackage(plan: "standard" | "pro" | "dealer") {
    if (!tester || busy) return;
    setBusy("test");
    setNotice("");
    try {
      const { data, error } = await supabase.rpc("loadlink_test_switch_plan", { p_plan: plan });
      if (error || !data || (data as { eligible?: boolean }).eligible !== true) throw error || new Error("Test package access was denied.");
      await Promise.all([refreshAccount(), refreshManualBalance()]);
      window.dispatchEvent(new Event("loadlink-account-state-changed"));
      setNotice(`Testing access switched to ${titleCasePlan(plan)}. This change is restricted to this account and is not a purchase.`);
    } catch (error) {
      setNotice(loadLinkHumanError(error, "The test package could not be changed."));
    } finally {
      setBusy("");
    }
  }

  async function payManual() {
    if (busy) return;
    setBusy("manual");
    setNotice("");
    try {
      const fresh = await refreshAccount();
      if (!fresh.authenticated) {
        window.location.assign(`/login?returnTo=${encodeURIComponent("/packages")}`);
        return;
      }
      if (["blocked", "suspended"].includes(String(fresh.account_status))) {
        setNotice(fresh.account_reason || "This account cannot start a payment right now.");
        return;
      }
      if (fresh.plan_request_state === "under_review") {
        setNotice(`Your ${titleCasePlan(fresh.plan_request_plan)} request is already under review. Finish that request before choosing Standard.`);
        return;
      }
      if ((fresh.plan === "pro" || fresh.plan === "dealer") && entitledStates.has(String(fresh.plan_state))) {
        setNotice(`Vehicle advertising is already included in your ${titleCasePlan(fresh.plan)} plan.`);
        return;
      }

      const product = await getManualListingProduct();
      if (!isManualDailyProduct(product)) throw new Error(MANUAL_DAILY_UNAVAILABLE);
      setManualProduct(product);
      const quantity = Math.max(1, Math.min(product.max_quantity, manualQuantity));
      const expectedTotal = product.unit_price_cents * quantity;
      const payment = await startManualListingPayment(quantity);
      if (
        payment.quantity !== quantity ||
        payment.unit_price_cents !== product.unit_price_cents ||
        payment.duration_days !== product.duration_days ||
        payment.amount_cents !== expectedTotal ||
        payment.currency !== "ZAR"
      ) {
        throw new Error("LoadLink stopped checkout because the Standard listing total did not reconcile.");
      }
      window.location.assign(payment.authorization_url);
    } catch (error) {
      setNotice(loadLinkHumanError(error, "LoadLink could not start Standard payment right now."));
    } finally {
      setBusy("");
    }
  }

  function subscriptionButtonLabel(plan: SubscriptionPlan) {
    if (busy === plan || (busy === "manage" && activePlan === plan)) return "Working…";
    if (activePlan === plan) return plan==="dealer"&&state?.seller_kind==="dealership"?"Manage dealership package":`Manage ${titleCasePlan(plan)}`;
    if (activePlan === "dealer" && plan === "pro") return "Included with Dealer";
    if (pendingPlan === plan) return "Under review";
    if (pendingPlan && pendingPlan !== plan) return "Request already in review";
    if (paymentPlan === plan) return "Continue payment";
    if (activePlan === "pro" && plan === "dealer") return "Upgrade to Dealer";
    return `Get ${titleCasePlan(plan)} plan`;
  }

  function subscriptionDisabled(plan: SubscriptionPlan) {
    if (Boolean(busy)) return true;
    if (activePlan === "dealer" && plan === "pro") return true;
    if (prices[plan] === undefined && activePlan !== plan && paymentPlan !== plan) return true;
    if (Boolean(pendingPlan)) return true;
    return false;
  }

  function changeManualQuantity(next: number) {
    setManualQuantity(Math.max(1, Math.min(manualProduct.max_quantity, Math.trunc(next) || 1)));
  }

  return (
    <main
      data-loadlink-packages-page="20261031"
      data-theme={darkMode ? "dark" : "light"}
      className={`${styles.page} ${darkMode ? "bg-[#080808] text-white" : "bg-[#f7f7f7] text-[#171717]"}`}
    >
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

      <div className={`${styles.container} mx-auto w-full max-w-6xl px-4 pb-[calc(48px+env(safe-area-inset-bottom))] pt-7 sm:px-6 md:pt-10`}>
        <header className="max-w-3xl">
          <h1 className="mt-3 text-[38px] font-black leading-[.98] tracking-[-.055em] sm:text-[52px] md:text-[62px]">Packages</h1>
          <p className={`mt-4 max-w-2xl text-[14px] font-semibold leading-6 sm:text-[15px] ${muted}`}>
            {activePlan ? "View your package and available upgrades." : "Choose how you want to list. Every price and benefit is shown before you pay."}
          </p>
          <PlanNavigation active="packages" />
        </header>

        {!loading && state?.authenticated ? (
          <section className={`mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[20px] border px-5 py-4 ${softSurface}`} aria-label="Your current package">
            <div>
              <p className={`text-[10px] font-bold uppercase tracking-[.1em] ${muted}`}>Your current package</p>
              <h2 className="mt-1 text-lg font-bold">{activePlan ? titleCasePlan(activePlan) : "No active subscription"}</h2>
              <p className={`mt-1 text-[11px] leading-5 ${muted}`}>Your confirmed plan determines which features are unlocked.</p>
            </div>
            <Link href="/packages/manage" className={`inline-flex min-h-11 items-center justify-center rounded-full border px-5 text-xs font-bold ${darkMode ? "border-white/15" : "border-black/15"}`}>View my plan</Link>
          </section>
        ) : null}

        {pricesError ? <p role="status" className={styles.pricingNotice}>Some subscription prices could not be confirmed. New requests are paused until pricing is available.</p> : null}

        {loading ? (
          <section className={`mt-7 rounded-[24px] border p-5 ${softSurface}`} aria-label="Loading plan status">
            <div className="h-3 w-24 animate-pulse rounded-full bg-current/10" />
            <div className="mt-3 h-6 w-52 animate-pulse rounded-full bg-current/10" />
          </section>
        ) : pendingPlan ? (
          <section className={`mt-7 rounded-[24px] border p-5 sm:p-6 ${surface}`} aria-live="polite">
            <p className={`text-[10px] font-black uppercase tracking-[.14em] ${muted}`}>Request in review</p>
            <h2 className="mt-1 text-xl font-black tracking-[-.035em]">Your {titleCasePlan(pendingPlan)} request is already with LoadLink.</h2>
            <p className={`mt-2 text-xs font-semibold leading-5 ${muted}`}>You do not need to submit it again. This page will update when the request moves forward.</p>
          </section>
        ) : paymentPlan ? (
          <section className={`mt-7 rounded-[24px] border p-5 sm:p-6 ${surface}`} aria-live="polite">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className={`text-[10px] font-black uppercase tracking-[.14em] ${muted}`}>Ready for payment</p>
                <h2 className="mt-1 text-xl font-black tracking-[-.035em]">Your {titleCasePlan(paymentPlan)} request can continue.</h2>
              </div>
              <button type="button" onClick={() => void actSubscription(paymentPlan)} disabled={Boolean(busy)} className="h-12 rounded-xl bg-[#f6b800] px-5 text-sm font-black text-black transition active:scale-[.99] disabled:opacity-45">Continue payment</button>
            </div>
          </section>
        ) : null}

        {sellerChoice ? <div className="mt-5"><DealerSellerClassification darkMode={darkMode} onCancel={()=>setSellerChoice(false)} onSaved={()=>{setSellerChoice(false);void actSubscription("dealer");}} /></div> : null}
        {notice ? <div className={`mt-4 rounded-2xl border px-4 py-3 text-[12px] font-bold leading-5 ${softSurface}`} role="status" aria-live="polite">{notice}</div> : null}

        {tester ? <section className={`mt-5 rounded-[20px] border p-4 ${surface}`} aria-label="Internal package testing controls">
          <div>
            <h2 className="text-sm font-bold">Test packages</h2>
            <p className={`mt-1 text-xs ${muted}`}>Restricted to this account · No charges or expiry</p>
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {(["standard","pro","dealer"] as const).map(plan => <button key={plan} type="button" onClick={() => void switchTestPackage(plan)} disabled={Boolean(busy)} aria-pressed={(activePlan || "standard") === plan} className={`min-h-11 rounded-full border px-2 text-xs font-bold transition active:scale-[.98] disabled:opacity-50 ${(activePlan || "standard") === plan ? "border-[#f6b800] bg-[#f6b800] text-black" : darkMode ? "border-white/20 bg-[#181818] text-white" : "border-black/15 bg-white text-black"}`}>{busy === "test" ? "Updating…" : titleCasePlan(plan)}</button>)}
          </div>
        </section> : null}

        <section className={`${styles.planGrid} mt-6 grid gap-4 lg:grid-cols-3`} aria-label="LoadLink plans">
          {showStandard ? <article className={`${styles.planCard} flex min-w-0 flex-col rounded-[18px] border p-5 sm:p-6 ${surface}`}>
            <div>
              <h2 className="mt-2 text-[30px] font-black tracking-[-.05em]">Standard</h2><p className={`mt-1 text-xs font-semibold ${muted}`}>Best for occasional vehicle listings</p>
              <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span className="text-[36px] font-bold leading-none tracking-[-.04em]">{manualDailyReady ? money(manualProduct.unit_price_cents).replace(",00", "") : loading ? "Checking…" : "Unavailable"}</span>
                <span className={`text-xs font-extrabold ${muted}`}>per vehicle / active day</span>
              </div>
              <p className={`mt-3 text-xs leading-5 ${muted}`}>Pay only for the active listing days you need.</p>
            </div>

            <div className="my-4 h-px bg-current/10" />
            <ul className="grid gap-3">
              {["Up to 5 vehicle listings a month", "2 photos on each listing", "R14 per active vehicle per day", "50 messages per day"].map((feature) => (
                <li key={feature} className="flex gap-3 text-[12px] font-semibold leading-5"><span className={`mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full ${darkMode ? "bg-white/45" : "bg-black/35"}`} /><span>{feature}</span></li>
              ))}
            </ul>

            {manualBalance.available > 0 ? (
              <div className={`mt-5 rounded-2xl border px-4 py-3 ${softSurface}`}>
                <p className="text-sm font-black">{manualBalance.available} credit{manualBalance.available === 1 ? "" : "s"} ready</p>
                
                <button type="button" onClick={() => window.location.assign("/list-your-vehicle")} className="mt-3 text-[11px] font-black underline decoration-[#f6b800] decoration-2 underline-offset-4">List a vehicle</button>
              </div>
            ) : null}

            <div className="mt-auto pt-6">
              {!loading && !manualDailyReady ? <p className={`mb-3 text-xs leading-5 ${muted}`} role="status">{MANUAL_DAILY_UNAVAILABLE}</p> : null}
              {!manualOpen ? (
                <button type="button" onClick={() => setManualOpen(true)} disabled={manualDisabled} className={`h-12 w-full rounded-full text-sm font-black transition active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-45 ${darkMode ? "border border-white/15" : "border border-black/15"}`}>
                  {loading ? "Checking daily pricing…" : manualCovered ? `Included with ${titleCasePlan(activePlan)}` : pendingPlan ? "Request already in review" : !manualDailyReady ? "Payments temporarily unavailable" : "Buy daily credits"}
                </button>
              ) : (
                <div className={`rounded-2xl border p-4 ${softSurface}`}>
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-black">Daily listing credits</p>
                      <p className={`mt-1 text-[10px] font-semibold ${muted}`}>{money(manualProduct.unit_price_cents)} per active day</p>
                    </div>
                    <div className="flex h-11 items-center overflow-hidden rounded-xl border border-current/15" aria-label="Manual listing quantity">
                      <button type="button" aria-label="Decrease quantity" onClick={() => changeManualQuantity(manualQuantity - 1)} disabled={manualQuantity <= 1 || Boolean(busy)} className="h-full w-11 text-lg font-black disabled:opacity-30">−</button>
                      <input aria-label="Manual listing quantity" type="number" inputMode="numeric" min={1} max={manualProduct.max_quantity} value={manualQuantity} onChange={(event) => changeManualQuantity(Number(event.target.value))} className={`h-full w-14 border-x border-current/15 bg-transparent text-center text-sm font-black outline-none ${darkMode ? "text-white" : "text-black"}`} />
                      <button type="button" aria-label="Increase quantity" onClick={() => changeManualQuantity(manualQuantity + 1)} disabled={manualQuantity >= manualProduct.max_quantity || Boolean(busy)} className="h-full w-11 text-lg font-black disabled:opacity-30">+</button>
                    </div>
                  </div>

                  <dl className="mt-4 grid gap-2 border-t border-current/10 pt-4 text-[11px] font-semibold">
                    <div className="flex justify-between gap-4"><dt className={muted}>Quantity</dt><dd className="font-black">{manualQuantity}</dd></div>
                    <div className="flex justify-between gap-4"><dt className={muted}>Price per active day</dt><dd className="font-black">{money(manualProduct.unit_price_cents)}</dd></div>
                    <div className="flex justify-between gap-4"><dt className={muted}>Duration</dt><dd className="font-black">1 active day per credit</dd></div>
                    <div className="mt-1 flex justify-between gap-4 border-t border-current/10 pt-3"><dt className="font-black">Total</dt><dd className="text-base font-black">{money(manualTotalCents)}</dd></div>
                  </dl>

                  
                  <button type="button" onClick={() => void payManual()} disabled={!manualDailyReady || busy === "manual" || busy === "verify"} className="mt-4 h-11 w-full rounded-xl bg-[#f6b800] text-sm font-black text-black transition active:scale-[.99] disabled:opacity-45">{busy === "manual" ? "Opening payment…" : `Continue to payment · ${money(manualTotalCents)}`}</button>
                  <button type="button" onClick={() => setManualOpen(false)} disabled={Boolean(busy)} className={`mt-3 w-full py-1 text-[11px] font-black ${muted}`}>Cancel</button>
                </div>
              )}
            </div>
          </article> : null}

          {(["pro", "dealer"] as const).filter(plan => plan === "dealer" ? showDealer : showPro).map((plan) => {
            const details = planDetails[plan];
            const isPro = plan === "pro";
            return (
              <article id={`${plan}-package`} key={plan} className={`${styles.planCard} relative flex min-w-0 flex-col rounded-[22px] border p-5 sm:p-6 ${surface}`}>
                <div className="flex items-center justify-between gap-3"><h2 className="text-[30px] font-bold tracking-tight">{details.name}</h2>{activePlan === plan ? <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${darkMode ? "border-white/20" : "border-black/15"}`}>Current plan</span> : null}</div>
                <div className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1"><span className="text-[36px] font-bold leading-none tracking-[-.04em]">{prices[plan] !== undefined ? money(prices[plan]!).replace(",00", "") : pricesLoading ? "Checking…" : "Unavailable"}</span><span className={`text-xs font-extrabold ${muted}`}>{details.billing}</span></div>
                <p className={`mt-3 text-xs leading-5 ${muted}`}>{details.description}</p>
                <div className="my-5 h-px bg-current/10" />
                <h3 className="mb-3 text-[12px] font-bold">Included with {details.name}</h3>
                <ul className="grid gap-2.5">{details.features.slice(0, 4).map((feature) => <li key={feature} className="flex gap-3 text-[12px] leading-5"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#f6b800]" /><span>{feature}</span></li>)}</ul>
                <details className="mt-4 rounded-xl border border-current/10 px-3 py-3" id={plan + "-benefits"}>
                  <summary className="cursor-pointer text-[12px] font-semibold">View every benefit ({details.features.length})</summary>
                  <ul className="mt-4 grid gap-2.5 border-t border-current/10 pt-3">{details.features.map((feature) => <li key={feature} className="flex gap-3 text-[12px] leading-5"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#f6b800]" /><span>{feature}</span></li>)}</ul>
                </details>
                {activePlan !== plan && !(activePlan === "dealer" && plan === "pro") ? <p className={`mt-5 text-[11px] font-semibold leading-5 ${muted}`}>Get the {details.name} plan to access these benefits.</p> : null}
                <div className="mt-auto pt-6">
              {tester && activePlan === plan
                  ? <a href={plan === "dealer" ? "/dealer" : "/packages/manage"} className="flex h-12 w-full items-center justify-center rounded-full border border-[#f6b800] bg-[#f6b800] px-4 text-sm font-bold text-black">{plan === "dealer" ? "Open Dealer Centre" : "View package allowances"}</a>
                  : <button type="button" onClick={() => activePlan === plan ? void managePlan() : void actSubscription(plan)} disabled={subscriptionDisabled(plan)} className={`h-12 w-full rounded-full text-sm font-bold transition active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-45 ${isPro || (activePlan === "pro" && plan === "dealer") ? "bg-[#f6b800] text-black" : darkMode ? "border border-white/15" : "border border-black/15"}`}>{subscriptionButtonLabel(plan)}</button>}</div>
              </article>
            );
          })}
        </section>


      </div>
    </main>
  );
}
