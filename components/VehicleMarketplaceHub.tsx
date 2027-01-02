"use client";

import NearbyLocationControl, { NearbyDistanceBadge } from "@/components/NearbyLocationControl";
import {useNearbyListings,useNearbyLocation} from "@/components/NearbyLocationProvider";
import {listingTown} from "@/lib/nearbyDistance";

import ListingHeart from "@/components/ListingHeart";

import {loadPublicActivityCatalog} from "@/lib/publicActivityCatalog";
import LoadLinkSortControl from "@/components/LoadLinkSortControl";
import {LoadLinkFilterTrigger,LoadLinkFilterPanel,LoadLinkFilterChoices} from "@/components/LoadLinkFilterControl";
import {vehiclePriceSignal} from "@/lib/vehicleMarketGuide";


import LoadLinkImage from "@/components/LoadLinkImage";

import LoadLinkIcon from "@/components/LoadLinkIcon";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import LoadLinkPagination from "@/components/LoadLinkPagination";
import DealershipListingActions20260822 from "@/components/DealershipListingActions20260822";
import { formatListingRate } from "@/lib/formatCurrency";
import { flexibleMatch, normaliseSearch } from "@/lib/smartSearch";
import {truckCatalog} from "@/lib/truckCatalog";
import {lightCommercialCatalog} from "@/lib/southAfricanLightCommercialCatalog";
import type {MarketBrand} from "@/components/VehicleMakeModelPicker";
import { matchesSouthAfricanLocation, locationSearchTerms } from "@/lib/southAfricaLocations";
import MarketplaceSearchInput from "@/components/MarketplaceSearchInput";
import { listingToSearchResult, parseMarketplaceQuery } from "@/lib/loadlinkSearch";

type VehicleRow = {
  id: string;
  title?: string | null;
  user_id?: string | null;
  city?: string | null;
  vehicle_group?: string | null;
  rate?: string | null;
  description?: string | null;
  photos?: string[] | null;
  listing_kind?: string | null;
  sponsored?: boolean | null;
  boost_expires_at?: string | null;
  display_tier?: number | null;
  created_at?: string | null;
  posted_by?: string | null;
  poster_photo?: string | null;
  dealership_id?: string | null;
  dealership_name?: string | null;
  dealership_slug?: string | null;
  dealership_logo?: string | null;
  price_type?:string|null; rate_unit?:string|null; rate_amount?:number|null; vehicle_type?:string|null; brand?: string|null; model?: string|null; vehicle_year?:number|null; odometer_km?:number|null; price_amount?:number|null; province?:string|null;
};

type ViewMode = "all" | "vehicles" | "trucks" | "trailers_units";
type EquipmentKind = "vehicle" | "truck" | "trailer" | "mobile_unit" | "equipment";
type Intent = "all" | "sale" | "rental";
type SortMode = "newest" | "price_low" | "price_high";
type Filters = {mode:ViewMode;intent:Intent;makeQuery:string;modelQuery:string;unitType:string;yearFrom:string;yearTo:string;priceMin:string;priceMax:string;mileageMax:string;placeQuery:string};
const CLEAR_FILTERS:Filters={mode:"all",intent:"all",makeQuery:"",modelQuery:"",unitType:"all",yearFrom:"",yearTo:"",priceMin:"",priceMax:"",mileageMax:"",placeQuery:""};
const EQUIPMENT_OPTIONS:readonly {value:ViewMode;label:string;short:string}[]=[{value:"all",label:"All equipment",short:"All"},{value:"trucks",label:"Trucks",short:"Trucks"},{value:"vehicles",label:"Vehicles",short:"Vehicles"},{value:"trailers_units",label:"Trailers, mobile units & equipment",short:"Trailers & units"}];
const INTENT_OPTIONS:readonly {value:Intent;label:string}[]=[{value:"all",label:"All listings"},{value:"sale",label:"For sale"},{value:"rental",label:"For rent"}];
function filterCount(filters:Filters){return Object.keys(filters).filter(key=>filters[key as keyof Filters]!==CLEAR_FILTERS[key as keyof Filters]).length;}
function changeEquipment(filters:Filters,mode:ViewMode):Filters{return filters.mode===mode?filters:{...filters,mode,makeQuery:"",modelQuery:"",unitType:"all",...(mode==="trucks"||mode==="vehicles"?{}:{yearFrom:"",yearTo:"",mileageMax:""})};}


const SEEN_KEY = "loadlink-seen-listings-v2";
const RECENT_KEY = "loadlink-recent-viewed-jobs";
const LISTINGS_PER_PAGE = 7;

function readMeta(description: string | null | undefined, label: string) {
  return String(description || "").match(new RegExp(`^${label}:\\s*([^\\n]+)`, "im"))?.[1]?.trim() || "";
}

function isVehicleListing(row: VehicleRow) {
  const kind = String(row.listing_kind || "").toLowerCase();
  if (["vehicle", "asset", "truck_sale", "vehicle_listing"].includes(kind)) return true;
  return /^Listing type:\s*(Truck|Bakkie|Van|Trailer|Mobile Unit)/im.test(String(row.description || ""));
}

function isMobileUnit(row: VehicleRow) {
  const type = readMeta(row.description, "Listing type").toLowerCase();
  return type.includes("mobile unit") || String(row.vehicle_group || "").toLowerCase().includes("mobile unit");
}

