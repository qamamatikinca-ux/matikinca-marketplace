"use client";

import {useNearbyLocation} from "@/components/NearbyLocationProvider";


import { serviceSearchItem, type ServiceProvider } from "@/lib/serviceProviders";
import {findProviders} from "@/lib/serviceDirectory";
import {loadPublicActivityCatalog} from "@/lib/publicActivityCatalog";
import RequireAuthLink from "@/components/RequireAuthLink";
import MarketplaceSearchInput from "@/components/MarketplaceSearchInput";
import { rememberSearchInterest } from "@/lib/searchInterests";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import LoadLinkDealerUpdateRail20260822 from "@/components/LoadLinkDealerUpdateRail20260822";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import {
  type DealerSearchRow,
  type DriverSearchRow,
  type DriverVacancySearchRow,
  driverVacancyToSearchResult,
  type ListingSearchRow,
  type SearchResult,
  type SearchScope,
  dealerToSearchResult,
  driverToSearchResult,
  isCurrentListing,
  listingToSearchResult,
  loadLinkSitePages,
  placeholderForScope,
  searchScopes,
  routeForScope,
} from "@/lib/loadlinkSearch";

function searchResultsRoute(scope: SearchScope, query: string, location: string) {
  if(scope==="service")return routeForScope(scope,query,location);
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (location.trim()) params.set("location", location.trim());
  if (scope !== "all") params.set("category", scope);
  const value = params.toString();
  return `/search${value ? `?${value}` : ""}`;
}

