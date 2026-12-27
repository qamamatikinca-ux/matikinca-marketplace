const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { stripTypeScriptTypes } = require("node:module");
const { isLocalityQuery, parseGeoapifyLocalities, searchGeoapifyLocalities } = require("../lib/geoapify.ts");
const { SOUTH_AFRICAN_PROVINCES, searchSouthAfricanLocations } = require("../lib/southAfricaLocations.ts");

const sa = {
  country_code: "za", state: "Gauteng", result_type: "city",
  city: "Johannesburg", lat: -26.2041, lon: 28.0473,
};
const fixture = (results) => Response.json({ results });

test("locality input rejects phone numbers, email, house numbers and oversized text", () => {
  for (const value of ["Johannesburg", "KwaZulu-Natal", "King's Town", "Gqeberha, Eastern Cape"]) assert.ok(isLocalityQuery(value));
  for (const value of ["", "ab", "123 Main Street", "test@example.com", "+27831234567", "a".repeat(81)]) assert.equal(isLocalityQuery(value), false);
});

test("only valid South African city, suburb and province data can leave the provider parser", () => {
  const rows = parseGeoapifyLocalities({ results: [
    sa,
    { ...sa, country_code: "gb" },
    { ...sa, result_type: "building", housenumber: "10" },
    { ...sa, result_type: "street" },
    { ...sa, lat: NaN },
    { ...sa, lon: 181 },
    { ...sa, state: "Unknown Province" },
    { ...sa, city: "JOHANNESBURG" },
    { ...sa, result_type: "suburb", suburb: "Soweto" },
    { ...sa, result_type: "state" },
  ] }, SOUTH_AFRICAN_PROVINCES);
  assert.deepEqual(rows.map(({name, kind}) => ({name, kind})), [
    { name: "Johannesburg", kind: "place" },
    { name: "Soweto", kind: "place" },
    { name: "Gauteng", kind: "province" },
  ]);
  assert.throws(() => parseGeoapifyLocalities({ error: "broken" }, SOUTH_AFRICAN_PROVINCES), /Invalid location response/);
});

test("requests are server-only with secret in header, hard SA locality filter, cache and timeout", async () => {
  let calls = 0;
  const rows = await searchGeoapifyLocalities("Johannesburg", "synthetic-key", SOUTH_AFRICAN_PROVINCES, async (url, options) => {
    calls++;
    assert.equal(url.hostname, "api.geoapify.com");
    assert.equal(url.pathname, "/v1/geocode/search");
    assert.equal(url.searchParams.get("filter"), "countrycode:za");
    assert.equal(url.searchParams.get("type"), "locality");
    assert.equal(url.searchParams.get("format"), "json");
    assert.equal(url.searchParams.has("apiKey"), false);
    assert.equal(url.href.includes("synthetic-key"), false);
    assert.equal(options.headers["x-api-key"], "synthetic-key");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(options.next.revalidate, 86400);
    return fixture([sa]);
  });
  assert.equal(calls, 1);
  assert.equal(rows[0].province, "Gauteng");
});

test("missing key and invalid locality do not call an external provider", async () => {
  const neverFetch = async () => { throw new Error("Unexpected provider request"); };
  assert.deepEqual(await searchGeoapifyLocalities("Johannesburg", "", SOUTH_AFRICAN_PROVINCES, neverFetch), []);
  assert.deepEqual(await searchGeoapifyLocalities("12 Main Street", "synthetic", SOUTH_AFRICAN_PROVINCES, neverFetch), []);
  await assert.rejects(searchGeoapifyLocalities("Johannesburg", "synthetic", SOUTH_AFRICAN_PROVINCES, async () =>
    new Response(null, { status: 429 })), /Location service unavailable/);
});

// Execute the real route body, substituting only the framework response helper,
// existing throttle and upstream network. No production credentials or traffic.
const routeFile = fs.readFileSync("app/api/location-coordinates/route.ts", "utf8");
const routeScript = stripTypeScriptTypes(routeFile, { mode: "strip" })
  .replace(/^import .*;$/gm, "").replace("export async function GET", "async function GET");