// Respect the listing's explicit category, including legacy records such as
// "Listing type: Mobile fridge". Never default unrecognised stock to Trucks.
function equipmentKind(row: VehicleRow): EquipmentKind {
  const type = (readMeta(row.description, "Listing type") || row.vehicle_type || "").toLowerCase();
  const subtype = readMeta(row.description, "Vehicle subtype").toLowerCase();
  const group = String(row.vehicle_group || "").toLowerCase();
  const title = String(row.title || "").toLowerCase();
  const mobilePattern = /mobile[\s_-]*(?:unit|fridge|freezer|kitchen|toilet|clinic|office|workshop|classroom|accommodation|shower)|food[\s-]*truck|cold[\s-]*room|portable[\s-]*(?:unit|fridge|freezer|office)/i;
  const trailerPattern = /trailer|tautliner|lowbed|low-bed|flatbed|flat-bed|car carrier|semi[\s-]*trailer/i;
  const truckPattern = /truck|tractor[\s-]*unit|prime[\s-]*mover|side[\s-]*tipper|tipper[\s-]*truck|rigid[\s-]*truck/i;

  // Form-generated descriptions have the strongest evidence.
  if (mobilePattern.test(type) || type === "mobile unit") return "mobile_unit";
  if (trailerPattern.test(type)) return "trailer";
  if (truckPattern.test(type)) return "truck";
  if (/equipment|generator|compressor|excavator|forklift|earthmoving/.test(type)) return "equipment";
  if (/car|bakkie|van|suv|sedan|pickup|motorbike|motorcycle|bus|vehicle/i.test(type)) return "vehicle";

  // Handle older listings where listing type is a specific product, not a category.
  if (mobilePattern.test(subtype) || mobilePattern.test(title) || mobilePattern.test(group)) return "mobile_unit";
  if (trailerPattern.test(subtype) || trailerPattern.test(title) || group.includes("trailers") && !group.includes("trucks")) return "trailer";
  if (truckPattern.test(subtype) || truckPattern.test(title) || group === "trucks") return "truck";
  if (/equipment|generator|compressor|excavator|forklift|earthmoving/.test(`${subtype} ${title} ${group}`)) return "equipment";
  return "vehicle";
}

function equipmentMatches(kind: EquipmentKind, view: ViewMode) {
  return view === "all" ||
    (view === "vehicles" && kind === "vehicle") ||
    (view === "trucks" && kind === "truck") ||
    (view === "trailers_units" && (kind === "trailer" || kind === "mobile_unit" || kind === "equipment"));
}

const MOBILE_EQUIPMENT_TYPES = [
  { value: "all", label: "All trailers, mobile units & equipment", pattern: null },
  { value: "trailers", label: "All trailers", pattern: /trailer|tautliner|lowbed|flatbed|tipper|car carrier|superlink/i },
  { value: "lowbed", label: "Lowbed trailers", pattern: /lowbed|low-bed/i },
  { value: "flatbed", label: "Flatbed trailers", pattern: /flatbed|flat-bed/i },
  { value: "tautliner", label: "Tautliner trailers", pattern: /tautliner|curtainsider/i },
  { value: "refrigerated", label: "Refrigerated trailers", pattern: /reefer|refrigerated trailer/i },
  { value: "mobile_kitchen", label: "Mobile kitchens", pattern: /mobile kitchen|food truck|food trailer|catering unit/i },
  { value: "mobile_fridge", label: "Mobile fridges & freezers", pattern: /mobile fridge|mobile freezer|cold room|refrigerated mobile unit/i },
  { value: "mobile_toilet", label: "Mobile toilets", pattern: /mobile toilet|ablution|portable toilet/i },
  { value: "mobile_office", label: "Mobile offices", pattern: /mobile office|site office|portable office/i },
  { value: "mobile_clinic", label: "Mobile clinics", pattern: /mobile clinic|medical unit/i },
  { value: "mobile_unit", label: "Other mobile units", pattern: /mobile unit|mobile classroom|mobile workshop|mobile accommodation|mobile shower/i },
  { value: "equipment", label: "Equipment", pattern: /equipment|generator|compressor|excavator|forklift|earthmoving/i },
] as const;

function matchedSubtype(row: VehicleRow, value: string) {
  if (value === "all") return true;
  const kind = equipmentKind(row);
  if (value === "trailers") return kind === "trailer";
  if (value === "equipment") return kind === "equipment";
  const selected = MOBILE_EQUIPMENT_TYPES.find(item => item.value === value);
  return !selected?.pattern || selected.pattern.test([
    row.title, row.vehicle_group, readMeta(row.description, "Listing type"),
    readMeta(row.description, "Vehicle subtype"), readMeta(row.description, "Unit type"),
  ].join(" "));
}

function catalogueMake(name: string) {
  return name.replace(/\s+(?:Trucks|Truck & Bus|Motors)$/i, "").trim();
}
function rowHasMake(row: VehicleRow, make: string) {
  const wanted = normaliseSearch(make);
  const explicit = normaliseSearch(row.brand || readMeta(row.description, "Make") || readMeta(row.description, "Brand"));
  if (explicit) return explicit === wanted || explicit.startsWith(wanted + " ") || wanted.startsWith(explicit + " ");
  return (" " + normaliseSearch(row.title || "") + " ").includes(" " + wanted + " ");
}
function rowHasModel(row: VehicleRow, model: string) {
  const wanted = normaliseSearch(model);
  const explicit = normaliseSearch(row.model || readMeta(row.description, "Model") || readMeta(row.description, "Variant"));
  if (explicit) return explicit === wanted || explicit.startsWith(wanted + " ") || wanted.startsWith(explicit + " ");
  return (" " + normaliseSearch(row.title || "") + " ").includes(" " + wanted + " ");
}

