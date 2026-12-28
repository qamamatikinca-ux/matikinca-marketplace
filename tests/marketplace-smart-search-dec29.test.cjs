const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
const search=require("../lib/smartSearch.ts");
const locations=require("../lib/southAfricaLocations.ts");
const src=stripTypeScriptTypes(fs.readFileSync("lib/loadlinkSearch.ts","utf8"))
 .replace(/^import \{([^}]+)\} from "([^"]+)";$/gm,(_,names,path)=>"const {"+names+"}=require('"+path+"');")
 .replace(/export (function|const) /g,"$1 ");
const lib=new Function("require",src+"\nreturn {filterAndRankResults,marketplaceSuggestions,parseMarketplaceQuery,listingToSearchResult,driverToSearchResult,inferSearchScope};")(path=>path.endsWith("/smartSearch")?search:locations);
const row=(id,title,city,listing_kind="vehicle",props={})=>lib.listingToSearchResult({id,title,city,listing_kind,description:"",...props});
const data=[
 row("r500","Scania R500 truck","Pretoria","vehicle",{price_amount:450000,odometer_km:120000,vehicle_year:2021}),
 row("r5000","Scania R5000 truck","Pretoria","vehicle",{price_amount:350000}),
 row("volvo","Volvo FH truck","Johannesburg","vehicle",{price_amount:700000}),
 row("other","Scania R500 truck","Johannesburg","vehicle",{price_amount:450000}),
 row("job","Side tipper truck job","Johannesburg","job"),
 row("contract","Contract Title: 12-Month General Freight","Gauteng","contract",{rate:"20000"}),
 row("merc","Mercedes truck","Pretoria","vehicle",{price_amount:400000}),
 row("mercjob","Mercedes truck delivery","Pretoria","job"),
 row("merccontract","Mercedes truck transport","Pretoria","contract"),
 lib.driverToSearchResult({id:"d",full_name:"Test Driver",city:"Pretoria",province:"Gauteng",licence_code:"EC"}),
];
const ids=(q,scope="all",city="")=>lib.filterAndRankResults(data,scope,q,city).map(x=>x.id);
test("short typed prefixes offer no irrelevant listings; compact suggestion limit",()=>{
 assert.equal(lib.marketplaceSuggestions("C","all",data).length,0);
 const suggestions=lib.marketplaceSuggestions("co","all",data);
 assert.ok(suggestions.length<=6);assert.ok(suggestions.every(s=>!s.href));
 assert.ok(lib.marketplaceSuggestions("sca","all",data).some(s=>s.href));
});
test("exact model, city and maximum price are hard constraints",()=>{
 assert.deepEqual(ids("Scania R500 truck under R500k in Pretoria"),["listing-r500"]);
 assert.deepEqual(ids("Scania R500","asset","Pretoria"),["listing-r500"]);
 assert.deepEqual(ids("Scania R500 truck under R100k"),[]);
 assert.deepEqual(ids("Scania R500 truck under 150000 km in Pretoria"),["listing-r500"]);
});
test("known logistics typos and category intent; broad vehicle terms retain other sections",()=>{
 assert.deepEqual(ids("side tiper jobs in Joburg"),["listing-job"]);
 assert.equal(ids("Mercedes truck").length,3);
 assert.deepEqual(ids("Mercedes truck contracts"),["listing-merccontract"]);
 assert.deepEqual(ids("Code 14 drivers in Pretoria"),["driver-d"]);
});
test("place precision, route wording and titles",()=>{
 assert.equal(locations.matchesSouthAfricanLocation("Johannesburg, Gauteng","Pretoria"),false);
 assert.equal(locations.matchesSouthAfricanLocation("Pretoria, Gauteng","Gauteng"),true);
 assert.equal(locations.matchesSouthAfricanLocation("","Pretoria"),false);
 assert.equal(locations.extractSearchLocation("load from Durban to Johannesburg").location,"");
 const item=data.find(x=>x.id==="listing-contract");
 assert.equal(item.label,"12-Month General Freight");
 assert.ok(!item.meta.includes("20000"));
});
test("every main entry uses the shared neutral search field",()=>{
 for(const path of ["components/MarketplaceDiscovery.tsx","app/search/SearchResultsClient.tsx","app/jobs/JobsPortalClient.tsx","app/contracts/page.tsx","app/quick-links/[scope]/page.tsx","components/phase2/DriversAvailableForWork.tsx","components/VehicleMarketplaceHub.tsx","app/services/Directory.tsx"]) assert.match(fs.readFileSync(path,"utf8"),/<MarketplaceSearchInput/);
 assert.match(fs.readFileSync("components/SouthAfricaLocationInput.tsx","utf8"),/<SearchPopup/);
 assert.match(fs.readFileSync("app/loadlink-search-system-dec29.css","utf8"),/background: transparent !important/);
});

test("empty location menu preserves all nine provinces",()=>{const rows=locations.locationInputSuggestions("");assert.equal(rows.filter(x=>x.kind==="province").length,9);});
