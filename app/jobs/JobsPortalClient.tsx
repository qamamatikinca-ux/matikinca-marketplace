"use client";

import NearbyLocationControl, { NearbyDistanceBadge } from "@/components/NearbyLocationControl";
import {useNearbyListings,useNearbyLocation} from "@/components/NearbyLocationProvider";
import {listingTown} from "@/lib/nearbyDistance";

import ListingHeart from "@/components/ListingHeart";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";

import WorkListingFilters from "@/components/WorkListingFilters";
import {VEHICLE_OPTIONS} from "@/components/PostingSelect";
import {loadPublicActivityCatalog} from "@/lib/publicActivityCatalog";
import LoadLinkSortControl from "@/components/LoadLinkSortControl";
import DriverVacancyResults from "@/components/DriverVacancyResults";
import ContractApplicationDraft from "@/components/ContractApplicationDraft";


import LoadLinkImage from "@/components/LoadLinkImage";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

import LoadLinkIcon from "@/components/LoadLinkIcon";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkSiteFooter20260822 from "@/components/LoadLinkSiteFooter20260822";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import HomeLogoLink from "@/components/HomeLogoLink";
import SiteMenu from "@/components/SiteMenu";
import LoadLinkLoading from "@/components/LoadLinkLoading";
import RecentActivityPanel from "@/components/RecentActivityPanel";
import { VerifiedBadge } from "@/components/MarketplaceDiscovery";
import MarketplaceSearchInput from "@/components/MarketplaceSearchInput";
import { parseMarketplaceQuery } from "@/lib/loadlinkSearch";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { formatListingRate } from "@/lib/formatCurrency";
import AuthStatusButton from "@/components/AuthStatusButton";
import RequireAuthLink from "@/components/RequireAuthLink";
import LoadLinkPagination from "@/components/LoadLinkPagination";
import LoadLinkThemeToggle from "@/components/LoadLinkThemeToggle";
import VehicleFullDetails from "@/components/VehicleFullDetails";
import { isAuthenticatedUser } from "@/lib/auth";
import { recordUserActivity, syncAccountState } from "@/lib/accountState";
import { detectIntent, flexibleMatch } from "@/lib/smartSearch";
import { matchesSouthAfricanLocation, extractSearchLocation } from "@/lib/southAfricaLocations";

type VehicleGroup = "Catering / Event" | "Trucks / Trailers" | "Farming / Mining";
type QuickCategory = "truck" | "event-catering" | "logistics" | "mining-farming" | "";
type PortalFilter = "job" | "contract" | "asset" | "";
type JobSortMode = "needed_soon" | "newest" | "oldest";

type JobListing = {
  id: string;
  title: string;
  city: string;
  province?: string | null;
  group: VehicleGroup;
  rate: string;
  postedBy: string;
  contactNumber: string;
  whatsappNumber?: string;
  posterPhoto?: string;
  description: string;
  photos: string[];
  sponsored: boolean;
  packageType?: "standard" | "pro" | "dealer";
  createdAt?: string;
  viewCount?: number;
  lastViewedAt?: string | null;
  userId?: string | null;
  verified?: boolean;
  listingType?: "job" | "contract" | "asset";
  listingLabel?: string;
  vehicleNeeded?: string;
  neededBy?: string;
  priorityLevel?: "flexible" | "standard" | "urgent";
  listingKind?: string | null;
  dealershipId?: string | null;
};

type JobRow = {
  id: string;
  title: string;
  city: string;
  province?: string | null;
  vehicle_group: string;
  rate: string;
  posted_by: string;
  contact_number: string | null;
  whatsapp_number?: string | null;
  poster_photo?: string | null;
  description: string;
  photos: string[] | null;
  sponsored: boolean | null;
  boost_expires_at?:string|null;
  package_type: string | null;
  created_at: string | null;
  view_count?: number | null;
  last_viewed_at?: string | null;
  user_id?: string | null;
  listing_kind?: string | null;
  dealership_id?: string | null;
};


const vehicleGroups: VehicleGroup[] = ["Catering / Event", "Trucks / Trailers", "Farming / Mining"];

const jobSearchTerms = [
  "Side tipper", "Superlink", "Flat deck", "Tautliner", "Refrigerated truck", "Lowbed", "Dropside truck",
  "Closed truck", "Bakkie", "8 ton truck", "34 ton truck", "Interlink", "Local delivery", "Long-distance load",
  "Cross-border load", "Construction delivery", "Mining transport", "Farming transport", "Refrigerated delivery",
  "Owner-driver job", "Driver job", "Warehouse delivery", "Mobile toilet", "Mobile fridge", "Food truck", "Trailer hire",
];

const searchStopWords = new Set(["a", "an", "and", "available", "find", "for", "in", "job", "jobs", "near", "on", "the", "to"]);

const starterJobs: JobListing[] = [
  {
    id: "demo-1",
    title: "Daily delivery route",
    city: "Johannesburg",
    group: "Trucks / Trailers",
    rate: "From R1 850 / day",
    postedBy: "MoveFast Logistics",
    contactNumber: "010 000 0000",
    description: "Closed truck or bakkie needed for local deliveries. Loading support preferred.",
    photos: ["/images/jobs/job-card-1.jpg", "/images/jobs/job-card-2.jpg", "/images/jobs/job-card-3.jpg"],
    sponsored: true,
    packageType: "standard",
    createdAt: new Date().toISOString(),
    viewCount: 0,
    verified: true,
    listingType: "job",
    listingLabel: "Job",
  },
];

function getListingDetails(description: string) {
  const match = description.match(/^Listing type:\s*([^\n]+)/i);
  const vehicleMatch = description.match(/^Vehicle needed:\s*([^\n]+)/im);
  const neededMatch = description.match(/^Needed by:\s*([^\n]+)/im);
  const priorityMatch = description.match(/^Priority:\s*(flexible|standard|urgent)/im);
  const rawType = match?.[1]?.trim() || "Job";
  const vehicleNeeded = vehicleMatch?.[1]?.trim() || "";
  const neededBy = neededMatch?.[1]?.trim() || "";
  const rawPriority = (priorityMatch?.[1]?.toLowerCase() || "standard") as "flexible" | "standard" | "urgent";
  const cleanDescription = description
    .replace(/^Listing type:\s*[^\n]+\n?/i, "")
    .replace(/^Vehicle needed:\s*[^\n]+\n?/im, "")
    .replace(/^Needed by:\s*[^\n]+\n?/im, "")
    .replace(/^Priority:\s*[^\n]+\n?/im, "")
    .trim();
  const normalised = rawType.toLowerCase();
  const listingType: "job" | "contract" | "asset" = normalised === "contract" ? "contract" : normalised === "job" ? "job" : "asset";
  return { listingType, listingLabel: rawType, vehicleNeeded, neededBy, priorityLevel: rawPriority, cleanDescription };
}

function mapJobRow(row: JobRow, verifiedUsers: Set<string> = new Set()): JobListing {
  const details = getListingDetails(row.description || "");
  return {
    id: row.id,
    title: row.title,
    city: row.city,
    province:row.province,
    group: row.vehicle_group as VehicleGroup,
    rate: formatListingRate(row.rate),
    postedBy: row.posted_by,
    contactNumber: row.contact_number || "No number added",
    whatsappNumber: row.whatsapp_number || row.contact_number || "",
    posterPhoto: row.poster_photo || "",
    description: details.cleanDescription || row.description,
    photos: row.photos && row.photos.length > 0 ? row.photos : ["/images/jobs/job-card-1.jpg"],
    sponsored: Boolean(row.sponsored)&&(!row.boost_expires_at||Date.parse(row.boost_expires_at)>Date.now()),
    packageType: row.package_type === "dealer" ? "dealer" : row.package_type === "pro" ? "pro" : "standard",
    createdAt: row.created_at || undefined,
    viewCount: row.view_count || 0,
    lastViewedAt: row.last_viewed_at || null,
    userId: row.user_id || null,
    verified: Boolean(row.user_id && verifiedUsers.has(row.user_id)),
    listingType: details.listingType,
    listingLabel: details.listingLabel,
    vehicleNeeded: details.vehicleNeeded,
    neededBy: details.neededBy,
    priorityLevel: details.priorityLevel,
    listingKind: row.listing_kind || null,
    dealershipId: row.dealership_id || null,
  };
}

function getDeviceKey() {
  if (typeof window === "undefined") return "";

  const existing = localStorage.getItem("loadlink-device-key");
  if (existing) return existing;

  const key = `${Date.now()}-${Math.random().toString(36).slice(2)}-${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`;
  localStorage.setItem("loadlink-device-key", key);
  return key;
}

