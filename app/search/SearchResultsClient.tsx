"use client";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {findProviders} from "@/lib/serviceDirectory";
import {serviceSearchItem,type ServiceProvider} from "@/lib/serviceProviders";
import SmartSearchIcon from "@/components/SmartSearchIcon";
import { readSearchInterests, rememberSearchInterest } from "@/lib/searchInterests";
import { searchTokens } from "@/lib/smartSearch";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import LoadLinkPagination from "@/components/LoadLinkPagination";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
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
  filterAndRankResults,
  inferSearchScope,
  isCurrentListing,
  listingScope,
  listingToSearchResult,
  loadLinkSitePages,
  placeholderForScope,
  scopeLabel,
  searchScopes,
  routeForScope,
} from "@/lib/loadlinkSearch";

const RESULTS_PER_PAGE = 7;

// Reuse only public search data for 25 seconds; never cache personal account records.
const publicSearchCache = new Map<string, { until: number; promise: Promise<unknown> }>();
function cachedPublicSearch<T>(key: string, load: () => Promise<T>): Promise<T> {
  const previous = publicSearchCache.get(key);
  if (previous && previous.until > Date.now()) return previous.promise as Promise<T>;
  const promise = load().catch(error => {
    if (publicSearchCache.get(key)?.promise === promise) publicSearchCache.delete(key);
    throw error;
  });
  publicSearchCache.set(key, { until: Date.now() + 25_000, promise });
  return promise;
}

function searchResultsRoute(scope: SearchScope, query: string, location: string) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (location.trim()) params.set("location", location.trim());
  if (scope !== "all") params.set("category", scope);
  const value = params.toString();
  return `/search${value ? `?${value}` : ""}`;
}