function intentMatch(row: VehicleRow, intent: Intent) {
  if (intent === "all") return true;
  const offer = readMeta(row.description, "Offer").toLowerCase();
  const title = String(row.title || "").toLowerCase();
  const rate = String(row.rate || "").toLowerCase();
  const structured = String(row.price_type || "").toLowerCase();
  const unit = String(row.rate_unit || "").toLowerCase();
  const forSale = Boolean(readMeta(row.description, "Sale price")) ||
    /sale|purchase|buy/.test(offer+" "+structured) ||
    /for sale|available to buy/.test(title);
  const forRent = Boolean(readMeta(row.description, "Rental rate")) ||
    /rent|hire|lease|daily|weekly|monthly/.test(offer+" "+structured) ||
    /^(hour|day|week|month|daily|weekly|monthly|hourly|per[_ -]?(hour|day|week|month))$/.test(unit) ||
    /for (?:hire|rent)|to rent/.test(title) ||
    /(?:\b(?:a|per)\s*(?:hour|day|week|month)\b|\/\s*(?:hour|day|week|month)\b)/.test(rate);
  // Legacy listings without an explicit offer are only shown in All listings
  // rather than guessing whether the seller wants to rent or sell the asset.
  return intent === "sale" ? forSale : forRent;
}
function numericPrice(row: VehicleRow, intent: Intent) {
  const explicit = intent === "rental" ? readMeta(row.description, "Rental rate")
    : intent === "sale" ? readMeta(row.description, "Sale price")
    : readMeta(row.description, "Sale price") || readMeta(row.description, "Rental rate");
  if (explicit) {
    const match = explicit.replace(/[\s,]/g, "").match(/(?:R|ZAR)?(\d+(?:\.\d+)?)/i);
    if(match) return Number(match[1]);
  }
  if(intent!=="all"&&!intentMatch(row,intent))return Infinity;
  if(row.price_amount!=null && Number.isFinite(Number(row.price_amount)))return Number(row.price_amount);
  if(intent!=="sale"&&row.rate_amount!=null&&Number.isFinite(Number(row.rate_amount)))return Number(row.rate_amount);
  const match=String(row.rate||"").replace(/[\s,]/g,"").match(/(?:R|ZAR)?(\d+(?:\.\d+)?)/i);
  return match?Number(match[1]):Infinity;
}

function truckMileage(row: VehicleRow) {
  const raw = readMeta(row.description, "Mileage");
  const match = raw.match(/^([\d\s,.]+)\s*(?:km|kilometres?)?$/i);
  if (!match) return null;
  const number = Number(match[1].replace(/[^0-9]/g, ""));
  return Number.isFinite(number) && number >= 0 ? number.toLocaleString("en-ZA") + " km" : null;
}

function isActiveVehiclePromotion(row: VehicleRow) {
  return Boolean(row.sponsored) && Boolean(row.boost_expires_at) &&
    new Date(String(row.boost_expires_at)).getTime() > Date.now();
}

function cardSpecifications(row: VehicleRow, kind: EquipmentKind) {
  const fields = kind === "truck"
    ? ["Year", "Make", "Model", "Mileage"]
    : kind === "trailer"
    ? ["Year", "Vehicle subtype", "Axle configuration", "Condition"]
    : kind === "mobile_unit"
    ? ["Vehicle subtype", "Condition", "Temperature range", "Power supply"]
    : ["Year", "Make", "Model", "Mileage", "Condition"];
  return fields.map((field) => {
    const value = readMeta(row.description, field);
    return value ? { label: field === "Vehicle subtype" ? "Type" : field, value } : null;
  }).filter((item): item is { label: string; value: string } => Boolean(item)).slice(0, 4);
}

function readSeenIds() {
  const ids = new Set<string>();
  try {
    const saved = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
    if (Array.isArray(saved)) saved.forEach((id) => id && ids.add(String(id)));
  } catch {}
  try {
    const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]");
    if (Array.isArray(recent)) recent.forEach((item) => item?.id && ids.add(String(item.id)));
  } catch {}
  return ids;
}

function postedLabel(value: string | null | undefined) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "Recently listed";
  return new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short" }).format(date);
}

