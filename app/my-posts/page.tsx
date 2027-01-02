"use client";

import {LoadLinkFilterTrigger,LoadLinkFilterPanel} from "@/components/LoadLinkFilterControl";
import LoadLinkSortControl from "@/components/LoadLinkSortControl";


import LoadLinkImage from "@/components/LoadLinkImage";

import LoadLinkIcon from "@/components/LoadLinkIcon";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";

import Link from "next/link";
import { type ChangeEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

import AuthStatusButton from "@/components/AuthStatusButton";
import HomeLogoLink from "@/components/HomeLogoLink";
import LoadLinkLoading from "@/components/LoadLinkLoading";
import SiteMenu from "@/components/SiteMenu";
import LoadLinkPagination from "@/components/LoadLinkPagination";
import LoadLinkThemeToggle from "@/components/LoadLinkThemeToggle";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import { currentRelativePath, isAuthenticatedUser, loginHref } from "@/lib/auth";
import { getOwnerKeys } from "@/lib/chatKeys";
import { formatListingRate } from "@/lib/formatCurrency";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { requestListingRenewal } from "@/lib/packageAccess";
import { imageExtension, inferUploadContentType, prepareImageFileForForm, readableUploadError, revokePreviewUrl, validateImageFile } from "@/lib/mobilePosting";
import { withTransientRetry } from "@/lib/reliableSupabase";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type ListingStatus = "active" | "filled" | "closed" | "draft";
type ModerationStatus = "pending" | "approved" | "rejected";

type MyListing = {
  id: string;
  title: string;
  city: string;
  vehicle_group: string;
  rate: string;
  posted_by: string;
  contact_number: string;
  description: string;
  photos: string[] | null;
  sponsored: boolean | null;
  package_type: string | null;
  created_at: string | null;
  view_count: number | null;
  last_viewed_at: string | null;
  user_id: string | null;
  status?: ListingStatus | "paused" | null;
  moderation_status?: ModerationStatus | null;
  lifecycle_status?: string | null;
  moderation_notes?: string | null;
  moderated_at?: string | null;
  listing_kind?: string | null;
  expires_at?: string | null;
  stock_status?: string | null;
  availability_confirmed_at?: string | null;
};




type VerificationMap = Record<string, string>;
type Filter = "all" | "active" | "review" | "closed";
type MyPostsSort = "newest" | "views" | "oldest" | "status";
const POSTS_PER_PAGE = 7;

type AnalyticsPayload = {
  total_views?: number;
  unique_viewers?: number;
  last_viewed_at?: string | null;
  daily_views?: Array<{ label: string; count: number }>;
  devices?: Array<{ label: string; count: number }>;
  sources?: Array<{ label: string; count: number }>;
};

export default function MyPostsPage() {
  const router = useRouter();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [authReady, setAuthReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<MyListing[]>([]);
  const [verificationStatuses, setVerificationStatuses] = useState<VerificationMap>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [filterOpen,setFilterOpen]=useState(false);
  const [sortMode, setSortMode] = useState<MyPostsSort>("newest");
  const [currentPage, setCurrentPage] = useState(1);
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<MyListing | null>(null);
  const [analyticsListing, setAnalyticsListing] = useState<MyListing | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [lockedAnalytics, setLockedAnalytics] = useState<MyListing | null>(null);

  useEffect(() => {
    let active = true;

    async function start() {
      if (!active) return;
      await verifyAndLoad();
    }

    queueMicrotask(() => { void start(); });
    return () => { active = false; };
    // The page intentionally performs its one-time account bootstrap on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function verifyAndLoad() {
    if (!isSupabaseConfigured) {
      router.replace(loginHref(currentRelativePath()));
      return;
    }

    const { data: { user } } = await supabase.auth.getUser();
    if (!isAuthenticatedUser(user)) {
      router.replace(loginHref(currentRelativePath()));
      return;
    }

    const legacyOwnerKeys = getOwnerKeys();
    for (const ownerKey of legacyOwnerKeys) {
      try {
        await supabase.rpc("claim_guest_listings", { p_owner_key: ownerKey });
      } catch {
        // Guest-claim failure should not block the user from viewing their posts.
      }
    }
    setAuthReady(true);
    await loadListings(user.id);
  }

  async function loadListings(userId?: string) {
    setLoading(true);
    setMessage("");
    try {
      let currentUserId = userId;
      if (!currentUserId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!isAuthenticatedUser(user)) throw new Error("Sign in required.");
        currentUserId = user.id;
      }

      const results: MyListing[] = [];
      const byUser = await supabase
        .from("job_listings")
        .select("id,title,city,vehicle_group,rate,posted_by,contact_number,description,photos,sponsored,package_type,created_at,view_count,last_viewed_at,user_id,status,moderation_status,moderation_notes,moderated_at,listing_kind,expires_at,stock_status,availability_confirmed_at,lifecycle_status")
        .eq("user_id", currentUserId)
        .order("created_at", { ascending: false });

      if (!byUser.error) results.push(...((byUser.data || []) as MyListing[]));
      else if (/status|column|schema cache/i.test(byUser.error.message)) {
        const fallback = await supabase
          .from("job_listings")
          .select("id,title,city,vehicle_group,rate,posted_by,contact_number,description,photos,sponsored,package_type,created_at,view_count,last_viewed_at,user_id,moderation_status,moderation_notes,moderated_at,listing_kind,expires_at,stock_status,availability_confirmed_at,lifecycle_status")
          .eq("user_id", currentUserId)
          .order("created_at", { ascending: false });
        if (fallback.error) throw fallback.error;
        results.push(...((fallback.data || []) as MyListing[]));
      } else {
        throw byUser.error;
      }

      const currentResults = results
        .filter((item) => !["deleted", "removed"].includes(String(item.status || "").toLowerCase()))
        .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
      setListings(currentResults);

      if (currentResults.length) {
        const verification = await supabase
          .from("vehicle_verifications")
          .select("listing_id,status")
          .in("listing_id", currentResults.map((item) => item.id));
        if (!verification.error) {
          const next: VerificationMap = {};
          (verification.data || []).forEach((row) => { next[row.listing_id] = row.status; });
          setVerificationStatuses(next);
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Your posts could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  async function deleteListing(listing: MyListing) {
    if (!confirm(`Delete “${listing.title}” permanently?`)) return;
    setMessage("");
    const result = await supabase.rpc("delete_my_listing", { p_listing_id: listing.id, p_owner_key: "" });
    if (result.error || result.data !== true) {
      setMessage(result.error?.message || "This post could not be deleted. Run the new LoadLink SQL if this is your first update.");
      return;
    }
    await loadListings();
  }

  async function setStatus(listing: MyListing, status: ListingStatus) {
    setMessage("");
    const result = await supabase.rpc("set_my_listing_status", { p_listing_id: listing.id, p_status: status, p_owner_key: "" });
    if (result.error || result.data !== true) {
      setMessage(result.error?.message || "The listing status could not be changed.");
      return;
    }
    setListings((current) => current.map((item) => item.id === listing.id ? { ...item, status } : item));
  }

  async function confirmVehicleAvailability(listing:MyListing,available:boolean){
    setMessage("");
    const result=await supabase.rpc("loadlink_confirm_my_vehicle_availability",{p_listing_id:listing.id,p_is_available:available});
    if(result.error){setMessage(result.error.message||"Could not update vehicle availability.");return;}
    setListings(current=>current.map(item=>item.id===listing.id?{...item,
      stock_status:available?"available":"removed",availability_confirmed_at:new Date().toISOString()}:item));
    setMessage(available?"Vehicle availability confirmed.":"Vehicle hidden from the marketplace. You can restore it while paid access remains valid.");
  }

  async function renewListing(listing: MyListing) {
    const raw = window.prompt("How many days would you like to renew this listing for? Standard costs R14 per listing day.", "7");
    if (!raw) return;
    const days = Math.max(1, Math.min(365, Math.floor(Number(raw) || 0)));
    if (!days) return;
    setMessage("");
    try {
      const payment = await requestListingRenewal(listing.id, days);
      setMessage(`Renewal request ${payment.reference} was created for R${(payment.amount_cents / 100).toFixed(2)}. The expiry date updates automatically when payment is marked paid.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The renewal request could not be created.");
    }
  }

  async function openAnalytics(listing: MyListing) {
    if (!["pro", "dealer"].includes(listing.package_type || "manual")) {
      setLockedAnalytics(listing);
      return;
    }
    setAnalyticsListing(listing);
    setAnalytics(null);
    setAnalyticsLoading(true);
    const result = await supabase.rpc("get_pro_job_analytics", {
      p_job_id: listing.id,
      p_owner_key: "",
    });
    if (!result.error) setAnalytics((result.data || {}) as AnalyticsPayload);
    setAnalyticsLoading(false);
  }

  const filteredListings = useMemo(() => {
    const filtered = listings.filter((listing) => {
      const moderation = listing.moderation_status || "pending";
      if (filter === "active") return ["Live", "Reserved"].includes(postStateLabel(listing));
      if (filter === "review") return moderation === "pending" || moderation === "rejected";
      if (filter === "closed") return ["Closed", "Filled", "Expired", "Sold", "Leased", "Archived", "Unavailable", "Hidden", "Paused"].includes(postStateLabel(listing));
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortMode === "views") return Number(b.view_count || 0) - Number(a.view_count || 0);
      if (sortMode === "oldest") return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
      if (sortMode === "status") return postStateLabel(a).localeCompare(postStateLabel(b));
      return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
    });
  }, [filter, listings, sortMode]);

  const totalPages = Math.max(1, Math.ceil(filteredListings.length / POSTS_PER_PAGE));
  const paginatedListings = useMemo(() => {
    const start = (currentPage - 1) * POSTS_PER_PAGE;
    return filteredListings.slice(start, start + POSTS_PER_PAGE);
  }, [currentPage, filteredListings]);

  useEffect(() => { setCurrentPage(1); }, [filter, sortMode]);
  useEffect(() => { if (currentPage > totalPages) setCurrentPage(totalPages); }, [currentPage, totalPages]);

  const activeCount = listings.filter((item) => ["Live", "Reserved"].includes(postStateLabel(item))).length;
  const reviewCount = listings.filter((item) => ["pending", "rejected"].includes(item.moderation_status || "pending")).length;
  const totalViews = listings.reduce((sum, item) => sum + Number(item.view_count || 0), 0);

  if (!authReady) return <main className="min-h-screen bg-black text-white"><LoadLinkLoading /></main>;

  const surface = darkMode ? "border-white/10 bg-[#0c0c0c] text-white" : "border-black/10 bg-white text-black";
  const muted = darkMode ? "text-white/50" : "text-black/50";

  return (
    <main className={`min-h-screen ${darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black"}`}>
      <Header darkMode={darkMode} toggleTheme={toggleTheme} />

      <section className={`border-b px-4 py-7 md:px-6 md:py-9 ${darkMode ? "border-white/10 bg-[#070707]" : "border-black/10 bg-[#f8f4ea]"}`}>
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <h1 className="text-4xl font-black tracking-[-0.055em] md:text-5xl">My posts</h1>
              <p className={`mt-2 max-w-xl text-sm leading-6 ${muted}`}>Track, edit and manage your jobs, contracts and vehicle listings.</p>

            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <Link href="/jobs/list" className="flex h-11 items-center justify-center rounded-xl border border-[#f6b800] px-4 text-xs font-black text-[#b88900]">Post opportunity</Link>
              <Link href="/list-your-vehicle" className="flex h-11 items-center justify-center rounded-xl bg-[#f6b800] px-4 text-xs font-black text-black">List vehicle</Link>
            </div>
          </div>

          {filter === "review" ? (
            <div className={`mt-6 rounded-[24px] border p-5 ${surface}`}>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div><p className="text-xs font-black">Review</p><h2 className="mt-1 text-2xl font-black tracking-[-.04em]">Only the posts that need attention.</h2><p className={`mt-2 max-w-2xl text-xs font-semibold leading-5 ${muted}`}>Rejected posts show the correction to make. Submitted posts can be opened without taking any further action.</p></div>
                <div className="flex flex-wrap gap-2"><span className="rounded-full bg-red-500/10 px-3 py-2 text-[10px] font-black text-red-500">{listings.filter((item) => (item.moderation_status || "pending") === "rejected").length} need changes</span><span className="rounded-full bg-black/5 px-3 py-2 text-[10px] font-black text-black/55">{listings.filter((item) => (item.moderation_status || "pending") === "pending").length} submitted</span></div>
              </div>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <DashboardMetric label="Total" value={String(listings.length)} darkMode={darkMode} />
              <DashboardMetric label="Live" value={String(activeCount)} darkMode={darkMode} />
              <DashboardMetric label="In review / changes" value={String(reviewCount)} darkMode={darkMode} />
              <DashboardMetric label="Total views" value={String(totalViews)} darkMode={darkMode} />
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 py-6 md:px-6 md:py-8">
        <div className="ll-marketplace-toolbar mb-4"><LoadLinkSortControl darkMode={darkMode} value={sortMode} onChange={(value) => setSortMode(value as MyPostsSort)} options={[{ value: "newest", label: "Newest first" }, { value: "views", label: "Most viewed" }, { value: "status", label: "Status" }, { value: "oldest", label: "Oldest first" }]} /><LoadLinkFilterTrigger open={filterOpen} count={filter==="all"?0:1} onClick={()=>setFilterOpen(true)}/></div>
        <LoadLinkFilterPanel open={filterOpen} onClose={()=>setFilterOpen(false)} darkMode={darkMode} footer={<><button type="button" className="ll-filter-reset" onClick={()=>setFilter("all")}>Clear all</button><button type="button" className="ll-filter-apply" onClick={()=>setFilterOpen(false)}>Show posts</button></>}><fieldset className="ll-filter-field"><legend>Post status</legend><div className="ll-filter-options">{([["all","All posts"],["active","Live"],["review","In review"],["closed","Completed"]] as const).map(([v,label])=><button type="button" key={v} aria-pressed={filter===v} onClick={()=>setFilter(v)}>{label}</button>)}</div></fieldset></LoadLinkFilterPanel>
        <p className="mb-3 text-xs font-semibold opacity-65">{filter==="all"?"All posts":filter==="active"?"Live posts":filter==="review"?"Posts under review":"Completed posts"} · {filteredListings.length}</p>

        {message ? <div className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm font-bold text-red-500">{message}</div> : null}

        {loading ? <div className="min-h-64"><LoadLinkLoading /></div> : filteredListings.length ? (
          <>
            <div className="grid gap-3">
              {paginatedListings.map((listing) => {
                const status = listing.status || "active";
                const moderationStatus = listing.moderation_status || "pending";
                const isPro = ["pro", "dealer"].includes(listing.package_type || "");
                const isManualVehicle = listing.listing_kind === "vehicle" && listing.package_type === "manual";
                const expired = Boolean(listing.expires_at && new Date(listing.expires_at) <= new Date());
                const verificationStatus = verificationStatuses[listing.id];
                const state = postStateLabel(listing);
                const tone = postStateTone(listing, darkMode);
                const inactive = inactiveReason(listing);

                if (filter === "review") {
                  return <ReviewPostCard key={listing.id} listing={listing} darkMode={darkMode} surface={surface} muted={muted} onEdit={() => setEditing(listing)} />;
                }

                return (
                  <article key={listing.id} data-loadlink-post-card="owned" className={`overflow-hidden rounded-[22px] border ${surface}`}>
                    <div className="ll-owned-post-grid grid grid-cols-[112px_minmax(0,1fr)] md:grid-cols-[168px_minmax(0,1fr)]">
                      <div className="ll-owned-post-thumb relative min-h-[148px] overflow-hidden bg-black md:min-h-[190px]">
                        <LoadLinkImage src={listing.photos?.[0] || "/images/jobs/job-card-1.jpg"} alt={listing.title} loading="lazy" className="h-full w-full object-cover" />
                        <span className={`absolute left-2.5 top-2.5 rounded-full px-2.5 py-1 text-[8px] font-black uppercase tracking-[.08em] ${tone}`}>{state}</span>
                        {verificationStatus === "verified" ? <span className="absolute bottom-2.5 left-2.5 max-w-[calc(100%-20px)] truncate rounded-full bg-black/75 px-2.5 py-1 text-[8px] font-black text-white">{verificationStatus.replaceAll("_", " ")}</span> : null}
                      </div>

                      <div className="ll-owned-post-copy min-w-0 p-3.5 md:p-5">
                        <div className="flex min-w-0 items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className={`truncate text-[9px] font-black uppercase tracking-[.11em] ${muted}`}>{listing.city} · {listing.vehicle_group}</p>
                            <h2 className="mt-1 line-clamp-2 text-lg font-black tracking-[-.03em] md:text-2xl">{listing.title}</h2>
                            <p className="mt-1 text-xs font-black text-[#b88900] md:text-sm">{formatListingRate(listing.rate)}</p>
                          </div>
                          <span className={`hidden shrink-0 rounded-full px-2.5 py-1.5 text-[8px] font-black uppercase sm:inline-flex ${isPro ? "bg-[#f6b800] text-black" : darkMode ? "bg-white/8 text-white/65" : "bg-black/5 text-black/60"}`}>{listing.package_type === "dealer" ? "Dealer" : isPro ? "Pro" : "Standard"}</span>
                        </div>

                        <div className={`mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-bold ${muted}`}>
                          <span>{listing.view_count || 0} views</span>
                          <span>Submitted {shortDate(listing.created_at)}</span>
                          
                        </div>

                        {inactive ? (
                          <div className={`mt-3 rounded-xl border px-3 py-2.5 ${
                            inactive.tone === "danger"
                              ? "border-red-500/35 bg-red-500/10"
                              : inactive.tone === "review"
                                ? "border-[#f6b800]/30 bg-[#f6b800]/8"
                                : darkMode
                                  ? "border-white/10 bg-white/[.035]"
                                  : "border-black/10 bg-black/[.025]"
                          }`}>
                            <p className={`text-[11px] font-black ${inactive.tone === "danger" ? "text-red-400" : inactive.tone === "review" ? "text-[#b88900]" : ""}`}>{inactive.title}</p>
                            <p className={`mt-1 line-clamp-2 text-[10px] leading-4 ${muted}`}>{inactive.copy}</p>
                          </div>
                        ) : null}

                        {listing.listing_kind==="vehicle" && moderationStatus==="approved" && status==="active" ? (
                          <div className={`mt-3 rounded-xl border p-3 ${darkMode?"border-white/10 bg-white/[.025]":"border-black/10 bg-black/[.025]"}`}>
                            <p className="text-xs font-black">Vehicle availability</p>
                            <p className={`mt-1 text-[11px] leading-5 ${muted}`}>{listing.stock_status==="removed"?"Hidden from public search":listing.availability_confirmed_at?("Last confirmed "+formatDate(listing.availability_confirmed_at)):"Please confirm that this vehicle is still available."}</p>
                            <div className="mt-3 flex flex-wrap gap-2">
                              <button type="button" onClick={()=>void confirmVehicleAvailability(listing,true)} className="rounded-xl bg-[#f6b800] px-3 py-2 text-xs font-black text-black">{listing.stock_status==="removed"?"Restore availability":"Still available"}</button>
                              {listing.stock_status!=="removed"?<button type="button" onClick={()=>void confirmVehicleAvailability(listing,false)} className="rounded-xl border border-current/15 px-3 py-2 text-xs font-black">Hide listing</button>:null}
                            </div>
                          </div>
                        ):null}
                        {isManualVehicle && listing.expires_at ? <div className={`mt-3 rounded-xl border px-3 py-2.5 ${expired ? "border-red-500/35 bg-red-500/10" : "border-[#f6b800]/25 bg-[#f6b800]/8"}`}><p className="text-[10px] font-black">{expired ? "Listing expired" : `Expires ${formatDate(listing.expires_at)}`}</p>{!expired ? <button type="button" onClick={() => void renewListing(listing)} className="mt-1.5 text-[10px] font-black text-[#b88900] underline underline-offset-4">Renew</button> : null}</div> : null}

                        {moderationStatus === "rejected" ? (
                          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                            <button
                              type="button"
                              onClick={() => setEditing(listing)}
                              className="col-span-2 flex h-10 w-full items-center justify-center rounded-xl bg-[#f6b800] px-4 text-[11px] font-black text-black shadow-[0_8px_22px_rgba(246,184,0,.12)]"
                            >
                              Edit & resubmit
                            </button>
                            <Link href={`/submissions/${listing.id}`} className={`flex h-9 min-w-0 items-center justify-center rounded-xl border px-3 text-[11px] font-black ${darkMode ? "border-white/15" : "border-black/10"}`}>View post</Link>
                            <details className="relative shrink-0">
                              <summary aria-label="More post actions" className={`flex h-9 w-10 cursor-pointer list-none items-center justify-center rounded-xl border text-base font-black ${darkMode ? "border-white/15" : "border-black/10"}`}>•••</summary>
                              <div className={`absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-xl border shadow-xl ${surface}`}>
                                <button type="button" onClick={() => void openAnalytics(listing)} className="block w-full px-4 py-3 text-left text-xs font-black">{isPro ? "View analytics" : "Analytics options"}</button>
                                <button type="button" onClick={() => void deleteListing(listing)} className="block w-full border-t border-red-500/20 px-4 py-3 text-left text-xs font-black text-red-500">Delete post</button>
                              </div>
                            </details>
                          </div>
                        ) : (
                          <div className="ll-owned-post-actions mt-3 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
                            <Link href={`/submissions/${listing.id}`} className={`flex h-9 min-w-[54px] items-center justify-center whitespace-nowrap rounded-xl border px-2.5 text-[11px] font-black ${darkMode ? "border-white/15" : "border-black/10"}`}>View</Link>
                            <button type="button" onClick={() => setEditing(listing)} className="h-9 min-w-0 truncate rounded-xl bg-[#f6b800] px-2 text-[11px] font-black leading-none text-black sm:px-3">Edit post</button>
                            <details className="relative shrink-0">
                              <summary aria-label="More post actions" className={`flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-xl border text-base font-black ${darkMode ? "border-white/15" : "border-black/10"}`}>•••</summary>
                              <div className={`absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-xl border shadow-xl ${surface}`}>
                                <button type="button" onClick={() => void openAnalytics(listing)} className="block w-full px-4 py-3 text-left text-xs font-black">{isPro ? "View analytics" : "Analytics options"}</button>
                                {moderationStatus === "approved" ? status === "active" ? <button type="button" onClick={() => void setStatus(listing, "filled")} className="block w-full border-t border-current/10 px-4 py-3 text-left text-xs font-black">Mark as filled</button> : <button type="button" onClick={() => void setStatus(listing, "active")} className="block w-full border-t border-current/10 px-4 py-3 text-left text-xs font-black">Reopen post</button> : null}
                                <button type="button" onClick={() => void deleteListing(listing)} className="block w-full border-t border-red-500/20 px-4 py-3 text-left text-xs font-black text-red-500">Delete post</button>
                              </div>
                            </details>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
            {filteredListings.length > 0 ? <LoadLinkPagination current={currentPage} total={totalPages} onChange={setCurrentPage} darkMode={darkMode} label="My post pages" /> : null}
          </>
        ) : (
          <>
            <div className={`rounded-[22px] border p-9 text-center ${surface}`}>
              <h2 className="text-2xl font-black">Nothing in this view</h2>
              <p className={`mx-auto mt-2 max-w-md text-sm leading-6 ${muted}`}>Change the filter or create a new LoadLink opportunity.</p>
              <div className="mt-5 flex justify-center gap-2"><Link href="/jobs/list" className="rounded-xl bg-[#f6b800] px-5 py-3 text-xs font-black text-black">Post opportunity</Link><Link href="/list-your-vehicle" className={`rounded-xl border px-5 py-3 text-xs font-black ${darkMode ? "border-white/15" : "border-black/15"}`}>List vehicle</Link></div>
            </div>
          </>
        )}
      </section>

      {editing ? <EditModal listing={editing} darkMode={darkMode} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); loadListings(); }} /> : null}
      {lockedAnalytics ? <LockedAnalyticsModal onClose={() => setLockedAnalytics(null)} /> : null}
      {analyticsListing ? <AnalyticsModal listing={analyticsListing} data={analytics} loading={analyticsLoading} onClose={() => setAnalyticsListing(null)} /> : null}
    </main>
  );
}

function cleanDescription(value: string) {
  return value.replace(/^Listing type:\s*[^\n]+\n?/i, "").replace(/^Vehicle needed:\s*[^\n]+\n?/im, "").trim();
}

function formatDate(value: string | null) {
  if (!value) return "recently";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
  return date.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
}

function Header({ darkMode, toggleTheme }: { darkMode: boolean; toggleTheme: () => void }) {
  return <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />;
}

function FilterButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className={`shrink-0 rounded-xl border px-4 py-2.5 text-xs font-black ${active ? "border-[#f6b800] bg-[#f6b800] text-black" : "border-black/15"}`}>{children}</button>;
}

function DashboardMetric({ label, value, darkMode }: { label: string; value: string; darkMode: boolean }) {
  return <div className={`rounded-xl border p-3.5 ${darkMode ? "border-white/10 bg-white/[.035]" : "border-black/10 bg-white"}`}><p className={`text-[9px] font-black uppercase tracking-[.12em] ${darkMode ? "text-white/40" : "text-black/40"}`}>{label}</p><p className="mt-1 text-xl font-black">{value}</p></div>;
}

function shortDate(value: string | null) {
  if (!value) return "Recent";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Recent" : date.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}

function postStateLabel(listing: MyListing, now = Date.now()) {
  const moderation = listing.moderation_status;
  const status = listing.status;
  if (moderation === "rejected") return "Needs changes";
  if (moderation !== "approved") return "Submitted";
  if (status === "filled") return "Filled";
  if (status === "closed") return "Closed";
  if (listing.expires_at && (!Number.isFinite(Date.parse(listing.expires_at)) || Date.parse(listing.expires_at) <= now)) return "Expired";
  if (listing.stock_status === "sold") return "Sold";
  if (listing.stock_status === "leased") return "Leased";
  if (listing.stock_status === "archived") return "Archived";
  if (listing.stock_status === "expired") return "Expired";
  if (listing.stock_status === "removed") return "Hidden";
  if (listing.stock_status === "unavailable") return "Unavailable";
  if (listing.stock_status === "paused" || status === "paused" || listing.lifecycle_status === "paused") return "Paused";
  if (status === "draft" || listing.lifecycle_status === "draft") return "Draft";
  if (status !== "active" || listing.lifecycle_status !== "live") return "Not published";
  if (listing.stock_status === "reserved") return "Reserved";
  if (listing.stock_status && listing.stock_status !== "available") return "Unavailable";
  return "Live";
}

function postStateTone(listing: MyListing, darkMode: boolean) {
  const label = postStateLabel(listing);
  if (label === "Live") return "bg-emerald-500 text-white";
  if (label === "Needs changes") return "bg-red-600 text-white";
  if (label === "Submitted") return darkMode ? "bg-black/80 text-white" : "bg-white/90 text-black";
  return darkMode ? "bg-black/80 text-white" : "bg-white/90 text-black";
}

function inactiveReason(listing: MyListing) {
  const moderation = listing.moderation_status || "pending";
  const status = listing.status || "active";
  if (moderation === "rejected") {
    return {
      title: "Not approved by LoadLink",
      copy: listing.moderation_notes || "This post did not pass review. Edit the details or replace the photos, then resubmit it.",
      tone: "danger" as const,
    };
  }
  if (moderation === "pending") {
    return {
      title: "Submission complete",
      copy: "Your post is saved privately. You can view and edit it here.",
      tone: "review" as const,
    };
  }
  if (status === "filled") {
    return { title: "No longer active", copy: "You marked this opportunity as filled. It is no longer shown as available.", tone: "quiet" as const };
  }
  if (status === "closed") {
    return { title: "No longer active", copy: "This post was closed by you and has been removed from active results.", tone: "quiet" as const };
  }
  const state = postStateLabel(listing);
  if (state === "Draft" || state === "Not published") {
    return { title: state, copy: "This post is not publicly available.", tone: "quiet" as const };
  }
  if (["Expired", "Sold", "Leased", "Archived", "Unavailable", "Hidden", "Paused"].includes(state)) {
    return { title: state, copy: "This post is not currently available for new enquiries.", tone: "quiet" as const };
  }
  return null;
}

function ReviewPostCard({ listing, darkMode, surface, muted, onEdit }: { listing: MyListing; darkMode: boolean; surface: string; muted: string; onEdit: () => void }) {
  const moderation = listing.moderation_status || "pending";
  const rejected = moderation === "rejected";
  const feedback = listing.moderation_notes || (rejected ? "LoadLink needs a correction before this post can go live." : "Your submission is complete. No action is needed right now.");
  return (
    <article data-loadlink-post-card="review" className={`overflow-hidden rounded-[24px] border ${surface}`}>
      <div className="flex gap-4 p-4 sm:p-5">
        <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-[18px] bg-black sm:h-28 sm:w-28">
          <LoadLinkImage src={listing.photos?.[0] || "/images/jobs/job-card-1.jpg"} alt={listing.title} loading="lazy" className="h-full w-full object-cover" />
          <span className={`absolute left-2 top-2 rounded-full px-2 py-1 text-[8px] font-black uppercase ${rejected ? "bg-red-600 text-white" : "bg-[#f6b800] text-black"}`}>{rejected ? "Needs changes" : "Submitted"}</span>
        </div>
        <div className="min-w-0 flex-1">
          <p className={`truncate text-[9px] font-black uppercase tracking-[.11em] ${muted}`}>{listing.city} · {listing.vehicle_group}</p>
          <h2 className="mt-1 line-clamp-2 text-xl font-black tracking-[-.035em]">{listing.title}</h2>
          <p className="mt-1 text-xs font-black text-[#b88900]">{formatListingRate(listing.rate)}</p>
          <div className={`mt-3 rounded-2xl border px-3 py-2.5 ${rejected ? "border-red-500/25 bg-red-500/[.07]" : darkMode ? "border-white/8 bg-white/[.025]" : "border-black/8 bg-black/[.02]"}`}>
            <p className={`text-[10px] font-black ${rejected ? "text-red-500" : muted}`}>{rejected ? "What LoadLink needs" : "Status"}</p>
            <p className={`mt-1 line-clamp-2 text-[11px] font-semibold leading-5 ${muted}`}>{feedback}</p>
          </div>
        </div>
      </div>
      <div className={`grid gap-2 border-t p-3 sm:grid-cols-2 ${darkMode ? "border-white/10" : "border-black/10"}`}>
        <Link href={`/submissions/${listing.id}`} className={`flex h-11 items-center justify-center rounded-xl border text-xs font-black ${darkMode ? "border-white/12" : "border-black/10"}`}>View post</Link>
        {rejected ? <button type="button" onClick={onEdit} className="h-11 rounded-xl bg-[#f6b800] text-xs font-black text-black">Fix this post</button> : <div className={`flex h-11 items-center justify-center rounded-xl text-xs font-bold ${muted}`}>Submission complete</div>}
      </div>
    </article>
  );
}

function EditModal({ listing, darkMode, onClose, onSaved }: { listing: MyListing; darkMode: boolean; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(listing.title);
  const [city, setCity] = useState(listing.city);
  const [vehicleGroup, setVehicleGroup] = useState(listing.vehicle_group || "Trucks / Trailers");
  const [rate, setRate] = useState(listing.rate);
  const [contact, setContact] = useState(listing.contact_number);
  const [description, setDescription] = useState(cleanDescription(listing.description));
  const [replacementFiles, setReplacementFiles] = useState<File[]>([]);
  const [replacementPreviews, setReplacementPreviews] = useState<string[]>([]);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [upgradePrompt, setUpgradePrompt] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [guidedMode, setGuidedMode] = useState(false);
  const [guideStep, setGuideStep] = useState(0);
  const [showFullEditor, setShowFullEditor] = useState((listing.moderation_status || "pending") !== "rejected");
  const photoLimit = listing.package_type === "dealer" ? 30 : listing.package_type === "pro" ? 10 : 2;
  const rejected = (listing.moderation_status || "pending") === "rejected";
  const vehicleGroups = ["Catering / Event", "Trucks / Trailers", "Farming / Mining"] as const;

  useEffect(() => () => replacementPreviews.forEach(revokePreviewUrl), [replacementPreviews]);

  async function choosePhotos(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files || []);
    const selected = files.slice(0, photoLimit);
    setUpgradePrompt(files.length > photoLimit);
    event.target.value = "";
    if (!selected.length) return;
    setError("");
    setPreparingPhotos(true);
    const nextFiles: File[] = [];
    const nextPreviews: string[] = [];
    try {
      for (let index = 0; index < selected.length; index += 1) {
        const source = selected[index];
        const validation = validateImageFile(source, source.name || `Photo ${index + 1}`);
        if (validation) throw new Error(validation);
        const prepared = await prepareImageFileForForm(source, {
          maxWidth: 1440,
          maxHeight: 1440,
          quality: 0.76,
          namePrefix: `loadlink-resubmit-${index + 1}`,
        });
        nextFiles.push(prepared.file);
        nextPreviews.push(prepared.previewUrl);
      }
      replacementPreviews.forEach(revokePreviewUrl);
      setReplacementFiles(nextFiles);
      setReplacementPreviews(nextPreviews);
    } catch (photoError) {
      nextPreviews.forEach(revokePreviewUrl);
      setError(readableUploadError(photoError, "The selected photo could not be prepared."));
    } finally {
      setPreparingPhotos(false);
    }
  }

  async function uploadReplacementPhotos() {
    if (!replacementFiles.length) return null;
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAuthenticatedUser(user)) throw new Error("Sign in again before resubmitting this post.");

    const urls: string[] = [];
    const batch = Date.now();
    for (let index = 0; index < replacementFiles.length; index += 1) {
      const file = replacementFiles[index];
      const contentType = inferUploadContentType(file);
      const path = `${user.id}/resubmissions/${listing.id}/${batch}-${index}.${imageExtension(contentType)}`;
      await withTransientRetry(async () => {
        const result = await supabase.storage.from("job-photos").upload(path, file, {
          cacheControl: "3600",
          contentType,
          upsert: false,
        });
        if (result.error) throw result.error;
      });
      const publicUrl = supabase.storage.from("job-photos").getPublicUrl(path).data.publicUrl;
      if (!publicUrl) throw new Error("A replacement photo URL could not be created.");
      urls.push(publicUrl);
    }
    return urls;
  }

  async function save() {
    if(saving||preparingPhotos)return;
    if(rejected&&needsPhotos&&!replacementFiles.length){setError("Add replacement photos before submitting.");return;}
    if (!title.trim() || !city.trim() || !rate.trim() || contact.trim().length < 10 || !description.trim()) {
      setError("Complete the title, location, rate, contact number and description before resubmitting.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const photos = await uploadReplacementPhotos();
      const result = await supabase.rpc("resubmit_my_listing_v2", {
        p_listing_id: listing.id,
        p_title: title.trim(),
        p_city: city.trim(),
        p_vehicle_group: vehicleGroup,
        p_rate: rate.trim(),
        p_contact_number: contact.trim(),
        p_description: description.trim(),
        p_photos: photos,
      });

      if (result.error || result.data !== true) {
        const raw = result.error?.message || "";
        if (/function|schema cache|does not exist/i.test(raw)) {
          const categoryChanged = vehicleGroup !== (listing.vehicle_group || "Trucks / Trailers");
          if (replacementFiles.length || categoryChanged) {
            throw new Error("This correction could not be saved. Please contact support with your listing reference.");
          }
          const fallback = await supabase.rpc("update_my_listing", {
            p_listing_id: listing.id,
            p_title: title.trim(),
            p_city: city.trim(),
            p_rate: rate.trim(),
            p_contact_number: contact.trim(),
            p_description: description.trim(),
            p_owner_key: "",
          });
          if (fallback.error || fallback.data !== true) throw fallback.error || new Error("The post could not be updated.");
        } else {
          throw result.error || new Error("The post could not be updated.");
        }
      }
      onSaved();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The post could not be updated.");
    } finally {
      setSaving(false);
    }
  }

  const photosToShow = replacementPreviews.length ? replacementPreviews : (listing.photos || []).slice(0, photoLimit);
  const feedback = rejected ? (listing.moderation_notes || "Update the requested details and send the post back to LoadLink for review.") : "Changes to an active post are reviewed before they return to the marketplace.";
  const inputClass = `mt-2 h-12 w-full rounded-2xl border px-4 text-sm font-semibold outline-none transition focus:border-[#f6b800]/70 ${darkMode ? "border-white/10 bg-white/[.06] text-white placeholder:text-white/[.28]" : "border-black/15 bg-white text-black placeholder:text-black/35"}`;
  const feedbackLower = feedback.toLowerCase();
  const needsPhotos=/photo|image|picture|blur|quality/.test(feedbackLower);
  const needsCategory=/category|wrong type|incorrect type/.test(feedbackLower);
  const needsDetails=/location|city|rate|price|contact|description|detail|information/.test(feedbackLower);
  const rejectionFocus =
    /photo|image|picture|blur|quality/.test(feedbackLower) ? "photos"
    : /category|wrong type|incorrect type/.test(feedbackLower) ? "category"
    : /location|city|rate|price|contact|description|detail|information/.test(feedbackLower) ? "details"
    : "general";
  const allGuideSteps = [
    { title: "Review feedback", copy: "Understand exactly why LoadLink sent the post back." },
    { title: "Choose category", copy: "Confirm the post is filed under the correct vehicle group." },
    { title: "Check photos", copy: "Use clear, relevant photos that match the post." },
    { title: "Confirm details", copy: "Check the title, location, rate, contact details and description." },
    { title: "Final review", copy: "Review the corrected post before sending it back to LoadLink." },
  ] as const;
  const guideSteps = allGuideSteps.filter((_,index)=>index===0||index===4||rejectionFocus==="general"||index===1&&needsCategory||index===2&&needsPhotos||index===3&&needsDetails||index===3&&(!listing.title?.trim()||!listing.city?.trim()||!listing.rate?.trim()||(listing.contact_number||"").trim().length<10||!cleanDescription(listing.description).trim()));
  const currentGuide = guideSteps[Math.min(guideStep,guideSteps.length-1)];
  const showGuideFeedback = guidedMode && currentGuide.title === "Review feedback";
  const showGuideCategory = guidedMode && currentGuide.title === "Choose category";
  const showGuidePhotos = guidedMode && currentGuide.title === "Check photos";
  const showGuideDetails = guidedMode && currentGuide.title === "Confirm details";
  const showGuideReview = guidedMode && currentGuide.title === "Final review";
  const editorVisible = !rejected || guidedMode || showFullEditor;

  function nextGuideStep() {
    setError("");
    if(showGuideCategory&&!vehicleGroup){setError("Choose the correct category.");return;}
    if(showGuidePhotos&&(!photosToShow.length||needsPhotos&&!replacementFiles.length)){setError("Add replacement photos that address the feedback.");return;}
    if(showGuideDetails&&(!title.trim()||!city.trim()||!rate.trim()||contact.trim().length<10||!description.trim())){setError("Complete the listing details before continuing.");return;}
    setGuideStep((current) => Math.min(guideSteps.length - 1, current + 1));
  }

  function previousGuideStep() {
    setError("");
    setGuideStep((current) => Math.max(0, current - 1));
  }

  return (
    <div data-loadlink-post-editor="true" role="dialog" aria-modal="true" aria-label="Edit listing" className="fixed inset-0 z-[9999] overflow-y-auto bg-black/[.72] px-0 py-0 backdrop-blur-md sm:px-4 sm:py-6">
      {upgradePrompt ? <div role="status" className="fixed inset-x-4 bottom-20 z-[10020] mx-auto max-w-md rounded-2xl border border-[#f6b800]/35 bg-[#111] p-4 text-sm text-white shadow-xl">
        <p className="font-black">Photo limit reached</p>
        <p className="mt-1 text-xs leading-5 text-white/70">Your package includes {photoLimit} photos. We kept the first {photoLimit} selected images.</p>
        <div className="mt-3 flex gap-3"><Link href="/account/packages" className="inline-flex min-h-10 items-center rounded-xl bg-[#f6b800] px-4 text-xs font-black text-black">View packages</Link><button type="button" onClick={()=>setUpgradePrompt(false)} className="rounded-xl border border-white/20 px-4 text-xs font-black">Dismiss</button></div>
      </div> : null}
      <section className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col bg-[#090909] text-white shadow-2xl sm:min-h-0 sm:max-h-[92dvh] sm:overflow-hidden sm:rounded-[30px] sm:border sm:border-white/10">
        <header className="sticky top-0 z-20 border-b border-white/10 bg-[#090909]/95 px-5 pb-4 pt-[max(18px,env(safe-area-inset-top))] backdrop-blur-xl sm:px-6 sm:pt-5">
          <div className="flex items-start gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-[9px] font-black uppercase tracking-[.12em] ${rejected ? "bg-red-500/15 text-red-300 ring-1 ring-inset ring-red-400/25" : "bg-white/[.07] text-white/65 ring-1 ring-inset ring-white/10"}`}>
                  {rejected ? "Needs changes" : "Editing post"}
                </span>
                <span className="truncate text-[10px] font-bold uppercase tracking-[.11em] text-white/[.35]">{listing.vehicle_group || listing.listing_kind || "LoadLink listing"}</span>
              </div>
              <h2 className="mt-3 text-[28px] font-black leading-[1.02] tracking-[-.045em] sm:text-3xl">{rejected ? "Fix your post" : "Edit your post"}</h2>
              <p className="mt-2 max-w-xl text-xs font-medium leading-5 text-white/[.48]">{guidedMode ? `${currentGuide.title}: ${currentGuide.copy}` : rejected && !showFullEditor ? "LoadLink has highlighted what needs attention. Choose how you want to fix it." : "Change only what is needed, then send the corrected post back for review."}</p>
            </div>
            <button type="button" onClick={onClose} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/[.04] text-xl text-white/[.75] transition hover:border-white/25 hover:text-white" aria-label="Close edit post"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button>
          </div>
        </header>

        {rejected ? (
          <div className="border-b border-white/10 bg-[#0c0c0c] px-4 py-3 sm:px-6">
            {guidedMode ? (
              <div>
                <div className="flex items-center justify-between gap-3">
                  <div><p className="text-[9px] font-black uppercase tracking-[.13em] text-[#ffd45a]">Guided correction</p><p className="mt-1 text-xs font-black text-white">Step {guideStep + 1} of {guideSteps.length} · {currentGuide.title}</p></div>
                  <button type="button" onClick={() => { setGuidedMode(false); setShowFullEditor(true); }} className="shrink-0 rounded-full border border-white/12 px-3 py-1.5 text-[9px] font-black text-white/[.58]">Edit all</button>
                </div>
                <div className="mt-3 flex gap-1.5" aria-hidden="true">{guideSteps.map((step, index) => <span key={step.title} className={`h-1.5 flex-1 rounded-full ${index <= guideStep ? "bg-[#f6b800]" : "bg-white/10"}`} />)}</div>
              </div>
            ) : showFullEditor ? (
              <div className="flex items-center justify-between gap-3"><div><p className="text-[9px] font-black uppercase tracking-[.13em] text-white/[.35]">Editing all fields</p><p className="mt-1 text-xs font-semibold text-white/[.55]">Everything is available below, but only change what is needed.</p></div><button type="button" onClick={() => setShowFullEditor(false)} className="rounded-full border border-white/12 px-3 py-1.5 text-[9px] font-black">Overview</button></div>
            ) : (
              <p className="text-[10px] font-semibold text-white/[.45]">Choose a correction style below. Nothing has been changed yet.</p>
            )}
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          <div className="grid gap-4">
            {rejected && !guidedMode && !showFullEditor ? (
              <section className="overflow-hidden rounded-[26px] border border-white/10 bg-white/[.035]">
                <div className="p-5 sm:p-6"><p className="text-[10px] font-black uppercase tracking-[.14em] text-red-300">What needs attention</p><p className="mt-2 text-base font-semibold leading-7 text-white/[.78]">{feedback}</p></div>
                <div className="grid gap-2 border-t border-white/10 p-4 sm:grid-cols-2 sm:p-5">
                  <button type="button" onClick={() => { setGuidedMode(true); setGuideStep(0); setError(""); }} className="rounded-xl border border-[#f6b800] bg-[#f6b800] p-4 text-left !text-black"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-black !text-white text-[11px] font-bold">1</span><strong className="mt-4 block text-sm font-black">Fix step by step</strong><span className="mt-1 block text-[10px] font-semibold leading-4 text-black/60">LoadLink shows one correction at a time so the screen stays simple.</span></button>
                  <button type="button" onClick={() => setShowFullEditor(true)} className="rounded-[20px] border border-white/12 bg-black/20 p-4 text-left"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[.07] text-white/70 text-lg"><LoadLinkIcon name="edit" size={18} className="inline-block shrink-0 align-middle" /></span><strong className="mt-4 block text-sm font-black">Edit all at once</strong><span className="mt-1 block text-[10px] font-semibold leading-4 text-white/[.45]">Open category, photos and listing details together.</span></button>
                </div>
              </section>
            ) : null}
            {editorVisible && (!guidedMode || showGuideFeedback) ? (
            <section className={`rounded-[22px] border p-4 ${rejected ? "border-red-400/25 bg-red-500/[.075]" : "border-[#f6b800]/20 bg-[#f6b800]/[.055]"}`}>
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-black ${rejected ? "bg-red-500/15 text-red-300" : "bg-[#f6b800]/15 text-[#ffd45a]"}`}>!</span>
                <div className="min-w-0">
                  <p className={`text-[10px] font-black uppercase tracking-[.14em] ${rejected ? "text-red-300" : "text-[#ffd45a]"}`}>{rejected ? "LoadLink review feedback" : "Review notice"}</p>
                  <p className="mt-1.5 text-sm font-semibold leading-6 text-white/[.72]">{feedback}</p>
                </div>
              </div>
                {rejected && guidedMode ? (
                  <div className="mt-4 rounded-2xl border border-white/[.08] bg-black/25 px-4 py-3">
                    <p className="text-[9px] font-black uppercase tracking-[.12em] text-white/[.34]">LoadLink suggests starting with</p>
                    <p className="mt-1 text-xs font-bold leading-5 text-white/[.68]">
                      {rejectionFocus === "category" ? "The listing category. Make sure the selected vehicle group matches what you are actually posting."
                        : rejectionFocus === "photos" ? "The listing photos. Replace unclear, unrelated or misleading images with clear photos of the actual vehicle/service."
                        : rejectionFocus === "details" ? "The listing details. Correct the information mentioned in the review feedback before resubmitting."
                        : "The review feedback above. Work through each step and confirm every part of the listing before resubmitting."}
                    </p>
                  </div>
                ) : null}
            </section>
            ) : null}

            {editorVisible && (!guidedMode || showGuideCategory) ? (
            <section className="rounded-[24px] border border-white/10 bg-white/[.035] p-4 sm:p-5">
              <div className="mb-4">
                <p className="text-[10px] font-black uppercase tracking-[.14em] text-white/[.38]">Listing category</p>
                <h3 className="mt-1 text-lg font-black">Choose the correct vehicle group</h3>
                <p className="mt-1 text-xs font-semibold leading-5 text-white/[.45]">This controls where the post appears in LoadLink. Choose the group that best matches the vehicle or mobile unit being offered or requested.</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                {vehicleGroups.map((group) => (
                  <button
                    key={group}
                    type="button"
                    onClick={() => setVehicleGroup(group)}
                    className={`min-h-16 rounded-2xl border px-3 py-3 text-left text-xs font-black transition ${vehicleGroup === group ? "border-[#f6b800] bg-[#f6b800] text-black" : "border-white/10 bg-black/20 text-white/[.62] hover:border-white/20"}`}
                  >
                    {group}
                  </button>
                ))}
              </div>
              {rejectionFocus === "category" ? <p className="mt-3 text-[10px] font-bold leading-5 text-[#ffd45a]">Your review feedback mentions the category, so check this carefully before continuing.</p> : null}
            </section>
            ) : null}

            {editorVisible && (!guidedMode || showGuidePhotos) ? (
            <section className="rounded-[24px] border border-white/10 bg-white/[.035] p-4 sm:p-5">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[.14em] text-white/[.38]">Listing media</p>
                  <h3 className="mt-1 text-lg font-black">Photos</h3>
                </div>
                <span className="text-[10px] font-bold text-white/[.35]">{photosToShow.length}/{photoLimit}</span>
              </div>

              {photosToShow.length ? (
                <div className="mt-4 grid grid-cols-4 gap-2">
                  {photosToShow.slice(0, photoLimit).map((photo, index) => (
                    <div key={`${photo}-${index}`} className={`relative overflow-hidden rounded-xl border border-white/[.08] bg-black ${index === 0 ? "col-span-2 row-span-2" : ""}`}>
                      <LoadLinkImage src={photo} alt={`Listing photo ${index + 1}`} className="aspect-square h-full w-full object-cover" />
                      {index === 0 ? <span className="absolute bottom-2 left-2 rounded-full bg-black/68 px-2 py-1 text-[8px] font-black uppercase tracking-[.1em] text-white">Cover</span> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-4 rounded-2xl border border-dashed border-white/12 bg-black/20 px-4 py-8 text-center text-xs font-semibold text-white/[.38]">No listing photos uploaded</div>
              )}

              <label className="mt-4 flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-white/12 bg-black/25 px-4 transition hover:border-[#f6b800]/55">
                <span>
                  <strong className="block text-xs font-black">{replacementFiles.length ? "Change selected photos" : "Replace listing photos"}</strong>
                  <span className="mt-0.5 block text-[10px] font-semibold text-white/[.38]">JPG, PNG or WEBP · up to {photoLimit} photos</span>
                </span>
                <span className="shrink-0 rounded-full bg-[#f6b800] px-3 py-1.5 text-[9px] font-black uppercase tracking-[.08em] text-black">{preparingPhotos ? "Preparing…" : "Choose"}</span>
                <input disabled={saving || preparingPhotos} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => void choosePhotos(event)} className="hidden" />
              </label>
              {replacementFiles.length ? <p className="mt-2.5 text-[10px] font-bold leading-5 text-[#ffd45a]">{replacementFiles.length} replacement photo{replacementFiles.length === 1 ? "" : "s"} ready. They will replace the current listing photos after resubmission.</p> : null}
            </section>
            ) : null}

            {editorVisible && (!guidedMode || showGuideDetails) ? (
            <section className="rounded-[24px] border border-white/10 bg-white/[.035] p-4 sm:p-5">
              <div className="mb-4">
                <p className="text-[10px] font-black uppercase tracking-[.14em] text-white/[.38]">Post information</p>
                <h3 className="mt-1 text-lg font-black">Update the listing</h3>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className="text-[11px] font-black text-white/[.68]">Title</span>
                  <input aria-label="Listing title" value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black text-white/[.68]">Location</span>
                  <SouthAfricaLocationInput value={city} onChange={setCity} darkMode={darkMode} allowAllSouthAfrica={false} placeholder="City, town or province" ariaLabel="Listing location" className={inputClass} />
                </label>

                <label className="block">
                  <span className="text-[11px] font-black text-white/[.68]">Rate</span>
                  <input aria-label="Rate" value={rate} onChange={(event) => setRate(event.target.value)} className={inputClass} />
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-[11px] font-black text-white/[.68]">Contact number</span>
                  <input aria-label="Contact number" inputMode="tel" value={contact} onChange={(event) => setContact(event.target.value)} className={inputClass} />
                </label>

                <label className="block sm:col-span-2">
                  <span className="text-[11px] font-black text-white/[.68]">Description</span>
                  <textarea aria-label="Listing description" value={description} onChange={(event) => setDescription(event.target.value)} rows={5} className="mt-2 min-h-36 w-full resize-y rounded-2xl border border-white/10 bg-white/[.06] px-4 py-3 text-sm font-semibold leading-6 text-white outline-none transition placeholder:text-white/[.28] focus:border-[#f6b800]/70 focus:bg-white/[.08]" />
                </label>
              </div>
            </section>
            ) : null}

            {editorVisible && guidedMode && showGuideReview ? (
              <section className="rounded-[24px] border border-[#f6b800]/25 bg-[#f6b800]/[.055] p-4 sm:p-5">
                <p className="text-xs font-black text-white/60">Final review</p>
                <h3 className="mt-1 text-lg font-black">Ready to send back to LoadLink?</h3>
                <div className="mt-4 grid gap-2 text-xs font-semibold text-white/[.62]">
                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[.08] bg-black/20 px-4 py-3"><span>Category</span><strong className="text-right text-white">{vehicleGroup}</strong></div>
                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[.08] bg-black/20 px-4 py-3"><span>Location</span><strong className="text-right text-white">{city || "Not set"}</strong></div>
                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/[.08] bg-black/20 px-4 py-3"><span>Photos</span><strong className="text-right text-white">{photosToShow.length} selected</strong></div>
                  <div className="rounded-2xl border border-white/[.08] bg-black/20 px-4 py-3">
                    <span className="block text-white/[.42]">Title</span>
                    <strong className="mt-1 block text-white">{title || "Not set"}</strong>
                  </div>
                </div>
                <p className="mt-4 text-[10px] font-semibold leading-5 text-white/[.42]">Submitting does not publish the post immediately. LoadLink reviews the corrected version first.</p>
              </section>
            ) : null}

            {error ? (
              <div role="alert" className="rounded-[18px] border border-red-400/25 bg-red-500/[.09] px-4 py-3 text-xs font-bold leading-5 text-red-200">
                {error}
              </div>
            ) : null}

            {editorVisible && (!guidedMode || showGuideReview) ? (
              <div className="rounded-[20px] border border-white/[.08] bg-black/25 px-4 py-3">
                <p className="text-[10px] font-black uppercase tracking-[.12em] text-white/[.36]">After you submit</p>
                <p className="mt-1 text-xs font-semibold leading-5 text-white/[.52]">The updated post returns to LoadLink review. It becomes public again only after approval.</p>
              </div>
            ) : null}
          </div>
        </div>

        <footer className="sticky bottom-0 z-20 border-t border-white/10 bg-[#090909]/96 px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:px-6 sm:pb-5">
          {rejected && !guidedMode && !showFullEditor ? (
            <button type="button" onClick={onClose} className="h-12 w-full rounded-2xl border border-white/12 bg-white/[.035] text-xs font-black text-white/[.72]">Close for now</button>
          ) : guidedMode ? (
            <div className="grid grid-cols-[.72fr_1.28fr] gap-3">
              <button
                type="button"
                disabled={saving || preparingPhotos}
                onClick={guideStep === 0 ? () => setGuidedMode(false) : previousGuideStep}
                className="h-12 rounded-2xl border border-white/12 bg-white/[.035] text-xs font-black text-white/[.72] transition hover:border-white/25 disabled:opacity-40"
              >
                {guideStep === 0 ? "Exit guide" : "Back"}
              </button>
              {showGuideReview ? (
                <button type="button" disabled={saving || preparingPhotos} onClick={() => void save()} className="h-12 rounded-2xl bg-[#f6b800] px-4 text-xs font-black text-black shadow-[0_10px_30px_rgba(246,184,0,.14)] transition hover:brightness-105 disabled:opacity-50">
                  {saving ? "Submitting…" : "Resubmit to LoadLink"}
                </button>
              ) : (
                <button type="button" disabled={saving || preparingPhotos} onClick={nextGuideStep} className="h-12 rounded-2xl bg-[#f6b800] px-4 text-xs font-black text-black shadow-[0_10px_30px_rgba(246,184,0,.14)] transition hover:brightness-105 disabled:opacity-50">
                  Continue
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-[.72fr_1.28fr] gap-3">
              <button type="button" disabled={saving || preparingPhotos} onClick={onClose} className="h-12 rounded-2xl border border-white/12 bg-white/[.035] text-xs font-black text-white/[.72] transition hover:border-white/25 disabled:opacity-40">Cancel</button>
              <button type="button" disabled={saving || preparingPhotos} onClick={() => void save()} className="h-12 rounded-2xl bg-[#f6b800] px-4 text-xs font-black text-black shadow-[0_10px_30px_rgba(246,184,0,.14)] transition hover:brightness-105 disabled:opacity-50">
                {saving ? "Submitting…" : rejected ? "Resubmit to LoadLink" : "Save & send for review"}
              </button>
            </div>
          )}
        </footer>
      </section>
    </div>
  );
}

function LockedAnalyticsModal({ onClose }: { onClose: () => void }) {
  return <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"><section className="w-full max-w-md rounded-[26px] border border-[#f6b800]/60 bg-[#080808] p-6 text-white"><p className="text-xs font-black uppercase tracking-[0.18em] text-[#f6b800]">Pro-only analytics</p><h2 className="mt-3 text-3xl font-black tracking-[-0.04em]">Analytics is locked on Manual listings and free job posts.</h2><p className="mt-4 text-sm leading-7 text-white/60">Pro posts can view total and unique views, seven-day performance, traffic sources, devices and recent signed-in viewers.</p><div className="mt-6 grid gap-3"><Link href="/jobs/list?upgrade=pro" className="flex h-13 items-center justify-center rounded-xl bg-[#f6b800] font-black text-black">Upgrade to Pro</Link><button type="button" onClick={onClose} className="h-13 rounded-xl border border-white/15 font-black">Not now</button></div></section></div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="min-w-0 px-4 py-4"><p className="text-[9px] font-black uppercase tracking-[0.12em] text-white/40">{label}</p><p className="mt-1 break-words text-lg font-black text-white">{value}</p></div>;
}

function AnalyticsModal({ listing, data, loading, onClose }: { listing: MyListing; data: AnalyticsPayload | null; loading: boolean; onClose: () => void }) {
  const daily = data?.daily_views || [];
  const max = Math.max(1, ...daily.map((item) => Number(item.count || 0)));
  return <div className="fixed inset-0 z-[9999] overflow-y-auto bg-black/90 p-4 backdrop-blur-sm"><section className="mx-auto mt-5 w-full max-w-3xl overflow-hidden rounded-[26px] border border-[#f6b800]/60 bg-[#080808] text-white"><div className="flex items-start justify-between border-b border-white/10 p-5"><div><p className="text-xs font-black uppercase tracking-[0.16em] text-[#f6b800]">Pro analytics</p><h2 className="mt-2 text-2xl font-black">{listing.title}</h2></div><button type="button" onClick={onClose} className="h-10 w-10 rounded-full border border-white/15 text-xl" aria-label="Close"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button></div>{loading ? <div className="h-72 loadlink-skeleton bg-white/5" /> : <><div className="grid grid-cols-3 border-b border-white/10"><Metric label="Total views" value={String(data?.total_views ?? listing.view_count ?? 0)} /><Metric label="Unique" value={String(data?.unique_viewers ?? 0)} /><Metric label="Last viewed" value={data?.last_viewed_at ? new Date(data.last_viewed_at).toLocaleDateString("en-ZA") : "Not yet"} /></div><div className="grid gap-6 p-5 md:grid-cols-2"><div><h3 className="text-xs font-black uppercase tracking-[0.16em] text-[#f6b800]">Last 7 days</h3>{daily.length ? <div className="mt-4 flex h-40 items-end gap-2 border-b border-white/10 px-2">{daily.map((item) => <div key={item.label} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><span className="text-[10px] font-black">{item.count}</span><div className="w-full min-w-3 rounded-t bg-[#f6b800]" style={{ height: `${Math.max(6, Number(item.count) / max * 110)}px` }} /><span className="pb-2 text-[9px] font-bold uppercase text-white/45">{item.label}</span></div>)}</div> : <p className="mt-4 text-sm text-white/50">No daily view events yet.</p>}</div><Breakdown title="Devices" rows={data?.devices || []} /><Breakdown title="Traffic sources" rows={data?.sources || []} /></div></>}</section></div>;
}

function Breakdown({ title, rows }: { title: string; rows: Array<{ label: string; count: number }> }) {
  return <div><h3 className="text-xs font-black uppercase tracking-[0.16em] text-[#f6b800]">{title}</h3><div className="mt-4 grid gap-2">{rows.length ? rows.map((row) => <div key={row.label} className="flex justify-between rounded-xl border border-white/10 px-3 py-2 text-sm font-bold"><span className="capitalize">{row.label}</span><span>{row.count}</span></div>) : <p className="text-sm text-white/50">No data yet.</p>}</div></div>;
}

function BackIcon() {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="none"><path d="m15 5-7 7 7 7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
