export const SEARCH_STOP_WORDS = new Set([
  "all", "every", "anything", "can", "could", "would", "should", "some", "someone", "something", "who", "where", "that", "which", "a", "an", "and", "any", "are", "available", "around", "at", "for", "find", "from", "i", "im", "in", "inside", "is", "looking", "me", "near", "need", "of", "on", "within", "please", "show", "the", "to", "want", "with",
]);

const synonymGroups: string[][] = [
  ["job", "jobs", "work", "opportunity", "opportunities", "load", "loads"],
  ["contract", "contracts", "tender", "tenders", "recurring"],
  ["truck", "trucks", "vehicle", "vehicles", "rig", "fleet"],
  ["driver", "drivers", "ownerdriver", "owner-driver"],
  ["dealer", "dealership", "dealerships", "showroom"],
  ["hire", "rental", "rent"],
  ["tautliner","curtainsider","curtain-side"],
  ["reefer","refrigerated","fridge"],
  ["bakkie","pickup"],
  ["automatic","auto"],
  ["lorry","truck"],
  // Place names must not be synonyms of other cities in the same province.
  // Province-level matching is handled by the location parser, not token expansion.
];

export function normaliseSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").replace(/\bsuper\s+links?\b/g,"superlink").replace(/\binter\s+links?\b/g,"interlink").replace(/\blow\s+beds?\b/g,"lowbed").replace(/\bcode\s*14\b/g,"ec").replace(/\b(curtain\s*siders?|curtain\s*side|curtain\s*sided)\b/g,"tautliner").replace(/\bfood\s+trucks?\b/g,"mobile kitchen").replace(/\bmobile kitchens\b/g,"mobile kitchen").trim();
}

// Only correct established high-confidence logistics misspellings; preserve other terms.
const SEARCH_TERM_CORRECTIONS: Record<string, string> = {
  mercedez: "mercedes",
  merc: "mercedes", mercs: "mercedes", tipppper: "tipper", tippar: "tipper", superlinks: "superlink", interlinks: "interlink", lowbeds: "lowbed", tautliners: "tautliner", bakkies: "bakkie", truckss: "truck", trak: "truck", trakcs: "truck", warehosue: "warehouse", mecanic: "mechanic", mecanics: "mechanic", mechanik: "mechanic", tyre: "tyres", tire: "tyres", tires: "tyres",
  mobille: "mobile",
  tiper: "tipper",
  superlnk: "superlink",
  superlik: "superlink",
  tautlner: "tautliner",
  refridgerated: "refrigerated",
  mercades:"mercedes",scannia:"scania",volovo:"volvo",tautliner:"tautliner",freightliner:"freightliner",tippers:"tipper",flatbeds:"flatbed",licence:"license",pdp:"prdp",
  joburg: "johannesburg",
  jozi: "johannesburg",
};

export function searchTokens(value: string) {
  const tokens = normaliseSearch(value)
    .split(/\s+/)
    .filter((token) => token && !SEARCH_STOP_WORDS.has(token));
  const scaniaModelContext = tokens.some((token) => /^r\d{3,4}$/.test(token));
  return tokens.map((token) =>
    token === "scan" && scaniaModelContext ? "scania" : (SEARCH_TERM_CORRECTIONS[token] || token)
  );
}

export function expandToken(token: string) {
  const group = synonymGroups.find((items) => items.some((item) => normaliseSearch(item).split(" ").includes(token) || normaliseSearch(item) === token));
  return group ? Array.from(new Set(group.flatMap((item) => normaliseSearch(item).split(" ")))) : [token];
}

export function tokenMatches(searchable: string, token: string) {
  const words = searchTokens(searchable);
  return expandToken(token).some(candidate => words.some(word => {
    if (word === candidate) return true;
    // Model numbers and licence codes must match exactly; do not match R5000
    // for R500, or a random word with the same embedded letters.
    return candidate.length >= 3 && !/\d/.test(candidate) && word.startsWith(candidate);
  }));
}

export function flexibleMatch(searchable: string, query: string) {
  const tokens = [...new Set(searchTokens(query))];
  return tokens.every(token => tokenMatches(searchable, token));
}

export function detectIntent(query: string): "job" | "contract" | "asset" | "driver" | "dealer" | null {
  const clean = normaliseSearch(query);
  if (/\b(dealer|dealership|showroom)\b/.test(clean)) return "dealer";
  if (/\b(contract|contracts|tender|recurring)\b/.test(clean)) return "contract";
  // Job wording takes priority over vehicle wording so “truck job in Gauteng”
  // correctly searches opportunities instead of the vehicle marketplace.
  if (/\b(job|jobs|work|opportunity|opportunities|load|loads)\b/.test(clean)) return "job";
  if (/\b(driver|drivers|owner driver)\b/.test(clean)) return "driver";
  if (/\b(truck|trucks|vehicle|vehicles|trailer|tipper|superlink|lowbed|tautliner|bakkie|mobile unit|food truck|mobile toilet|mobile fridge)\b/.test(clean)) return "asset";
  return null;
}

export function detectRegion(query: string) {
  const clean = normaliseSearch(query);
  const regions: Record<string, string[]> = {
    gauteng: ["johannesburg", "joburg", "jozi", "pretoria", "centurion", "midrand", "sandton", "soweto", "kempton park", "boksburg", "benoni", "germiston", "alberton", "randburg", "roodepoort", "krugersdorp", "vereeniging", "vanderbijlpark"],
    "kwazulu natal": ["kzn", "durban", "pietermaritzburg", "richards bay", "pinetown", "umhlanga", "newcastle", "ladysmith"],
    "western cape": ["cape town", "bellville", "stellenbosch", "paarl", "worcester", "george", "mossel bay"],
    "eastern cape": ["gqeberha", "port elizabeth", "east london", "mthatha", "komani", "queenstown", "kariega"],
    mpumalanga: ["mbombela", "nelspruit", "emalahleni", "witbank", "middelburg", "secunda", "ermelo"],
    limpopo: ["polokwane", "tzaneen", "mokopane", "musina", "lephalale", "phalaborwa"],
    "north west": ["rustenburg", "klerksdorp", "potchefstroom", "mahikeng", "brits"],
    "free state": ["bloemfontein", "welkom", "bethlehem", "sasolburg", "kroonstad"],
    "northern cape": ["kimberley", "upington", "kuruman", "springbok", "de aar"],
  };
  // Match complete location phrases, not accidental substrings of model names.
  // Keep the existing [province, aliases] return shape for callers.
  const padded = ` ${clean} `;
  return Object.entries(regions).find(([region, aliases]) =>
    [region, ...aliases].some((alias) => padded.includes(` ${normaliseSearch(alias)} `))
  ) || null;
}
