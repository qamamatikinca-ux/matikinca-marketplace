"use client";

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
  const [layout, setLayout] = useState({ above: false, maxHeight: 250 });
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
  const suggestions = useMemo(() => mergeLocationSuggestions(localSuggestions, remote?.rows || []), [localSuggestions, remote]);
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
      if (!wrapperRef.current?.contains(event.target as Node)) {
        remoteRequest.current?.abort();
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [disabled, open]);

  // Match the visible viewport rather than the page height on iOS/Android.
  // Fit the list above or below the focused input without moving other controls.
  useEffect(() => {
    if (!open || disabled) return;
    let frame = 0;
    const measure = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const rect = inputRef.current?.getBoundingClientRect();
        if (!rect) return;
        const viewport = window.visualViewport;
        const top = viewport?.offsetTop ?? 0;
        const bottom = top + (viewport?.height ?? window.innerHeight);
        const below = bottom - rect.bottom - 14;
        const above = rect.top - top - 14;
        const preferAbove = below < 178 && above > below;
        const maxHeight = Math.max(84, Math.min(260, Math.floor(preferAbove ? above : below)));
        setLayout(current => current.above === preferAbove && current.maxHeight === maxHeight
          ? current : { above: preferAbove, maxHeight });
      });
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    window.visualViewport?.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("scroll", measure);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
      window.visualViewport?.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("scroll", measure);
    };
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
    <div ref={wrapperRef} className={`relative min-w-0 ${open && !disabled ? "z-[121]" : ""}`}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) closeMenu();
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
        className={`relative z-[121] ${className}`}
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
            setActiveIndex((current) => Math.min(current + 1, suggestions.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            setActiveIndex((current) => suggestions.length ? Math.max(current - 1, 0) : -1);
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
        <div
          ref={panelRef}
          style={{ maxHeight: layout.maxHeight }}
          className={`absolute left-0 right-0 ${layout.above ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]"} z-[130] overscroll-contain overflow-y-auto rounded-[14px] border p-1.5 shadow-[0_10px_28px_rgba(0,0,0,.20)] ${
            darkMode ? "border-white/15 bg-[#171717] text-white" : "border-black/10 bg-white text-black"
          }`}
        >
          <div id={listId} role="listbox" aria-busy={isSearching}>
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
                className={`flex min-h-[47px] w-full flex-col justify-center rounded-[9px] px-3 py-1.5 text-left transition-colors ${
                  index === activeIndex
                    ? darkMode ? "bg-[#f6b800]/20 text-[#f6b800]" : "bg-[#f6b800]/18 text-black"
                    : darkMode ? "hover:bg-white/[.08] active:bg-[#f6b800]/20" : "hover:bg-black/[.04] active:bg-[#f6b800]/18"
                }`}
              >
                <span className="max-w-full break-words text-sm font-semibold leading-tight">{location.name}</span>
                {location.kind === "place" ? (
                  <span className="mt-0.5 text-xs font-medium leading-tight opacity-60">{location.province}</span>
                ) : location.kind === "province" ? (
                  <span className="mt-0.5 text-xs font-medium leading-tight opacity-60">Province</span>
                ) : null}
              </button>
            ))}
          </div>
          {isSearching ? (
            <div role="status" className="flex items-center gap-2 px-3 py-2 text-xs font-medium opacity-70">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-current/20 border-t-[#f6b800]" />
              Searching South African places…
            </div>
          ) : !suggestions.length ? (
            <p role="status" className="px-3 py-2 text-xs font-medium leading-relaxed opacity-70">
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
            <p className="border-t border-current/10 px-3 pt-1.5 pb-1 text-[10px] font-normal leading-tight opacity-65">
              Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
