"use client";
import {loadPublicActivityCatalog} from "@/lib/publicActivityCatalog";
import ListingHeart from "@/components/ListingHeart";
import {useLikedPosts} from "@/lib/likedPosts";


import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatListingRate } from "@/lib/formatCurrency";
import styles from "./recent-activity.module.css";

type RecentItem = {
  id: string;
  ownerId?:string|null;
  title: string;
  href: string;
  category: string;
  type: string;
  image?: string;
  images?: string[];
  meta?: string;
  savedAt?: number;
};

type ListingRow = {
  id: string;
  user_id?:string|null;
  title?: string | null;
  city?: string | null;
  vehicle_group?: string | null;
  rate?: string | null;
  description?: string | null;
  photos?: string[] | null;
  created_at?: string | null;
  listing_kind?: string | null;
  status?: string | null;
  moderation_status?: string | null;
  expires_at?: string | null;
};

type ActivityTab = "posted" | "viewed" | "liked";

function parseItems(key: string): RecentItem[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => item?.title && item?.href) : [];
  } catch {
    localStorage.removeItem(key);
    return [];
  }
}

function uniqueItems(items: RecentItem[]) {
  const unique = new Map<string, RecentItem>();
  items
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
    .forEach((item) => {
      const key = `${item.href}-${item.id || item.title}`;
      if (!unique.has(key)) unique.set(key, item);
    });
  return Array.from(unique.values()).slice(0, 12);
}

function getViewedItems() {
  return uniqueItems(
    parseItems("loadlink-recent-viewed-jobs").filter((item) => {
      const href = String(item.href || "").toLowerCase();
      const category = String(item.category || "").toLowerCase();
      const isPortal = ["/jobs", "/contracts", "/driver-portal", "/driver-profile", "/drivers", "/list-your-vehicle"].includes(href);
      const isListing = href.includes("#job-") || href.startsWith("/listing/") || href.startsWith("/vehicle/") || href.startsWith("/vehicles/") || ["job", "contract", "vehicle", "listing", "product"].includes(category);
      return !isPortal && isListing;
    }),
  );
}

function isCurrent(item: ListingRow) {
  if (item.status && item.status !== "active") return false;
  if (item.moderation_status && item.moderation_status !== "approved") return false;
  if (item.expires_at) {
    const expiry = new Date(item.expires_at).getTime();
    if (Number.isFinite(expiry) && expiry <= Date.now()) return false;
  }
  return true;
}

function listingKind(item: ListingRow) {
  const stored = String(item.listing_kind || "").toLowerCase();
  if (["vehicle", "asset", "truck_sale", "vehicle_listing"].includes(stored)) return "asset";
  if (stored === "contract") return "contract";
  const match = String(item.description || "").match(/^Listing type:\s*([^\n]+)/i);
  const value = String(match?.[1] || "").toLowerCase();
  if (value.includes("contract")) return "contract";
  if (value.includes("vehicle") || value.includes("truck") || value.includes("trailer") || value.includes("mobile unit")) return "asset";
  return "job";
}

// These cards show the listing's own uploaded media, never an unrelated
// profile picture or a generic illustration substituted by the homepage.
function listingPhotos(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((value): value is string => typeof value === "string").map(value => value.trim()).filter(value => {
    if (!value || /(?:^|\/)listing-covers\//i.test(value) || /(?:^|\/)image-unavailable\.svg(?:$|[?#])/i.test(value)) return false;
    return /^https:\/\//i.test(value) || (value.startsWith("/") && !value.startsWith("//"));
  }))];
}

function RecentListingImage({ photos, title, eager }: { photos: string[]; title: string; eager: boolean }) {
  const [index, setIndex] = useState(0);
  const src = photos[index];
  if (!src) return <span className={styles.noImage}> {photos.length ? "Listing image unavailable" : "No listing image"} </span>;
  // Use the actual stored image URL. If one upload fails, try the next
  // image from this same listing rather than displaying a generic cover.
  return <img key={src} src={src} alt={title} loading={eager ? "eager" : "lazy"} decoding="async" data-loadlink-managed-image="true" data-loadlink-image-state="ready" className="h-full w-full object-cover" onError={() => setIndex(current => current === index ? current + 1 : current)} />;
}

function toRecentItem(item: ListingRow): RecentItem {
  const kind = listingKind(item);
  const category = kind === "contract" ? "Contract" : kind === "asset" ? "Vehicle" : "Job";
  const images = listingPhotos(item.photos);
  return {
    id: item.id,
    ownerId:item.user_id,
    title: item.title || "LoadLink listing",
    href: kind==="contract"?`/contracts/${item.id}`:kind==="asset"?`/vehicles/${item.id}`:`/listing/${item.id}`,
    category,
    type: item.vehicle_group || "Logistics",
    image: images[0],
    images,
    meta: `${item.city || "South Africa"} · ${formatListingRate(item.rate || "")}`,
    savedAt: item.created_at ? new Date(item.created_at).getTime() : 0,
  };
}

