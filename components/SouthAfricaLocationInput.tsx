"use client";

import SearchPopup from "@/components/SearchPopup";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  SOUTH_AFRICAN_PROVINCES,
  locationInputSuggestions,
  locationSuggestionKey,
  hasDirectLocationMatch,
  mergeLocationSuggestions,
  resolveSouthAfricanLocation,
  type SouthAfricanLocation,
} from "@/lib/southAfricaLocations";

type RemoteSearch = {
  query: string;
  status: "loading" | "ready" | "unavailable";
  rows: SouthAfricanLocation[];
};

const recentResults = new Map<string, { rows: SouthAfricanLocation[]; expires: number }>();
const CACHE_TTL = 5 * 60_000;
export const LOCATION_SEARCH_DELAY = 500;

function canSearchMore(value: string) {
  const query = value.trim();
  return query.length >= 3 && query.length <= 80 &&
    /^[\p{L}\p{M}][\p{L}\p{M} .,'’\-]*$/u.test(query);
}

type Props = {
  value: string;
  onChange: (value: string, selected?: SouthAfricanLocation | null) => void;
  darkMode?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  allowAllSouthAfrica?: boolean;
  placesOnly?: boolean;
  provinceFilter?: string;
  ariaLabel?: string;
  onInputFocus?: () => void;
  onNearMe?: () => void;
};

export default function SouthAfricaLocationInput({
  value,
  onChange,
  darkMode = false,
  placeholder = "Search city, town or province",
  className = "",
  id,
  name,
  required,
  disabled,
  allowAllSouthAfrica = true,
  placesOnly = false,
  provinceFilter,
  ariaLabel,
  onInputFocus,
  onNearMe,
}: Props) {
  const generatedId = useId();
  const inputId = id || `loadlink-location-${generatedId.replace(/:/g, "")}`;
  const listId = `${inputId}-listbox`;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [remoteSearch, setRemoteSearch] = useState<RemoteSearch | null>(null);
  const [retry, setRetry] = useState(0);
  const remoteRequest = useRef<AbortController | null>(null);

  const localSuggestions = useMemo(() => locationInputSuggestions(value, {
    placesOnly, allowAllSouthAfrica, provinceFilter,
  }), [allowAllSouthAfrica, placesOnly, provinceFilter, value]);
  const query = value.trim().replace(/\s+/g, " ");
  const lookupQuery = provinceFilter ? `${query}, ${provinceFilter}` : query;
  const remoteKey = locationSuggestionKey(lookupQuery);
  const needsRemote = open && !disabled && canSearchMore(query) &&
    canSearchMore(lookupQuery) && !hasDirectLocationMatch(query, localSuggestions);
  const remote = remoteSearch?.query === remoteKey ? remoteSearch : null;
  const suggestions = useMemo(() => query ? mergeLocationSuggestions(localSuggestions, remote?.rows || []) : localSuggestions, [localSuggestions, remote, query]);
  const showRemote = remote?.status === "ready" && remote.rows.length > 0;
  const isSearching = needsRemote && (!remote || remote.status === "loading");

  // Instant local suggestions; only unresolved locality names call the provider.
  // Debounce, cancel stale searches and reuse recent results across location inputs.
  useEffect(() => {
    if (!needsRemote) return;
    const cached = recentResults.get(remoteKey);
    if (cached && cached.expires > Date.now()) {
      setRemoteSearch({ query: remoteKey, status: "ready", rows: cached.rows });
      return;
    }
    const controller = new AbortController();
    remoteRequest.current = controller;
    setRemoteSearch({ query: remoteKey, status: "loading", rows: [] });
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ mode: "localities", place: lookupQuery });
        const response = await fetch(`/api/location-coordinates?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error("Location search unavailable.");
        const data = await response.json();
        if (!Array.isArray(data.locations)) throw new Error("Invalid location response.");
        const rows: SouthAfricanLocation[] = [];
        for (const item of data.locations.slice(0, 6)) {
          if (typeof item?.name !== "string" || !canSearchMore(item.name)) continue;
          const province = SOUTH_AFRICAN_PROVINCES.find((entry) => entry === item.province);
          if (!province || (provinceFilter && province !== provinceFilter)) continue;
          rows.push({ name: item.name, province, kind: "place", aliases: [], searchText: `${item.name} ${province}`.toLowerCase() });
        }
        if (controller.signal.aborted) return;
        recentResults.delete(remoteKey);
        recentResults.set(remoteKey, { rows, expires: Date.now() + CACHE_TTL });
        while (recentResults.size > 80) {
          const oldest = recentResults.keys().next().value;
          if (oldest === undefined) break;
          recentResults.delete(oldest);
        }
        setActiveIndex(-1);
        setRemoteSearch({ query: remoteKey, status: "ready", rows });
      } catch {
        if (!controller.signal.aborted) setRemoteSearch({ query: remoteKey, status: "unavailable", rows: [] });
      }
    }, LOCATION_SEARCH_DELAY);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [lookupQuery, needsRemote, provinceFilter, remoteKey, retry]);

  function closeMenu() {
    remoteRequest.current?.abort();
    setOpen(false);
    setActiveIndex(-1);
  }

  useEffect(() => {
    if (!open || disabled) return;
    const close = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node) && !panelRef.current?.contains(event.target as Node)) {
        remoteRequest.current?.abort();
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [disabled, open]);

  useEffect(() => {
    if (activeIndex < 0) return;
    const panel = panelRef.current;
    const option = panel?.querySelector<HTMLElement>(`[data-location-option="${activeIndex}"]`);
    if (!panel || !option) return;
    const bounds = panel.getBoundingClientRect();
    const row = option.getBoundingClientRect();
    if (row.bottom > bounds.bottom) panel.scrollTop += row.bottom - bounds.bottom + 6;
    else if (row.top < bounds.top) panel.scrollTop -= bounds.top - row.top + 6;
  }, [activeIndex]);

  function choose(location: SouthAfricanLocation) {
    const next = location.kind === "country" ? "All South Africa" : location.name;
    closeMenu();
    setRemoteSearch(null);
    onChange(next, location);
    // Dismiss the touch keyboard on selection so the next button is in reach.
    if (window.matchMedia("(pointer: coarse)").matches) inputRef.current?.blur();
  }

  return (
    <div ref={wrapperRef} data-ll-location-field className="relative min-w-0"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node) && !panelRef.current?.contains(event.relatedTarget as Node)) closeMenu();
      }}>
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        name={name}
        value={value}
        required={required}
        disabled={disabled}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="words"
        spellCheck={false}
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open && !disabled}
        aria-controls={open && !disabled ? listId : undefined}
        aria-activedescendant={open && activeIndex >= 0 && suggestions[activeIndex] ? `${inputId}-option-${activeIndex}` : undefined}
        placeholder={placeholder}
        className={className}
        onFocus={() => {
          onInputFocus?.();
          setOpen(true);
        }}
        onClick={() => setOpen(true)}
        onChange={(event) => {
          const next = event.target.value;
          if (next.trim().replace(/\s+/g, " ") !== query) {
            remoteRequest.current?.abort();
            setRemoteSearch(null);
          }
          const match = resolveSouthAfricanLocation(next);
          const allowed = match && (!placesOnly || match.kind === "place") &&
            (allowAllSouthAfrica || match.kind !== "country") &&
            (!provinceFilter || match.province === provinceFilter);
          onChange(next, allowed ? match : null);
          setOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((current) => current===-1&&onNearMe?-2:Math.min(current===-2?0:current+1,suggestions.length-1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((current) => current===0&&onNearMe?-2:suggestions.length ? Math.max(current - 1, 0) : -1);
          } else if(event.key==="Enter"&&open&&activeIndex===-2&&onNearMe){event.preventDefault();closeMenu();inputRef.current?.blur();onNearMe();
          } else if (event.key === "Enter" && open && activeIndex >= 0 && suggestions[activeIndex]) {
            event.preventDefault();
            choose(suggestions[activeIndex]);
          } else if (event.key === "Escape") {
            if (open) event.preventDefault();
            closeMenu();
          } else if (event.key === "Tab") {
            closeMenu();
          }
        }}
      />

      {open && !disabled ? (
        <SearchPopup anchorRef={inputRef} panelRef={panelRef} darkMode={darkMode} kind="location">
          <div id={listId} role="listbox" aria-busy={isSearching}>
            {onNearMe && <button type="button" data-ll-search-option role="option" aria-selected={activeIndex===-2} onMouseDown={e=>e.preventDefault()} onClick={()=>{closeMenu();inputRef.current?.blur();onNearMe();}}><svg className="ll-search-option-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg><span className="ll-search-option-copy"><span className="ll-search-option-label">Show near me</span><span className="ll-search-option-meta">Use your current location</span></span></button>}
            {suggestions.map((location, index) => (
              <button
                id={`${inputId}-option-${index}`}
                data-location-option={index}
                key={locationSuggestionKey(location.name, location.province)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(location)}
                data-ll-search-option
              >
                <svg className="ll-search-option-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>
                <span className="ll-search-option-copy">
                  <span className="ll-search-option-label">{location.name}</span>
                  {location.kind === "place" ? <span className="ll-search-option-meta">{location.province}</span> :
                    location.kind === "province" ? <span className="ll-search-option-meta">Province</span> : null}
                </span>
              </button>
            ))}
          </div>
          {isSearching ? (
            <div role="status" className="ll-search-popup-status flex items-center gap-2">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-current/20 border-t-[#f6b800]" />
              Searching South African places…
            </div>
          ) : !suggestions.length ? (
            <p role="status" className="ll-search-popup-status">
              {remote?.status === "unavailable"
                ? "Location search is temporarily unavailable. Try again or enter the location."
                : query.length < 3 ? "Type at least 3 letters to search." : "No matching place. Try another spelling or add the province."}
            </p>
          ) : null}
          {needsRemote && remote?.status === "unavailable" ? (
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => setRetry(current => current + 1)}
              className="mx-2 mb-1 rounded-lg px-2 py-1.5 text-xs font-semibold underline underline-offset-2">Try again</button>
          ) : null}
          {showRemote ? (
            <p className="ll-search-popup-credit">
              Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>
            </p>
          ) : null}
        </SearchPopup>
      ) : null}
    </div>
  );
}

