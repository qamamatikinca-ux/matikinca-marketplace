import type { SearchResult } from "@/lib/loadlinkSearch";
import { searchTokens } from "@/lib/smartSearch";
import { locationSearchTerms, resolveSouthAfricanLocation } from "@/lib/southAfricaLocations";

export const services = [
  {
    key: "repairs",
    label: "Repairs & maintenance",
    icon: "spanner",
    terms: "repair repairs mechanic mechanics maintenance servicing workshops workshop garage",
  },
  {
    key: "tyres",
    label: "Tyre suppliers",
    icon: "wheel",
    terms: "tyres tyre tires tire fitment puncture retreading wheels",
  },
  { key: "fuel", label: "Fuel suppliers", icon: "fuel", terms: "fuel diesel petrol refuelling refueling" },
  {
    key: "insurance",
    label: "Insurance",
    icon: "shield",
    terms: "insurance insurer insurers broker brokers git cover",
  },
  {
    key: "tracking",
    label: "Vehicle tracking",
    icon: "locator",
    terms: "tracking tracker trackers gps telematics",
  },
  {
    key: "storage",
    label: "Warehousing & storage",
    icon: "warehouse",
    terms: "storage warehouse warehousing warehouses depot depots",
  },
  {
    key: "towing",
    label: "Roadside assistance & towing",
    icon: "tow",
    terms: "tow towing roadside recovery breakdown breakdowns callout",
  },
  {
    key: "training",
    label: "Driver training",
    icon: "training",
    terms: "training driving school schools lessons k53",
  },
] as const;
export type ServiceKey = (typeof services)[number]["key"];
export type ServiceProvider = {
  id: string;
  business: string;
  categories: ServiceKey[];
  city: string;
  province: string;
  description: string;
  hours: string;
  verified?: boolean; logo_path?: string; rating?:number|null; review_count?:number; reviews?:{rating:number;body:string;created_at:string}[]; sponsored_artwork?:string; sponsored_slogan?:string;
};
export type ServiceProfile = ServiceProvider & {
  version: number;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  reason: string | null;
};
export type ServiceInboxRow = {
  id: string;
  business: string;
  name: string;
  updated_at: string;
  unread: number;
};

export function categoryLabel(key: ServiceKey) {
  return services.find((s) => s.key === key)?.label || key;
}
export function serviceFilters(query: string, location: string) {
  const place = resolveSouthAfricanLocation(location);
  const words = searchTokens(query).filter(
    (t) =>
      ![
        "service",
        "services",
        "business",
        "provider",
        "providers",
        "supplier",
        "suppliers",
        "south",
        "africa",
      ].includes(t),
  );
  const tokens = words.map((t) => services.find((s) => s.terms.split(" ").includes(t))?.key || t);
  const found = tokens.some((t) => services.some((s) => s.key === t));
  const clean = found
    ? tokens.filter(
        (t) =>
          ![
            "drivers",
            "driver",
            "driving",
            "truck",
            "trucks",
            "vehicles",
            "vehicle",
            "fleet",
            "assistance",
            "commercial",
            "and",
            "heavy",
            "goods",
            "transit",
            "bulk",
            "mobile",
          ].includes(t),
      )
    : tokens;
  return {
    p_words: [...new Set(clean)].slice(0, 15),
    p_place: place?.kind === "country" ? null : place?.name || location.trim() || null,
  };
}
export function serviceSearchItem(item: ServiceProvider): SearchResult {
  const labels = item.categories.map(categoryLabel).join(", ");
  const aliases = services
    .filter((s) => item.categories.includes(s.key))
    .map((s) => s.terms)
    .join(" ");
  return {
    id: "service-" + item.id,
    label: item.business,
    meta: labels + " · " + item.city + ", " + item.province,
    href: "/services?provider=" + encodeURIComponent(item.id),
    scope: "service",
    priority: 149,
    searchable: [
      labels,
      aliases,
      item.categories.includes("insurance") ? "goods in transit" : "",
      item.categories.includes("fuel") ? "bulk" : "",
      "truck fleet commercial vehicle",
      item.business,
      locationSearchTerms(item.city),
      item.province,
      item.description,
      "services service providers supplier suppliers",
    ].join(" "),
    location: item.city + ", " + item.province,
  };
}

