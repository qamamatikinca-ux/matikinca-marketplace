"use client";

import NearbyLocationControl from "@/components/NearbyLocationControl";
import {useNearbyListings,useNearbyLocation} from "@/components/NearbyLocationProvider";
import {listingTown} from "@/lib/nearbyDistance";


import WorkListingFilters from "@/components/WorkListingFilters";
import {VEHICLE_OPTIONS} from "@/components/PostingSelect";
import {loadPublicActivityCatalog} from "@/lib/publicActivityCatalog";
import LoadLinkSortControl from "@/components/LoadLinkSortControl";
import DriverVacancyResults from "@/components/DriverVacancyResults";
import ContractListingCard from "@/components/ContractListingCard";
import {formatListingRate} from "@/lib/formatCurrency";


import LoadLinkImage from "@/components/LoadLinkImage";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkPagination from "@/components/LoadLinkPagination";
import MarketplaceSearchInput from "@/components/MarketplaceSearchInput";
import { parseMarketplaceQuery } from "@/lib/loadlinkSearch";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import RequireAuthLink from "@/components/RequireAuthLink";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { flexibleMatch, normaliseSearch } from "@/lib/smartSearch";
import { matchesSouthAfricanLocation } from "@/lib/southAfricaLocations";
import { CONTRACT_TYPES, contractTypeFromDescription } from "@/lib/contractTypes";

type ContractRow = {
  id: string;
  title?: string | null;
  city?: string | null;
  province?: string | null;
  vehicle_group?: string | null;
  rate?: string | null;
  posted_by?: string | null;
  poster_photo?: string | null;
  description?: string | null;
  photos?: string[] | null;
  created_at?: string | null;
  status?: string | null;
  moderation_status?: string | null;
  listing_kind?: string | null;
  expires_at?: string | null;
  work_starts_at?: string | null;
};

type SortMode = "newest" | "starting" | "oldest";
const PAGE_SIZE = 7;
const ALL = "all";

function isContract(row: ContractRow) {
  const kind = String(row.listing_kind || "").toLowerCase();
  if (kind === "contract") return true;
  return /^Listing type:\s*Contract/im.test(String(row.description || ""));
}

function isCurrent(row: ContractRow) {
  if (row.status && row.status !== "active") return false;
  if (row.moderation_status && row.moderation_status !== "approved") return false;
  if (row.expires_at) {
    const expiry = new Date(row.expires_at).getTime();
    if (Number.isFinite(expiry) && expiry <= Date.now()) return false;
  }
  return true;
}

function readMeta(value: string | null | undefined, label: string) {
  return String(value || "").match(new RegExp(`^${label}:\\s*([^\\n]+)`, "im"))?.[1]?.trim() || "";
}

function vehicleNeeded(row: ContractRow) {
  return readMeta(row.description, "Vehicle needed");
}