export default function MarketplaceDiscovery({ darkMode }: { darkMode: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const {origin,enableDevice,setNearest,error:nearbyError}=useNearbyLocation();
  const [location, setLocation] = useState("");
  const [scope, setScope] = useState<SearchScope>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const [searchActivated, setSearchActivated] = useState(false);
  const [liveListings, setLiveListings] = useState<ListingSearchRow[]>([]);
  const [liveDrivers, setLiveDrivers] = useState<DriverSearchRow[]>([]);
  const [liveDealers, setLiveDealers] = useState<DealerSearchRow[]>([]);
  const [liveProviders,setLiveProviders]=useState<ServiceProvider[]>([]);
  const [liveVacancies,setLiveVacancies]=useState<DriverVacancySearchRow[]>([]);
  const fabWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;

    // Show each category as soon as its response arrives instead of waiting for
    // the slowest of three independent data sources.
    const controller = new AbortController();
    const requests = [
      loadPublicActivityCatalog().then(data=>{if(active)setLiveListings((data as ListingSearchRow[]).filter(isCurrentListing));}),
      ...(searchActivated ? [fetch("/api/phase2/public-drivers?limit=50&offset=0", { cache: "default", signal: controller.signal })
        .then((response) => {
          if (!response.ok) throw new Error("Drivers unavailable");
          return response.json();
        })
        .then((data) => {
          if (active) setLiveDrivers((data.drivers || []) as DriverSearchRow[]);
        }),
      (isSupabaseConfigured
        ? supabase
            .from("public_dealership_profiles")
            .select("id,slug,name,short_bio,business_description,physical_location")
            .order("created_at", { ascending: false })
            .limit(40)
        : Promise.resolve({ data: [], error: null }))
        .then((result) => {
          if (active && !result.error) setLiveDealers((result.data || []) as unknown as DealerSearchRow[]);
        }),
        findProviders({limit:100}).then(data=>{if(active)setLiveProviders(data);}),
        (isSupabaseConfigured ? supabase.from("driver_vacancies").select("id,listing_term,title,company_name,city,province,employment_type,licence_code,requires_prdp,vehicle_type,pay_terms,description").eq("status","open").order("created_at",{ascending:false}).limit(100) : Promise.resolve({data:[],error:null})).then(result=>{if(active&&!result.error)setLiveVacancies((result.data||[]) as DriverVacancySearchRow[]);})
        ] : []),
    ];
    void Promise.allSettled(requests);

    return () => {
      active = false;
      controller.abort();
    };
  }, [searchActivated]);

  useEffect(() => {
    function closeMenus(event: MouseEvent | TouchEvent) {
      const target = event.target as Node;
      if (!fabWrapperRef.current?.contains(target)) setFabOpen(false);
    }

    document.addEventListener("mousedown", closeMenus);
    document.addEventListener("touchstart", closeMenus);
    return () => {
      document.removeEventListener("mousedown", closeMenus);
      document.removeEventListener("touchstart", closeMenus);
    };
  }, []);

  const allSearchItems = useMemo<SearchResult[]>(
    () => [
      ...liveListings.map(listingToSearchResult),
      ...liveDrivers.map(driverToSearchResult),
      ...liveDealers.map(dealerToSearchResult),
      ...liveProviders.map(serviceSearchItem),
      ...liveVacancies.map(driverVacancyToSearchResult),
      ...loadLinkSitePages,
    ],
    [liveDealers, liveDrivers, liveListings, liveProviders, liveVacancies],
  );

  const visibleScopes = useMemo(
    () => searchScopes.filter((item) => item.value !== "page"),
    [],
  );

  function launchSearch(destination?: string) {
    rememberSearchInterest(query);
    router.push(destination || searchResultsRoute(scope, query, location));
  }

  function chooseScope(value: SearchScope) {
    // Category selection should be instant. Navigate only when the user submits a search.
    setScope(value);
  }

  return (
    <>
      <section
        data-loadlink-home-search-section
        data-theme={darkMode ? "dark" : "light"}
        className={`px-4 py-4 sm:px-5 md:px-12 md:py-6 ${darkMode ? "bg-[#050505] text-white" : "bg-[#f8f8f7] text-black"}`}
      >
        <div className="mx-auto max-w-7xl">
          <LoadLinkDealerUpdateRail20260822 darkMode={darkMode} />

          <div className="no-scrollbar overflow-x-auto py-1" aria-label="Search category">
              <div className="flex min-w-max items-center gap-1.5">
                {visibleScopes.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => chooseScope(item.value)}
                    data-loadlink-quick-scope="true"
                    aria-pressed={scope === item.value}
                    className={`h-9 shrink-0 rounded-[11px] border px-3 text-[12px] font-semibold transition-colors duration-100 active:scale-[.98] ${
                      scope === item.value
                        ? "border-[#f6b800] bg-[#f6b800] text-black"
                        : darkMode
                          ? "border-white/14 bg-white/[.025] text-white/72"
                          : "border-black/10 bg-white text-black/64"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

          <div className="mt-3 max-w-5xl">
            
            <div
              data-loadlink-autotrader-search="true"
              className={`rounded-[18px] border p-2.5 shadow-[0_10px_28px_rgba(0,0,0,.07)] ${
                darkMode ? "border-white/12 bg-[#0d0d0d]" : "border-black/10 bg-white"
              }`}
            >
              <MarketplaceSearchInput id="loadlink-marketplace-search" value={query} onChange={setQuery} onSubmit={()=>launchSearch()}
                scope={scope} darkMode={darkMode} placeholder={placeholderForScope(scope)} inventory={allSearchItems} location={location}
                onFocus={()=>setSearchActivated(true)} onOpenResult={launchSearch} />

              <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                <button
                  type="button"
                  onClick={() => setFiltersOpen((value) => !value)}
                  aria-expanded={filtersOpen}
                  className={`flex h-11 min-w-0 items-center gap-2 rounded-[12px] border px-3 text-left text-[12px] font-semibold ${
                    darkMode ? "border-white/10 bg-white/[.035] text-white/75" : "border-black/10 bg-white text-black/65"
                  }`}
                >
                  <FilterIcon />
                  <span className="truncate">{location || "Filters"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => launchSearch()}
                  className="h-11 shrink-0 rounded-[12px] bg-[#f6b800] px-4 text-[12px] font-semibold text-black transition active:scale-[.985] sm:px-5"
                >
                  {scope==="service"?"Find providers":"Search"}
                </button>
              </div>

              {filtersOpen ? (
                <div className="mt-2" data-loadlink-home-location>
                  <SouthAfricaLocationInput
                    id="loadlink-marketplace-location"
                    value={location}
                    onChange={setLocation}
                    onNearMe={()=>{setLocation("");setNearest(true);if(!origin)void enableDevice();}}
                    darkMode={darkMode}
                    placeholder="City, town or province"
                    ariaLabel="South African city, town or province"
                    className={`h-11 w-full rounded-[12px] border px-3 text-base font-medium outline-none transition focus:border-[#f6b800] ${
                      darkMode
                        ? "border-white/10 bg-[#171717] text-white placeholder:text-white/38"
                        : "border-black/10 bg-[#fafafa] text-black placeholder:text-black/38"
                    }`}
                  />
                </div>
              ) : null}
            </div>
            {nearbyError?<p role="status" className="mt-2 text-xs">{nearbyError} <a href="/location-settings" className="underline">Choose a town</a></p>:null}
          </div>
        </div>
      </section>

      {mounted ? createPortal(<div ref={fabWrapperRef} data-loadlink-quick-post="true" className="fixed flex flex-col items-end gap-2">
        {fabOpen ? (
          <div className={`w-64 max-w-[calc(100vw-40px)] overflow-hidden rounded-[20px] border shadow-xl ${darkMode ? "border-white/13 bg-[#151515] text-white" : "border-black/[.08] bg-white text-black"}`}>
            <RequireAuthLink href="/jobs/list" onAuthenticatedClick={() => setFabOpen(false)} className="block border-b border-black/10 px-4 py-3.5 text-sm font-black">Post a job</RequireAuthLink>
            <RequireAuthLink href="/list-your-vehicle" onAuthenticatedClick={() => setFabOpen(false)} className="block border-b border-black/10 px-4 py-3.5 text-sm font-black">List a vehicle</RequireAuthLink>
            <RequireAuthLink href="/services/manage" onAuthenticatedClick={() => setFabOpen(false)} className="block border-b border-black/10 px-4 py-3.5 text-sm font-black">List a service</RequireAuthLink>
            <RequireAuthLink href="/jobs/list?type=contract" onAuthenticatedClick={() => setFabOpen(false)} className="block px-4 py-3.5 text-sm font-black">Post a contract</RequireAuthLink>
          </div>
        ) : null}
        <button type="button" onClick={() => setFabOpen((value) => !value)} aria-label="Open posting menu" aria-expanded={fabOpen} className="flex h-14 w-14 items-center justify-center rounded-full border border-black bg-[#f6b800] text-black shadow-2xl"><PlusIcon open={fabOpen} /></button>
      </div>, document.body) : null}
    </>
  );
}

function SearchIcon() {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.2" stroke="currentColor" strokeWidth="2" /><path d="m15.2 15.2 4.5 4.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
}

function FilterIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
}

function ArrowIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className="shrink-0" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function PlusIcon({ open }: { open: boolean }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" className={open ? "rotate-45" : ""} aria-hidden="true"><path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" /></svg>;
}

export function VerifiedBadge() {
  return <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-current/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-current"><CheckIcon />Verified</span>;
}

function CheckIcon() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 12 4 4L19 6" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}