function getOwnedJobs(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem("loadlink-owned-job-keys") || "{}");
  } catch {
    localStorage.removeItem("loadlink-owned-job-keys");
    return {};
  }
}

function saveViewedJob(job: JobListing) {
  try {
    const saved = localStorage.getItem("loadlink-recent-viewed-jobs");
    const current = saved ? JSON.parse(saved) : [];
    const nextItem = {
      id: job.id,
      title: job.title,
      href: `/listing/${job.id}`,
      category: "Job",
      type: job.group,
      image: job.photos[0] || "/images/jobs/job-card-1.jpg",
      meta: `${job.city} • ${formatPostedDate(job.createdAt)}`,
      savedAt: Date.now(),
    };

    const next = [nextItem, ...(Array.isArray(current) ? current.filter((item) => item?.id !== job.id) : [])].slice(0, 12);
    localStorage.setItem("loadlink-recent-viewed-jobs", JSON.stringify(next));
    window.dispatchEvent(new Event("loadlink-recent-activity-updated"));
    window.dispatchEvent(new Event("loadlink-account-state-changed"));
    recordUserActivity("listing_view", {
      entityType: "listing",
      entityId: job.id,
      metadata: { title: job.title, city: job.city, group: job.group },
    }).catch(() => undefined);
    syncAccountState().catch(() => undefined);
  } catch {
    localStorage.removeItem("loadlink-recent-viewed-jobs");
  }
}


async function shareListing(job: JobListing) {
  const url = `${window.location.origin}/listing/${job.id}`;
  const data = { title: job.title, text: `${job.title} in ${job.city} on LoadLink`, url };
  try {
    if (navigator.share) await navigator.share(data);
    else { await navigator.clipboard.writeText(url); window.alert("Listing link copied."); }
  } catch { }
}

function reportListing(job: JobListing) {
  // The capture-phase ListingReportGuard submits authenticated listing reports
  // directly to moderation. This route is a real fallback, not a local-only save.
  window.location.href = `/report-suspicious-activity?listing=${encodeURIComponent(job.id)}`;
}


