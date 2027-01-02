"use client";

import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkLoading from "@/components/LoadLinkLoading";

import { scopeVehicleDraft, readVehicleDraft, readVehicleWizardStep, hasVehicleDraft, clearVehicleDraft } from "@/lib/vehicleDraft";
import { getVehicleListingAccess } from "@/lib/packageAccess";
import { getLoadLinkIntelligence } from "@/lib/loadlinkIntelligence";
import { getFreshAuthenticatedUser } from "@/lib/reliableSupabase";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";


// Loading the vehicle marketplace should not download the full posting wizard.
const LegacyVehicleListingPage = dynamic(() => import("./LegacyVehicleListingPage"), {
  ssr: false,
  loading: () => <ListingSetupStatus label="Preparing your listing" />,
});
const VehicleMarketplaceHub = dynamic(() => import("@/components/VehicleMarketplaceHub"), {
  ssr: false,
  loading: () => <div className="mx-auto max-w-5xl px-4 py-8" aria-label="Loading vehicles" />,
});

type EntryMode = "vehicle" | "mobile-unit" | "";
type ListingPackage = "standard" | "pro" | "dealer";
type DealerPostingGate = "review" | "setup" | "changes" | "classification" | null;

const entitledPlanStates = new Set(["active", "trial", "trialing", "grace_period", "cancelled"]);

