/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");

const source = (name) => fs.readFileSync(path.resolve(__dirname, "..", name), "utf8");
function load(name, dependencies = {}) {
  const filename = path.resolve(__dirname, "..", name);
  const m = new Module(filename, module);
  m.filename = filename;
  m.paths = module.paths;
  m.require = (id) =>
    Object.prototype.hasOwnProperty.call(dependencies, id) ? dependencies[id] : require(id);
  m._compile(
    ts.transpileModule(source(name), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    filename,
  );
  return m.exports;
}
const smart = load("lib/smartSearch.ts");
const locations = load("lib/southAfricaLocations.ts");
const search = load("lib/loadlinkSearch.ts", {
  "@/lib/smartSearch": smart,
  "@/lib/southAfricaLocations": locations,
});

const { services, serviceFilters, serviceSearchItem } = load("lib/serviceProviders.ts", {
  "@/lib/smartSearch": smart,
  "@/lib/southAfricaLocations": locations,
});
const categories = ["repairs", "tyres", "fuel", "insurance", "tracking", "storage", "towing", "training"];

test("Every service category works in the directory and global search", () => {
  assert.deepEqual(
    services.map((s) => s.key),
    categories,
  );
  for (const { key, label } of services) {
    const item = serviceSearchItem({
      id: "sample",
      business: "Test provider",
      categories: [key],
      city: "Johannesburg",
      province: "Gauteng",
      description: "",
      hours: "",
    });
    assert.deepEqual(serviceFilters(label, "Joburg"), { p_words: [key], p_place: "Johannesburg" }, label);
    assert.equal(search.inferSearchScope(label), "service", label);
    assert.deepEqual(search.filterAndRankResults([item], "all", label, "Gauteng"), [item], label);
    assert.deepEqual(search.filterAndRankResults([item], "service", label, "Durban"), [], label);
    assert.deepEqual(search.filterAndRankResults([item], "service", label, "JHB"), [item], label);
    assert.equal(item.href, "/services?provider=sample");
  }
});
test("Search recognises supplier terms without changing explicit role, tender or job searches", () => {
  const phrases = [
    "Truck repair workshop",
    "Tyre fitment",
    "Bulk diesel suppliers",
    "Goods in transit insurance",
    "Fleet telematics",
    "Warehouse",
    "Roadside assistance",
    "Driving school",
  ];
  for (const [index, phrase] of phrases.entries()) {
    assert.deepEqual(
      serviceFilters(phrase, "All South Africa"),
      { p_words: [categories[index]], p_place: null },
      phrase,
    );
  }
  assert.deepEqual(serviceFilters("mechanic", "JHB"), { p_words: ["repairs"], p_place: "Johannesburg" });
  assert.equal(
    search.routeForScope("all", "Driver training", "Cape Town"),
    "/services?q=Driver+training&location=Cape+Town",
  );
  assert.equal(search.inferSearchScope("Diesel mechanic jobs"), "job");
  assert.equal(search.inferSearchScope("Truck repairs contract"), "contract");
  assert.equal(search.inferSearchScope("Truck driver"), "driver");
  assert.equal(search.inferSearchScope("Dealerships"), "dealer");
});
test("Trading hours accept text on the mobile keyboard", () => {
  assert.match(source("app/services/manage/ManageServices.tsx"), /name="hours"\s+inputMode="text"/);
});
