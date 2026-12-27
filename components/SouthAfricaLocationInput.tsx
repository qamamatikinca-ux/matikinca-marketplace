"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  SOUTH_AFRICAN_PROVINCES,
  formatSouthAfricanLocation,
  resolveSouthAfricanLocation,
  searchSouthAfricanLocations,
  type SouthAfricanLocation,
} from "@/lib/southAfricaLocations";

type RemoteSearch = {
  query: string;
  status: "loading" | "ready" | "unavailable";
  rows: SouthAfricanLocation[];
};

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
  ariaLabel,
  onInputFocus,
}: Props) {
  const generatedId = useId();
  const inputId = id || `loadlink-location-${generatedId.replace(/:/g, "")}`;
  const listId = `${inputId}-listbox`;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [remoteSearch, setRemoteSearch] = useState<RemoteSearch | null>(null);
  const remoteRequest = useRef<AbortController | null>(null);

  const localSuggestions = useMemo(() => {
    const rows = searchSouthAfricanLocations(value, 14);
    if (placesOnly) return rows.filter((row) => row.kind === "place");
    return allowAllSouthAfrica ? rows : rows.filter((row) => row.kind !== "country");
  }, [allowAllSouthAfrica, placesOnly, value]);
  const remote = remoteSearch?.query === value.trim() ? remoteSearch : null;
  const suggestions = localSuggestions.length ? localSuggestions : remote?.rows || [];

  useEffect(() => () => remoteRequest.current?.abort(), [value]);

  async function searchMore() {
    const query = value.trim();
    if (!canSearchMore(query) || localSuggestions.length || remote?.status === "loading") return;
    remoteRequest.current?.abort();
    const controller = new AbortController();
    remoteRequest.current = controller;
    setRemoteSearch({ query, status: "loading", rows: [] });
    setActiveIndex(-1);
    try {
      const params = new URLSearchParams({ mode: "localities", place: query });
      const response = await fetch(`/api/location-coordinates?${params}`, { signal: controller.signal });
      if (!response.ok) throw new Error("Location search unavailable.");
      const data = await response.json();
      if (!Array.isArray(data.locations)) throw new Error("Invalid location response.");
      const rows: SouthAfricanLocation[] = [];
      for (const item of data.locations.slice(0, 6)) {
        if (typeof item?.name !== "string" || !canSearchMore(item.name)) continue;
        const province = SOUTH_AFRICAN_PROVINCES.find((entry) => entry === item.province);
        if (!province) continue;
        rows.push({ name: item.name, province, kind: "place", aliases: [], searchText: `${item.name} ${province}`.toLowerCase() });
      }
      if (!controller.signal.aborted) setRemoteSearch({ query, status: "ready", rows });
    } catch {
      if (!controller.signal.aborted) setRemoteSearch({ query, status: "unavailable", rows: [] });
    }
  }

  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setActiveIndex(-1);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);

  function choose(location: SouthAfricanLocation) {
    remoteRequest.current?.abort();
    setRemoteSearch(null);
    const next = location.kind === "country" ? "All South Africa" : location.name;
    onChange(next, location);
    setOpen(false);
    setActiveIndex(-1);
  }

  function closeMenu() {
    setOpen(false);
    setActiveIndex(-1);
  }

  return (
    <div ref={wrapperRef} className={`relative ${open && !disabled ? "z-[121]" : ""}`}>
      <input
        id={inputId}
        type="search"
        inputMode="search"
        enterKeyHint="search"
        name={name}
        value={value}
        required={required}
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeIndex >= 0 ? `${inputId}-option-${activeIndex}` : undefined}
        placeholder={placeholder}
        className={`relative z-[121] ${className}`}
        onFocus={() => {
          onInputFocus?.();
          setOpen(true);
        }}
        onChange={(event) => {
          remoteRequest.current?.abort();
          setRemoteSearch(null);
          onChange(event.target.value, resolveSouthAfricanLocation(event.target.value));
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
            setActiveIndex((current) => Math.max(current - 1, 0));
          } else if (event.key === "Enter" && open && activeIndex >= 0 && suggestions[activeIndex]) {
            event.preventDefault();
            choose(suggestions[activeIndex]);
          } else if (event.key === "Escape") {
            if (open) event.preventDefault();
            closeMenu();
          }
        }}
      />

      {open && !disabled ? (
        <div
          className={`absolute left-0 right-0 top-[calc(100%+8px)] z-[130] max-h-[230px] overflow-y-auto rounded-[16px] border p-2 shadow-[0_18px_44px_rgba(0,0,0,.24)] backdrop-blur-xl backdrop-saturate-125 ${
            darkMode
              ? "border-[#f6b800]/18 bg-[#090909]/84 text-white"
              : "border-black/[.08] bg-white/84 text-black"
          }`}
        >
          <div id={listId} role="listbox">
          {suggestions.length ? (
            suggestions.map((location, index) => (
              <button
                id={`${inputId}-option-${index}`}
                key={`${location.kind}-${location.name}-${location.province}`}
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(location)}
                className={`flex w-full items-center justify-between gap-3 rounded-[11px] px-3 py-3 text-left text-sm font-bold transition ${
                  index === activeIndex
                    ? "bg-[#f6b800] text-black"
                    : darkMode
                      ? "hover:bg-white/[.08]"
                      : "hover:bg-white/75"
                }`}
              >
                <span>{formatSouthAfricanLocation(location)}</span>
                {location.kind === "place" ? (
                  <span className="shrink-0 text-[10px] font-black uppercase opacity-50">Town or city</span>
                ) : null}
              </button>
            ))
          ) : (
            <p className="px-3 py-4 text-sm font-semibold opacity-60">
              {remote?.status === "loading" ? "Searching more South African towns…" : remote?.status === "unavailable" ? "Extended search is temporarily unavailable. You can still enter the town manually." : "No matching South African place was found. You can still type the location manually."}
            </p>
          )}
          </div>
          {!localSuggestions.length && canSearchMore(value) && !suggestions.length && remote?.status !== "loading" ? (
            <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={searchMore}
              className="mx-3 mb-2 rounded-full border border-current/20 px-3 py-2 text-xs font-bold">
              Search more towns
            </button>
          ) : null}
          {!localSuggestions.length && remote?.status === "ready" ? (
            <p className="px-3 py-2 text-[10px] font-medium opacity-70">
              Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noopener">Geoapify</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