function ListingSetupStatus({label}:{label:string}){return <><span className="sr-only" role="status">{label}</span><LoadLinkLoading/></>}
export default function ListYourVehiclePage(){return <Suspense fallback={<ListingSetupStatus label="Opening marketplace"/>}><ListingEntryPage/></Suspense>}
function ListingEntryPage() {
  const queryKey=useSearchParams().toString();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [booted, setBooted] = useState(false);
  const [browseOnly,setBrowseOnly]=useState(false);
  const [entryMode, setEntryMode] = useState<EntryMode>("");
  const [dealershipRoute, setDealershipRoute] = useState(false);
  const [entryReady, setEntryReady] = useState(false);
  const [entryError, setEntryError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [initialPackage, setInitialPackage] = useState<ListingPackage>("standard");
  const [draftDecision, setDraftDecision] = useState<"resume" | "fresh">("fresh");
  const [dealerPostingGate, setDealerPostingGate] = useState<DealerPostingGate>(null);
  const page = darkMode ? "bg-black text-white" : "bg-[#f8f9fa] text-black";

  useEffect(() => {
    const sync = () => {const url = new URL(window.location.href);
    setBrowseOnly(url.searchParams.get("view")==="marketplace" || /^#vehicle-marketplace(?:-|$)/.test(url.hash));
    const requested = url.searchParams.get("entry");
    const mode: EntryMode = requested === "vehicle" || requested === "mobile-unit" ? requested : "";
    // Read the browser entry URL once on mount; this is not derived React state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEntryMode(mode);
    setEntryReady(false);
    setDealerPostingGate(null);

    if (!mode) {
      setDealershipRoute(false);
      for (const key of ["plan", "smart", "dealership"]) url.searchParams.delete(key);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    } else {
      setDealershipRoute(Boolean(url.searchParams.get("dealership")));
    }
    setBooted(true);setEntryError(false);
    if(mode) void import("./LegacyVehicleListingPage");
    }; sync();
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  }, [queryKey]);

  function openEntry(mode: Exclude<EntryMode,"">){
    void import("./LegacyVehicleListingPage");
    window.history.pushState(window.history.state,"",`/list-your-vehicle?entry=${mode}#listing-form`);window.scrollTo({top:0,behavior:"auto"});
    setEntryReady(false);setEntryError(false);setDealerPostingGate(null);setDealershipRoute(false);setDraftDecision("fresh");setEntryMode(mode);
  }
  useEffect(() => {
    if (!booted || dealershipRoute || !entryMode) return;
    let cancelled = false;

    async function prepare() {
      const user = await getFreshAuthenticatedUser();
      if (cancelled) return;
      if (!user) {
        window.location.replace(`/login?returnTo=${encodeURIComponent(`/list-your-vehicle?entry=${entryMode}#listing-form`)}`);
        return;
      }

      if (cancelled) return;
      scopeVehicleDraft(user.id,entryMode as Exclude<EntryMode,"">);
      setDraftDecision(hasVehicleDraft(readVehicleDraft(user.id,entryMode as Exclude<EntryMode,"">)) ? "resume" : "fresh");
      let packageType: ListingPackage = "standard";
      try {
        const [access, intelligence] = await Promise.all([
          getVehicleListingAccess(),
          getLoadLinkIntelligence(),
        ]);
        packageType = access.plan === "dealer" ? "dealer" : access.plan === "pro" ? "pro" : "standard";
        if (
          intelligence?.plan === "dealer" &&
          entitledPlanStates.has(String(intelligence.plan_state)) &&
          !intelligence.capabilities.can_post_vehicle
        ) {
          const gate: DealerPostingGate = !intelligence.seller_kind ? "classification" : !intelligence.dealer_profile_id
            ? "setup"
            : /rejected|changes/i.test(String(intelligence.dealer_status))
              ? "changes"
              : "review";
          if (!cancelled) {
            setDealerPostingGate(gate);
            setEntryReady(true);
          }
          return;
        }
      } catch {if(!cancelled)setEntryError(true);return;}

      if(cancelled)return;
      setInitialPackage(packageType);
      if (!cancelled) {
        setDealerPostingGate(null);
        setEntryReady(true);
      }
    }

    void prepare().catch(()=>{if(!cancelled){setEntryError(true);setEntryReady(false);}});
    return () => { cancelled = true; };
  }, [booted, dealershipRoute, entryMode, retry, queryKey]);


  if (!booted) return <ListingSetupStatus label="Opening vehicle marketplace"/>;
  if (entryMode && dealershipRoute) return <LegacyVehicleListingPage entryMode={entryMode} initialPackage="dealer" resumeDraft={new URLSearchParams(typeof window !== "undefined" ? window.location.search : "").get("resume") === "1"} />;

  if (!entryMode) {
    return (
      <main className={`min-h-screen ${page}`} data-loadlink-vehicle-portal="working-entry-v11">
        <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />
        {!browseOnly?<section className="relative flex min-h-[600px] w-full items-end overflow-hidden bg-black text-white md:min-h-[620px]">
          <Image fill sizes="100vw" loading="eager" fetchPriority="high" src="/images/jobs/jobs-hero-fleet.jpg" alt="LoadLink commercial trucks, trailers and mobile units" className="absolute inset-0 h-full w-full object-cover object-center" />
          <div className="absolute inset-0 bg-gradient-to-b from-black/18 via-black/48 to-black/94" />
          <div className="relative z-10 mx-auto w-full max-w-6xl px-5 pb-10 pt-20 text-center">
            <h1 className="mx-auto max-w-4xl text-[clamp(3rem,12vw,5.7rem)] font-black leading-[.94] tracking-[-.055em]">List your truck, trailer or mobile unit.</h1>
            <p className="mx-auto mt-5 max-w-2xl text-sm font-semibold leading-7 text-white/72 md:text-base">Create a LoadLink listing in a guided flow, or browse commercial stock already on the marketplace.</p>
            <div data-loadlink-vehicle-entry-actions="true" className="mx-auto mt-6 grid w-full max-w-md gap-3">
              <button type="button" data-loadlink-hero-pill="true" data-variant="primary" onClick={() => openEntry("vehicle")} className="flex min-h-14 w-full items-center justify-center rounded-full border border-[#f6b800] bg-[#f6b800] px-6 text-sm font-black uppercase tracking-[.1em] text-black shadow-[0_12px_32px_rgba(0,0,0,.28)] transition active:scale-[.99]">List vehicle</button>
              <button type="button" data-loadlink-hero-pill="true" data-variant="primary" onClick={() => openEntry("mobile-unit")} className="flex min-h-14 w-full items-center justify-center rounded-full border border-[#f6b800] bg-[#f6b800] px-6 text-sm font-black uppercase tracking-[.1em] text-black shadow-[0_12px_32px_rgba(0,0,0,.28)] transition active:scale-[.99]">List mobile unit</button>
              <Link href="/list-your-vehicle?view=marketplace" data-loadlink-hero-pill="true" data-variant="secondary" className="flex min-h-14 w-full items-center justify-center rounded-full border border-white/55 bg-black/80 px-6 text-sm font-black uppercase tracking-[.1em] text-white shadow-[0_12px_32px_rgba(0,0,0,.24)] backdrop-blur transition active:scale-[.99]">Browse marketplace</Link>
            </div>
          </div>
        </section>:null}
        <VehicleMarketplaceHub darkMode={darkMode} />

      </main>
    );
  }

  if (!entryReady && !entryError) return <ListingSetupStatus label="Checking listing access"/>;
  if (!entryReady) {
    return <main className={`min-h-screen ${page}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><section className="mx-auto max-w-3xl px-5 pt-7"><Link href="/list-your-vehicle" className="text-sm underline">Back to marketplace</Link><h1 className="mt-4 text-2xl font-bold">{entryMode==="mobile-unit"?"List a mobile unit":"List a vehicle"}</h1><p className="mt-2 text-sm opacity-70">{entryMode==="mobile-unit"?"Kitchens, cold rooms, toilets, clinics, offices and other portable units.":"Trucks, trailers, bakkies and vans."}</p>{entryError?<div role="alert" className="mt-5"><p>We could not check your account. Your draft is safe.</p><button type="button" onClick={()=>{setEntryError(false);setRetry(v=>v+1)}} className="mt-3 rounded-lg bg-[#eeb939] px-5 py-3 font-semibold text-black">Try again</button></div>:<ListingSetupStatus label="Checking listing access"/>}</section></main>;
  }

  if (dealerPostingGate) {
    const title = dealerPostingGate === "classification" ? "Choose your seller type" : dealerPostingGate === "setup"
      ? "Set up your dealership before posting."
      : dealerPostingGate === "changes"
        ? "Your dealership needs changes before stock can go live."
        : "Your dealership is being reviewed.";
    const detail = dealerPostingGate === "classification" ? "Choose whether you sell your own vehicles, operate a fleet or represent a dealership." : dealerPostingGate === "setup"
      ? "Complete your dealership information before publishing stock."
      : dealerPostingGate === "changes"
        ? "Open Dealer to review the changes required before publishing stock."
        : "Stock publishing stays locked until the dealership is approved in Control Centre.";

    return (
      <main className={`min-h-screen ${page}`}>
        <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />
        <section className="mx-auto w-full max-w-3xl px-4 py-10">
          <div className={`rounded-[24px] border p-6 ${darkMode ? "border-white/10 bg-[#080808]" : "border-black/10 bg-white"}`}>
            <p className="text-[10px] font-bold uppercase tracking-[.14em] opacity-45">Posting status</p>
            <h1 className="mt-3 text-[38px] font-black leading-[1.02] tracking-[-.055em]">{title}</h1>
            <p className="mt-4 text-sm font-semibold leading-6 opacity-55">{detail}</p>
            <div className="mt-7 grid gap-3 sm:grid-cols-2">
              <Link href="/list-your-vehicle#vehicle-marketplace" className="flex min-h-[54px] items-center justify-center rounded-full bg-[#f6b800] px-5 text-xs font-black text-black">Browse marketplace</Link>
              <Link href="/dealer" className="flex min-h-[54px] items-center justify-center rounded-full border border-[#f6b800] px-5 text-xs font-black text-[#f6b800]">{dealerPostingGate==="classification"?"Choose seller type":"Open Dealer"}</Link>
            </div>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className={page} data-loadlink-vehicle-listing-shell="working-guided-flow-v11">
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />
      
      <section className="mx-auto max-w-5xl px-4 pt-5 sm:px-6">
        <Link href="/list-your-vehicle" className="text-xs font-semibold opacity-70">‹ Listing marketplace</Link>
        <h1 className="mt-3 text-2xl font-bold">{entryMode==="mobile-unit"?"List a mobile unit":"List a vehicle"}</h1>
        <p className="mt-1 text-sm opacity-70">{entryMode==="mobile-unit"?"Describe your unit, its capacity and equipment. Add photos, pricing and availability.":"Choose the vehicle type, confirm its specifications, then add photos and pricing."}</p>
        {draftDecision==="resume"?<div className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${darkMode?"border-white/15":"border-black/10"}`}><span className="min-w-0"><strong>Saved draft resumed</strong><span className="ml-2 opacity-65">Step {readVehicleWizardStep()+1} of 4</span></span><button type="button" className="text-xs font-semibold underline" onClick={()=>{if(window.confirm("Discard this saved listing and start a new one?")){clearVehicleDraft();setDraftDecision("fresh");}}}>Start new</button></div>:null}
      </section>
      <div id="listing-form" className="scroll-mt-36"><LegacyVehicleListingPage key={entryMode+"-"+draftDecision} entryMode={entryMode} initialPackage={initialPackage} resumeDraft={draftDecision==="resume"} embedded /></div>
      <style jsx global>{`
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] #vehicle-listing-form {
          padding-bottom: max(118px, calc(env(safe-area-inset-bottom) + 94px)) !important;
        }
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] #vehicle-listing-form > section[hidden] {
          display: none !important;
        }
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] #vehicle-listing-form > section[data-loadlink-wizard-active="true"] {
          scroll-margin-top: 178px;
        }
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] #vehicle-listing-form > section[data-loadlink-wizard-step="1"] {
          border-radius: 24px !important;
          box-shadow: 0 18px 55px rgba(0,0,0,.08);
        }
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] input,
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] select,
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] textarea {
          font-size: 16px !important;
          font-family: inherit !important;
        }
        [data-loadlink-vehicle-listing-shell="working-guided-flow-v11"] select {
          -webkit-appearance: auto !important;
          appearance: auto !important;
          border-radius: 10px !important;
          padding-right: 1rem !important;
          background-image: none !important;
        }
      `}</style>
    </main>
  );
}