function makeRoute(key, provider, limiter = () => null) {
  const calls = [];
  const upstream = async (url, options) => {
    calls.push(url.hostname);
    return provider(url, options);
  };
  const GET = vm.runInNewContext(routeScript + "\nGET;", {
    NextResponse: { json: (data, init) => Response.json(data, init) },
    serverRateLimit: limiter,
    isLocalityQuery,
    searchGeoapifyLocalities: (place, apiKey, provinces) => searchGeoapifyLocalities(place, apiKey, provinces, upstream),
    SOUTH_AFRICAN_PROVINCES, URL, Request, Response, AbortSignal, process: { env: { GEOAPIFY_API_KEY: key } }, fetch: upstream,
  });
  return { GET, calls };
}
const request = (place, suggestions = false) => new Request(
  "https://example.com/api/location-coordinates?" + new URLSearchParams({ place, ...(suggestions ? { mode: "localities" } : {}) }),
);
const nominatim = () => Response.json([{ lat: "-26.2041", lon: "28.0473", display_name: "Johannesburg" }]);

test("real route returns only coarse selectable towns; never raw provider payload or key", async () => {
  const { GET, calls } = makeRoute("synthetic", async () => fixture([sa, { ...sa, result_type: "building" }]));
  const response = await GET(request("Johannesburg", true));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("X-LoadLink-Location-Provider"), "geoapify");
  assert.deepEqual(await response.json(), { locations: [{ name: "Johannesburg", province: "Gauteng" }] });
  assert.deepEqual(calls, ["api.geoapify.com"]);
});

test("coordinate response stays backwards compatible and preserves Nominatim fallback", async () => {
  const primary = makeRoute("synthetic", async () => fixture([sa]));
  const response = await primary.GET(request("Johannesburg"));
  assert.deepEqual(await response.json(), { lat: -26.2041, lon: 28.0473, displayName: "Johannesburg, Gauteng, South Africa" });
  assert.equal(response.headers.get("X-LoadLink-Location-Provider"), "geoapify");
  const failing = makeRoute("synthetic", async (url) => url.hostname === "api.geoapify.com" ? new Response(null, { status: 429 }) : nominatim());
  const fallback = await failing.GET(request("Johannesburg"));
  assert.equal(fallback.status, 200);
  assert.equal(fallback.headers.get("X-LoadLink-Location-Provider"), "nominatim");
  assert.deepEqual(failing.calls, ["api.geoapify.com", "nominatim.openstreetmap.org"]);
});

test("disabled provider, invalid input, throttled requests and provider failures never spill into suggestion fallback", async () => {
  const disabled = makeRoute("", async () => nominatim());
  assert.equal((await disabled.GET(request("Johannesburg", true))).status, 503);
  assert.equal((await disabled.GET(request("12 Main Street", true))).status, 400);
  assert.deepEqual(disabled.calls, []);
  const fallback = await disabled.GET(request("Johannesburg"));
  assert.equal(fallback.headers.get("X-LoadLink-Location-Provider"), "nominatim");
  const throttled = makeRoute("synthetic", async () => fixture([sa]), () => new Response(null, { status: 429 }));
  assert.equal((await throttled.GET(request("Johannesburg", true))).status, 429);
  assert.deepEqual(throttled.calls, []);
  const failing = makeRoute("synthetic", async () => new Response(null, {status: 503}));
  assert.equal((await failing.GET(request("Johannesburg", true))).status, 503);
  assert.deepEqual(failing.calls, ["api.geoapify.com"]);
});

test("known towns and aliases remain local and the reusable input only requests an explicit extended search", () => {
  assert.equal(searchSouthAfricanLocations("JHB")[0].name, "Johannesburg");
  assert.equal(searchSouthAfricanLocations("eMonti")[0].name, "East London");
  assert.equal(searchSouthAfricanLocations("KZN")[0].name, "KwaZulu-Natal");
  const ui = fs.readFileSync("components/SouthAfricaLocationInput.tsx", "utf8");
  assert.match(ui, /onClick=\{searchMore\}/);
  assert.match(ui, /controller\.signal/);
  assert.match(ui, /localSuggestions\.length/);
  assert.match(ui, /Powered by/);
  assert.doesNotMatch(ui, /GEOAPIFY_API_KEY|navigator\.geolocation|api\.geoapify\.com/);
});