export default function SearchResultsClient() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const router = useRouter();
  const params = useSearchParams();

  const query = params.get("q") || "";
  const location = params.get("location") || "";
  const requestedScope = params.get("category") as SearchScope | null;
  const scope: SearchScope = ["job", "contract", "asset", "driver", "dealer", "service", "page"].includes(requestedScope || "")
    ? requestedScope!
    : "all";

  const [input, setInput] = useState(query);
  const [place, setPlace] = useState(location);
  const [filtersOpen, setFiltersOpen] = useState(Boolean(location));
  const [vehicleYearFrom, setVehicleYearFrom] = useState("");
  const [vehicleYearTo, setVehicleYearTo] = useState("");
  const [vehicleMaximumPrice, setVehicleMaximumPrice] = useState("");
  const [vehicleMaximumKm, setVehicleMaximumKm] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(true);
  const [sourceFailures, setSourceFailures] = useState(0);
  const [listings, setListings] = useState<ListingSearchRow[]>([]);
  const [drivers, setDrivers] = useState<DriverSearchRow[]>([]);
  const [vacancies,setVacancies]=useState<DriverVacancySearchRow[]>([]);
  const [providers,setProviders]=useState<ServiceProvider[]>([]);
  const [dealers, setDealers] = useState<DealerSearchRow[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [smartInfoOpen, setSmartInfoOpen] = useState(false);
  const [interests, setInterests] = useState<string[]>([]);
  const [interpretation, setInterpretation] = useState<{source:"ai"|"local";query:string;scope:SearchScope;location:string;summary:string}|null>(null);
  const [interpreting, setInterpreting] = useState(false);
  useEffect(() => {
    if(query.trim().length<3){setInterpretation(null);setInterpreting(false);return}
    const controller=new AbortController();setInterpretation(null);setInterpreting(true);
    fetch("/api/loadlink-ai/search",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({query,location}),signal:controller.signal,cache:"no-store"})
      .then(async response=>{if(!response.ok)throw new Error("Unavailable");return response.json()})
      .then(data=>{if(!controller.signal.aborted&&data?.source==="ai")setInterpretation(data)})
      .catch(()=>undefined).finally(()=>{if(!controller.signal.aborted)setInterpreting(false)});
    return ()=>controller.abort();
  },[query,location]);

  useEffect(() => {
    if (query.trim()) rememberSearchInterest(query);
    let active = true;
    // Run URL synchronisation after effect setup, avoiding cascading renders.
    queueMicrotask(() => {
      if (!active) return;
      setInterests(readSearchInterests());
      setInput(query);
      setPlace(location);
      setFiltersOpen(Boolean(location));
      setCurrentPage(1);
    });
    return () => { active = false; };
  }, [location, query, scope]);

  useEffect(() => {
    let active = true;
    const wantListings = ["all", "job", "contract", "asset"].includes(scope);
    const wantDrivers = scope === "all" || scope === "driver";
    const wantServices = scope==="all"||scope==="service";
    const wantDealers = scope === "all" || scope === "dealer";
    const wantVacancies=["all","job","contract"].includes(scope);
    let remaining = Number(wantListings) + Number(wantDrivers) + Number(wantServices)+Number(wantDealers)+Number(wantVacancies);
    const done = () => {
      remaining -= 1;
      if (active && remaining <= 0) {
        setLoading(false);
        setLoadingMore(false);
      }
    };
    const failed = () => { if (active) setSourceFailures(count => count + 1); };

    // Only fetch data for the chosen tab. All searches query each public category.
    // Persisted public results use short-lived request deduplication.
    queueMicrotask(() => {
      if (!active) return;
      setLoading(remaining > 0);
      setLoadingMore(remaining > 0);
      setSourceFailures(0);
      if (!wantListings) setListings([]);
      if (!wantDrivers) setDrivers([]);
      if (!wantVacancies) setVacancies([]);
      if (!wantServices) setProviders([]);
      if (!wantDealers) setDealers([]);
    });

    if (wantListings) {
      void cachedPublicSearch("listings", async () => {
        const response = await fetch("/api/job-listings", { cache: "default" });
        if (!response.ok) throw new Error("Listings request failed");
        return (await response.json()) as { rows?: ListingSearchRow[] };
      }).then(data => {
        if (!active) return;
        setListings((data.rows || []).filter(isCurrentListing));
        setLoading(false);
      }).catch(failed).finally(done);
    }

    if(wantVacancies){void cachedPublicSearch("driver-vacancies:"+scope,async()=>{if(!isSupabaseConfigured)return [] as DriverVacancySearchRow[];let request=supabase.from("driver_vacancies").select("id,listing_term,title,company_name,city,province,employment_type,licence_code,requires_prdp,vehicle_type,pay_terms,description").eq("status","open");if(scope==="job"||scope==="contract")request=request.eq("listing_term",scope);const {data,error}=await request.order("created_at",{ascending:false}).limit(200);if(error)throw error;return (data||[]) as DriverVacancySearchRow[];}).then(data=>{if(active)setVacancies(data);}).catch(failed).finally(done);}
    if (wantDrivers) {
      const search = searchTokens(query).filter(word => word !== "driver" && word !== "drivers").join(" ");
      const params = new URLSearchParams({ limit: "50", offset: "0" });
      if (search) params.set("search", search);
      const cacheKey = `drivers:${search.toLowerCase()}`;
      void cachedPublicSearch(cacheKey, async () => {
        const response = await fetch(`/api/phase2/public-drivers?${params.toString()}`, { cache: "default" });
        if (!response.ok) throw new Error("Driver search request failed");
        return (await response.json()) as { drivers?: DriverSearchRow[] };
      }).then(data => {
        if (!active) return;
        setDrivers(data.drivers || []);
        setLoading(false);
      }).catch(failed).finally(done);
    }

    if (wantServices) {
      void cachedPublicSearch(JSON.stringify(["services",query,location]),()=>findProviders({query,location,limit:100}))
        .then(data=>{if(active)setProviders(data)}).catch(failed).finally(done);
    }
    if (wantDealers) {
      const dealerTerm = scope === "dealer" ? searchTokens(query).filter(word => !["dealer","dealers","dealership","dealerships"].includes(word)).join(" ").replace(/[%(),]/g, "").slice(0,100) : "";
      const cacheKey = `dealers:${dealerTerm.toLowerCase()}`;
      void cachedPublicSearch(cacheKey, async () => {
        if (!isSupabaseConfigured) return [] as DealerSearchRow[];
        let request = supabase.from("dealership_profiles")
          .select("id,slug,name,short_bio,business_description,physical_location,province,verification_status,is_public")
          .eq("verification_status", "approved").eq("is_public", true);
        if (dealerTerm) request = request.or(
          `name.ilike.%${dealerTerm}%,short_bio.ilike.%${dealerTerm}%,business_description.ilike.%${dealerTerm}%,physical_location.ilike.%${dealerTerm}%,province.ilike.%${dealerTerm}%`
        );
        const { data, error } = await request.order("updated_at", { ascending: false }).limit(50);
        if (error) throw error;
        return (data || []) as DealerSearchRow[];
      }).then(data => {
        if (!active) return;
        setDealers(data);
        setLoading(false);
      }).catch(failed).finally(done);
    }

    return () => { active = false; };
  }, [scope, query, location]);

  const activeQuery = input;
  const activeLocation = place;
  const includeSitePages = useMemo(
    () => scope === "all" && /\b(help|support|settings|packages|messages|notifications|verify|verification|account|profile)\b/i.test(activeQuery),
    [activeQuery, scope],
  );

  const results = useMemo<SearchResult[]>(() => {
    const inventory=[...listings.map(listingToSearchResult),...drivers.map(driverToSearchResult),...vacancies.map(driverVacancyToSearchResult),
      ...dealers.map(dealerToSearchResult),...providers.map(serviceSearchItem),...(includeSitePages?loadLinkSitePages:[])];
    const original=filterAndRankResults(inventory,scope,activeQuery,activeLocation);
    if(interpretation?.source!=="ai" || activeQuery !== query || activeLocation !== location)return original;
    const enhanced=filterAndRankResults(inventory,scope==="all"?interpretation.scope:scope,
      interpretation.query,activeLocation||interpretation.location);
    // Keep exact matches rather than silently discarding them because AI rephrased a search.
    if(!enhanced.length)return original;
    const seen=new Set(enhanced.map(item=>item.id));
    return [...enhanced,...original.filter(item=>!seen.has(item.id))];
  },[providers,dealers,drivers,vacancies,includeSitePages,listings,activeLocation,activeQuery,location,query,scope,interpretation]);

  // The global Vehicles tab filters actual published listings, never AI-generated matches.
  const filteredResults = useMemo(() => {
    if (scope !== "asset" ||
      ![vehicleYearFrom, vehicleYearTo, vehicleMaximumPrice, vehicleMaximumKm].some(value => value.trim())) return results;
    const byId = new Map(listings.map(row => [row.id, row]));
    const meta = (description: string | null | undefined, label: string) => {
      const line = String(description || "").split(/\r?\n/).find(text => text.toLowerCase().startsWith(label.toLowerCase() + ":"));
      return line ? line.slice(label.length + 1).trim() : "";
    };
    const number = (raw: string) => {
      if (!raw.trim()) return null;
      const clean = raw.replace(/[^\d.]/g, "");
      return clean && Number.isFinite(Number(clean)) ? Number(clean) : null;
    };
    const from = number(vehicleYearFrom), to = number(vehicleYearTo),
      maxPrice = number(vehicleMaximumPrice), maxKm = number(vehicleMaximumKm);
    return results.filter(item => {
      if (item.scope !== "asset") return false;
      const row = byId.get(item.id.replace(/^listing-/, ""));
      if (!row) return false;
      const year = number(meta(row.description, "Year"));
      const price = number(meta(row.description, "Sale price") || row.rate || "");
      const km = number(meta(row.description, "Mileage"));
      if (from !== null && (year === null || year < from)) return false;
      if (to !== null && (year === null || year > to)) return false;
      if (maxPrice !== null && (price === null || price > maxPrice)) return false;
      if (maxKm !== null && (km === null || km > maxKm)) return false;
      return true;
    });
  }, [scope, results, listings, vehicleYearFrom, vehicleYearTo, vehicleMaximumPrice, vehicleMaximumKm]);

  // Recommend only actual approved jobs, never generated opportunities.
  const suggestedJobs = useMemo<SearchResult[]>(() => {
    if (loading || (scope !== "asset" && !(scope === "all" && inferSearchScope(activeQuery) === "asset"))) return [];
    const opportunities = listings.filter(row => listingScope(row) === "job").map(listingToSearchResult);
    const hints = [...new Set([activeQuery.trim(), ...interests].filter(Boolean))].slice(0, 5);
    const matched = new Map<string, SearchResult>();
    for (const hint of hints) {
      for (const item of filterAndRankResults(opportunities, "job", hint).slice(0, 8)) {
        if (!matched.has(item.id)) matched.set(item.id, item);
      }
    }
    return [...matched.values()].slice(0, 3);
  }, [interests, listings, loading, activeQuery, scope]);

  const totalPages = Math.max(1, Math.ceil(filteredResults.length / RESULTS_PER_PAGE));
  const visiblePage = Math.min(currentPage, totalPages);
  const paginatedResults = useMemo(() => {
    const start = (visiblePage - 1) * RESULTS_PER_PAGE;
    return filteredResults.slice(start, start + RESULTS_PER_PAGE);
  }, [visiblePage, filteredResults]);

  const visibleScopes = useMemo(
    () => searchScopes.filter((item) => item.value !== "page"),
    [],
  );

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    rememberSearchInterest(input);
    router.push(searchResultsRoute(scope, input, place));
  }

  function chooseScope(nextScope: SearchScope) {
    router.push(searchResultsRoute(nextScope, input, place));
  }

  function changePage(nextPage: number) {
    setCurrentPage(Math.min(totalPages, Math.max(1, nextPage)));
    requestAnimationFrame(() => {
      document.querySelector('[data-loadlink-search-results="true"]')?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  const resultCountLabel = loading ? "Searching…" : `${filteredResults.length} ${filteredResults.length === 1 ? "result" : "results"}${loadingMore ? " so far" : ""}`;
  const surface = darkMode ? "border-white/10 bg-[#0d0d0d]" : "border-black/10 bg-white";
  const muted = darkMode ? "text-[#c7c7c7]" : "text-[#585858]";

  return (
    <main
      data-loadlink-search-page="autotrader-results"
      className={darkMode ? "min-h-screen overflow-x-hidden bg-black text-white" : "min-h-screen overflow-x-hidden bg-[#f7f7f5] text-[#191919]"}
    >
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

      <section className={`border-b ${darkMode ? "border-white/10 bg-[#050505]" : "border-black/10 bg-white"}`}>
        <div className="mx-auto max-w-7xl px-4 py-5 sm:px-5 md:px-8 md:py-7">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className={`text-[11px] font-semibold uppercase tracking-[.1em] ${muted}`}>LoadLink marketplace</p>
              <h1 className="mt-1 text-2xl font-bold tracking-[-.035em] sm:text-3xl">Search LoadLink</h1>
            </div>
            <Link href="/" className={`hidden text-[12px] font-semibold sm:inline ${muted}`}>Back home</Link>
          </div>

          <div className="no-scrollbar mt-4 overflow-x-auto py-1" role="tablist" aria-label="Search LoadLink sections">
            <div className="flex min-w-max items-center gap-1.5">
              {visibleScopes.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  role="tab"
                  aria-selected={scope === item.value}
                  onClick={() => chooseScope(item.value)}
                  className={`min-h-11 shrink-0 rounded-xl border px-4 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#f6b800] ${
                    scope === item.value
                      ? "border-[#f6b800] bg-[#f6b800] text-black"
                      : darkMode
                        ? "border-white/20 bg-[#181818] text-white/90 hover:border-white/35"
                        : "border-black/10 bg-white text-black/64"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={submit} className={`mt-3 rounded-[16px] border p-3 sm:p-4 ${surface}`}>
            <div className={`grid h-[52px] grid-cols-[44px_minmax(0,1fr)_44px] items-center overflow-hidden rounded-[13px] border ${darkMode ? "border-white/10 bg-[#171717]" : "border-black/10 bg-[#fafafa]"}`}>
              <span className={`flex h-full items-center justify-center ${darkMode ? "text-[#f6b800]" : "text-black/45"}`}><SearchIcon /></span>
              <label htmlFor="loadlink-results-search" className="sr-only">Search LoadLink</label>
              <input
                id="loadlink-results-search"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={placeholderForScope(scope)}
                autoComplete="off"
                className={`h-full min-w-0 border-0 bg-transparent px-1 pr-3 text-[15px] font-medium outline-none ${darkMode ? "text-white placeholder:text-white/38" : "text-black placeholder:text-black/38"}`}
              />
              <button type="button" aria-label="About LoadLink Smart Search" aria-expanded={smartInfoOpen}
                onClick={() => setSmartInfoOpen(value => !value)}
                className="flex h-full items-center justify-center focus-visible:outline-2 focus-visible:outline-[#f6b800]">
                <SmartSearchIcon />
              </button>
            </div>
            {smartInfoOpen ? (
              <div role="note" className={`mt-2 rounded-xl border px-4 py-3 ${darkMode ? "border-white/15 bg-[#161719] text-white" : "border-black/10 bg-[#f8f8f8] text-black"}`}>
                <strong className="text-sm font-semibold">Smart Search</strong>
                <p className={`mt-1 text-xs leading-5 ${muted}`}>LoadLink uses AI to interpret natural-language searches when available and matches them to real published listings. No generated or fictional search results.</p>
              </div>
            ) : null}

            <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
              <button
                type="button"
                onClick={() => setFiltersOpen((value) => !value)}
                aria-expanded={filtersOpen}
                className={`flex h-11 min-w-0 items-center gap-2 rounded-[12px] border px-3 text-left text-[12px] font-semibold ${darkMode ? "border-white/20 bg-[#202020] text-white/90" : "border-black/10 bg-white text-black/65"}`}
              >
                <FilterIcon />
                <span className="truncate">{place || "Filters"}</span>
              </button>
              <button type="submit" className="h-11 shrink-0 rounded-[12px] bg-[#f6b800] px-4 text-[12px] font-semibold text-black transition active:scale-[.985] sm:px-5">
                Search
              </button>
            </div>

            {scope === "asset" ? (
              <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Vehicle filters">
                {([
                  ["Year from", vehicleYearFrom, setVehicleYearFrom],
                  ["Year to", vehicleYearTo, setVehicleYearTo],
                  ["Maximum price (R)", vehicleMaximumPrice, setVehicleMaximumPrice],
                  ["Maximum mileage (km)", vehicleMaximumKm, setVehicleMaximumKm],
                ] as Array<[string, string, (value: string) => void]>).map(([label, value, setter]) => (
                  <label key={label} className="block min-w-0 text-xs font-semibold">{label}
                    <input type="number" min="0" value={value} onChange={event => setter(event.target.value)}
                      className={"mt-1.5 h-11 w-full min-w-0 rounded-lg border px-2.5 text-base outline-none focus:border-[#f6b800] " +
                        (darkMode ? "border-white/15 bg-[#171717] text-white" : "border-black/10 bg-white text-[#171717]")} />
                  </label>
                ))}
              </div>
            ) : null}

            {filtersOpen ? (
              <div className="mt-2">
                <SouthAfricaLocationInput
                  id="loadlink-results-location"
                  value={place}
                  onChange={setPlace}
                  darkMode={darkMode}
                  placeholder="City, town or province"
                  ariaLabel="Filter LoadLink search results by South African location"
                  className={`h-11 w-full rounded-[12px] border px-3 text-[14px] font-medium outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/10 bg-[#171717] text-white placeholder:text-white/38" : "border-black/10 bg-[#fafafa] text-black placeholder:text-black/38"}`}
                />
              </div>
            ) : null}
          </form>
        </div>
      </section>

      <section data-loadlink-search-results="true" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-6 sm:px-5 md:px-8 md:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-current/10 pb-4">
          <div>
            <h2 className="text-xl font-black tracking-[-.03em] sm:text-2xl">{scopeLabel(scope)} results</h2>
            <p className={`mt-1 text-[12px] font-semibold ${muted}`}>{resultCountLabel}</p>
            {interpretation?.source==="ai"?<p role="status" className={`mt-2 text-[11px] font-semibold ${darkMode?"text-[#f6b800]":"text-[#8f6600]"}`}>AI search · {interpretation.summary} · Published listings only</p>:interpreting?<p className={`mt-2 text-[11px] ${muted}`}>Interpreting your search…</p>:null}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {scope==="service"||(scope==="all"&&inferSearchScope(activeQuery)==="service")?<Link href={routeForScope("service",activeQuery,activeLocation)} className="flex min-h-11 items-center rounded-full bg-[#f6b800] px-4 text-sm font-bold text-black">Service directory</Link>:null}
            {activeQuery ? <FilterChip label={activeQuery} darkMode={darkMode} /> : null}
            {activeLocation ? <FilterChip label={activeLocation} darkMode={darkMode} /> : null}
          </div>
        </div>

        {sourceFailures > 0 && !loadingMore ? <p role="status" className={`mt-4 rounded-xl border px-4 py-3 text-xs font-medium ${darkMode ? "border-white/20 bg-[#191919] text-white/80" : "border-black/10 bg-white text-black/75"}`}>Some results could not be loaded. Refresh to try again.</p> : null}
        {loading || (!filteredResults.length && loadingMore) ? (
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {[0, 1, 2, 3].map((item) => <div key={item} className={`h-28 animate-pulse rounded-[16px] border ${surface}`} />)}
          </div>
        ) : filteredResults.length ? (
          <>
            <div className="mt-5 grid gap-3 md:grid-cols-2">
              {paginatedResults.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  className={`group grid min-w-0 grid-cols-[46px_minmax(0,1fr)_22px] items-center gap-3 rounded-[16px] border p-3.5 transition ${
                    darkMode ? "border-white/10 bg-[#0d0d0d] hover:bg-[#151515]" : "border-black/10 bg-white hover:border-black/20"
                  }`}
                >
                  <span className={`flex h-11 w-11 items-center justify-center rounded-[12px] ${darkMode ? "bg-white/[.06] text-[#f6b800]" : "bg-black/[.045] text-[#8f6900]"}`}>
                    <ResultIcon scope={item.scope} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-[15px] font-black">{item.label}</span>
                      <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-[.05em] ${darkMode ? "border-white/12 text-white/45" : "border-black/10 text-black/45"}`}>
                        {scopeLabel(item.scope)}
                      </span>
                    </span>
                    <span className={`mt-1 block truncate text-[12px] font-semibold ${muted}`}>{item.meta}</span>
                  </span>
                  <span className={`transition group-hover:translate-x-0.5 ${darkMode ? "text-white/35" : "text-black/35"}`}><ArrowIcon /></span>
                </Link>
              ))}
            </div>
            {filteredResults.length > RESULTS_PER_PAGE ? (
              <LoadLinkPagination current={visiblePage} total={totalPages} onChange={changePage} darkMode={darkMode} label="Search result pages" />
            ) : null}
          </>
        ) : (
          <div className={`mt-5 rounded-[16px] border p-8 text-center ${surface}`}>
            <h2 className="text-lg font-black">No matching public results</h2>
            <p className={`mx-auto mt-2 max-w-md text-sm leading-6 ${muted}`}>Try a broader keyword, remove the location filter, or search All.</p>
          </div>
        )}
        {!loading && suggestedJobs.length > 0 ? (
          <aside className={`mt-8 rounded-[18px] border p-4 sm:p-5 ${surface}`} aria-labelledby="loadlink-related-jobs">
            <h2 id="loadlink-related-jobs" className="text-lg font-semibold">Related transport jobs</h2>
            <p className={`mt-1 text-xs leading-5 ${muted}`}>Based on your vehicle interests and recent searches on this device.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {suggestedJobs.map(job => (
                <Link key={job.id} href={job.href} className={`rounded-xl border p-3 no-underline transition hover:border-[#f6b800] ${darkMode ? "border-white/12 bg-[#171817]" : "border-black/10 bg-[#fafafa]"}`}>
                  <strong className="block line-clamp-2 text-sm font-semibold">{job.label}</strong>
                  <span className={`mt-1 block truncate text-xs ${muted}`}>{job.meta}</span>
                </Link>
              ))}
            </div>
          </aside>
        ) : null}
      </section>
    </main>
  );
}

function FilterChip({ label, darkMode }: { label: string; darkMode: boolean }) {
  return <span className={`rounded-lg border px-2.5 py-1.5 text-[10px] font-semibold ${darkMode ? "border-white/12 bg-white/[.035] text-white/58" : "border-black/10 bg-white text-black/55"}`}>{label}</span>;
}

function SearchIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="1.9"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.1 4.1" strokeLinecap="round" /></svg>;
}

function FilterIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 4v6M8 14v6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;
}

