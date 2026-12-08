"use client";

import LoadLinkImage from "@/components/LoadLinkImage";

import LoadLinkRatingStars from "@/components/LoadLinkRatingStars";

import LoadLinkIcon from "@/components/LoadLinkIcon";

import Link from "next/link";
import { useEffect, useMemo, useState, type SyntheticEvent } from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import PublicDealerStatus from "@/components/dealer/PublicDealerStatus";
import { supabase } from "@/lib/supabaseClient";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type Dealer = {
  id: string; slug: string; name: string; profile_image_url?: string | null; cover_image_url?: string | null;
  short_bio?: string | null; business_description?: string | null; physical_location?: string | null;
  phone_number?: string | null; whatsapp_number?: string | null; trading_hours?: string | null;
  follower_count?: number | null; active_listing_count?: number | null;
};
type Listing = { id: string; title?: string | null; city?: string | null; rate?: string | null; price_amount?: number | null; photos?: string[] | null; stock_status?: string | null; vehicle_year?: number | null; brand?: string | null; model?: string | null };
type Review = { id: string; rating: number; body?: string | null };
type Update = { id: string; title: string; body: string; image_url?: string | null };
type HoursValue = { closed?: boolean; open?: string; close?: string };

type OpenState = { label: "Open" | "Closed" | "Hours unavailable"; open: boolean; detail: string };

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
function initials(name: string) { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "LL"; }
function listingTitle(item: Listing) { return item.title || [item.vehicle_year, item.brand, item.model].filter(Boolean).join(" ") || "Commercial vehicle"; }
function price(item: Listing) {
  if (item.rate) return item.rate;
  if (Number(item.price_amount || 0) > 0) return new Intl.NumberFormat("en-ZA", { style: "currency", currency: "ZAR", maximumFractionDigits: 0 }).format(Number(item.price_amount));
  return "POA";
}
function imageFallback(event: SyntheticEvent<HTMLImageElement>) { const image = event.currentTarget; if (image.dataset.loadlinkFallback === "1") return; image.dataset.loadlinkFallback = "1"; image.src = "/images/truck-1.jpg"; }
function viewerKey() { if (typeof window === "undefined") return "server"; const key = "loadlink-dealer-showroom-viewer-v1"; let value = localStorage.getItem(key); if (!value) { value = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`; localStorage.setItem(key, value); } return value; }
function parseHours(raw?: string | null) { if (!raw) return null; try { return JSON.parse(raw) as Record<string, HoursValue>; } catch { return null; } }
function clock() { const parts = new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", weekday: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()); const pick = (t: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === t)?.value || ""; return { day: pick("weekday"), minute: Number(pick("hour")) * 60 + Number(pick("minute")) }; }
function mins(value?: string) { const m = String(value || "").match(/^(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }
function openState(raw?: string | null): OpenState {
  const schedule = parseHours(raw); if (!schedule) return { label: "Hours unavailable", open: false, detail: "Trading hours not supplied" };
  const now = clock(); const value = schedule[now.day]; if (!value || value.closed) return { label: "Closed", open: false, detail: `${now.day} · Closed` };
  const start = mins(value.open), end = mins(value.close); if (start === null || end === null) return { label: "Hours unavailable", open: false, detail: `${now.day} · Hours not supplied` };
  const open = end >= start ? now.minute >= start && now.minute < end : now.minute >= start || now.minute < end;
  return { label: open ? "Open" : "Closed", open, detail: `${now.day} · ${value.open || "–"}–${value.close || "–"}` };
}

export default function PublicDealershipInstagramShowroom({ slug }: { slug: string }) {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [dealer, setDealer] = useState<Dealer | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [following, setFollowing] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [query, setQuery] = useState("");
  const [stock, setStock] = useState("all");
  const [loading, setLoading] = useState(true);
  const [stockLoading, setStockLoading] = useState(false);
  const [stockError,setStockError]=useState(false),[stockRetry,setStockRetry]=useState(0),[profileError,setProfileError]=useState(false),[profileRetry,setProfileRetry]=useState(0),[clockTick,setClockTick]=useState(0);
  useEffect(()=>{const timer=window.setInterval(()=>setClockTick(v=>v+1),30000);return()=>window.clearInterval(timer)},[]);
  const [verificationOpen, setVerificationOpen] = useState(false);

  useEffect(() => {
    // Older showroom UI may render duplicate summary cards ahead of the existing
    // trading-hours and review sections. Remove only those two legacy cards.
    const clearDuplicateCards = () => {
      const root = document.querySelector('[data-loadlink-public-showroom="showroom-first-v3"]');
      if (!root) return;
      root.querySelectorAll("h2,h3").forEach((heading) => {
        const title = heading.textContent?.trim().toLowerCase();
        if (title !== "showroom hours" && title !== "customer reviews") return;
        const card = heading.closest('article[class*="rounded-"],section[class*="rounded-"],div[class*="rounded-"]');
        if (card && !card.querySelector('[id="showroom"],[id="reviews"]')) card.remove();
      });
    };
    const handles = [0, 200, 800, 2200].map(delay => window.setTimeout(clearDuplicateCards, delay));
    return () => handles.forEach(handle => window.clearTimeout(handle));
  }, []);

  const page = darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black";
  const border = darkMode ? "border-white/10" : "border-black/10";
  const muted = darkMode ? "text-white/55" : "text-black/55";
  const glass = darkMode ? "border-white/10 bg-white/[.045]" : "border-black/10 bg-white/65";
  const average = useMemo(() => reviews.length ? reviews.reduce((s, r) => s + Number(r.rating || 0), 0) / reviews.length : null, [reviews]);
  const trading = useMemo(() => openState(dealer?.trading_hours), [dealer?.trading_hours,clockTick]);
  const schedule = useMemo(() => parseHours(dealer?.trading_hours), [dealer?.trading_hours]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setLoading(true);setProfileError(false);setCanEdit(false);setFollowing(false);
      const profile = await supabase.from("public_dealership_profiles").select("*").eq("slug", slug).maybeSingle();
      if (!alive) return;
      if(profile.error){setProfileError(true);setDealer(null);setLoading(false);return;}
      if (!profile.data) { setDealer(null); setLoading(false); return; }
      const current = profile.data as Dealer; setDealer(current);
      const [inventory, reviewResult, updateResult, auth] = await Promise.all([
        supabase.rpc("loadlink_public_dealer_inventory", { p_dealership_id: current.id, p_page: 1, p_page_size: 60, p_query: "", p_stock: "all" }),
        supabase.rpc("loadlink_public_dealer_reviews", { p_dealership_id: current.id, p_limit: 12 }),
        supabase.from("public_dealership_updates").select("id,title,body,image_url").eq("dealership_id", current.id).order("published_at", { ascending: false }).limit(8),
        supabase.auth.getUser(),
      ]);
      if (!alive) return;
      if(inventory.error)setStockError(true);else setListings(((inventory.data || { items: [] }) as { items?: Listing[] }).items || []);
      setReviews((reviewResult.data || []) as Review[]); setUpdates((updateResult.data || []) as Update[]);
      const user = auth.data.user;
      if (user) {
        const [follow, owner, staff] = await Promise.all([
          supabase.from("dealership_followers").select("dealership_id").eq("dealership_id", current.id).eq("user_id", user.id).maybeSingle(),
          supabase.from("dealership_profiles").select("id").eq("id", current.id).eq("owner_user_id", user.id).maybeSingle(),
          supabase.from("dealership_staff").select("dealership_id").eq("dealership_id", current.id).eq("user_id", user.id).eq("is_active",true).limit(1).maybeSingle(),
        ]);
        if (!alive) return; setFollowing(Boolean(follow.data)); setCanEdit(Boolean(owner.data || staff.data));
      }
      void supabase.rpc("loadlink_record_dealer_profile_view", { p_dealership_id: current.id, p_viewer_key: viewerKey(), p_source: "showroom" });
      setLoading(false);
    })();
    return () => { alive = false; };
  }, [slug,profileRetry]);

  useEffect(() => {
    if (!dealer) return;
    let active=true;setStockLoading(true);setStockError(false);
    const timer = window.setTimeout(async () => {
      try{const result = await supabase.rpc("loadlink_public_dealer_inventory", { p_dealership_id: dealer.id, p_page: 1, p_page_size: 60, p_query: query.trim(), p_stock: stock });
      if(!active)return;if(result.error)throw result.error;setListings(((result.data || { items: [] }) as { items?: Listing[] }).items || []);}catch{if(active)setStockError(true);}finally{if(active)setStockLoading(false);}
    }, 220);
    return () => {active=false;window.clearTimeout(timer);};
  }, [dealer?.id, query, stock,stockRetry]);

  async function toggleFollow() {
    if (!dealer||canEdit) return;
    const auth = await supabase.auth.getUser(); if (!auth.data.user) { window.location.assign(`/login?returnTo=${encodeURIComponent(`/dealership/${dealer.slug}`)}`); return; }
    if (following) { const result = await supabase.from("dealership_followers").delete().eq("dealership_id", dealer.id).eq("user_id", auth.data.user.id); if (!result.error) setFollowing(false); }
    else { const result = await supabase.from("dealership_followers").insert({ dealership_id: dealer.id, user_id: auth.data.user.id }); if (!result.error) setFollowing(true); }
    window.dispatchEvent(new Event("loadlink-dealership-follow-changed"));
  }

  if (loading) return <main className={`min-h-screen ${page}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} /><div className="grid min-h-[72vh] place-items-center"><div className="h-9 w-9 animate-spin rounded-full border-2 border-current/10 border-t-[#f6b800]" /></div></main>;
  if (!dealer) return <main className={`min-h-screen ${page}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} /><section className="mx-auto max-w-xl px-5 py-24 text-center"><h1 className="text-3xl font-black">Showroom unavailable</h1><p className={`mt-3 text-sm font-semibold ${muted}`}>{profileError?"The showroom could not load.":"This dealership has not published a showroom."}</p>{profileError?<button type="button" onClick={()=>setProfileRetry(v=>v+1)} className="mt-4 rounded-xl border border-current/15 px-5 py-3 text-sm font-semibold">Try again</button>:null}<Link href="/following?discover=1" className="mt-6 inline-flex rounded-full bg-[#f6b800] px-6 py-3 text-sm font-black text-black">Find dealerships</Link></section></main>;

  const count = Number(dealer.active_listing_count ?? listings.length);
  const about = dealer.short_bio || dealer.business_description || "Commercial vehicles and mobile units on LoadLink.";
  const whatsapp = String(dealer.whatsapp_number || dealer.phone_number || "").replace(/\D/g, "");

  return <main className={`min-h-screen ${page}`} data-loadlink-public-showroom="showroom-first-v3">
    <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />

    <section className="relative isolate min-h-[330px] overflow-hidden bg-[#080808] text-white sm:min-h-[440px]">
      <LoadLinkImage src={dealer.cover_image_url || "/images/jobs/jobs-hero-fleet.jpg"} onError={imageFallback} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-black/25 to-black/90" />
      {canEdit ? <Link href="/dealer?section=showroom" className="absolute right-4 top-4 z-20 rounded-full border border-white/18 bg-black/45 px-4 py-2 text-xs font-black backdrop-blur-xl">Edit showroom</Link> : null}
      <div className="absolute inset-x-0 bottom-0 z-10 mx-auto max-w-6xl px-4 pb-6 sm:px-6 sm:pb-8">
        <div className="flex items-end gap-3">
          <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border border-white/30 bg-black/50 backdrop-blur-lg">{dealer.profile_image_url ? <LoadLinkImage src={dealer.profile_image_url} onError={imageFallback} alt="" className="h-full w-full object-cover" /> : <span className="text-sm font-black">{initials(dealer.name)}</span>}</div>
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h1 className="truncate text-3xl font-black tracking-[-.045em] sm:text-5xl">{dealer.name}</h1><button type="button" onClick={() => setVerificationOpen(true)} className="grid h-6 w-6 place-items-center rounded-full bg-[#f6b800] text-[11px] font-black text-black" aria-label="Verified dealership"><LoadLinkIcon name="check" size={18} className="inline-block shrink-0 align-middle" /></button></div>{dealer.physical_location ? <p className="mt-1 text-xs font-semibold text-white/62">{dealer.physical_location}</p> : null}</div>
        </div>
      </div>
    </section>

    <section className={`border-b ${border}`}>
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
        <div className="grid grid-cols-3 divide-x divide-current/10 text-center"><Stat value={String(count)} label="Stock" /><Stat value={String(dealer.follower_count || 0)} label="Followers" /><Stat value={average === null ? "—" : average.toFixed(1)} label="Rating" /></div>
        <p className={`mx-auto mt-4 max-w-3xl text-center text-sm font-semibold leading-6 ${muted}`}>{about}</p>
        <div className="mx-auto mt-4 grid max-w-2xl grid-cols-2 gap-2 sm:grid-cols-4">
          {!canEdit?<><button type="button" onClick={() => void toggleFollow()} className={`min-h-11 rounded-xl border border-[#f6b800] px-4 text-xs font-black ${following ? "bg-transparent text-[#f6b800]" : "bg-[#f6b800] text-black"}`}>{following ? "Following" : "Follow"}</button>
          <Link href={`/messages?dealer=${encodeURIComponent(dealer.id)}`} className="flex min-h-11 items-center justify-center rounded-xl bg-[#f6b800] px-4 text-xs font-black text-black">Message</Link>
          {dealer.phone_number ? <a href={`tel:${dealer.phone_number}`} className="flex min-h-11 items-center justify-center rounded-xl border border-current/14 px-4 text-xs font-black">Call</a> : <span />}
          {whatsapp ? <a href={`https://wa.me/${whatsapp}`} className="flex min-h-11 items-center justify-center rounded-xl border border-current/14 px-4 text-xs font-black">WhatsApp</a> : null}</>:<Link href="/dealer?section=inventory" className="col-span-full flex min-h-11 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">Manage stock</Link>}
        </div>
        <PublicDealerStatus dealerId={dealer.id} dealerSlug={dealer.slug} dealerName={dealer.name} avatarUrl={dealer.profile_image_url} phoneNumber={dealer.phone_number} darkMode={darkMode} />
      </div>
    </section>

    <section id="showroom" className="mx-auto max-w-6xl scroll-mt-24">
      <div className={`flex flex-col gap-3 border-b px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 ${border}`}><div><h2 className="text-2xl font-bold tracking-tight">Commercial stock</h2><p className={`mt-0.5 text-xs font-semibold ${muted}`}>{listings.length} matching vehicles · {count} in showroom</p></div><div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto"><input aria-label="Search dealership stock" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search stock" className={`h-11 min-w-[140px] flex-1 rounded-full border px-4 text-sm font-semibold outline-none sm:w-48 ${darkMode ? "border-white/10 bg-white/[.045] text-white" : "border-black/10 bg-white"}`} /><select aria-label="Filter dealership stock" value={stock} onChange={(e) => setStock(e.target.value)} className={`h-11 rounded-full border px-3 text-xs font-bold ${darkMode ? "border-white/10 bg-[#111]" : "border-black/10 bg-white"}`}><option value="all">All</option><option value="available">Available</option><option value="reserved">Reserved</option><option value="sold">Sold</option></select></div></div>
      {stockLoading ? <div className="border-b border-current/10 px-4 py-2 text-xs font-semibold opacity-60" role="status">Updating stock…</div> : null}{stockError?<div role="alert" className="p-6 text-center"><p>Stock could not load.</p><button type="button" onClick={()=>setStockRetry(v=>v+1)} className="mt-3 rounded-lg border border-current/15 px-4 py-2">Retry</button></div>:stockLoading&&!listings.length?<div className="h-28 animate-pulse bg-current/5"/>:listings.length ? <div className="grid grid-cols-2 gap-[3px] pt-[3px] sm:grid-cols-3">{listings.map((item) => <Link key={item.id} href={`/vehicles/${item.id}`} aria-label={`View ${listingTitle(item)} - ${price(item)}`} className="group relative aspect-square overflow-hidden rounded-lg bg-[#111]"><LoadLinkImage src={item.photos?.[0] || "/images/truck-1.jpg"} onError={imageFallback} loading="lazy" alt={listingTitle(item)} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.025]" /><div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/88 to-transparent px-2 pb-2 pt-7 text-white"><p className="truncate text-[9px] font-black sm:text-xs">{price(item)}</p><p className="truncate text-[8px] text-white/65 sm:text-[10px]">{listingTitle(item)}</p></div></Link>)}</div> : <div className="mx-4 my-5 rounded-xl border border-current/10 px-5 py-8 text-center"><h3 className="text-lg font-semibold">{query||stock!=="all"?"No matching vehicles":"No vehicles listed yet"}</h3><p className={`mt-2 text-sm ${muted}`}>{query||stock!=="all"?"Try another search.":"Check back for new stock."}</p><div className="mt-4 flex flex-wrap justify-center gap-2">{query||stock!=="all"?<button type="button" onClick={()=>{setQuery("");setStock("all");}} className="rounded-lg bg-[#f6b800] px-4 py-3 text-sm font-semibold !text-black">View all stock</button>:null}{canEdit?<Link href="/dealer?section=inventory" className="rounded-lg border border-current/15 px-4 py-3 text-sm font-semibold">Manage inventory</Link>:<Link href={`/messages?dealer=${encodeURIComponent(dealer.id)}`} className="rounded-lg border border-current/15 px-4 py-3 text-sm font-semibold">Contact dealership</Link>}</div></div>}
    </section>

    {updates.length ? <section className={`mx-auto max-w-6xl border-t px-4 py-6 sm:px-6 ${border}`}><h2 className="text-lg font-black">Latest from {dealer.name}</h2><div className="no-scrollbar mt-4 flex gap-3 overflow-x-auto">{updates.map((u) => <article key={u.id} className={`w-[220px] shrink-0 rounded-2xl border p-3 ${glass}`}><div className="flex items-center gap-2">{u.image_url ? <LoadLinkImage src={u.image_url} alt="" className="h-10 w-10 rounded-xl object-cover" /> : null}<strong className="line-clamp-2 text-xs">{u.title}</strong></div><p className={`mt-2 line-clamp-3 text-[11px] font-semibold leading-5 ${muted}`}>{u.body}</p></article>)}</div></section> : null}

    <section className={`mx-auto max-w-6xl border-t px-4 pb-14 pt-7 sm:px-6 ${border}`}>
      <div className="grid gap-4 lg:grid-cols-[.85fr_1.15fr]">
        <div className={`rounded-[20px] border p-4 ${glass}`}>
          <div className="flex items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Opening hours</h2></div><span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-black ${trading.open ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400" : "border-current/10"}`}><span className={`h-1.5 w-1.5 rounded-full ${trading.open ? "bg-emerald-400" : "bg-current opacity-40"}`} />{trading.label}</span></div>
          <p className={`mt-2 text-xs font-semibold ${muted}`}>{trading.detail}</p>
          <div className="mt-4 divide-y divide-current/10">{schedule ? DAYS.map((day) => { const h = schedule[day]; return <div key={day} className={`flex items-center justify-between px-2 py-3 text-sm ${day === clock().day ? darkMode ? "bg-white/[.055]" : "bg-black/[.035]" : ""}`}><span className="font-bold">{day}</span><span className={muted}>{!h || h.closed ? "Closed" : `${h.open || "–"} – ${h.close || "–"}`}</span></div>; }) : <p className={`text-sm font-semibold ${muted}`}>Trading hours have not been supplied.</p>}</div>
        </div>

        <div id="reviews" className={`rounded-[20px] border p-4 ${glass}`}>
          <div className="flex items-end justify-between gap-4"><div><p className={`text-[9px] font-black uppercase tracking-[.11em] ${muted}`}>Customer feedback</p><h2 className="mt-1 text-xl font-black">Reviews</h2></div><div className="text-right"><p className="text-2xl font-black tracking-[-.04em]">{average === null ? "—" : average.toFixed(1)}</p><p className={`text-[10px] font-semibold ${muted}`}>{reviews.length} review{reviews.length === 1 ? "" : "s"}</p></div></div>
          {reviews.length ? <div className="mt-4 grid gap-2 sm:grid-cols-2">{reviews.slice(0, 6).map((r) => <article key={r.id} className={`rounded-2xl border px-3.5 py-3 ${darkMode ? "border-white/[.07] bg-black/20" : "border-black/[.06] bg-white/40"}`}><div className="flex items-center justify-between"><span className="text-[10px] tracking-[.06em] text-[#d49e00]"><LoadLinkRatingStars rating={Math.max(1, Math.min(5, Number(r.rating || 0)))} /></span><span className={`text-[10px] font-bold ${muted}`}>{Number(r.rating || 0).toFixed(1)}</span></div>{r.body ? <p className={`mt-2 line-clamp-3 text-xs font-semibold leading-5 ${muted}`}>{r.body}</p> : null}</article>)}</div> : <p className={`mt-4 text-sm font-semibold ${muted}`}>No customer reviews yet.</p>}
        </div>
      </div>
      <div className="mt-6 max-w-3xl"><h2 className="text-lg font-black">About this dealership</h2><p className={`mt-2 text-sm font-semibold leading-6 ${muted}`}>{dealer.business_description || about}</p></div>
    </section>

    {verificationOpen ? <div className="fixed inset-0 z-[2147483500] grid place-items-end bg-black/60 p-3 backdrop-blur-md sm:place-items-center" role="dialog" aria-modal="true"><section className={`w-full max-w-sm rounded-[22px] border p-4 shadow-2xl ${darkMode ? "border-white/10 bg-[#0b0b0b]/96" : "border-black/10 bg-white/96"}`}><div className="flex items-center justify-between"><div className="flex items-center gap-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-[#f6b800] text-sm font-black text-black"><LoadLinkIcon name="check" size={18} className="inline-block shrink-0 align-middle" /></span><div><p className={`text-[9px] font-black uppercase tracking-[.1em] ${muted}`}>LoadLink verified</p><h2 className="text-base font-black">Verified dealership</h2></div></div><button type="button" onClick={() => setVerificationOpen(false)} className="grid h-9 w-9 place-items-center rounded-full border border-current/10 text-lg" aria-label="Close"><LoadLinkIcon name="close" size={18} className="inline-block shrink-0 align-middle" /></button></div><p className={`mt-4 text-xs font-semibold leading-5 ${muted}`}>Business and verification documents were reviewed for this dealership profile.</p><div className={`mt-4 flex items-center justify-between rounded-xl border px-3 py-2.5 ${darkMode ? "border-white/8 bg-white/[.03]" : "border-black/8 bg-black/[.02]"}`}><span className="text-xs font-bold">Trading now</span><span className={`text-xs font-black ${trading.open ? "text-emerald-400" : ""}`}>{trading.label}</span></div><button type="button" onClick={() => setVerificationOpen(false)} className="mt-4 h-11 w-full rounded-xl bg-[#f6b800] text-xs font-black text-black">Done</button></section></div> : null}
  </main>;
}

function Stat({ value, label }: { value: string; label: string }) { return <div className="min-w-0 px-2"><p className="truncate text-lg font-black">{value}</p><p className="mt-0.5 text-[10px] font-semibold opacity-50">{label}</p></div>; }