export default function VehicleMarketplaceHub({ darkMode }: { darkMode: boolean }) {
  const [rows, setRows] = useState<VehicleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [mode, setMode] = useState<ViewMode>("all");
  const [sort, setSort] = useState<SortMode>("newest");
  const [intent,setIntent]=useState<Intent>("all");
  const [makeQuery, setMakeQuery] = useState("");
  const [modelQuery, setModelQuery] = useState("");
  const [unitType, setUnitType] = useState("all");
  const [yearFrom, setYearFrom] = useState("");
  const [yearTo, setYearTo] = useState("");
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [mileageMax, setMileageMax] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const [keyword, setKeyword] = useState("");
  const [draft,setDraft]=useState<Filters|null>(null);
  const [seen, setSeen] = useState<Set<string>>(new Set());
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const refreshSeen = () => setSeen(readSeenIds());
    refreshSeen();
    window.addEventListener("loadlink-seen-listings-updated", refreshSeen);
    window.addEventListener("loadlink-recent-activity-updated", refreshSeen);
    return () => {
      window.removeEventListener("loadlink-seen-listings-updated", refreshSeen);
      window.removeEventListener("loadlink-recent-activity-updated", refreshSeen);
    };
  }, []);

  useEffect(() => {
    let active = true;
    loadPublicActivityCatalog()
      .then((payload) => {
        if (active) {
          setRows((payload as VehicleRow[]).filter(isVehicleListing));
          setLoadError("");
        }
      })
      .catch(() => { if (active) { setRows([]); setLoadError("Vehicle listings could not be loaded. Please try again."); } })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    // Apply search terms from LoadLink's homepage and global search.
    const params = new URLSearchParams(window.location.search);
    if (params.get("intent") === "rental") setIntent("rental");
    setKeyword(params.get("search") || params.get("q") || "");
    setPlaceQuery(params.get("city") || params.get("location") || "");
    setYearFrom(params.get("yearFrom") || "");
    setYearTo(params.get("yearTo") || "");
    setPriceMax(params.get("maxPrice") || "");
  }, []);

  useEffect(() => {
    function syncHash() {
      if (window.location.hash === "#vehicle-marketplace-units") setMode("trailers_units");
      if (window.location.hash === "#vehicle-marketplace-vehicles") setMode("vehicles");
    }
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  const applied:Filters={mode,intent,makeQuery,modelQuery,unitType,yearFrom,yearTo,priceMin,priceMax,mileageMax,placeQuery};
  function applyFilters(next:Filters){
    setMode(next.mode);setIntent(next.intent);setMakeQuery(next.makeQuery);setModelQuery(next.modelQuery);setUnitType(next.unitType);
    setYearFrom(next.yearFrom);setYearTo(next.yearTo);setPriceMin(next.priceMin);setPriceMax(next.priceMax);setMileageMax(next.mileageMax);setPlaceQuery(next.placeQuery);setCurrentPage(1);
  }
  const onModeChange=(next:ViewMode)=>applyFilters(changeEquipment(applied,next));
  function editDraft<K extends keyof Filters>(key:K,value:Filters[K]){setDraft(current=>current?{...current,[key]:value}:current);}
  // Keep catalogue make/model discovery in the same filter sheet, not in a nested overlay.
  const makeModelVisible=Boolean(draft&&(draft.mode==="trucks"||draft.mode==="vehicles"));
  const brandOptions=useMemo<MarketBrand[]>(()=>{
    if(!draft||!(draft.mode==="trucks"||draft.mode==="vehicles"))return [];
    const stock=rows.filter(row=>equipmentMatches(equipmentKind(row),draft.mode));
    const catalog=draft.mode==="trucks"?truckCatalog:lightCommercialCatalog;
    const brands=new Map<string,Set<string>>();
    for(const brand of catalog){const name=brand.name.replace(/\s+(?:Trucks|Truck & Bus|Motors)$/i,"").trim();brands.set(name,new Set(brand.models.map(model=>model.name)));}
    for(const row of stock){const make=row.brand||readMeta(row.description,"Make")||readMeta(row.description,"Brand");if(!make)continue;if(!brands.has(make))brands.set(make,new Set());const model=row.model||readMeta(row.description,"Model");if(model)brands.get(make)?.add(model);}
    return [...brands.entries()].map(([name,models])=>{const matches=stock.filter(row=>rowHasMake(row,name));return{name,count:matches.length,models:[...models].sort((a,b)=>a.localeCompare(b)).map(name=>({name,count:matches.filter(row=>rowHasModel(row,name)).length}))};}).sort((a,b)=>a.name.localeCompare(b.name));
  },[rows,draft?.mode]);
  const availableModels=brandOptions.find(brand=>brand.name===draft?.makeQuery)?.models||[];
  const vehicleInventory=useMemo(()=>rows.map(row=>listingToSearchResult({...row,listing_kind:"asset"})),[rows]);
  function matchingRows(filters:Filters){
    const {mode,intent,makeQuery,modelQuery,unitType,yearFrom,yearTo,priceMin,priceMax,mileageMax,placeQuery}=filters;
    const parsed=parseMarketplaceQuery(keyword,placeQuery,"asset");
    const filtered=rows.filter(row => {
      if (!equipmentMatches(equipmentKind(row), mode) || !intentMatch(row, intent)) return false;
      if (parsed.tokens.length && !flexibleMatch(
        [row.title, row.description, row.vehicle_group, row.city,row.brand,row.model,row.province, locationSearchTerms(row.city || "")].filter(Boolean).join(" "),
        parsed.tokens.join(" "),
      )) return false;
      const yearText=readMeta(row.description,"Year");
      const year = row.vehicle_year??(yearText?Number(yearText):NaN);
      const mileageText = readMeta(row.description, "Mileage");
      const mileage = row.odometer_km??(mileageText ? Number(mileageText.replace(/[^0-9.]/g, "")) : NaN);
      const price = numericPrice(row, intent);
      const numericFilter = (value: string) =>
        value.trim() && Number.isFinite(Number(value)) ? Number(value) : null;
      const from = numericFilter(yearFrom), to = numericFilter(yearTo);
      const lower = numericFilter(priceMin), upper = numericFilter(priceMax), km = numericFilter(mileageMax);
      if (from !== null && (!Number.isFinite(year) || year < from)) return false;
      if (to !== null && (!Number.isFinite(year) || year > to)) return false;
      if (lower !== null && (!Number.isFinite(price) || price < lower)) return false;
      if (upper !== null && (!Number.isFinite(price) || price > upper)) return false;
      if (km !== null && (!Number.isFinite(mileage) || mileage > km)) return false;
      if(parsed.maxPrice!==undefined&&(!Number.isFinite(price)||price>parsed.maxPrice))return false;
      if(parsed.maxMileage!==undefined&&(!Number.isFinite(mileage)||mileage>parsed.maxMileage))return false;
      if(parsed.minYear!==undefined&&(!Number.isFinite(year)||year<parsed.minYear))return false;
      if (parsed.location && !matchesSouthAfricanLocation([row.city,row.province].filter(Boolean).join(", "), parsed.location)) return false;
      if (mode === "trailers_units") return matchedSubtype(row, unitType);
      if (mode === "trucks" || mode === "vehicles") {
        return (!makeQuery || rowHasMake(row, makeQuery)) && (!modelQuery || rowHasModel(row, modelQuery));
      }
      return true;
    });
    return filtered.sort((first,second)=>{
      if(sort!=="newest"){
        const a=numericPrice(first,intent),b=numericPrice(second,intent);
        if(!Number.isFinite(a))return Number.isFinite(b)?1:0;
        if(!Number.isFinite(b))return -1;
        return sort==="price_low"?a-b:b-a;
      }
      return new Date(second.created_at||0).getTime()-new Date(first.created_at||0).getTime();
    });
  }
  const matchedByFilters=useMemo(()=>matchingRows(applied),[mode,rows,sort,intent,makeQuery,modelQuery,unitType,yearFrom,yearTo,priceMin,priceMax,mileageMax,placeQuery,keyword]);
  const previewCount=draft?matchingRows(draft).length:matchedByFilters.length;
  const filterInvalid=Boolean(draft&&((draft.priceMin&&draft.priceMax&&Number(draft.priceMin)>Number(draft.priceMax))||(draft.yearFrom&&draft.yearTo&&Number(draft.yearFrom)>Number(draft.yearTo))));

  const {ordered:visible,nearest:nearbyFirst,origin:nearbyOrigin}=useNearbyListings(matchedByFilters,listingTown);
  const {setNearest}=useNearbyLocation();
  useEffect(()=>{setCurrentPage(1);},[nearbyFirst,nearbyOrigin]);

  const promoted = useMemo(() =>
    matchedByFilters.filter(isActiveVehiclePromotion).sort((a,b) => Number(b.display_tier || 1) - Number(a.display_tier || 1) ||
      new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()).slice(0, 6), [matchedByFilters]);
  const totalPages = Math.max(1, Math.ceil(visible.length / LISTINGS_PER_PAGE));
  const paginatedVisible = useMemo(() => {
    const start = (currentPage - 1) * LISTINGS_PER_PAGE;
    return visible.slice(start, start + LISTINGS_PER_PAGE);
  }, [currentPage, visible]);

  useEffect(() => { setCurrentPage(1); }, [mode, sort, intent, makeQuery, modelQuery, unitType, yearFrom, yearTo, priceMin, priceMax, mileageMax, placeQuery, keyword]);
  useEffect(() => { if (currentPage > totalPages) setCurrentPage(totalPages); }, [currentPage, totalPages]);

  function changePage(nextPage: number) {
    setCurrentPage(Math.min(totalPages, Math.max(1, nextPage)));
    requestAnimationFrame(() => document.getElementById("vehicle-marketplace")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function markSeen(id: string) {
    setSeen((current) => {
      const next = new Set(current);
      next.add(id);
      try { localStorage.setItem(SEEN_KEY, JSON.stringify([...next])); } catch {}
      return next;
    });
    window.dispatchEvent(new Event("loadlink-seen-listings-updated"));
  }

  const surface = darkMode ? "border-white/10 bg-[#0b0b0b] text-white" : "border-black/10 bg-white text-black";
  const muted = darkMode ? "text-white/52" : "text-black/52";
  const softPill = darkMode ? "bg-white/10 text-white" : "bg-[#eef2f8] text-[#263246]";

  return (
    <section id="vehicle-marketplace" className={`ll-vehicle-marketplace scroll-mt-24 border-t px-4 py-6 md:px-6 md:py-10 ${darkMode ? "border-white/10 bg-[#050505]" : "border-black/10 bg-[#f8f8f7]"}`}>
      <span id="vehicle-marketplace-vehicles" className="block scroll-mt-24" aria-hidden="true" />
      <span id="vehicle-marketplace-units" className="block scroll-mt-24" aria-hidden="true" />
      <div className="mx-auto max-w-5xl">
        {!loading && promoted.length > 0 ? (
          <section aria-labelledby="promoted-vehicle-heading" className={`mb-10 rounded-[24px] border p-4 sm:p-6 ${darkMode ? "border-white/12 bg-[#111111]" : "border-black/10 bg-white"}`}>
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="promoted-vehicle-heading" className="mt-1 text-2xl font-black tracking-[-.04em] sm:text-3xl">Promoted listings</h2>
                <p className={`mt-1 text-xs font-semibold ${muted}`}>Paid placements, clearly marked and prioritised on LoadLink.</p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {promoted.map((row) => (
                <article key={row.id} className="relative"><ListingHeart id={String(row.id)} ownerId={row.user_id}/><Link href={`/vehicles/${row.id}`} onClick={() => markSeen(String(row.id))}
                  className={`group overflow-hidden rounded-2xl border ${darkMode ? "border-white/12 bg-[#101010]" : "border-black/10 bg-white"}`}>
                  <div className="relative aspect-[4/3] overflow-hidden bg-black md:aspect-[16/10]">
                    {row.photos?.[0]
                      ? <LoadLinkImage src={row.photos[0]} alt={row.title || "Seller vehicle photograph"}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.025]" />
                      : <div className="flex h-full w-full items-center justify-center bg-[#252725] p-4 text-center text-sm font-semibold text-white/80">Seller photo not provided</div>}
                    <span className="absolute left-3 top-3 rounded-full bg-[#f6b800] px-3 py-1 text-[10px] font-black uppercase text-black">Promoted</span>
                  </div>
                  <div className="p-4">
                    <p className={`text-xs font-semibold ${muted}`}>{equipmentKind(row).replace("_", " ")} · {row.city || "South Africa"}</p>
                    <NearbyDistanceBadge place={listingTown(row)} />
                    <h3 className="mt-1 line-clamp-2 text-base font-black">{row.title || "Commercial vehicle"}</h3>
                    <p className={`mt-2 text-xl font-black ${darkMode ? "text-white" : "text-black"}`}>{formatListingRate(row.rate)}</p>
                  </div>
                </Link></article>
              ))}
            </div>
          </section>
        ) : null}
        <h2 className="ll-vehicle-heading text-3xl font-black tracking-[-.04em] md:text-4xl">Vehicles &amp; equipment</h2>

        <div className="ll-vehicle-search mt-3 max-w-3xl">
          <MarketplaceSearchInput value={keyword} onChange={setKeyword} onSubmit={()=>document.getElementById("loadlink-vehicle-results")?.scrollIntoView({behavior:"smooth",block:"start"})}
            scope="asset" darkMode={darkMode} placeholder="Make, model, equipment or price..." ariaLabel="Search vehicles"
            location={placeQuery} inventory={vehicleInventory} onOpenResult={href=>{window.location.href=href;}} />
        </div>
        <div className="ll-vehicle-categories" data-loadlink-native-ui="true" data-loadlink-no-swipe-dots="true" aria-label="Equipment categories">
          {EQUIPMENT_OPTIONS.map(({value,label,short})=><button type="button" key={value} aria-label={label} aria-pressed={mode===value} onClick={()=>onModeChange(value)}>{short}</button>)}
        </div>
        <div className="ll-marketplace-toolbar ll-vehicle-toolbar">
          <LoadLinkSortControl darkMode={darkMode} value={nearbyFirst?"nearby":sort} onChange={value=>{if(value==="nearby")setNearest(true);else{setNearest(false);setSort(value as SortMode);}}}
            options={[...(nearbyOrigin?[{value:"nearby",label:"Nearest first"}]:[]),{value:"newest",label:"Newest first"},{value:"price_low",label:"Price: low to high"},{value:"price_high",label:"Price: high to low"}]}/>
          <LoadLinkFilterTrigger open={Boolean(draft)} count={filterCount(applied)} id="vehicle-filter-title" onClick={()=>setDraft({...applied})}/>
        </div>
        {draft?<LoadLinkFilterPanel open onClose={()=>setDraft(null)} darkMode={darkMode} id="vehicle-filter-title" footer={<><button type="button" className="ll-filter-reset" onClick={()=>setDraft({...CLEAR_FILTERS})}>Clear all</button><button type="button" className="ll-filter-apply" disabled={loading||filterInvalid} onClick={()=>{applyFilters(draft);setDraft(null);}}>{loading?"Loading…":`Show ${previewCount} ${previewCount===1?"listing":"listings"}`}</button></>}>
          <LoadLinkFilterChoices label="Equipment type" value={draft.mode} options={EQUIPMENT_OPTIONS.map(option=>({value:option.value,label:option.value==="trailers_units"?"Trailers & units":option.label,ariaLabel:option.label}))} onChange={value=>setDraft(current=>current?changeEquipment(current,value):current)}/>
          <LoadLinkFilterChoices label="Buying or renting" value={draft.intent} options={INTENT_OPTIONS.map(option=>({...option,label:option.value==="all"?"All":option.label}))} onChange={value=>editDraft("intent",value)} variant="segments"/>
          {draft.mode==="trailers_units"?<label className="ll-filter-field"><span>Trailer or mobile unit type</span><select data-loadlink-native-ui="true" aria-label="Trailer or mobile unit type" value={draft.unitType} onChange={e=>editDraft("unitType",e.target.value)}>{MOBILE_EQUIPMENT_TYPES.map(({value,label})=><option key={value} value={value}>{label}</option>)}</select></label>:null}
          <details className="ll-vehicle-filter-more"><summary>More filters <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m4 6 4 4 4-4"/></svg></summary><div className="ll-vehicle-filter-extra">
          {makeModelVisible?<div className="ll-filter-field-grid" data-loadlink-vehicle-make-search="category-only"><label className="ll-filter-field"><span>Make</span><select data-loadlink-native-ui="true" aria-label="Make" value={draft.makeQuery} onChange={e=>setDraft(current=>current?{...current,makeQuery:e.target.value,modelQuery:""}:current)}><option value="">Any make</option>{draft.makeQuery&&!brandOptions.some(brand=>brand.name===draft.makeQuery)?<option>{draft.makeQuery}</option>:null}{brandOptions.map(brand=><option key={brand.name} value={brand.name}>{brand.name}{brand.count?` (${brand.count})`:""}</option>)}</select></label><label className="ll-filter-field"><span>Model</span>{draft.makeQuery?<select data-loadlink-native-ui="true" aria-label="Model" value={draft.modelQuery} onChange={e=>editDraft("modelQuery",e.target.value)}><option value="">Any model</option>{draft.modelQuery&&!availableModels.some(model=>model.name===draft.modelQuery)?<option>{draft.modelQuery}</option>:null}{availableModels.map(model=><option key={model.name} value={model.name}>{model.name}{model.count?` (${model.count})`:""}</option>)}</select>:<input aria-label="Model" value={draft.modelQuery} onChange={e=>editDraft("modelQuery",e.target.value)} placeholder="Any model"/>}</label></div>:null}
          <label className="ll-filter-field"><span>Town or province</span><input value={draft.placeQuery} onChange={e=>editDraft("placeQuery",e.target.value)} placeholder="Anywhere in South Africa"/></label>
          <div className="ll-filter-field-grid"><label className="ll-filter-field"><span>Min. price (R)</span><input type="number" min="0" inputMode="numeric" value={draft.priceMin} onChange={e=>editDraft("priceMin",e.target.value)} placeholder="Any"/></label><label className="ll-filter-field"><span>Max. price (R)</span><input type="number" min="0" inputMode="numeric" value={draft.priceMax} onChange={e=>editDraft("priceMax",e.target.value)} placeholder="Any"/></label></div>
          {(draft.mode==="trucks"||draft.mode==="vehicles")?<><div className="ll-filter-field-grid"><label className="ll-filter-field"><span>Year from</span><input type="number" inputMode="numeric" value={draft.yearFrom} onChange={e=>editDraft("yearFrom",e.target.value)} placeholder="Any"/></label><label className="ll-filter-field"><span>Year to</span><input type="number" inputMode="numeric" value={draft.yearTo} onChange={e=>editDraft("yearTo",e.target.value)} placeholder="Any"/></label></div><label className="ll-filter-field"><span>Maximum mileage (km)</span><input type="number" min="0" value={draft.mileageMax} onChange={e=>editDraft("mileageMax",e.target.value)} placeholder="Any"/></label></>:null}
          </div></details>
          {filterInvalid?<p role="alert" className="text-sm font-semibold text-red-600">The maximum must be greater than or equal to the minimum.</p>:null}
        </LoadLinkFilterPanel>:null}
        <div id="loadlink-vehicle-results" className="scroll-mt-28" />
        <div className="ll-vehicle-results-meta"><p className={`m-0 text-xs font-semibold ${muted}`} aria-live="polite">{loading?"Loading listings…":`${visible.length} approved listing${visible.length === 1 ? "" : "s"}`}</p><NearbyLocationControl darkMode={darkMode} className="ll-vehicle-nearby" /></div>

        {loadError && !loading ? <p role="alert" className="mt-5 text-sm">{loadError} <button type="button" onClick={() => window.location.reload()} className="ml-2 font-semibold underline underline-offset-4">Retry</button></p> : null}
        {loading ? (
          <div className="ll-vehicle-card-grid mt-3 grid gap-4 sm:grid-cols-2">{[0, 1, 2, 3].map((item) => <div key={item} className={`h-72 animate-pulse rounded-[24px] border ${surface}`} />)}</div>
        ) : visible.length ? (
          <>
            <div className="ll-vehicle-card-grid mt-3 grid gap-4 sm:grid-cols-2">
              {paginatedVisible.map((row) => {
                const type = readMeta(row.description, "Vehicle subtype") || readMeta(row.description, "Listing type") || row.vehicle_group || "Commercial vehicle";
                const offer = readMeta(row.description, "Offer") || "Available";
                const kind = equipmentKind(row);

                const kindLabel = kind === "mobile_unit" ? "Mobile unit" : kind === "trailer" ? "Trailer" : kind === "truck" ? "Truck" : "Vehicle";
                const wasSeen = seen.has(String(row.id));
                const href = `/vehicles/${row.id}`;
                const valuation=vehiclePriceSignal(rows,row);
                return (
                  <article
                    key={row.id}
                    data-listing-card="true"
                    data-loadlink-vehicle-card="true" data-loadlink-post-card="vehicle"
                    data-listing-id={row.id}
                    className={`relative min-w-0 overflow-hidden rounded-[22px] border shadow-[0_10px_32px_rgba(0,0,0,.07)] ${surface}`}
                  >
                    <ListingHeart id={String(row.id)} ownerId={row.user_id}/>
                    <Link href={href} onClick={() => markSeen(String(row.id))} className="group relative block w-full overflow-hidden bg-black text-left">
                      <div className="ll-post-media aspect-[4/3] w-full overflow-hidden md:aspect-[16/10]">
                        {row.photos?.[0]
                          ? <LoadLinkImage src={row.photos[0]} alt={row.title || "Seller vehicle photograph"} className="h-full w-full object-cover transition duration-500 md:group-hover:scale-[1.02]" />
                          : <div className="flex h-full w-full items-center justify-center bg-[#252725] px-4 text-center text-sm font-semibold text-white/80">Seller photo not provided</div>}
                      </div>
                      <div className="absolute inset-0 bg-gradient-to-b from-black/5 via-transparent to-black/45" />
                      <span className="absolute left-3 top-3 rounded-full bg-[#f6b800] px-3 py-1.5 text-[10px] font-black uppercase tracking-[.08em] text-black">{offer}</span>
                      {row.photos?.length ? <span className="absolute bottom-3 left-3 rounded-full bg-black/75 px-3 py-1.5 text-[10px] font-semibold text-white">{row.photos.length} photo{row.photos.length === 1 ? "" : "s"}</span> : null}
                      {isActiveVehiclePromotion(row) ? <span className="absolute right-3 bottom-3 rounded-full bg-[#f6b800] px-3 py-1.5 text-[10px] font-black uppercase text-black">Promoted</span> : null}
                      
                    </Link>

                    <div className="ll-post-content p-4 sm:p-5">
                      <p className={`ll-post-rate text-2xl font-black tracking-[-.04em] ${darkMode ? "text-white" : "text-black"}`}>{formatListingRate(row.rate)}</p>
                      {valuation?<div className="mt-2 flex flex-wrap items-center gap-2" title={`Based on ${valuation.sampleSize} comparable LoadLink asking prices; not a verified valuation`}>
                        <span className={`rounded-md px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${valuation.label==="Underpriced"?"bg-[#f6b800] text-black":valuation.label==="Overpriced"?"bg-[#f4d9bb] text-[#704317]":"bg-[#dbe9d9] text-[#286139]"}`}>{valuation.label==="Underpriced"?"Low price":valuation.label==="Overpriced"?"Above comparison":"Within comparison"}</span>
                        <span className={`text-[11px] font-semibold ${muted}`}>Compared with ${valuation.sampleSize} similar listings</span>
                      </div>:null}
                      <div className="ll-post-tags mt-3 flex flex-wrap gap-2">
                        <span className="rounded-full bg-[#2f9f5b] px-3 py-1.5 text-[10px] font-black uppercase text-white">{kindLabel}</span>
                        {type.trim().toLowerCase()!==kindLabel.toLowerCase()&&type!=="Commercial vehicle"?<span className={`rounded-full px-3 py-1.5 text-[10px] font-black uppercase ${softPill}`}>{type}</span>:null}
                      </div>
                      <Link href={href} onClick={() => markSeen(String(row.id))} className="ll-post-title mt-3 block text-xl font-black leading-snug tracking-[-.035em] hover:underline hover:underline-offset-4">{row.title || "Commercial vehicle"}</Link>
                      <p className={`ll-post-meta mt-2 text-sm font-semibold ${muted}`}>{row.city || "South Africa"} · {postedLabel(row.created_at)}</p>
                      <NearbyDistanceBadge place={listingTown(row)} />
                      {cardSpecifications(row, kind).length ? (
                        <dl className={`mt-4 grid grid-cols-2 gap-x-3 gap-y-3 rounded-xl border p-3 ${darkMode ? "border-white/10 bg-white/[.035]" : "border-black/10 bg-black/[.025]"}`}>
                          {cardSpecifications(row, kind).map((spec) => (
                            <div key={spec.label} className="min-w-0">
                              <dt className={`text-[10px] font-bold uppercase tracking-[.08em] ${muted}`}>{spec.label}</dt>
                              <dd className="mt-1 truncate text-xs font-black" title={spec.value}>{spec.value}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                      {row.posted_by ? <p className={`mt-2 text-sm ${muted}`}>Listed by <strong className={darkMode ? "text-white" : "text-black"}>{row.dealership_name || row.posted_by}</strong></p> : null}

                      <DealershipListingActions20260822
                        dealershipId={row.dealership_id}
                        dealershipSlug={row.dealership_slug}
                        dealershipName={row.dealership_name}
                        darkMode={darkMode}
                      />

                      <Link href={href} onClick={() => markSeen(String(row.id))} className={`ll-post-details-link mt-5 flex min-h-12 w-full items-center justify-between border-t pt-4 text-sm font-black ${darkMode ? "border-white/10" : "border-black/10"}`}>
                        <span>View full details</span><span aria-hidden="true"><LoadLinkIcon name="chevronRight" size={18} className="inline-block shrink-0 align-middle" /></span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
            {visible.length > LISTINGS_PER_PAGE ? <LoadLinkPagination current={currentPage} total={totalPages} onChange={changePage} darkMode={darkMode} label="Vehicle listing pages" /> : null}
          </>
        ) : (
          <div className={`loadlink-glass mt-6 rounded-[24px] border p-8 text-center ${surface}`}>
            <h3 className="text-xl font-black">No matching listings</h3>
            <p className={`mx-auto mt-2 max-w-md text-sm font-semibold leading-6 ${muted}`}>Try All equipment and All listings, or change your filters.</p>
            {(mode !== "all" || intent !== "all" || makeQuery || modelQuery || unitType !== "all" || yearFrom || yearTo || priceMin || priceMax || mileageMax || placeQuery || keyword) ? <button type="button" onClick={() => {applyFilters({...CLEAR_FILTERS});setKeyword("");}} className="mt-4 min-h-10 rounded-full bg-[#f6b800] px-5 text-xs font-black text-black">Clear filters</button> : null}
          </div>
        )}
      </div>
    </section>
  );
}