function ArrowIcon() {
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14M14 7l5 5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

function ResultIcon({ scope }: { scope: SearchScope }) {
  if (scope === "service") return <LoadLinkIcon name="spanner" size={19}/>;
  if (scope === "driver") return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="8" r="3" stroke="currentColor" strokeWidth="1.8"/><path d="M5.5 20c.7-4 3-6 6.5-6s5.8 2 6.5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>;
  if (scope === "dealer") return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 10h16v10H4V10Zm2-6h12l2 6H4l2-6Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><path d="M8 20v-5h4v5" stroke="currentColor" strokeWidth="1.8"/></svg>;
  if (scope === "contract") return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 3h8l4 4v14H7V3Z" stroke="currentColor" strokeWidth="1.8"/><path d="M15 3v5h4M10 12h6M10 16h6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>;
  if (scope === "asset") return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 8h11v8H3V8Zm11 3h4l3 3v2h-7v-5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"/><circle cx="7" cy="18" r="2" stroke="currentColor" strokeWidth="1.8"/><circle cx="18" cy="18" r="2" stroke="currentColor" strokeWidth="1.8"/></svg>;
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 5h14v14H5V5Z" stroke="currentColor" strokeWidth="1.8"/><path d="M8 9h8M8 13h8M8 17h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>;
}