function startTime(row: ContractRow) {
  const source = row.work_starts_at || readMeta(row.description, "Needed by");
  const parsed = source ? new Date(source).getTime() : Number.POSITIVE_INFINITY;
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

function cleanDescription(value: string | null | undefined) {
  // Metadata belongs in structured listing details, not repeated in the marketplace card.
  const metadata=/^(?:Listing type|Vehicle needed|Needed by|Priority|Company|Contact person|Contact number|Phone|Contract type|Contract duration|Duration|Frequency|Pickup Location|Delivery Location|Cargo Type|Vehicle Required|Load Type|Load requirements):/i;
  return String(value || "").split(/\r?\n/).map(line=>line.trim()).filter(line=>line && !metadata.test(line)).join("\n\n").trim();
}

function posted(value: string | null | undefined) {
  if (!value) return "Posted recently";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Posted recently";
  const diff = Math.max(0, Date.now() - date.getTime());
  const days = Math.floor(diff / 86_400_000);
  if (days < 1) return "Posted today";
  if (days < 30) return `Posted ${days} day${days === 1 ? "" : "s"} ago`;
  return new Intl.DateTimeFormat("en-ZA", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function startLabel(row: ContractRow) {
  const source = row.work_starts_at || readMeta(row.description, "Needed by");
  if (!source) return "Start date in details";
  const date = new Date(source);
  if (!Number.isFinite(date.getTime())) return "Start date in details";
  return `Starts ${new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", year: "numeric" }).format(date)}`;
}

export default function ContractsPage() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [rows, setRows] = useState<ContractRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [group, setGroup] = useState(ALL);
  const [vehicleFilter,setVehicleFilter]=useState("");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params.get("search") || "");
    setCity(params.get("city") || "");
    setGroup(params.get("category") || ALL);
    const sort = params.get("sort");
    if (sort === "oldest" || sort === "starting" || sort === "newest") setSortMode(sort);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadPublicActivityCatalog()
      .then((payload) => {
        if (!active) return;
        setRows((payload as ContractRow[]).filter((row) => isCurrent(row) && isContract(row)));
        setError("");
      })
      .catch((reason) => {
        if (!active) return;
        setRows([]);
        setError(reason instanceof Error ? reason.message : "Contracts could not load.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const categories = useMemo(() => [...CONTRACT_TYPES, ...Array.from(new Set(rows.filter((row) => !contractTypeFromDescription(row.description)).map((row) => String(row.vehicle_group || "").trim()).filter(Boolean))).sort()], [rows]);

  function filterContracts(query:string,city:string,group:string,sortMode:SortMode,vehicleFilter:string) {
    const parsed=parseMarketplaceQuery(query,city,"contract");
    const q=parsed.tokens.join(" ");
    const next = rows.filter((row) => {
      const requested = vehicleNeeded(row);
      const searchable = `${row.title || ""} ${row.city || ""} ${row.vehicle_group || ""} ${requested} ${row.rate || ""} ${row.posted_by || ""} ${cleanDescription(row.description)}`;
      const type = contractTypeFromDescription(row.description);
      const groupMatches = group === ALL || normaliseSearch(type || row.vehicle_group || "") === normaliseSearch(group);
      return (!vehicleFilter||flexibleMatch(requested+" "+row.title+" "+row.description,vehicleFilter)) && (!q || flexibleMatch(searchable, q)) && groupMatches && matchesSouthAfricanLocation(row.city, parsed.location);
    });
    return next.sort((a, b) => {
      if (sortMode === "starting") return startTime(a) - startTime(b);
      const left = new Date(a.created_at || 0).getTime();
      const right = new Date(b.created_at || 0).getTime();
      return sortMode === "oldest" ? left - right : right - left;
    });
  }
  const matchedByFilters=useMemo(()=>filterContracts(query,city,group,sortMode,vehicleFilter),[rows,query,city,group,sortMode,vehicleFilter]);

  const {ordered:filtered,nearest:nearbyFirst,origin:nearbyOrigin}=useNearbyListings(matchedByFilters,listingTown);
  const {setNearest}=useNearbyLocation();
  useEffect(() => setPage(1), [query, city, group, sortMode,vehicleFilter,nearbyFirst,nearbyOrigin]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => { if (page > totalPages) setPage(totalPages); }, [page, totalPages]);
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  function searchContracts() {
    const params = new URLSearchParams();
    if (query.trim()) params.set("search", query.trim());
    if (city.trim()) params.set("city", city.trim());
    if (group !== ALL) params.set("category", group);
    if (sortMode !== "newest") params.set("sort", sortMode);
    window.history.replaceState({}, "", `${window.location.pathname}${params.size ? `?${params.toString()}` : ""}`);
    requestAnimationFrame(() => document.getElementById("matching-contracts")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function clearFilters() {
    setQuery(""); setCity(""); setGroup(ALL);setVehicleFilter(""); setSortMode("newest");
    window.history.replaceState({}, "", window.location.pathname);
  }

  const surface = darkMode ? "border-white/10 bg-[#101010]" : "border-black/10 bg-white";
  const muted = darkMode ? "text-white/52" : "text-black/52";
  const field = "h-12 w-full min-w-0 rounded-xl border border-[#dedede] bg-white px-4 text-base font-semibold text-[#171717] outline-none placeholder:text-[#929292] focus:border-[#f6b800]";
  const hasFilters = Boolean(query.trim() || city.trim() || group !== ALL || vehicleFilter || sortMode !== "newest");

  return (
    <main className={`min-h-screen scroll-smooth ${darkMode ? "bg-black text-white" : "bg-[#f8f8f7] text-black"}`} data-loadlink-contracts-marketplace="contract-search-20260823-restored">
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

      <section className="relative min-h-[78vh] overflow-hidden border-b border-[#f6b800]/40">
        <LoadLinkImage src="/images/contracts-1.jpg" alt="Transport and logistics contracts" className="absolute inset-0 h-full w-full object-cover grayscale" />
        <div className={`absolute inset-0 ${darkMode ? "bg-gradient-to-b from-black/15 via-black/48 to-black" : "bg-gradient-to-b from-black/8 via-black/38 to-[#f8f8f7]"}`} />

        <div className="relative mx-auto flex min-h-[78vh] max-w-5xl flex-col justify-end px-5 pb-[max(32px,calc(env(safe-area-inset-bottom)+24px))] pt-12 md:pt-20">
          <div className="max-w-4xl text-white drop-shadow-[0_4px_16px_rgba(0,0,0,.95)]">
            <p className="text-[11px] font-black uppercase tracking-[.16em] text-white/60">Contracts</p>
            <h1 className="mt-3 text-4xl font-black leading-[1.02] sm:text-5xl tracking-[-.06em] md:text-7xl">Find logistics contracts</h1>
            <p className="mt-4 max-w-2xl text-sm font-medium leading-6 text-white md:text-lg">Search recurring, project and longer-term opportunities by contract scope, equipment category and operating location.</p>
          </div>

          <div data-loadlink-contracts-search-shell className={`loadlink-glass mt-5 rounded-[18px] border p-4 shadow-sm md:p-5 ${darkMode ? "border-white/20 bg-black/72 text-white" : "border-white/55 bg-white/95 text-black"}`}>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block min-w-0">
                <span className={`mb-2 block text-[10px] font-black uppercase tracking-[.15em] ${darkMode ? "text-white/70" : "text-[#70716f]"}`}>Contract or scope</span>
                <MarketplaceSearchInput value={query} onChange={setQuery} onSubmit={searchContracts} scope="contract"
                  darkMode={darkMode} placeholder="Mining, transport, recurring delivery..." ariaLabel="Contract or scope" location={city} />
              </label>
              <label className="relative block min-w-0">
                <span className={`mb-2 block text-[10px] font-black uppercase tracking-[.15em] ${darkMode ? "text-white/70" : "text-[#70716f]"}`}>Location</span>
                <SouthAfricaLocationInput id="loadlink-contract-location" value={city} onChange={setCity}
                  darkMode={darkMode} placeholder="City, town or province" ariaLabel="Contract location" className={field} />
              </label>
              <label className="block min-w-0 md:col-span-2">
                <span className={`mb-2 block text-[10px] font-black uppercase tracking-[.15em] ${darkMode ? "text-white/70" : "text-[#70716f]"}`}>Category</span>
                <select value={group} onChange={event => setGroup(event.target.value)} className={field}
                  aria-label="Contract category" style={{ colorScheme: darkMode?"dark":"light" }}>
                  <option value={ALL}>All contract types</option>
                  {categories.map(item => <option value={item} key={item}>{item}</option>)}
                  <option value="Professional Driver">Professional Driver</option>
                </select>
              </label>
            </div>
            <button type="button" data-ll-primary-search onClick={searchContracts}
              className="mt-4 min-h-12 w-full rounded-xl border border-[#f6b800] bg-[#f6b800] px-7 text-sm font-black uppercase tracking-wide text-black transition active:scale-[.99]">Search contracts</button>
            {hasFilters ? <button type="button" onClick={clearFilters}
              className={`mt-2 min-h-10 rounded-xl border px-4 text-xs font-semibold ${darkMode ? "border-white/15 text-white" : "border-black/15 text-black"}`}>Clear search</button> : null}
          </div>

          <NearbyLocationControl darkMode={darkMode} className="mt-3" />
          <div className="mt-5 grid max-w-xl gap-3 sm:grid-cols-2">
            <RequireAuthLink href="/contracts/post" className="flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] px-4 text-xs font-black uppercase tracking-[.08em] text-black">Post contract</RequireAuthLink>
            <RequireAuthLink href="/my-posts" className="flex min-h-12 items-center justify-center rounded-xl border border-white/35 bg-black/80 px-4 text-xs font-black uppercase tracking-[.08em] text-white">My posts</RequireAuthLink>
          </div>
        </div>
      </section>

      <section id="matching-contracts" className="mx-auto max-w-5xl scroll-mt-24 px-5 pb-14 pt-8">
        <div className="mb-6 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <h2 className="text-4xl font-black tracking-[-.05em]">Available contracts</h2>
            <p className={`mt-2 text-xs font-semibold ${muted}`}>{group==="Professional Driver" ? "Professional driver contract opportunities" : loading ? "Loading current contracts…" : `${filtered.length} current ${filtered.length === 1 ? "contract" : "contracts"}`}</p>
          </div>
          <div className="flex items-center gap-2"><LoadLinkSortControl darkMode={darkMode} value={nearbyFirst?"nearby":sortMode} onChange={(value) => {if(value==="nearby"){setNearest(true);}else{setNearest(false);setSortMode(value as SortMode);}}} options={[...(nearbyOrigin?[{value:"nearby",label:"Nearest first"}]:[]),{ value: "newest", label: "Newest first" }, { value: "starting", label: "Starting soonest" }, { value: "oldest", label: "Oldest first" }]} />{group!=="Professional Driver"?<WorkListingFilters darkMode={darkMode} value={{category:group===ALL?"":group,vehicle:vehicleFilter,city,keyword:query,sort:sortMode}} categories={categories} vehicles={VEHICLE_OPTIONS} sortOptions={[{value:"newest",label:"Newest first"},{value:"starting",label:"Starting soonest"},{value:"oldest",label:"Oldest first"}]} count={v=>filterContracts(v.keyword,v.city,v.category||ALL,v.sort as SortMode,v.vehicle).length} onApply={v=>{setNearest(false);setGroup(v.category||ALL);setVehicleFilter(v.vehicle);setCity(v.city);setQuery(v.keyword);setSortMode(v.sort as SortMode);setPage(1)}}/>:null}</div>
        </div>

        {error ? <div className="mb-5 rounded-2xl border border-red-500/40 bg-red-500/10 p-4 text-sm font-bold text-red-600">{error}</div> : null}

        {group==="Professional Driver" ? (
          <DriverVacancyResults term="contract" keyword={query} city={city} darkMode={darkMode} />
        ) : loading ? (
          <div className="grid gap-5">{Array.from({ length: 3 }).map((_, index) => <div key={index} className={`h-56 animate-pulse rounded-[22px] border ${surface}`} />)}</div>
        ) : visible.length ? (
          <div className="grid gap-5">
            {visible.map(row=><ContractListingCard key={row.id} row={row} darkMode={darkMode}/>)}
          </div>
        ) : (
          <section className={`rounded-[22px] border p-8 text-center ${surface}`}><h2 className="text-xl font-black">No matching contracts</h2><p className={`mt-2 text-sm font-semibold ${muted}`}>Try a broader scope, vehicle category or location. Ordinary jobs remain in the Jobs marketplace.</p>{hasFilters ? <button type="button" onClick={clearFilters} className="mt-5 rounded-xl bg-[#f6b800] px-5 py-3 text-xs font-black text-black">Clear filters</button> : null}</section>
        )}

        {group!=="Professional Driver" && !loading && !error && filtered.length>0 ? <LoadLinkPagination current={page} total={totalPages} onChange={(next)=>{setPage(next);requestAnimationFrame(()=>document.getElementById("matching-contracts")?.scrollIntoView({behavior:"smooth",block:"start"}));}} darkMode={darkMode} label="Contract pages" /> : null}
      </section>
    </main>
  );
}