function formatPostedDate(value?: string) {
  if (!value) return "Posted recently";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Posted recently";

  const diffMs = Date.now() - date.getTime();
  const minutes = Math.max(0, Math.floor(diffMs / 60000));
  if (minutes < 1) return "Posted just now";
  if (minutes < 60) return `Posted ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Posted ${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  return `Posted ${days} day${days === 1 ? "" : "s"} ago`;
}

function normaliseWhatsapp(value?: string) {
  const clean = (value || "").replace(/[^\d+]/g, "");
  if (!clean) return "";
  if (clean.startsWith("0")) return `27${clean.slice(1)}`;
  return clean.replace("+", "");
}

function descriptionValue(description: string, label: string) {
  return description.match(new RegExp(`^${label}:\\s*([^\\n]+)`, "im"))?.[1]?.trim() || "";
}

function buildMessageSuggestion(job: JobListing) {
  if (job.listingType === "asset") {
    const offer = descriptionValue(job.description, "Offer");
    const mileage = descriptionValue(job.description, "Mileage");
    const terms = formatListingRate(job.rate);
    return `Hi, I’m interested in ${job.title} in ${job.city} on LoadLink. Is it still available? Please confirm ${offer ? `${offer.toLowerCase()}, ` : ""}${terms !== "POA" ? `the advertised ${terms} terms, ` : ""}${mileage ? `the current ${mileage} mileage/usage, ` : ""}condition and when I can arrange a viewing or inspection.`;
  }
  if (job.listingType === "contract") {
    return `Hi, I’m interested in ${job.title} on LoadLink. Please confirm the contract duration, route or operating area, required vehicle/unit, start date, expected frequency, rate structure, VAT position and payment terms.`;
  }
  return `Hi, I’m interested in ${job.title} on LoadLink. Please confirm the collection and delivery points, cargo or load details, required vehicle, needed date, loading time, rate and payment terms.`;
}

function buildGreeting(job: JobListing, requesterNumber = "") {
  const message = buildMessageSuggestion(job);
  return requesterNumber ? `${message} You can reach me on ${requesterNumber}.` : message;
}

function getViewerDeviceType() {
  if (typeof navigator === "undefined") return "unknown";
  const agent = navigator.userAgent.toLowerCase();
  if (/ipad|tablet/.test(agent)) return "tablet";
  if (/iphone|android|mobile/.test(agent)) return "mobile";
  return "desktop";
}

function getViewerSource() {
  if (typeof document === "undefined" || !document.referrer) return "direct";
  try {
    const host = new URL(document.referrer).hostname.toLowerCase();
    if (host.includes("google")) return "google";
    if (host.includes("facebook") || host.includes("instagram")) return "social";
    if (host.includes("whatsapp")) return "whatsapp";
    if (host === window.location.hostname) return "loadlink";
    return "referral";
  } catch {
    return "direct";
  }
}

function getRequesterNumber() {
  const savedNumber = localStorage.getItem("loadlink-user-contact-number") || "";
  const requesterNumber = window.prompt("Enter your number to include in the greeting.", savedNumber) || savedNumber;

  if (requesterNumber) localStorage.setItem("loadlink-user-contact-number", requesterNumber);
  return requesterNumber;
}



function greetPoster(job: JobListing) {
  const requesterNumber = getRequesterNumber();
  const message = buildGreeting(job, requesterNumber);
  const clean = job.contactNumber.replace(/[^\d+]/g, "");
  const phone = clean.startsWith("0") ? `27${clean.slice(1)}` : clean.replace("+", "");

  if (!phone || phone.toLowerCase().includes("no")) {
    alert(message);
    return;
  }

  window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank");
}

const LISTINGS_PER_PAGE = 7;

type InitialQuery = { search: string; category: string; portal: string };

export default function JobsPortalPage({ initialQuery }: { initialQuery: InitialQuery }) {
  const { darkMode, toggleTheme: toggleDarkMode } = useLoadLinkTheme();
  const [keyword, setKeyword] = useState(initialQuery.search);
  const [city, setCity] = useState("");
  const [group, setGroup] = useState<VehicleGroup | "">("");
  const [driverCategory,setDriverCategory]=useState(initialQuery.category==="professional-driver");
  const [hasSearched, setHasSearched] = useState(Boolean(initialQuery.search || initialQuery.category || initialQuery.portal));
  const [sharedJobs, setSharedJobs] = useState<JobListing[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const requestSequence=useRef(0);
  const [galleryJob, setGalleryJob] = useState<JobListing | null>(null);
  const account=useLoadLinkAccount();
  const [ownedJobs, setOwnedJobs] = useState<Record<string, string>>({});
  const [editJob, setEditJob] = useState<JobListing | null>(null);
  const [quickCategory, setQuickCategory] = useState<QuickCategory>(["truck", "event-catering", "logistics", "mining-farming"].includes(initialQuery.category) ? initialQuery.category as QuickCategory : "");
  const [portalFilter, setPortalFilter] = useState<PortalFilter>(["job", "contract", "asset"].includes(initialQuery.portal) ? initialQuery.portal as PortalFilter : "");
  const [analyticsJob, setAnalyticsJob] = useState<JobListing | null>(null);
  const [loadError, setLoadError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [vehicleFilter,setVehicleFilter]=useState("");
  const [sortMode, setSortMode] = useState<JobSortMode>("newest");

  async function fetchJobs(force=false) {
    const sequence=++requestSequence.current;
    setLoadError("");
    setLoadingJobs(true);

    try {
      const rows = await loadPublicActivityCatalog(force) as JobRow[];
      const userIds = Array.from(new Set(rows.map((row) => row.user_id).filter((value): value is string => Boolean(value))));
      const verifiedUsers = new Set<string>();

      if(sequence===requestSequence.current){setSharedJobs(rows.map(row=>mapJobRow(row)));setLoadingJobs(false);}
      if (isSupabaseConfigured && userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id,verification_status")
          .in("id", userIds);
        (profiles || []).forEach((profile) => {
          if (profile.verification_status === "verified") verifiedUsers.add(profile.id);
        });
      }

      if(sequence===requestSequence.current)setSharedJobs(rows.map((row) => mapJobRow(row, verifiedUsers)));
    } catch (error) {
      if(sequence===requestSequence.current)setLoadError(error instanceof Error ? error.message : "Listings could not load.");
    } finally {
      if(sequence===requestSequence.current)setLoadingJobs(false);
    }
  }

  useEffect(() => {
    const deviceKey = getDeviceKey();
    const locallyOwnedJobs = getOwnedJobs();
    setOwnedJobs(locallyOwnedJobs);

    if (isSupabaseConfigured && Object.keys(locallyOwnedJobs).length > 0) {
      const ownerKeys = Array.from(new Set(Object.values(locallyOwnedJobs).filter(Boolean)));
      supabase.auth.getUser()
        .then(async ({ data }) => {
          if (!isAuthenticatedUser(data.user)) return;
          for (const ownerKey of ownerKeys) {
            await supabase.rpc("claim_guest_listings", { p_owner_key: ownerKey });
          }
          await syncAccountState().catch(() => undefined);
          await fetchJobs(true);
        })
        .catch(() => undefined);
    }
    const params = new URLSearchParams(window.location.search);
    const querySearch = params.get("search") || "";
    const category = (params.get("category") || "") as QuickCategory;
    const portal = (params.get("portal") || "") as PortalFilter;
    if (["job", "contract", "asset"].includes(portal)) {
      setPortalFilter(portal);
      setHasSearched(true);
    }
    if (["truck", "event-catering", "logistics", "mining-farming"].includes(category)) {
      setQuickCategory(category);
      setHasSearched(true);
    }
    const homeSearch = querySearch || localStorage.getItem("loadlink-home-search") || "";
    const requestedCity = params.get("city") || "";
    if (homeSearch) {
      const lower = homeSearch.toLowerCase();
      const cityMatch = extractSearchLocation(homeSearch).location;
      const inferredIntent = detectIntent(homeSearch);
      setKeyword(homeSearch);
      if (requestedCity) setCity(requestedCity);
      else if (cityMatch) setCity(cityMatch);
      if (!portal && (inferredIntent === "job" || inferredIntent === "contract" || inferredIntent === "asset")) setPortalFilter(inferredIntent);
      if (lower.includes("truck") || lower.includes("superlink") || lower.includes("tipper") || lower.includes("flat deck") || lower.includes("lowbed") || lower.includes("tautliner") || lower.includes("bakkie")) setGroup("Trucks / Trailers");
      if (lower.includes("mining") || lower.includes("farming")) setGroup("Farming / Mining");
      if (lower.includes("catering") || lower.includes("event")) setGroup("Catering / Event");
      setHasSearched(true);
      localStorage.removeItem("loadlink-home-search");
    }
    if (requestedCity && !homeSearch) { setCity(requestedCity); setHasSearched(true); }
    fetchJobs();

    if (!isSupabaseConfigured) return;

    const channel = supabase
      .channel("public-job-listings-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "job_listings" }, () => {if(document.visibilityState==="visible")fetchJobs();})
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    const refreshAccountState = () => {
      setOwnedJobs(getOwnedJobs());
      };

    window.addEventListener("loadlink-account-state-synced", refreshAccountState);
    return () => window.removeEventListener("loadlink-account-state-synced", refreshAccountState);
  }, []);

  useEffect(() => {
    if (!loadingJobs && window.location.hash) {
      setTimeout(() => {
        const hash = window.location.hash;
        const target = document.querySelector(hash);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        const match = hash.match(/^#job-([0-9a-f-]{36})$/i);
        if (!match) return;
        const listingId = match[1];
        const stillPublic = sharedJobs.some((job) => job.id === listingId);
        if (!stillPublic) window.location.replace(`/listing/${listingId}`);
      }, 400);
    }
  }, [loadingJobs, sharedJobs]);


  const allJobs = useMemo(() => sharedJobs, [sharedJobs]);

  function filterJobs(keyword:string,city:string,group:string,quickCategory:QuickCategory,sortMode:JobSortMode,vehicleFilter:string) {
    const parsed = parseMarketplaceQuery(keyword,city,portalFilter||"job");
    const meaningfulQuery=parsed.tokens.join(" ");
    const intent=detectIntent(keyword);

    const filtered = allJobs.filter((job) => {
      const searchable = `${job.title} ${job.city} ${job.group} ${job.vehicleNeeded || ""} ${job.rate} ${job.postedBy} ${job.description} ${job.packageType || "standard"} ${job.sponsored ? "premium sponsored pro" : "standard"} ${job.verified ? "verified" : ""}`;
      const keywordMatch = !meaningfulQuery || flexibleMatch(searchable, meaningfulQuery);
      const selectedCityMatch = matchesSouthAfricanLocation(job.city, parsed.location);
      const groupMatch = !group || job.group === group;
      const categoryMatch = !quickCategory || (
        quickCategory === "truck" ? /truck|trailer|tipper|superlink|lowbed|tautliner|bakkie|mobile unit/i.test(searchable) :
        quickCategory === "event-catering" ? /event|catering|food truck|mobile toilet|mobile fridge|mobile kitchen/i.test(searchable) :
        quickCategory === "logistics" ? /logistics|delivery|transport|freight|courier|warehouse|load/i.test(searchable) :
        /mining|farming|farm|agriculture|agricultural/i.test(searchable)
      );
      // An explicit Jobs/Contracts tab always wins over query wording such as "truck".
      const inferredPortalMatch = Boolean(portalFilter) || !intent || intent === "driver" || intent === "dealer" || intent === "asset" || job.listingType === intent;
      const explicitPortalMatch = !portalFilter || job.listingType === portalFilter;
      return (!vehicleFilter||flexibleMatch(`${job.vehicleNeeded||""} ${job.title} ${job.description}`,vehicleFilter)) && keywordMatch && selectedCityMatch && groupMatch && categoryMatch && inferredPortalMatch && explicitPortalMatch;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === "needed_soon") {
        const aDate = a.neededBy ? new Date(`${a.neededBy}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;
        const bDate = b.neededBy ? new Date(`${b.neededBy}T23:59:59`).getTime() : Number.MAX_SAFE_INTEGER;
        if (aDate !== bDate) return aDate - bDate;
      }
      if (sortMode === "oldest") return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
    });
  }
  const matchedByFilters=useMemo(()=>filterJobs(keyword,city,group,quickCategory,sortMode,vehicleFilter),[allJobs,keyword,city,group,quickCategory,portalFilter,sortMode,vehicleFilter]);

  const {ordered:matchingJobs,nearest:nearbyFirst,origin:nearbyOrigin}=useNearbyListings(matchedByFilters,listingTown);
  const {setNearest,enableDevice,origin, error:nearbyError}=useNearbyLocation();
  useEffect(()=>{setCurrentPage(1);},[nearbyFirst,nearbyOrigin]);
  const totalPages = Math.max(1, Math.ceil(matchingJobs.length / LISTINGS_PER_PAGE));
  const paginatedJobs = useMemo(() => {
    const start = (currentPage - 1) * LISTINGS_PER_PAGE;
    return matchingJobs.slice(start, start + LISTINGS_PER_PAGE);
  }, [matchingJobs, currentPage]);

  useEffect(() => {
    setCurrentPage(1);
  }, [keyword, city, group, quickCategory, portalFilter, sortMode,vehicleFilter]);

  useEffect(() => {
    if (currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  useEffect(()=>{if(loadingJobs||!account.user?.id)return;const id=new URLSearchParams(window.location.search).get("apply");if(!id)return;const index=matchingJobs.findIndex(job=>job.id===id);if(index>=0)setCurrentPage(Math.floor(index/LISTINGS_PER_PAGE)+1);},[loadingJobs,account.user?.id,matchingJobs]);

  function changePage(nextPage: number) {
    setCurrentPage(Math.min(totalPages, Math.max(1, nextPage)));
    requestAnimationFrame(() => document.getElementById("matching-jobs")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function searchJobs() {
    setIsSearching(true);
    setHasSearched(true);
    requestAnimationFrame(() => {
      document.getElementById("matching-jobs")?.scrollIntoView({ behavior: "smooth" });
      setTimeout(() => setIsSearching(false), 900);
    });
  }

  async function openGallery(job: JobListing) {
    saveViewedJob(job);
    setGalleryJob(job);

    if (!isSupabaseConfigured || job.id.startsWith("demo-")) return;

    const viewerKey = getDeviceKey();
    const ownerKey = ownedJobs[job.id];

    if (account.user?.id && job.userId===account.user.id || ownerKey && ownerKey === viewerKey) return;

    const detailedView = await supabase.rpc("record_job_view", {
      p_job_id: job.id,
      p_viewer_key: viewerKey,
      p_device_type: getViewerDeviceType(),
      p_source: getViewerSource(),
    });

    if (detailedView.error) {
      await supabase.rpc("increment_job_view", {
        p_job_id: job.id,
        p_viewer_key: viewerKey,
      });
    }

    fetchJobs();
  }

  async function deleteJob(job: JobListing) {
    const ownerKey = ownedJobs[job.id];
    if (!account.user || job.userId!==account.user.id) return;

    const confirmed = confirm("Delete this post from LoadLink?");
    if (!confirmed) return;

    const { data, error } = await supabase.rpc("delete_job_listing", {
      p_job_id: job.id,
      p_owner_key: ownerKey || "",
    });

    if (error || data !== true) {
      alert("Only the signed-in owner can delete this post.");
      return;
    }

    const next = { ...ownedJobs };
    delete next[job.id];
    localStorage.setItem("loadlink-owned-job-keys", JSON.stringify(next));
    setOwnedJobs(next);
    fetchJobs();
  }

  const portalRailJobs = useMemo(() => {const eligible=allJobs.filter(job=>!portalFilter||job.listingType===portalFilter);const promoted=eligible.filter(job=>job.sponsored);return (promoted.length?promoted:eligible).slice(0,8);},[allJobs,portalFilter]);

  const portalCopy = portalFilter === "contract"
    ? { title: "Find logistics contracts", description: "Browse posted transport, construction, mining, farming and recurring delivery contracts.", searchButton: "Search contracts", listLabel: "Post contract", listHref: "/jobs/list?mode=contract", results: "Available contracts" }
    : portalFilter === "asset"
      ? { title: "Find commercial vehicles and units", description: "Browse approved trucks, trailers, mobile fridges, mobile kitchens and other commercial units for sale, rental or POA.", searchButton: "Search vehicles", listLabel: "List vehicle", listHref: "/jobs/list?mode=asset", results: "Available vehicles and mobile units" }
      : { title: "Find paid logistics work", description: "For truck owners, drivers, mobile kitchens, mobile fridges, farming vehicles and mining transport operators looking for real posted jobs.", searchButton: "Search jobs", listLabel: "Post job", listHref: "/jobs/list", results: "Available jobs" };

  return (
    <main data-loadlink-jobs-page="true" className={`min-h-screen scroll-smooth ${darkMode ? "bg-black text-white" : "bg-[#f8f8f7] text-black"}`}>
      {isSearching ? <LoadLinkLoading /> : null}
      <Header darkMode={darkMode} toggleDarkMode={toggleDarkMode} />

      <section className="relative min-h-[82vh] overflow-hidden border-b border-[#f6b800]/40">
        <LoadLinkImage src="/images/jobs/jobs-hero-fleet.jpg" alt="Truck fleet ready for logistics work" loading="eager" fetchPriority="high" sizes="100vw" className="absolute inset-0 h-full w-full object-cover grayscale" />
        <div className={`absolute inset-0 ${darkMode ? "bg-gradient-to-b from-black/15 via-black/45 to-black" : "bg-gradient-to-b from-black/5 via-black/35 to-[#f8f8f7]"}`} />

        <div className="relative mx-auto flex min-h-[82vh] max-w-5xl flex-col justify-end px-5 pb-[max(32px,calc(env(safe-area-inset-bottom)+24px))] pt-12 md:pt-20">
          <div className="max-w-4xl text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.95)]">
            <h1 className="text-4xl font-black leading-[1.02] sm:text-5xl tracking-[-0.06em] md:text-7xl">{portalCopy.title}</h1>
            <p className="mt-4 max-w-2xl text-sm font-medium leading-6 md:text-lg">
              {portalCopy.description}
            </p>
          </div>


          <div
            data-loadlink-jobs-search-shell="contracts-matched-v2"
            className={`loadlink-glass mt-5 rounded-[18px] border p-4 shadow-sm md:p-5 ${darkMode ? "border-white/20 bg-black/72 text-white" : "border-white/55 bg-white/95 text-black"}`}
          >
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block min-w-0">
                <span className={`mb-2 block text-[10px] font-black uppercase tracking-[.15em] ${darkMode ? "text-white/70" : "text-[#70716f]"}`}>Job or truck type</span>
                <MarketplaceSearchInput value={keyword} onChange={setKeyword} onSubmit={searchJobs}
                  scope={portalFilter||"job"} darkMode={darkMode} placeholder="Side tipper, delivery, mining..." ariaLabel="Job or truck type"
                  extraTerms={jobSearchTerms} location={city} />
              </label>

              <label className="relative block min-w-0">
                <span className={`mb-2 block text-[10px] font-black uppercase tracking-[.15em] ${darkMode ? "text-white/70" : "text-[#70716f]"}`}>Location</span>
                <SouthAfricaLocationInput
                  value={city}
                  onChange={setCity}
                  onNearMe={()=>{setCity("");setNearest(true);if(!origin)void enableDevice();}}
                  darkMode={darkMode}
                  placeholder="City, town or province"
                  ariaLabel="Filter jobs by South African location"
                  className="h-12 w-full min-w-0 rounded-xl border border-[#dedede] bg-white px-4 text-base font-semibold text-[#171717] outline-none placeholder:text-[#929292] focus:border-[#f6b800]"
                />
              </label>

              <label className="block min-w-0 md:col-span-2">
                <span className={`mb-2 block text-[10px] font-black uppercase tracking-[.15em] ${darkMode ? "text-white/70" : "text-[#70716f]"}`}>Category</span>
                <select
                  value={driverCategory?"Professional Driver":group}
                  onChange={(e) => {const value=e.target.value;if(value==="Professional Driver"){setDriverCategory(true);setGroup("");}else{setDriverCategory(false);setGroup(value as VehicleGroup|"");}}}
                  className="h-12 w-full min-w-0 rounded-xl border border-[#dedede] bg-white px-4 text-base font-semibold text-[#171717] outline-none focus:border-[#f6b800]"
                >
                  <option value="">All categories</option>
                  {vehicleGroups.map((item) => <option key={item} value={item}>{item}</option>)}
                  <option value="Professional Driver">Professional Driver</option>
                </select>
              </label>
            </div>

            <button
              type="button"
              data-ll-primary-search
              onClick={searchJobs}
              className="mt-4 min-h-12 w-full rounded-xl border border-[#f6b800] bg-[#f6b800] px-7 text-sm font-black uppercase tracking-wide text-black transition active:scale-[.99]"
            >
              {portalCopy.searchButton}
            </button>
          </div>

          {nearbyError?<p role="status" className="mt-2 text-xs">{nearbyError} <a href="/location-settings" className="underline">Choose a town</a></p>:null}
          <div className="mt-5 grid gap-3 sm:grid-cols-2 sm:max-w-xl">
            <RequireAuthLink href={portalCopy.listHref} className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#f6b800] px-4 text-center text-xs font-black uppercase tracking-[.08em] text-black transition active:scale-[0.98] whitespace-nowrap">
              {portalCopy.listLabel}
            </RequireAuthLink>
            <RequireAuthLink href="/my-posts" data-loadlink-jobs-secondary-action="true" className={`flex min-h-12 w-full items-center justify-center rounded-xl border px-4 text-center text-xs font-black uppercase tracking-[.08em] transition active:scale-[0.98] whitespace-nowrap ${darkMode ? "border-white/35 bg-black/80 text-white" : "border-black/15 bg-white/85 text-black"}`}>
              My posts
            </RequireAuthLink>
          </div>
        </div>
      </section>

      {!driverCategory && portalRailJobs.length ? <FeaturedJobsRail jobs={portalRailJobs} darkMode={darkMode} onOpen={openGallery} /> : null}

      <section id="matching-jobs" className="mx-auto max-w-5xl px-5 pb-12 pt-4">
        <div className="mb-6 grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <div>
            <h2 className="text-4xl font-black tracking-[-0.05em]">{hasSearched ? `Matching ${portalCopy.results.toLowerCase()}` : portalCopy.results}</h2>
            <p className={`mt-2 text-xs font-semibold ${darkMode ? "text-white/45" : "text-black/45"}`}>{nearbyFirst?"Nearest matching jobs first, based on town-centre distance.":"Sort by the date the job was posted or the date the vehicle is needed."}</p>
          </div>
          <div className="flex items-center gap-2">
            <LoadLinkSortControl darkMode={darkMode} value={nearbyFirst?"nearby":sortMode} onChange={(value) => {if(value==="nearby"){setNearest(true);}else{setNearest(false);setSortMode(value as JobSortMode);}}} options={[...(nearbyOrigin?[{value:"nearby",label:"Nearest first"}]:[]),{ value: "newest", label: "Newest first" }, { value: "needed_soon", label: "Needed soonest" }, { value: "oldest", label: "Oldest first" }]} />{!driverCategory?<WorkListingFilters darkMode={darkMode} value={{category:group,vehicle:vehicleFilter,city,keyword,sort:sortMode}} categories={vehicleGroups} vehicles={VEHICLE_OPTIONS} sortOptions={[{value:"newest",label:"Newest first"},{value:"needed_soon",label:"Needed soonest"},{value:"oldest",label:"Oldest first"}]} count={v=>filterJobs(v.keyword,v.city,v.category,"",v.sort as JobSortMode,v.vehicle).length} onApply={v=>{setNearest(false);setGroup(v.category as VehicleGroup|"");setVehicleFilter(v.vehicle);setCity(v.city);setKeyword(v.keyword);setSortMode(v.sort as JobSortMode);setQuickCategory("");setHasSearched(true);setCurrentPage(1)}}/>:null}
            <RequireAuthLink href={portalCopy.listHref} className={`hidden h-11 items-center border px-4 text-xs font-black uppercase tracking-wide md:inline-flex ${darkMode ? "border-[#f6b800] text-[#f6b800]" : "border-black text-black"}`}>{portalCopy.listLabel}</RequireAuthLink>
          </div>
        </div>

        {!driverCategory && loadError ? <div className="mb-5 border border-red-500/40 bg-red-500/10 p-4 text-sm font-bold text-red-600">{loadError}</div> : null}

        <div className="grid gap-5">
          {driverCategory ? <DriverVacancyResults term="job" keyword={keyword} city={city} darkMode={darkMode} /> : loadingJobs&&!sharedJobs.length ? <ListingSkeletons darkMode={darkMode} /> : matchingJobs.length > 0 ? (
            paginatedJobs.map((job) => (
              <JobCard
                key={job.id}
                job={job}
                darkMode={darkMode}
                isOwner={Boolean(account.user?.id && job.userId===account.user.id)} ownerReady={account.ready}
                onShare={() => shareListing(job)}
                onReport={() => reportListing(job)}
                onOpenGallery={() => openGallery(job)}
                onOpenAnalytics={() => setAnalyticsJob(job)}
                onDelete={() => deleteJob(job)}
                onEdit={() => setEditJob(job)}
              />
            ))
          ) : (
            <div className={`border p-8 text-center ${darkMode ? "border-white/10 bg-[#0b0b0b] text-white/70" : "border-black/10 bg-white text-black/65"}`}>
              <p className="text-2xl font-black">No matching listings</p>
              <p className="mx-auto mt-3 max-w-md text-sm leading-6">Try a different city or vehicle group, or clear your filters to see all available work.</p>
              <button onClick={() => { setKeyword(""); setCity(""); setGroup(""); setQuickCategory(""); setVehicleFilter("");setHasSearched(false); }} className="mt-5 border border-[#f6b800] px-5 py-3 text-xs font-black uppercase tracking-wide text-[#b88900]">Clear filters</button>
            </div>
          )}
        </div>

        {!driverCategory && !loadingJobs && matchingJobs.length > 0 ? (
          <LoadLinkPagination current={currentPage} total={totalPages} onChange={changePage} darkMode={darkMode} label="Listing pages" />
        ) : null}
      </section>

      <RecentActivityPanel darkMode={darkMode} />
      <LoadLinkSiteFooter20260822 darkMode={darkMode} />

      {galleryJob ? <PhotoGalleryModal job={galleryJob} onClose={() => setGalleryJob(null)} /> : null}
      {analyticsJob ? <ListingAnalyticsModal job={analyticsJob} ownerKey={ownedJobs[analyticsJob.id] || ""} onClose={() => setAnalyticsJob(null)} /> : null}
      {editJob ? <EditJobModal job={editJob} ownerKey={ownedJobs[editJob.id] || ""} onClose={() => setEditJob(null)} onUpdated={() => { setEditJob(null); fetchJobs(true); }} /> : null}
    </main>
  );
}

function FeaturedJobsRail({ jobs, darkMode, onOpen }: { jobs: JobListing[]; darkMode: boolean; onOpen: (job: JobListing) => void }) {
  const [ratings,setRatings]=useState<Record<string,{average_rating:number;review_count:number}>>({});
  const userIds=Array.from(new Set(jobs.map(job=>job.userId).filter((id):id is string=>Boolean(id)))).sort().join(",");
  useEffect(()=>{let active=true;if(!userIds)return;void supabase.rpc("loadlink_profile_review_summary",{p_target_user_ids:userIds.split(",")}).then(({data,error})=>{if(active&&!error&&Array.isArray(data))setRatings(Object.fromEntries(data.map(row=>[row.target_user_id,{average_rating:Number(row.average_rating),review_count:Number(row.review_count)}])));});return()=>{active=false};},[userIds]);
  return (
    <section data-loadlink-promoted-rail="true" className={`border-b px-5 py-8 md:px-12 ${darkMode ? "border-white/10 bg-black text-white" : "border-black/10 bg-[#f8f8f7] text-black"}`}>
      <div className="mx-auto max-w-5xl">
        <h2 className="text-3xl font-black tracking-[-.04em]">{jobs.some(job=>job.sponsored)?"Promoted listings":"Featured listings"}</h2>
        <div data-loadlink-swipe-dots="true" className="relative no-scrollbar mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto pb-3">
          {jobs.map((job) => (
            <button key={job.id} type="button" onClick={() => onOpen(job)} data-loadlink-promoted-card="true" className={`w-[84vw] max-w-[390px] shrink-0 snap-start overflow-hidden rounded-2xl border text-left sm:w-[46vw] sm:max-w-[420px] ${darkMode ? "border-white/10 bg-[#0b0b0b] text-white" : "border-black/10 bg-white text-[#151515]"}`}>
              <div className="relative aspect-[16/9] bg-black">
                <LoadLinkImage src={job.photos[0] || "/images/jobs/job-card-1.jpg"} alt={job.title} className="h-full w-full object-cover" />
                {job.sponsored?<span className="absolute left-3 top-3 rounded-full bg-[#f6b800] px-3 py-1.5 text-[10px] font-black uppercase tracking-[.16em] text-black">Promoted</span>:null}
              </div>
              <div className="grid h-[116px] content-between gap-1 px-4 py-2.5">
                <div className="flex min-w-0 items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-current/10">{job.posterPhoto?<LoadLinkImage src={job.posterPhoto} alt="" sizes="48px" className="h-full w-full object-cover"/>:<PosterUserIcon/>}</span><span className="min-w-0 flex-1 truncate text-[11px] font-semibold">{job.postedBy||"LoadLink member"}</span><span className="shrink-0 text-[10px] opacity-65">{job.userId&&ratings[job.userId]?.review_count?`★ ${ratings[job.userId].average_rating.toFixed(1)} (${ratings[job.userId].review_count})`:"No ratings"}</span></div>
                <p className={`truncate text-[11px] font-bold ${darkMode ? "text-white/55" : "text-black/55"}`}>{job.city} · {job.group} · {formatPostedDate(job.createdAt)}</p>
                <h3 className="truncate text-base font-bold leading-tight">{job.title}</h3>
                <p className="text-sm font-bold">{formatListingRate(job.rate)}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function JobCard({ job, darkMode, isOwner, ownerReady, onShare, onReport, onOpenGallery, onOpenAnalytics, onDelete, onEdit }: { job: JobListing; darkMode: boolean; isOwner: boolean; ownerReady:boolean; onShare: () => void; onReport: () => void; onOpenGallery: () => void; onOpenAnalytics: () => void; onDelete: () => void; onEdit: () => void }) {
  const coverPhoto = job.photos[0] || "/images/jobs/job-card-1.jpg";
  const photoCount = job.photos.length;
  const [applyOpen,setApplyOpen]=useState(false);
  const applicantAccount=useLoadLinkAccount();
  useEffect(()=>{if(!ownerReady||isOwner||!applicantAccount.user?.id)return;const url=new URL(window.location.href);if(url.searchParams.get("apply")!==job.id)return;setApplyOpen(true);url.searchParams.delete("apply");window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);},[ownerReady,isOwner,applicantAccount.user?.id,job.id]);
  const isPro = ["pro", "dealer"].includes(job.packageType || "");

  return (
    <article data-listing-id={job.id} id={`job-${job.id}`} className={`scroll-mt-24 overflow-hidden border ${darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white"}`}>
      <div role="button" tabIndex={0} onClick={onOpenGallery} onKeyDown={(e)=>{if(e.key==="Enter"||e.key===" ")onOpenGallery()}} className="group relative block w-full cursor-pointer overflow-hidden bg-black text-left">
        <div className="aspect-[4/3] w-full overflow-hidden md:aspect-[16/9]"><LoadLinkImage src={coverPhoto} alt={job.title} className="h-full w-full object-cover transition duration-500 md:group-hover:scale-[1.02]" /></div>
        <div className="absolute inset-0 bg-gradient-to-b from-black/5 via-transparent to-black/45" />
        <span className="absolute right-3 bottom-3 rounded-full bg-black/75 px-3 py-1.5 text-xs font-black text-white">{photoCount} photo{photoCount === 1 ? "" : "s"}</span>
        {job.sponsored ? <span className="absolute left-3 top-3 rounded-full bg-[#f6b800] px-3 py-1.5 text-[10px] font-black uppercase tracking-[.15em] text-black">Promoted</span> : null}
        {!isOwner?<ListingHeart id={job.id} ownerId={job.userId}/>:null}
      </div>

      <div className="p-5">
        <p className="text-3xl font-bold tracking-[-.04em]">{formatListingRate(job.rate)}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="rounded-full bg-[#2f9f5b] px-3 py-1.5 text-[10px] font-black uppercase text-white">{job.listingLabel || "Job"}</span>
          <span className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase ${darkMode ? "bg-white/10 text-white" : "bg-[#eef2f8] text-[#263246]"}`}>{job.group}</span>
          {job.vehicleNeeded ? <span className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase ${darkMode ? "bg-white/10 text-white" : "bg-[#eef2f8] text-[#263246]"}`}>{job.vehicleNeeded}</span> : null}
          {job.neededBy ? <span className="rounded-full bg-[#fff2bf] px-3 py-1.5 text-[10px] font-black uppercase text-[#725300]">Needed {new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short" }).format(new Date(`${job.neededBy}T12:00:00`))}</span> : null}
          {job.priorityLevel === "urgent" ? <span className="rounded-full bg-red-500 px-3 py-1.5 text-[10px] font-black uppercase text-white">Urgent</span> : null}
          {job.verified ? <VerifiedBadge /> : null}
          {job.sponsored ? <span className="rounded-full bg-[#168eea] px-3 py-1.5 text-[10px] font-black uppercase text-white">Promoted</span> : null}
        </div>
        <h3 className="mt-4 text-2xl font-black tracking-[-.03em]">{job.title}</h3>
        <p className={`mt-2 text-sm font-semibold ${darkMode?"text-white/60":"text-black/60"}`}>{job.city} · {job.group}</p>
        <NearbyDistanceBadge place={listingTown(job)} />
        <p className={`mt-3 text-sm ${darkMode?"text-white/55":"text-black/55"}`}>Posted by <strong className={darkMode?"text-white":"text-black"}>{job.postedBy}</strong> · {formatPostedDate(job.createdAt)}</p>

        <div className="mt-4 flex flex-wrap gap-2 text-xs font-black">{job.vehicleNeeded?<span className="rounded-full bg-[#eef2ff] px-3 py-2 text-black">{job.vehicleNeeded}</span>:null}<span className="rounded-full bg-[#eef2ff] px-3 py-2 text-black">{job.city}</span>{isOwner && isPro ? <span className="rounded-full bg-black px-3 py-2 text-white">{job.viewCount||0} views</span> : null}</div>

        {isOwner && (job.viewCount || 0) > 0 ? <div className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${darkMode?"border-[#f6b800]/25 bg-[#f6b800]/[.07]":"border-[#d7b65c]/40 bg-white"}`}><div className="min-w-0"><p className={`text-[10px] font-black uppercase tracking-[.08em] ${darkMode?"text-[#f6b800]":"text-[#856500]"}`}>Listing activity</p><p className={`mt-1 text-xs font-semibold ${darkMode?"text-white/70":"text-black/60"}`}>{job.viewCount} {job.viewCount===1?"view":"views"} on this listing</p></div><button type="button" onClick={onOpenAnalytics} className={`min-h-10 shrink-0 rounded-xl border px-4 text-[11px] font-black ${darkMode?"border-[#f6b800]/45 bg-[#f6b800]/10 text-[#f6b800]":"border-[#d7b65c]/65 bg-white text-[#674e00]"}`}>{isPro?"View analytics":"Pro analytics"}</button></div>:null}

        <details className={`mt-5 border ${darkMode?"border-white/10":"border-black/10"}`}>
          <summary className="cursor-pointer list-none px-4 py-4 text-sm font-black uppercase tracking-wide">View full details</summary>
          <div className={`border-t p-4 ${darkMode?"border-white/10":"border-black/10"}`}>
            {job.listingType === "asset" ? <VehicleFullDetails description={job.description} city={job.city} dealershipId={job.dealershipId || null} darkMode={darkMode} /> : <p className={`text-sm leading-7 ${darkMode?"text-white/70":"text-black/65"}`}>{job.description}</p>}
            {ownerReady&&!isOwner?<ContactSellerStack job={job} darkMode={darkMode}/>:null}
          </div>
        </details>

        {ownerReady&&!isOwner&&job.listingType!=="asset"?<button type="button" onClick={()=>setApplyOpen(true)} className="mt-3 flex min-h-12 w-full items-center justify-center bg-[#f6b800] px-4 text-sm font-black text-black">Apply with LoadLink profile</button>:null}
        <div className={`mt-4 grid ${isOwner?"grid-cols-1":"grid-cols-2"} overflow-hidden border ${darkMode?"border-white/10":"border-black/10"}`}><button onClick={onShare} className={`flex min-h-12 items-center justify-center gap-2 border-r text-xs font-black uppercase ${darkMode?"border-white/10":"border-black/10"}`}><ShareIcon/>Share</button>{ownerReady&&!isOwner?<button onClick={onReport} className="flex min-h-12 items-center justify-center gap-2 text-xs font-black uppercase text-red-500"><ReportIcon/>Report</button>:null}</div>
        {isOwner?<div className="mt-3 grid grid-cols-2 gap-3"><button onClick={onEdit} className="border border-[#f6b800] px-4 py-3 text-xs font-black uppercase text-[#b88900]">Edit post</button><button onClick={onDelete} className="border border-red-500/70 px-4 py-3 text-xs font-black uppercase text-red-500">Delete post</button></div>:null}
      </div>
      {ownerReady&&!isOwner&&applyOpen?<ContractApplicationDraft kind={job.listingType==="contract"?"contract":"job"} listingId={job.id} title={job.title} city={job.city} rate={job.rate} vehicle={job.vehicleNeeded||job.group} darkMode={darkMode} onClose={()=>setApplyOpen(false)}/>:null}
    </article>
  );
}


function ListingSkeletons({ darkMode }: { darkMode: boolean }) {
  return <>{[0,1].map((item) => <div key={item} className={`overflow-hidden border loadlink-skeleton ${darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white"}`}><div className={`aspect-[16/9] ${darkMode ? "bg-white/10" : "bg-black/10"}`} /><div className="space-y-3 p-5"><div className={`h-5 w-2/3 ${darkMode ? "bg-white/10" : "bg-black/10"}`} /><div className={`h-4 w-1/3 ${darkMode ? "bg-white/10" : "bg-black/10"}`} /><div className={`h-20 w-full ${darkMode ? "bg-white/10" : "bg-black/10"}`} /></div></div>)}</>;
}
function ShareIcon(){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 16V4m0 0L7 9m5-5 5 5M5 13v6h14v-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
function ReportIcon(){return <svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M5 21V4m0 1h11l-2 4 2 4H5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>}
function MenuIcon(){return <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/></svg>}

function ContactSellerStack({ job, darkMode }: { job: JobListing; darkMode: boolean }) {
  const whatsappPhone = normaliseWhatsapp(job.whatsappNumber || job.contactNumber);
  const message = buildGreeting(job);

  return (
    <div className={`mt-5 overflow-hidden border ${darkMode ? "border-white/10 bg-black" : "border-black/10 bg-[#f8f9ff]"}`}>
      <div className="p-4">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-[#b88900]">Contact poster</p><p className="mt-1 text-xs font-medium opacity-65">Send enquiries through LoadLink Messages. The poster receives them in their inbox.</p>
        <div className={`mt-3 flex items-center gap-3 border p-3 ${darkMode ? "border-white/10 bg-[#090909]" : "border-black/10 bg-white"}`}>
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden border border-[#f6b800]/50 bg-white">
            {job.posterPhoto ? <LoadLinkImage src={job.posterPhoto} alt={job.postedBy} className="h-full w-full object-cover" /> : <PosterUserIcon />}
          </div>
          <div className="min-w-0">
            <h4 className="truncate text-lg font-black">{job.postedBy}</h4>
            <p className={`mt-1 text-xs font-bold ${darkMode ? "text-white/55" : "text-black/55"}`}>{job.city} • {job.group}</p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 border-t border-black/10">
        <a href={`tel:${job.contactNumber.replace(/\s/g, "")}`} className="flex min-h-16 flex-col items-center justify-center gap-1.5 border-r border-black/10 bg-[#168eea] px-2 text-center text-xs font-black uppercase tracking-wide text-white"><PhoneIcon /> Call</a>
        <RequireAuthLink href={`/messages?listing=${encodeURIComponent(job.id)}&suggest=1&draft=${encodeURIComponent(buildMessageSuggestion(job))}`} className="flex min-h-16 flex-col items-center justify-center gap-1.5 border-r border-black/10 bg-[#168eea] px-2 text-center text-xs font-black uppercase tracking-wide text-white"><MessageIcon /> Message</RequireAuthLink>
        <a href={whatsappPhone ? `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(message)}` : "#"} onClick={(e) => { if (!whatsappPhone) { e.preventDefault(); greetPoster(job); } }} target="_blank" rel="noreferrer" className="flex min-h-16 flex-col items-center justify-center gap-1.5 bg-[#0d442b] px-2 text-center text-xs font-black uppercase tracking-wide text-white"><WhatsAppIcon /> WhatsApp</a>
      </div>
    </div>
  );
}
function PosterUserIcon() { return <svg width="38" height="38" viewBox="0 0 24 24" fill="none" className="text-black"><path d="M12 12.2a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM4 21c.7-4.2 3.8-6.9 8-6.9s7.3 2.7 8 6.9" fill="currentColor" /></svg>; }
function PhoneIcon() { return <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M6.6 3.4 9.4 6c.7.6.8 1.6.3 2.4l-1 1.5c1.2 2.4 3 4.2 5.4 5.4l1.5-1c.8-.5 1.8-.4 2.4.3l2.6 2.8c.7.8.7 2-.1 2.7-.9.8-2 1.2-3.2 1.2C9.2 21.3 2.7 14.8 2.7 6.7c0-1.2.4-2.3 1.2-3.2.7-.8 1.9-.9 2.7-.1Z" fill="currentColor" /></svg>; }
function MessageIcon() { return <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v11A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-11Zm2.2-.1 6.3 5.1c.3.3.8.3 1.1 0l6.2-5.1H5.2Z" fill="currentColor" /></svg>; }
function WhatsAppIcon() { return <svg width="26" height="26" viewBox="0 0 32 32" fill="none"><path d="M16 3C8.8 3 3 8.7 3 15.8c0 2.4.7 4.7 1.9 6.7L3.5 29l6.7-1.7c1.8 1 3.8 1.5 5.8 1.5 7.2 0 13-5.7 13-12.8S23.2 3 16 3Zm7.4 18.1c-.3.9-1.8 1.7-2.5 1.8-.7.1-1.5.1-2.4-.2-.6-.2-1.3-.4-2.2-.8-3.9-1.7-6.5-5.6-6.7-5.8-.2-.2-1.6-2.1-1.6-4s1-2.8 1.4-3.2c.3-.4.8-.5 1.1-.5h.8c.3 0 .6.1.8.7.3.7 1 2.4 1.1 2.6.1.2.1.5 0 .7-.1.3-.2.4-.4.7-.2.2-.4.5-.6.7-.2.2-.4.4-.2.8.2.3.8 1.3 1.7 2.1 1.2 1.1 2.2 1.5 2.5 1.7.3.2.6.2.8-.1.2-.3.9-1.1 1.1-1.4.2-.3.5-.3.8-.2.3.1 2.1 1 2.5 1.2.4.2.7.3.8.5.1.2.1 1.1-.2 2Z" fill="currentColor" /></svg>; }

type AnalyticsBreakdown = { label: string; count: number };
type ListingAnalytics = {
  totalViews: number;
  uniqueViewers: number | null;
  lastViewedAt: string | null;
  dailyViews: AnalyticsBreakdown[];
  devices: AnalyticsBreakdown[];
  sources: AnalyticsBreakdown[];
  recentViewers: { name: string; viewedAt: string }[];
  detailed: boolean;
};

function normaliseAnalyticsPayload(data: unknown, job: JobListing): ListingAnalytics {
  const fallback: ListingAnalytics = {
    totalViews: job.viewCount || 0,
    uniqueViewers: null,
    lastViewedAt: job.lastViewedAt || null,
    dailyViews: [],
    devices: [],
    sources: [],
    recentViewers: [],
    detailed: false,
  };
  if (!data || typeof data !== "object") return fallback;
  const raw = data as Record<string, unknown>;
  const toRows = (value: unknown): AnalyticsBreakdown[] => Array.isArray(value)
    ? value.map((row) => {
        const item = row as Record<string, unknown>;
        return { label: String(item.label || item.day || item.name || "Other"), count: Number(item.count || 0) };
      })
    : [];
  return {
    totalViews: Number(raw.total_views ?? raw.totalViews ?? fallback.totalViews),
    uniqueViewers: Number.isFinite(Number(raw.unique_viewers ?? raw.uniqueViewers)) ? Number(raw.unique_viewers ?? raw.uniqueViewers) : null,
    lastViewedAt: String(raw.last_viewed_at ?? raw.lastViewedAt ?? fallback.lastViewedAt ?? "") || null,
    dailyViews: toRows(raw.daily_views ?? raw.dailyViews),
    devices: toRows(raw.devices),
    sources: toRows(raw.sources),
    recentViewers: Array.isArray(raw.recent_viewers ?? raw.recentViewers) ? ((raw.recent_viewers ?? raw.recentViewers) as any[]).map((item:any)=>({name:String(item.name||"LoadLink member"),viewedAt:String(item.viewed_at||item.viewedAt||"")})) : [],
    detailed: true,
  };
}

function ListingAnalyticsModal({ job, ownerKey, onClose }: { job: JobListing; ownerKey: string; onClose: () => void }) {
  const [analytics, setAnalytics] = useState<ListingAnalytics>(() => normaliseAnalyticsPayload(null, job));
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!isSupabaseConfigured || job.id.startsWith("demo-")) {
        if (active) setLoading(false);
        return;
      }
      const { data, error } = await supabase.rpc("get_pro_job_analytics", { p_job_id: job.id, p_owner_key: ownerKey });
      if (active && !error) setAnalytics(normaliseAnalyticsPayload(data, job));
      if (active) setLoading(false);
    }
    load();
    return () => { active = false; };
  }, [job, ownerKey]);

  const maximumDaily = Math.max(1, ...analytics.dailyViews.map((item) => item.count));
  const maximumDevice = Math.max(1, ...analytics.devices.map((item) => item.count));
  const insight = analytics.totalViews === 0
    ? "Your listing has not been opened yet. A clear cover photo, exact location and specific title help people understand it faster."
    : analytics.totalViews < 5
      ? "Your listing is starting to get discovered. Keep the title specific and put the strongest photo first so people know what is available immediately."
      : ["pro", "dealer"].includes(job.packageType || "")
        ? "Your listing is attracting attention. Keep the rate, location and availability current so interested users can act quickly."
        : "Your listing is attracting attention. More complete photos and a clearer rate usually help a listing hold attention when visibility increases.";

  if (!["pro", "dealer"].includes(job.packageType || "")) {
    return <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"><section className="w-full max-w-md border border-[#f6b800]/50 bg-[#080808] p-6 text-white"><p className="text-xs font-black uppercase tracking-[.2em] text-[#f6b800]">Pro analytics</p><h2 className="mt-3 text-3xl font-black">Understand who is finding your listing</h2><p className="mt-4 text-sm leading-7 text-white/60">Standard listings keep their public view count. Pro analytics adds seven-day graphs, traffic sources, devices and signed-in viewers who opened the listing.</p><div className="mt-6 grid gap-3"><RequireAuthLink href="/jobs/list?upgrade=pro" className="flex h-12 items-center justify-center bg-[#f6b800] font-black text-black">View Pro options</RequireAuthLink><button onClick={onClose} className="h-12 border border-white/15 font-black">Not now</button></div></section></div>;
  }

  return (
    <div className="fixed inset-0 z-[9999] overflow-y-auto bg-black/85 p-4 backdrop-blur-sm">
      <section className="mx-auto my-6 max-w-2xl border border-[#f6b800]/60 bg-[#080808] text-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-white/10 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-white/70">Listing analytics</p>
            <h2 className="mt-2 text-2xl font-black">{job.title}</h2>
          </div>
          <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center border border-white/20 text-xl font-black" aria-label="Close analytics"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button>
        </header>

        <div className="grid grid-cols-2 border-b border-white/10 md:grid-cols-3">
          <Metric label="Total views" value={String(analytics.totalViews)} />
          <Metric label="Unique viewers" value={analytics.uniqueViewers === null ? "Tracking" : String(analytics.uniqueViewers)} />
          <Metric label="Last viewed" value={analytics.lastViewedAt ? new Date(analytics.lastViewedAt).toLocaleDateString() : "Not yet"} wide />
        </div>

        <div className="grid gap-6 p-5 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold tracking-[0.01em] text-white/80">Views over 7 days</h3>
            {loading ? <div className="mt-4 h-36 loadlink-skeleton bg-white/5" /> : analytics.dailyViews.length ? (
              <div className="mt-4 flex h-40 items-end gap-2 border-b border-white/15 px-1 pb-2">
                {analytics.dailyViews.map((item) => (
                  <div key={item.label} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-[10px] font-black text-white/55">{item.count}</span>
                    <div className="w-full min-w-3 bg-[#f6b800]" style={{ height: `${Math.max(6, (item.count / maximumDaily) * 105)}px` }} />
                    <span className="max-w-full truncate text-[9px] font-bold uppercase text-white/45">{item.label}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-4 border border-white/10 p-4 text-sm leading-6 text-white/55">Daily diagrams begin collecting after the analytics database update. Your current total remains visible above.</div>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold tracking-[0.01em] text-white/80">Viewer devices</h3>
            {analytics.devices.length ? <div className="mt-4 space-y-4">{analytics.devices.map((item) => (
              <div key={item.label}>
                <div className="mb-1.5 flex justify-between text-xs font-bold"><span className="capitalize">{item.label}</span><span>{item.count}</span></div>
                <div className="h-2 bg-white/10"><div className="h-full bg-[#f6b800]" style={{ width: `${Math.max(4, (item.count / maximumDevice) * 100)}%` }} /></div>
              </div>
            ))}</div> : <div className="mt-4 border border-white/10 p-4 text-sm leading-6 text-white/55">Device information is privacy-friendly and only shows grouped totals, never personal identities.</div>}
          </div>
        </div>

        {analytics.sources.length ? (
          <div className="border-t border-white/10 px-5 py-5">
            <h3 className="text-sm font-semibold tracking-[0.01em] text-white/80">How viewers found it</h3>
            <div className="mt-3 flex flex-wrap gap-2">{analytics.sources.map((item) => <span key={item.label} className="rounded-full border border-white/15 px-3 py-2 text-xs font-bold capitalize">{item.label}: {item.count}</span>)}</div>
          </div>
        ) : null}

        <div className="border-t border-white/10 p-5"><h3 className="text-sm font-semibold tracking-[0.01em] text-white/80">Signed-in viewers</h3>{analytics.recentViewers.length?<div className="mt-4 grid gap-3 sm:grid-cols-2">{analytics.recentViewers.map((viewer,index)=><div key={viewer.name+index} className="flex items-center gap-3 border border-white/10 p-3"><div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f6b800] font-black text-black">{viewer.name.slice(0,1).toUpperCase()}</div><div><p className="text-sm font-black">{viewer.name}</p><p className="text-[10px] text-white/40">{viewer.viewedAt?new Date(viewer.viewedAt).toLocaleString():"Viewed your listing"}</p></div></div>)}</div>:<p className="mt-3 text-sm leading-6 text-white/50">Anonymous views remain private. Signed-in members will appear here after they open the listing.</p>}</div>

        <div className="border-t border-[#f6b800]/30 bg-[#120f03] p-5">
          <p className="text-xs font-semibold tracking-[0.01em] text-white/75">Visibility advice</p>
          <p className="mt-2 text-sm font-semibold leading-6 text-white/70">{insight}</p>
        </div>
      </section>
    </div>
  );
}

function Metric({ label, value, wide = false }: { label: string; value: string; wide?: boolean }) {
  return <div className={`border-r border-white/10 p-4 last:border-r-0 ${wide ? "col-span-2 md:col-span-1" : ""}`}><p className="text-[10px] font-black uppercase tracking-[0.14em] text-white/45">{label}</p><p className="mt-2 text-xl font-bold text-white">{value}</p></div>;
}

function PhotoGalleryModal({ job, onClose }: { job: JobListing; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[9998] overflow-y-auto bg-black/90 p-4 backdrop-blur-sm">
      <div className="mx-auto max-w-3xl">
        <div className="sticky top-4 z-10 mb-4 flex items-center justify-between border border-white/15 bg-black px-4 py-3 text-white">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.16em] text-[#f6b800]">{job.photos.length} photo{job.photos.length === 1 ? "" : "s"}</p>
            <h3 className="text-lg font-black">{job.title}</h3>
          </div>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center border border-white/20 text-2xl font-black" aria-label="Close"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button>
        </div>

        <div className="grid gap-4">
          {job.photos.map((photo, index) => (
            <figure key={photo + index} className="border border-white/10 bg-black">
              <LoadLinkImage src={photo} alt={`${job.title} photo ${index + 1}`} className="h-auto w-full object-contain" />
              {index === 0 ? <figcaption className="px-4 py-3 text-xs font-black uppercase tracking-[0.16em] text-[#f6b800]">Cover photo</figcaption> : null}
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}

function EditJobModal({ job, ownerKey, onClose, onUpdated }: { job: JobListing; ownerKey: string; onClose: () => void; onUpdated: () => void }) {
  const [title, setTitle] = useState(job.title);
  const [city, setCity] = useState(job.city);
  const [group, setGroup] = useState<VehicleGroup>(job.group);
  const [rate, setRate] = useState(job.rate);
  const [contactNumber, setContactNumber] = useState(job.contactNumber);
  const [description, setDescription] = useState(job.description);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);

    const { data, error } = await supabase.rpc("update_job_listing", {
      p_job_id: job.id,
      p_owner_key: ownerKey,
      p_title: title,
      p_city: city,
      p_vehicle_group: group,
      p_rate: rate,
      p_contact_number: contactNumber,
      p_description: description,
    });

    setSaving(false);

    if (error || data !== true) {
      alert("This post can only be edited from the device that created it.");
      return;
    }

    onUpdated();
  }

  return (
    <div className="fixed inset-0 z-[9999] overflow-y-auto bg-black/90 p-4 backdrop-blur-sm">
      <div className="mx-auto max-w-xl border border-[#f6b800] bg-black p-5 text-white">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-2xl font-black">Edit post</h3>
          <button onClick={onClose} className="flex h-10 w-10 items-center justify-center border border-white/20 text-2xl font-black" aria-label="Close"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button>
        </div>

        <div className="grid gap-3">
          <input value={title} onChange={(e) => setTitle(e.target.value)} className="h-12 bg-white px-4 font-bold text-black" />
          <SouthAfricaLocationInput value={city} onChange={setCity} darkMode={false} placeholder="City, town or province" className="h-12 w-full bg-white px-4 font-bold text-black" />
          <select value={group} onChange={(e) => setGroup(e.target.value as VehicleGroup)} className="h-12 bg-white px-4 font-bold text-black">
            {vehicleGroups.map((item) => <option key={item}>{item}</option>)}
          </select>
          <input value={rate} onChange={(e) => setRate(e.target.value)} className="h-12 bg-white px-4 font-bold text-black" />
          <input value={contactNumber} onChange={(e) => setContactNumber(e.target.value)} className="h-12 bg-white px-4 font-bold text-black" />
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-32 bg-white px-4 py-3 font-bold text-black" />
          <button onClick={save} disabled={saving} className="h-12 bg-[#f6b800] font-black uppercase tracking-wide text-black">
            {saving ? "Saving..." : "Save changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Header({ darkMode, toggleDarkMode }: { darkMode: boolean; toggleDarkMode: () => void }) {
  return (
    <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleDarkMode} />
  );
}

function HeaderUserPlusIcon() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" className="shrink-0">
      <path d="M10.4 11.2a4.1 4.1 0 1 0 0-8.2 4.1 4.1 0 0 0 0 8.2ZM3.2 20.4c.55-3.85 3.35-6.4 7.2-6.4 2.1 0 3.86.76 5.1 2.07" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 14.2v6.6M14.7 17.5h6.6" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}


