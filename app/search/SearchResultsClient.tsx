"use client";

import NearbyLocationControl, { NearbyDistanceBadge } from "@/components/NearbyLocationControl";
import { useNearbyListings, useNearbyLocation } from "@/components/NearbyLocationProvider";
import "./search-refresh.css";
import { resultTown } from "@/lib/nearbyDistance";


import {LoadLinkFilterTrigger,LoadLinkFilterPanel} from "@/components/LoadLinkFilterControl";
import LoadLinkSortControl from "@/components/LoadLinkSortControl";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {findProviders} from "@/lib/serviceDirectory";
import {serviceSearchItem,type ServiceProvider} from "@/lib/serviceProviders";
import MarketplaceSearchInput from "@/components/MarketplaceSearchInput";
import { readSearchInterests, rememberSearchInterest } from "@/lib/searchInterests";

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
  parseMarketplaceQuery,
  isSiteNavigationSearch,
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [vehicleYearFrom, setVehicleYearFrom] = useState("");
  const [vehicleYearTo, setVehicleYearTo] = useState("");
  const [vehicleMaximumPrice, setVehicleMaximumPrice] = useState("");
  const [vehicleMaximumKm, setVehicleMaximumKm] = useState("");
  const [filterDraft,setFilterDraft]=useState({place:location,yearFrom:"",yearTo:"",price:"",km:""});
  const filterRangeInvalid=Boolean(filterDraft.yearFrom&&filterDraft.yearTo&&Number(filterDraft.yearFrom)>Number(filterDraft.yearTo));
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(true);
  const [sourceFailures, setSourceFailures] = useState<string[]>([]);
  const [retry,setRetry]=useState(0);
  const {origin,setNearest,enableDevice}=useNearbyLocation();
  const [listings, setListings] = useState<ListingSearchRow[]>([]);
  const [drivers, setDrivers] = useState<DriverSearchRow[]>([]);
  const [vacancies,setVacancies]=useState<DriverVacancySearchRow[]>([]);
  const [providers,setProviders]=useState<ServiceProvider[]>([]);
  const [dealers, setDealers] = useState<DealerSearchRow[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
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
      setCurrentPage(1);
    });
    return () => { active = false; };
  }, [location, query, scope]);

  useEffect(() => {
    let active = true;
    const parsed = parseMarketplaceQuery(query,location,scope);
    // An explicit query intent narrows the fetched sources as well as ranking.
    // This saves unrelated directory calls and prevents their errors from
    // interrupting a successful, specifically requested search.
    const requested = scope==="all" && parsed.explicitIntent!=="all" ? parsed.explicitIntent : scope;
    const wantListings = ["all", "job", "contract", "asset"].includes(requested);
    const wantDrivers = requested === "all" || requested === "driver";
    const wantServices = requested==="all"||requested==="service";
    const wantDealers = requested === "all" || requested === "dealer";
    const wantVacancies=["all","job","contract"].includes(requested);
    let remaining = Number(wantListings) + Number(wantDrivers) + Number(wantServices)+Number(wantDealers)+Number(wantVacancies);
    const done = () => {
      remaining -= 1;
      if (active && remaining <= 0) {
        setLoading(false);
        setLoadingMore(false);
      }
    };
    const failed = (name:string) => { if (active) setSourceFailures(names => [...names,name]); };

    // Only fetch data for the chosen tab. All searches query each public category.
    // Persisted public results use short-lived request deduplication.
    queueMicrotask(() => {
      if (!active) return;
      setLoading(remaining > 0);
      setLoadingMore(remaining > 0);
      setSourceFailures([]);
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
      }).catch(()=>failed("Listings")).finally(done);
    }

    if(wantVacancies){void cachedPublicSearch("driver-vacancies:"+scope,async()=>{const response=await fetch("/api/public-driver-vacancies?scope="+encodeURIComponent(scope),{cache:"default"});if(!response.ok)throw new Error("Vacancies unavailable");const data=await response.json();return (data.rows||[]) as DriverVacancySearchRow[];}).then(data=>{if(active)setVacancies(data);}).catch(()=>failed("Driver vacancies")).finally(done);}
    if (wantDrivers) {
      const search = requested==="driver" ? parseMarketplaceQuery(query,location,"driver").tokens.join(" ") : "";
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
      }).catch(()=>failed("Drivers")).finally(done);
    }

    if (wantServices) {
      void findProviders({query:requested==="service"?parsed.terms:"",location:parsed.location,limit:100})
        .then(data=>{if(active)setProviders(data)}).catch(()=>failed("Services")).finally(done);
    }
    if (wantDealers) {
      const dealerTerm = requested === "dealer" ? parsed.tokens.join(" ").replace(/[%(),]/g, "").slice(0,100) : "";
      const cacheKey = `dealers:${dealerTerm.toLowerCase()}`;
      void cachedPublicSearch(cacheKey, async () => {
        if (!isSupabaseConfigured) return [] as DealerSearchRow[];
        let request = supabase.from("loadlink_public_dealerships")
          .select("id,slug,name,short_bio,business_description,physical_location,province,verification_status")
          .eq("verification_status", "approved");
        if (dealerTerm) request = request.or(
          `name.ilike.%${dealerTerm}%,short_bio.ilike.%${dealerTerm}%,business_description.ilike.%${dealerTerm}%,physical_location.ilike.%${dealerTerm}%,province.ilike.%${dealerTerm}%`
        );
        const { data, error } = await request.order("created_at", { ascending: false }).limit(50);
        if (error) throw error;
        return (data || []) as DealerSearchRow[];
      }).then(data => {
        if (!active) return;
        setDealers(data);
        setLoading(false);
      }).catch(()=>failed("Dealerships")).finally(done);
    }

    return () => { active = false; };
  }, [scope, query, location, retry]);

  const activeQuery = input;
  const activeLocation = place;
  const includeSitePages = scope==="page" || (scope==="all" && isSiteNavigationSearch(activeQuery));
  const inventory = useMemo<SearchResult[]>(()=>[...listings.map(listingToSearchResult),...drivers.map(driverToSearchResult),...vacancies.map(driverVacancyToSearchResult),
    ...dealers.map(dealerToSearchResult),...providers.map(serviceSearchItem),...(includeSitePages?loadLinkSitePages:[])],
    [listings,drivers,vacancies,dealers,providers,includeSitePages]);
  const results = useMemo<SearchResult[]>(() => {
    const original=filterAndRankResults(inventory,scope,activeQuery,activeLocation);
    if(interpretation?.source!=="ai" || activeQuery!==query || activeLocation!==location)return original;
    const ranked=filterAndRankResults(original,scope,interpretation.query,activeLocation||interpretation.location);
    // AI may reorder existing valid matches, but never add a listing that fails
    // the original request's locality, category, price or other requirements.
    const seen=new Set(ranked.map(item=>item.id));
    return [...ranked,...original.filter(item=>!seen.has(item.id))];
  },[inventory,activeQuery,activeLocation,scope,query,location,interpretation]);

  // The global Vehicles tab filters actual published listings, never AI-generated matches.
  const relevanceResults = useMemo(() => {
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

  const {ordered:filteredResults,nearest:nearbyFirst,origin:nearbyOrigin}=useNearbyListings(relevanceResults,resultTown);
  useEffect(()=>{setCurrentPage(1);},[nearbyFirst,nearbyOrigin]);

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

  function submitSearch() {
    rememberSearchInterest(input);
    router.push(searchResultsRoute(scope, input, place));
  }

  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); submitSearch(); }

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

  return <main className="llSearchPage" data-theme={darkMode?"dark":"light"} data-loadlink-search-page="marketplace">
    <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/>
    <section className="llSearchHeader"><div className="llSearchWidth">
      <h1>Search marketplace</h1>
      <form onSubmit={submit} className="llSearchForm">
        <div className="llSearchField"><MarketplaceSearchInput id="loadlink-results-search" value={input} onChange={setInput} onSubmit={submitSearch} scope={scope} darkMode={darkMode} placeholder={scope==="all"?"Search LoadLink":placeholderForScope(scope)} inventory={inventory} location={place} onOpenResult={href=>router.push(href)}/></div>
        <button type="submit" className="llSearchSubmit">Search</button>
      </form>
      <div className="llSearchControlRow"><label className="llSearchScopePicker"><span>Category</span><select data-loadlink-native-ui="true" aria-label="Marketplace category" value={scope} onChange={event=>chooseScope(event.target.value as SearchScope)}>{visibleScopes.map(item=><option key={item.value} value={item.value}>{item.label}</option>)}</select></label><NearbyLocationControl darkMode={darkMode}/></div>
      <div className="ll-marketplace-toolbar ll-search-toolbar"><LoadLinkSortControl darkMode={darkMode} value={nearbyFirst?"nearby":"relevance"} onChange={v=>setNearest(v==="nearby")} options={[{value:"relevance",label:"Relevance"},...(origin?[{value:"nearby",label:"Nearest first"}]:[])]}/><LoadLinkFilterTrigger open={filtersOpen} count={[place,vehicleYearFrom,vehicleYearTo,vehicleMaximumPrice,vehicleMaximumKm].filter(Boolean).length} onClick={()=>{setFilterDraft({place,yearFrom:vehicleYearFrom,yearTo:vehicleYearTo,price:vehicleMaximumPrice,km:vehicleMaximumKm});setFiltersOpen(true);}}/></div>
      <LoadLinkFilterPanel open={filtersOpen} onClose={()=>setFiltersOpen(false)} darkMode={darkMode} footer={<><button type="button" className="ll-filter-reset" onClick={()=>setFilterDraft({place:"",yearFrom:"",yearTo:"",price:"",km:""})}>Clear all</button><button type="button" className="ll-filter-apply" disabled={filterRangeInvalid} onClick={()=>{setPlace(filterDraft.place);setVehicleYearFrom(filterDraft.yearFrom);setVehicleYearTo(filterDraft.yearTo);setVehicleMaximumPrice(filterDraft.price);setVehicleMaximumKm(filterDraft.km);setCurrentPage(1);setFiltersOpen(false);if(filterDraft.place)setNearest(false);rememberSearchInterest(input);router.push(searchResultsRoute(scope,input,filterDraft.place));}}>Apply filters</button></>}>
        <div className="ll-filter-field"><span>Location</span><SouthAfricaLocationInput id="loadlink-results-location" value={filterDraft.place} onChange={v=>setFilterDraft(current=>({...current,place:v}))} darkMode={darkMode} placeholder="City, town or province" ariaLabel="Filter by South African location" className="llSearchFilterInput"/></div>
        {scope==="asset"&&<div className="ll-filter-field-grid">{([["Year from","yearFrom"],["Year to","yearTo"],["Maximum price (R)","price"],["Maximum mileage (km)","km"]] as const).map(([label,key])=><label className="ll-filter-field" key={key}><span>{label}</span><input type="number" min="0" inputMode="numeric" value={filterDraft[key]} onChange={e=>setFilterDraft(current=>({...current,[key]:e.target.value}))}/></label>)}</div>}
        {filterRangeInvalid?<p role="alert" className="text-sm text-red-600">The end year cannot precede the start year.</p>:null}
      </LoadLinkFilterPanel>
    </div></section>
    <section data-loadlink-search-results="true" className="llSearchWidth llSearchResults">
      <div className="llSearchResultHead"><h2>{resultCountLabel}</h2>{scope==="service"&&<Link href={routeForScope("service",activeQuery,activeLocation)}>Service directory</Link>}</div>
      {sourceFailures.length>0&&!loadingMore&&<div className="llSearchWarning" role="status"><span>{sourceFailures.join(", ")} unavailable.</span><button onClick={()=>setRetry(v=>v+1)}>Retry</button></div>}
      {loading||(!filteredResults.length&&loadingMore)?<div className="llSearchRows" aria-busy="true">{[0,1,2,3].map(n=><div className="llSearchSkeleton" key={n}/>)}</div>:filteredResults.length?<><div className="llSearchRows">{paginatedResults.map(item=><Link key={item.id} href={item.href} className="llSearchResult"><span className="llSearchIcon">{item.scope==="asset"&&item.image?<img src={item.image} alt="" loading="lazy" onError={event=>{event.currentTarget.style.display="none";}}/>:null}<ResultIcon scope={item.scope}/></span><span className="llSearchResultCopy"><small>{scopeLabel(item.scope)}</small><strong>{item.label}</strong><span>{item.meta.replace(new RegExp("^"+scopeLabel(item.scope)+"\\s*[·•]\\s*","i"),"")}</span><NearbyDistanceBadge place={resultTown(item)}/></span><ArrowIcon/></Link>)}</div>{filteredResults.length>RESULTS_PER_PAGE&&<LoadLinkPagination current={visiblePage} total={totalPages} onChange={changePage} darkMode={darkMode} label="Search result pages"/>}</>:<div className="llSearchEmpty"><h3>No matching results</h3><p>Try a different keyword or change your filters.</p></div>}
      {!loading&&suggestedJobs.length>0&&<aside className="llSearchRelated"><h2>Related transport jobs</h2>{suggestedJobs.map(job=><Link key={job.id} href={job.href}><strong>{job.label}</strong><small>{job.meta}</small></Link>)}</aside>}
    </section>
  </main>;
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




