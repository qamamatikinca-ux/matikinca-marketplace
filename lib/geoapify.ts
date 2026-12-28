// Server-side South African locality lookup. Never import this module into a client component.
export type GeoapifyLocality = {
  name: string;
  province: string;
  kind: "province" | "place";
  lat: number;
  lon: number;
};

type GeoFetch = (url: URL, options: RequestInit & { next?: { revalidate: number } }) => Promise<Response>;

export function isLocalityQuery(value: string) {
  const query = value.trim();
  return query.length >= 3 && query.length <= 80 &&
    /^[\p{L}\p{M}][\p{L}\p{M} .,'’\-]*$/u.test(query);
}

function normalise(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function parseGeoapifyLocalities(payload: unknown, provinces: readonly string[]): GeoapifyLocality[] {
  if (!payload || typeof payload !== "object" || !("results" in payload) || !Array.isArray(payload.results)) {
    throw new Error("Invalid location response.");
  }
  const rows: GeoapifyLocality[] = [];
  const seen = new Set<string>();
  for (const raw of payload.results.slice(0, 10)) {
    if (!raw || typeof raw !== "object" || raw.country_code !== "za") continue;
    const type = raw.result_type;
    if (type !== "city" && type !== "suburb" && type !== "state") continue;
    if (typeof raw.lat !== "number" || typeof raw.lon !== "number" ||
        !Number.isFinite(raw.lat) || !Number.isFinite(raw.lon) ||
        Math.abs(raw.lat) > 90 || Math.abs(raw.lon) > 180) continue;
    const province = typeof raw.state === "string"
      ? provinces.find((item) => normalise(item) === normalise(raw.state))
      : undefined;
    if (!province) continue;
    const rawName = type === "state" ? province : type === "suburb"
      ? raw.suburb || raw.name : raw.city || raw.name;
    if (typeof rawName !== "string") continue;
    const name = rawName.trim();
    if (!isLocalityQuery(name)) continue;
    const key = normalise(name) + "|" + province;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ name, province, kind: type === "state" ? "province" : "place", lat: raw.lat, lon: raw.lon });
    if (rows.length >= 6) break;
  }
  return rows;
}

export async function searchGeoapifyLocalities(
  place: string,
  apiKey: string,
  provinces: readonly string[],
  fetcher: GeoFetch = fetch,
  mode: "search" | "autocomplete" = "search",
) {
  if (!apiKey.trim() || !isLocalityQuery(place)) return [];
  const endpoint = new URL(mode === "autocomplete"
    ? "https://api.geoapify.com/v1/geocode/autocomplete"
    : "https://api.geoapify.com/v1/geocode/search");
  endpoint.searchParams.set("text", place.trim().replace(/\s+/g, " "));
  endpoint.searchParams.set("filter", "countrycode:za");
  endpoint.searchParams.set("bias", "countrycode:za");
  endpoint.searchParams.set("type", "locality");
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("lang", "en");
  endpoint.searchParams.set("limit", "6");
  const response = await fetcher(endpoint, {
    headers: { Accept: "application/json", "x-api-key": apiKey.trim() },
    redirect: "error",
    signal: AbortSignal.timeout(3500),
    next: { revalidate: 60 * 60 * 24 },
  });
  if (!response.ok) throw new Error("Location service unavailable.");
  return parseGeoapifyLocalities(await response.json(), provinces);
}

export function autocompleteGeoapifyLocalities(place: string, apiKey: string, provinces: readonly string[], fetcher: GeoFetch = fetch) {
  return searchGeoapifyLocalities(place, apiKey, provinces, fetcher, "autocomplete");
}
