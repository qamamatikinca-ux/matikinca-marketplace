import { NextResponse } from "next/server";
import { serverRateLimit } from "@/lib/serverRateLimit";
import { autocompleteGeoapifyLocalities, isLocalityQuery, searchGeoapifyLocalities } from "@/lib/geoapify";
import { SOUTH_AFRICAN_PROVINCES } from "@/lib/southAfricaLocations";
import { publicTown, townCoordinateMatch } from "@/lib/nearbyDistance";

const SUGGESTION_CACHE = "public, max-age=300, s-maxage=86400, stale-while-revalidate=86400";
const COORDINATE_CACHE = "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const suggestionsOnly = searchParams.get("mode") === "localities";
  const distanceOnly = searchParams.get("mode") === "distance";
  const limited = serverRateLimit(request, suggestionsOnly ? "location-suggestions" : distanceOnly ? "public-town-distances" : "location-coordinates", suggestionsOnly ? 8 : 40, 60_000);
  if (limited) return limited;

  const place = String(searchParams.get("place") || "").trim().slice(0, 120);
  if (!place) return NextResponse.json({ error: "A location is required." }, { status: 400 });
  const apiKey = process.env.GEOAPIFY_API_KEY?.trim() || "";

  if (suggestionsOnly) {
    if (!isLocalityQuery(place)) return NextResponse.json({ error: "Enter a South African town or city." }, { status: 400 });
    if (!apiKey) return NextResponse.json({ error: "Extended location search is not available." }, { status: 503 });
    try {
      const matches = await autocompleteGeoapifyLocalities(place, apiKey, SOUTH_AFRICAN_PROVINCES);
      return NextResponse.json({
        // Do not expose exact address, source payload, coordinates or provider credentials.
        locations: matches.filter((match) => match.kind === "place").map(({ name, province }) => ({ name, province })),
      }, { headers: { "Cache-Control": SUGGESTION_CACHE, "X-LoadLink-Location-Provider": "geoapify" } });
    } catch {
      return NextResponse.json({ error: "Extended location search is temporarily unavailable." }, { status: 503 });
    }
  }

  if (distanceOnly) {
    // Public listing towns only. No device coordinates, addresses, account IDs
    // or reverse geocoding are accepted in this mode.
    const town = publicTown(place);
    if (!town) return NextResponse.json({error:"A recognised town or city is required."},{status:400});
    if (!apiKey) return NextResponse.json({error:"Town distance lookup is unavailable."},{status:503});
    try {
      const matches = await searchGeoapifyLocalities(town.query,apiKey,SOUTH_AFRICAN_PROVINCES);
      const match=townCoordinateMatch(town,matches);
      if (!match) return NextResponse.json({error:"Town location could not be verified."},{status:404,headers:{"Cache-Control":"public, max-age=300"}});
      // Coarse public town centre, sufficient for estimated distance only.
      return NextResponse.json({lat:Math.round(match.lat*1000)/1000,lon:Math.round(match.lon*1000)/1000,name:match.name,province:match.province},
        {headers:{"Cache-Control":COORDINATE_CACHE,"X-LoadLink-Location-Provider":"geoapify"}});
    } catch {
      return NextResponse.json({error:"Town distance lookup is temporarily unavailable."},{status:503});
    }
  }

  // The current product allows general city/town/province lookup, not GPS capture.
  // Retain the existing Nominatim response contract and fallback if Geoapify is unavailable.
  if (apiKey && isLocalityQuery(place)) {
    try {
      const match = (await searchGeoapifyLocalities(place, apiKey, SOUTH_AFRICAN_PROVINCES))[0];
      if (match) {
        const displayName = [match.name, match.kind === "place" ? match.province : "", "South Africa"].filter(Boolean).join(", ");
        return NextResponse.json({ lat: match.lat, lon: match.lon, displayName }, {
          headers: { "Cache-Control": SUGGESTION_CACHE, "X-LoadLink-Location-Provider": "geoapify" },
        });
      }
    } catch {
      // Keep the pre-existing location fallback usable if the new provider fails.
    }
  }

  const endpoint = new URL("https://nominatim.openstreetmap.org/search");
  endpoint.searchParams.set("q", `${place}, South Africa`);
  endpoint.searchParams.set("format", "jsonv2");
  endpoint.searchParams.set("limit", "1");
  endpoint.searchParams.set("countrycodes", "za");
  endpoint.searchParams.set("addressdetails", "0");

  try {
    const response = await fetch(endpoint, {
      headers: {
        Accept: "application/json",
        "User-Agent": "LoadLink marketplace distance helper/1.0 (loadlinksouthafrica@gmail.com)",
      },
      next: { revalidate: 60 * 60 * 24 * 30 },
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error(`Location service returned ${response.status}`);
    const result = (await response.json()) as Array<{ lat?: string; lon?: string; display_name?: string }>;
    const match = result[0];
    const lat = Number(match?.lat);
    const lon = Number(match?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return NextResponse.json({ error: "Location not found." }, { status: 404 });
    return NextResponse.json(
      { lat, lon, displayName: match?.display_name || place },
      { headers: { "Cache-Control": COORDINATE_CACHE, "X-LoadLink-Location-Provider": "nominatim" } },
    );
  } catch {
    return NextResponse.json({ error: "Distance location lookup is temporarily unavailable." }, { status: 503 });
  }
}


