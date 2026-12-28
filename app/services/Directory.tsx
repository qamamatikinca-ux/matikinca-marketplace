"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import LoadLinkImage from "@/components/LoadLinkImage";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import RequireAuthLink from "@/components/RequireAuthLink";
import MarketplaceSearchInput from "@/components/MarketplaceSearchInput";
import { parseMarketplaceQuery } from "@/lib/loadlinkSearch";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { useLoadLinkAccount } from "@/lib/loadLinkAccountStore";
import { isAuthenticatedUser } from "@/lib/auth";
import { services, categoryLabel, serviceSearchItem, type ServiceProvider } from "@/lib/serviceProviders";
import { findProviders } from "@/lib/serviceDirectory";
import { supabase } from "@/lib/supabaseClient";
import styles from "./services.module.css";

const pageSize = 12;
export default function Directory() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const { user } = useLoadLinkAccount();
  const uid = isAuthenticatedUser(user) ? user.id : "";
  const params = useSearchParams();
  const id = params.get("provider") || "";
  const category = services.find((s) => s.key === params.get("category"));
  const query = params.get("q") || "";
  const location = params.get("location") || "";
  const [term, setTerm] = useState(query);
  const [place, setPlace] = useState(location);
  const [own, setOwn] = useState<{ uid: string; id: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [rows, setRows] = useState<ServiceProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [more, setMore] = useState(false);
  const page = Number(params.get("page")) || 1;
  const current = Number.isSafeInteger(page) && page > 0 && page <= 100000 ? page : 1;
  const myProfile = uid && uid === own?.uid ? own.id : null;
  const link = (key = "", num = 1, q = query, area = location) => {
    const next = new URLSearchParams();
    if (key) next.set("category", key);
    if (q.trim()) next.set("q", q.trim());
    if (area.trim()) next.set("location", area.trim());
    if (num > 1) next.set("page", String(num));
    return "/services" + (next.size ? "?" + next : "");
  };
  function navigate(href: string) {
    window.history.pushState(null, "", href);
  }
  useEffect(() => {
    if (!uid) return;
    let active = true;
    void supabase.rpc("loadlink_service_profile").then(({ data }) => {
      if (active) setOwn({ uid, id: data?.id || "" });
    });
    return () => {
      active = false;
    };
  }, [uid, retry]);
  useEffect(() => {
    function sync() {
      const p = new URLSearchParams(window.location.search);
      setTerm(p.get("q") || "");
      setPlace(p.get("location") || "");
    }
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      setLoading(true);
      setFailed(false);
      try {
        const parsed=parseMarketplaceQuery(query,location,"service");
        const data = await findProviders({
          category: category?.key,
          query:parsed.terms,
          location:parsed.location,
          id,
          offset: (current - 1) * pageSize,
          limit: pageSize + 1,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setRows(data.slice(0, pageSize));
          setMore(data.length > pageSize);
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh();
    return () => controller.abort();
  }, [query, location, id, category, current, retry]);

  const inventory=useMemo(()=>rows.map(serviceSearchItem),[rows]);
  function submitSearch(){const parsed=parseMarketplaceQuery(term,place,"service");setTerm(parsed.terms);setPlace(parsed.location);navigate(link(category?.key,1,parsed.terms,parsed.location));}
  const manage = "/services/manage" + (!myProfile && category ? "?category=" + category.key : "");
  const filtered = Boolean(category || query || location || id || current > 1);
  function clear() {
    setTerm("");
    setPlace("");
    navigate("/services");
  }
  return (
    <main className={styles.page} data-dark={darkMode}>
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />
      <div className={styles.hero}>
        <div className={styles.wrap}>
          <div className={styles.intro}>
            <h1>Service providers</h1>
            <p>Find a workshop, get roadside help or arrange support for your fleet.</p>
            <RequireAuthLink className={styles.gold} href={manage}>
              <LoadLinkIcon name={myProfile ? "edit" : "plus"} size={18} />
              {myProfile ? "Manage my services" : "List your business"}
            </RequireAuthLink>
          </div>
          <LoadLinkImage
            src="/loadlink-settings-roadside-repair.webp"
            width={1100}
            height={733}
            alt=""
            loading="eager"
            className={styles.art}
          />
        </div>
      </div>
      <div className={styles.wrap}>
        <section aria-label="Find a service provider">
          <form
            className={styles.find}
            onSubmit={(event) => {
              event.preventDefault();
              submitSearch();
            }}
          >
            <MarketplaceSearchInput value={term} onChange={setTerm} onSubmit={submitSearch} scope="service" darkMode={darkMode}
              placeholder="Service or business name" ariaLabel="Service or business name" maxLength={100}
              inventory={inventory} location={place} extraTerms={services.map(s=>s.label)} onOpenResult={navigate} />
            <SouthAfricaLocationInput
              value={place}
              onChange={setPlace}
              darkMode={darkMode}
              ariaLabel="City, town or province"
              placeholder="City, town or province"
              className={styles.field}
            />
            <button className={styles.gold}>
              <LoadLinkIcon name="search" size={18} />
              Search
            </button>
          </form>
          <div className={styles.categories} role="group" aria-label="Filter by service">
            {services.map((s) => (
              <button
                key={s.key}
                aria-pressed={category?.key === s.key}
                className={styles.category}
                onClick={() => navigate(link(category === s ? "" : s.key, 1, term, place))}
              >
                <LoadLinkIcon name={s.icon} size={24} />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
          <div className={styles.related}>
            <Link href="/search?category=dealer">
              Truck & trailer dealerships <LoadLinkIcon name="arrowUpRight" size={16} />
            </Link>
            <Link href="/list-your-vehicle?view=marketplace&intent=rental#vehicle-marketplace">
              Vehicle & equipment rentals <LoadLinkIcon name="arrowUpRight" size={16} />
            </Link>
          </div>
        </section>
        <section className={styles.results} aria-busy={loading}>
          <div className={styles.row}>
            <h2>
              {id ? "Business profile" : category?.label || "All providers"}
              {location ? " in " + location : ""}
            </h2>
            {filtered ? (
              <button className={styles.textButton} onClick={clear}>
                {id ? "View all providers" : "Clear filters"}
              </button>
            ) : null}
          </div>
          <div aria-live="polite">
            {loading ? (
              <p className={styles.note}>Loading providers…</p>
            ) : failed ? (
              <div className={styles.box}>
                <p>We couldn’t load the directory.</p>
                <button className={styles.textButton} onClick={() => setRetry((x) => x + 1)}>
                  Try again
                </button>
              </div>
            ) : rows.length === 0 ? (
              <div className={styles.empty}>
                <strong>
                  {id
                    ? "This profile is no longer available."
                    : filtered
                      ? "No matching providers yet"
                      : "No approved providers yet"}
                </strong>
                {filtered ? (
                  <p>Try another service or search a wider area.</p>
                ) : (
                  <p>Businesses will appear here after review by the LoadLink team.</p>
                )}
                {filtered ? (
                  <button className={styles.textButton} onClick={clear}>
                    Browse all services
                  </button>
                ) : null}
              </div>
            ) : (
              <div className={styles.cards}>
                {rows.map((row) => (
                  <article key={row.id} className={styles.box}>
                    <h3>{row.business}</h3>
                    <p className={styles.location}>
                      <LoadLinkIcon name="locator" size={17} />
                      {row.city}, {row.province}
                    </p>
                    <strong className={styles.labels}>{row.categories.map(categoryLabel).join(" · ")}</strong>
                    <p className={styles.copy}>{row.description}</p>
                    {row.hours ? <p className={styles.note}>{row.hours}</p> : null}
                    <div className={styles.actions}>
                      {myProfile === row.id ? (
                        <Link href="/services/manage" className={styles.outline}>
                          Manage profile
                        </Link>
                      ) : (
                        <RequireAuthLink href={"/messages?provider=" + row.id} className={styles.gold}>
                          <LoadLinkIcon name="message" size={18} />
                          Message provider
                        </RequireAuthLink>
                      )}
                      {!id ? (
                        <Link className={styles.textButton} href={"/services?provider=" + row.id}>
                          View profile
                        </Link>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
          {!loading && !failed && (more || current > 1) ? (
            <div className={styles.actions}>
              <button
                className={styles.outline}
                disabled={current <= 1}
                onClick={() => navigate(link(category?.key, current - 1))}
              >
                Previous
              </button>
              <span>Page {current}</span>
              <button
                className={styles.outline}
                disabled={!more}
                onClick={() => navigate(link(category?.key, current + 1))}
              >
                Next
              </button>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}