function idFromRecent(item: RecentItem) {
  const direct = String(item.id || "").trim();
  if (direct) return direct;
  const href = String(item.href || "");
  const hashMatch = href.match(/#job-([^/?#&]+)/i);
  if (hashMatch?.[1]) return decodeURIComponent(hashMatch[1]);
  const pathMatch = href.match(/^\/(?:listing|vehicles?|jobs)\/([^/?#]+)/i);
  return pathMatch?.[1] ? decodeURIComponent(pathMatch[1]) : "";
}

function findListing(item: RecentItem, catalog: ListingRow[]) {
  const id = idFromRecent(item);
  if (id) {
    const byId = catalog.find((row) => String(row.id) === id);
    return byId;
  }
  const title = item.title.trim().toLowerCase();
  return catalog.find((row) => String(row.title || "").trim().toLowerCase() === title);
}

function refreshSavedItem(item: RecentItem, catalog: ListingRow[]): RecentItem | null {
  const row = findListing(item, catalog);
  if (!row) return null;
  const fresh = toRecentItem(row);
  return {
    ...item,
    ...fresh,
    savedAt: item.savedAt || fresh.savedAt,
  };
}

export default function RecentActivityPanel({ darkMode }: { darkMode: boolean }) {
  const [tab, setTab] = useState<ActivityTab>("viewed");
  const [posted, setPosted] = useState<RecentItem[]>([]);
  const [postedLoading, setPostedLoading] = useState(true);
  const [viewed, setViewed] = useState<RecentItem[]>([]);
  const saved=useLikedPosts();
  const [catalog, setCatalog] = useState<ListingRow[]>([]);
  const [catalogReady, setCatalogReady] = useState(false);

  useEffect(() => {
    let active = true;
    loadPublicActivityCatalog()
      .then((payload) => {
        if (!active) return;
        const rows = (payload as ListingRow[]).filter(isCurrent);
        setCatalog(rows);
        setPosted(rows.slice(0, 12).map(toRecentItem));
        setCatalogReady(true);
      })
      .catch(() => {
        if (!active) return;
        setPosted([]);
        setCatalog([]);
        setCatalogReady(false);
      })
      .finally(() => {
        if (active) setPostedLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const refresh = () => {
      setViewed(getViewedItems());

    };
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("loadlink-recent-activity-updated", refresh);
    window.addEventListener("loadlink-liked-listings-updated", refresh);
    window.addEventListener("loadlink-account-state-synced", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("loadlink-recent-activity-updated", refresh);
      window.removeEventListener("loadlink-liked-listings-updated", refresh);
      window.removeEventListener("loadlink-account-state-synced", refresh);
    };
  }, []);

  const items = useMemo(() => {
    if (tab === "posted") return posted;
    if(tab==="liked")return saved.ids.map(id=>catalog.find(row=>row.id===id)).filter((row):row is ListingRow=>Boolean(row)).map(toRecentItem).slice(0,12);
    const source = viewed;
    if (!catalogReady) return source;
    return source
      .map((item) => refreshSavedItem(item, catalog))
      .filter((item): item is RecentItem => Boolean(item))
      .slice(0, 12);
  }, [catalog, catalogReady, saved.ids, posted, tab, viewed]);

  const emptyCopy = tab === "liked"
    ? "You have not saved any current listings yet. Tap the heart on a listing to keep it here."
    : tab === "posted"
      ? "No approved marketplace listings have been published yet."
      : "Nothing current has been viewed yet. Open a job, contract or vehicle listing and it will appear here.";

  return (
    <section className={styles.root} data-theme={darkMode ? "dark" : "light"} data-loadlink-recent-activity="true">
      <div className={styles.inner}>
        <h2 className={styles.title}>Continue where you left off</h2>

        <div data-loadlink-no-swipe-dots="true" className={styles.tabs} role="tablist" aria-label="Recent activity">
          {([
            ["posted", "Recently posted"],
            ["viewed", "Recently viewed"],
            ["liked", "Liked"],
          ] as [ActivityTab, string][]).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              className={styles.tab}
              onClick={() => setTab(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === "posted" && postedLoading || tab==="liked"&&(!saved.ready||postedLoading)) ? (
          <div className={styles.carousel} aria-label="Loading listings" role="status">
            {[0, 1, 2].map((item) => <div key={item} className={styles.skeleton} />)}
          </div>
        ) : items.length ? (
          <div
            data-loadlink-product-slider="true"
            data-loadlink-swipe-dots="true"
            className={styles.carousel}
            aria-label={`${tab === "posted" ? "Recently posted" : tab === "viewed" ? "Recently viewed" : "Liked"} listings`}
          >
            {items.map((item,index) => { const photos = listingPhotos(item.images ?? [item.image]); return (
              <article data-loadlink-compact-activity="true" key={`${item.href}-${item.id}`} className={`${styles.card} relative`}>{tab !== "viewed" ? <ListingHeart id={item.id} ownerId={item.ownerId}/> : null}<Link href={item.href} className="block">
                <div className={styles.media}>
                  <RecentListingImage key={JSON.stringify([item.id, photos])} photos={photos} title={item.title} eager={index < 2} />
                </div>
                <div className={styles.content}>
                  <p className={styles.type}>{item.category}</p>
                  <h3 className={styles.name}>{item.title}</h3>
                  <p className={styles.meta}>{item.meta || item.type}</p>
                </div>
              </Link></article>
            ); })}
          </div>
        ) : (
          <div className={styles.empty}>
            <strong>{tab==="liked"?"No liked posts yet":"Nothing here yet"}</strong>
            <p>{tab==="liked"&&(!catalogReady||saved.error)?"Liked posts could not be loaded. Reopen the page to try again.":emptyCopy}</p>
            {tab === "liked" ? <Link href="/jobs">Browse listings</Link> : null}
          </div>
        )}
      </div>
    </section>
  );
}
