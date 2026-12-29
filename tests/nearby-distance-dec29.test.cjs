const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
const locations=require("../lib/southAfricaLocations.ts");
const geoapify=require("../lib/geoapify.ts");
const strip=path=>stripTypeScriptTypes(fs.readFileSync(path,"utf8"),{mode:"strip"});
const helpers=new Function("locations",strip("lib/nearbyDistance.ts")
 .replace(/^import .*;$/gm,"const {resolveSouthAfricanLocation,SOUTH_AFRICAN_PROVINCES}=locations;")
 .replace(/export function /g,"function ")+"\nreturn {publicTown,townKey,listingTown,resultTown,approximateDevicePoint,straightLineKm,distanceLabel,nearestFirst,townCoordinateMatch};")(locations);
const pretoria={lat:-25.7479,lon:28.2293};
const johannesburg={lat:-26.2041,lon:28.0473};
test("distance is calculated locally, symmetric and rounded to town-level kilometres",()=>{
 assert.equal(helpers.straightLineKm(pretoria,pretoria),0);
 const km=helpers.straightLineKm(pretoria,johannesburg);
 assert.ok(km>53&&km<55);
 assert.equal(km,helpers.straightLineKm(johannesburg,pretoria));
 assert.deepEqual(helpers.approximateDevicePoint(pretoria),{lat:-25.75,lon:28.23});
 assert.equal(helpers.approximateDevicePoint({lat:99,lon:28}),null);
 assert.match(helpers.distanceLabel(km),/^≈ 54 km$/);
});
test("only a town with compatible province can become a distance lookup",()=>{
 for(const value of ["South Africa","Gauteng","All South Africa","12 Main Street","user@example.com","-25.75,28.23","Johannesburg, Western Cape","Acacia Road","Pretoria, Gauteng, Western Cape"])
   assert.equal(helpers.publicTown(value),null,value);
 assert.equal(helpers.publicTown("JHB").query,"Johannesburg, Gauteng");
 assert.equal(helpers.publicTown("Clubview — Gauteng, Gauteng").query,"Clubview, Gauteng");
 assert.equal(helpers.listingTown({city:"Clubview",province:"Gauteng"}),"Clubview, Gauteng");
 assert.equal(helpers.listingTown({city:"Pretoria",province:"Western Cape"}),"");
 assert.equal(helpers.resultTown({scope:"dealer",location:"Main Road"}),null);
});
test("verified canonical locality and province, never an address or an arbitrary first result",()=>{
 const town=helpers.publicTown("Pretoria");
 const place={name:"Pretoria",province:"Gauteng",kind:"place",...pretoria};
 assert.equal(helpers.townCoordinateMatch(town,[{...place,name:"Johannesburg"},{...place,province:"Western Cape"},place]),place);
 assert.equal(helpers.townCoordinateMatch(town,[{...place,lat:0},{...place,kind:"province"}]),null);
 const unknown=helpers.publicTown("Springfield");
 assert.equal(helpers.townCoordinateMatch(unknown,[{...place,name:"Springfield"},{...place,name:"Springfield",province:"Western Cape"}]),null);
});
test("nearest sort preserves relevance for equal and unavailable distances",()=>{
 const rows=[{id:"unknown"},{id:"far",km:540},{id:"near",km:15},{id:"near2",km:15},{id:"unknown2"}];
 assert.deepEqual(helpers.nearestFirst(rows,row=>row.km).map(x=>x.id),["near","near2","far","unknown","unknown2"]);
 assert.equal(rows[0].id,"unknown");
});
const routeScript=strip("app/api/location-coordinates/route.ts").replace(/^import .*;$/gm,"").replace("export async function GET","async function GET");
function makeRoute(fakeRows,key="synthetic"){
 const calls=[];
 const GET=new Function("NextResponse","serverRateLimit","isLocalityQuery","searchGeoapifyLocalities","autocompleteGeoapifyLocalities","SOUTH_AFRICAN_PROVINCES","publicTown","townCoordinateMatch","process","fetch",routeScript+"\nreturn GET;")(
 {json:(data,init)=>Response.json(data,init)},()=>null,geoapify.isLocalityQuery,
 (place,apiKey,provinces)=>geoapify.searchGeoapifyLocalities(place,apiKey,provinces,async(url,opts)=>{calls.push(url);assert.equal(opts.headers["x-api-key"],key);return Response.json({results:fakeRows})}),
 ()=>{throw Error("No autocomplete fallback");},locations.SOUTH_AFRICAN_PROVINCES,helpers.publicTown,helpers.townCoordinateMatch,{env:{GEOAPIFY_API_KEY:key}},()=>{throw Error("No third party fallback");});
 return {GET,calls};
}
const req=place=>new Request("https://example.com/api/location-coordinates?"+new URLSearchParams({mode:"distance",place}));
const fixture={country_code:"za",state:"Gauteng",result_type:"city",city:"Pretoria",...pretoria};
test("distance API verifies a public town, returns only coarse centre and cacheable response",async()=>{
 const {GET,calls}=makeRoute([fixture]);
 const res=await GET(req("Pretoria"));
 assert.equal(res.status,200);
 assert.deepEqual(await res.json(),{lat:-25.748,lon:28.229,name:"Pretoria",province:"Gauteng"});
 assert.equal(res.headers.get("X-LoadLink-Location-Provider"),"geoapify");
 assert.ok(res.headers.get("Cache-Control").includes("s-maxage"));
 assert.equal(calls[0].searchParams.get("text"),"Pretoria, Gauteng");
 assert.equal(calls[0].searchParams.get("apiKey"),null);
});
test("distance API rejects addresses, GPS, ambiguous results and disabled provider without fallback",async()=>{
 const {GET,calls}=makeRoute([{...fixture,city:"Other"}]);
 assert.equal((await GET(req("12 Main Road"))).status,400);
 assert.equal((await GET(req("-25.75,28.23"))).status,400);
 assert.equal(calls.length,0);
 assert.equal((await GET(req("Pretoria"))).status,404);
 assert.equal(calls.length,1);
 const disabled=makeRoute([fixture],"");
 assert.equal((await disabled.GET(req("Pretoria"))).status,503);
 assert.equal(disabled.calls.length,0);
});
test("one-time opt-in, local storage expiry and cancellation, all marketplace locations use same UI",()=>{
 const provider=fs.readFileSync("components/NearbyLocationProvider.tsx","utf8");
 assert.equal((provider.match(/navigator\.geolocation\.getCurrentPosition/g)||[]).length,1);
 assert.doesNotMatch(provider,/watchPosition|localStorage|reverseGeocode/);
 assert.match(provider,/const enableDevice=useCallback/);
 assert.match(provider,/approximateDevicePoint\(\{lat:position\.coords\.latitude,lon:position\.coords\.longitude\}\)/);
 assert.match(provider,/new URLSearchParams\(\{mode:"distance",place:town\.query\}\)/);
 assert.match(provider,/sessionStorage\.removeItem\(SESSION_KEY\)/);
 assert.match(provider,/const TTL=2\*60\*60\*1000/);
 const control=fs.readFileSync("components/NearbyLocationControl.tsx","utf8");
 assert.match(control,/onClick=\{enableDevice\}/);
 assert.match(control,/Not now/);assert.match(control,/Choose town instead/);assert.match(control,/Turn off/);
 for(const file of ["app/search/SearchResultsClient.tsx","app/jobs/JobsPortalClient.tsx","app/contracts/page.tsx","components/VehicleMarketplaceHub.tsx","components/phase2/DriversAvailableForWork.tsx","components/DriverVacancyResults.tsx"])
  assert.match(fs.readFileSync(file,"utf8"),/useNearbyListings/);
});
