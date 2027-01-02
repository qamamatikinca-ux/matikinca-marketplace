"use client";
import {requestEmailOptIn} from "@/lib/emailOptIn";
import ServiceVehicleAssist from "@/components/ServiceVehicleAssist";
import {requireVerifiedContacts} from "@/lib/contactVerificationClient";
import IdentityRequirementPanel from "@/components/IdentityRequirementPanel";
import {getMyIdentityAccess,identitySubmissionReady,type IdentityAccess} from "@/lib/identityAccess";

import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";

import DocumentUpload from "@/components/DocumentUpload";
import LoadLinkImage from "@/components/LoadLinkImage";

import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import dynamic from "next/dynamic";

import LoadLinkIcon from "@/components/LoadLinkIcon";
import LoadLinkVehicleWizardController20260825 from "@/components/LoadLinkVehicleWizardController20260825";
import { VEHICLE_DRAFT_OWNER_KEY, activeVehicleDraftMode, readVehicleDraft, clearVehicleDraft, scopeVehicleDraft, isVehicleDraftActiveInTab, markVehicleDraftActiveInTab, readVehicleWizardStep } from "@/lib/vehicleDraft";
import { normalizeVehicleIdentity, validateVehicleVin, validateVehicleRegistration, validateEngineNumber, validateVehicleMeasurements } from "@/lib/vehicleDataValidation";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import AuthStatusButton from "@/components/AuthStatusButton";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import type { BusinessPlanId } from "@/components/BusinessPlans";
import HomeLogoLink from "@/components/HomeLogoLink";
import SiteMenu from "@/components/SiteMenu";
import LoadLinkLoading from "@/components/LoadLinkLoading";
import LoadLinkThemeToggle from "@/components/LoadLinkThemeToggle";
import SubmissionSuccess from "@/components/SubmissionSuccess";
import PhotoLimitUpgradeToast from "@/components/PhotoLimitUpgradeToast";
import { recordUserActivity, syncAccountState } from "@/lib/accountState";
import { currentRelativePath, loginHref } from "@/lib/auth";
import { getAccountOwnerKey, getOwnedJobKeys, setOwnedJobKeys } from "@/lib/chatKeys";
import { formatListingRate } from "@/lib/formatCurrency";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import { createSafeRandomId, imageExtension, inferUploadContentType, prepareImageFileForForm, readableUploadError, revokePreviewUrl, validateImageFile } from "@/lib/mobilePosting";
import { saveVehiclePhotos as saveVehiclePhotoDraft, restoreVehiclePhotos as restoreVehiclePhotoDraft, clearVehiclePhotos as clearVehiclePhotoDraft } from "@/lib/vehiclePhotoDraft";
import { getFreshAuthenticatedUser, postingErrorMessage, withTransientRetry } from "@/lib/reliableSupabase";
import { getLoadLinkIntelligence } from "@/lib/loadlinkIntelligence";
import { getVehicleListingAccess, type PackageAccess } from "@/lib/packageAccess";
import { VEHICLE_PLAN_RULES } from "@/lib/vehiclePlanBenefits";
import { inspectLoadLinkImage, showLoadLinkImageQuality } from "@/lib/loadlinkImageQuality";
import { submitListingDirect } from "@/lib/listingSubmission";
import { assessVehicleListing } from "@/lib/vehiclePostingIntelligence";
import VehicleIntelligentPricingPanel from "@/components/VehicleIntelligentPricingPanel";
import VehicleOwnershipEstimator from "@/components/VehicleOwnershipEstimator";
import VehicleSellerCameraCheck from "@/components/VehicleSellerCameraCheck";

const BusinessPlans = dynamic(() => import("@/components/BusinessPlans"), { ssr: false, loading: () => <div className="mx-auto my-6 h-28 max-w-6xl animate-pulse rounded-2xl bg-current/[.05]" /> });
const VehicleMarketplaceHub = dynamic(() => import("@/components/VehicleMarketplaceHub"), { ssr: false, loading: () => <div className="mx-auto my-8 h-64 max-w-6xl animate-pulse rounded-2xl bg-current/[.05]" /> });
import { findTruckReference, truckReferenceResponse } from "@/lib/truckModelReferences";
import { getTruckModel, getTruckModels, truckCatalog, truckYears, validateTruckTransmission } from "@/lib/truckCatalog";
import { getLightCommercialModels, getLightCommercialModelYearStatus, getLightCommercialModelPrefill, lightCommercialCatalog, lightCommercialYears } from "@/lib/southAfricanLightCommercialCatalog";
import { storedLightCommercialPhotos, type LightCommercialPhoto } from "@/lib/lightCommercialModelPhotos";
import { modelFamilyPhoto } from "@/lib/modelFamilyPhoto";
import ModelFamilyPhotoCard from "@/components/ModelFamilyPhotoCard";


const truckBodyTypes = [
  "Tractor unit / horse", "Side tipper", "Dropside", "Flat deck", "Tautliner", "Refrigerated body", "Closed box body",
  "Lowbed", "Mixer", "Tipper", "Tanker", "Curtainsider", "Car carrier", "Refuse truck", "Tow truck", "Fire truck",
  "Crane truck", "Logging truck", "Other",
];
const trailerTypes = ["Flatbed", "Tautliner", "Side Tipper", "End Tipper", "Refrigerated", "Tanker", "Lowbed", "Livestock", "Car Carrier", "Container", "Other"];
const bakkieVanTypes = ["Single cab bakkie", "Extended cab bakkie", "Double cab bakkie", "Panel van", "Crew van", "Passenger van", "Minibus / people carrier", "Pickup / light commercial", "Other"];
const mobileUnitTypes = ["Mobile Toilet", "Mobile Fridge", "Food Truck", "Mobile Kitchen", "Mobile Clinic", "Mobile Office", "Mobile Workshop", "Mobile Classroom", "Mobile Accommodation", "Mobile Shower", "Cold Room", "Other"];
const gearboxOptions = ["Manual", "Automatic", "Automated manual", "Electric direct drive", "Not applicable", "Converted / custom"];
const acceptedDocuments = ".jpg,.jpeg,.png,.webp,.pdf";

type VehicleCategory = "truck" | "bakkie_van" | "trailer" | "mobile_unit";
type ListingIntent = "vehicle" | "mobile_unit";
type SellerType = "private" | "dealership";
type OfferMode = "sale" | "rental" | "sale_or_rental" | "poa";
type RentalPeriod = "day" | "week" | "month";
type VerificationFiles = {
  idDocument: File | null;
  driverLicence: File | null;
  registrationPaper: File | null;
  ownershipProof: File | null;
  roadworthy: File | null;
  operatingLicence: File | null;
  modificationProof: File | null;
  companyRegistration: File | null;
  taxDocument: File | null;
  businessAddress: File | null;
  representativeAuthority: File | null;
};
type ReferenceImage = { brand?: string; model?: string; verifiedFuel?: string | null; verifiedTransmission?: string | null; specSourceUrl?: string | null; imageUrl: string | null; title: string; exactMatch: boolean; sourceUrl?: string; credit?: string; license?: string; matchConfidence?: "high" | "medium" | "reference" };

const emptyVerificationFiles: VerificationFiles = {
  idDocument: null, driverLicence: null, registrationPaper: null, ownershipProof: null,
  roadworthy: null, operatingLicence: null, modificationProof: null,
  companyRegistration: null, taxDocument: null, businessAddress: null, representativeAuthority: null,
};

function normalizePhone(value: string) { return value.replace(/[^\d+]/g, ""); }
function isValidSouthAfricanPhone(value: string) { const clean = normalizePhone(value); return /^0\d{9}$/.test(clean) || /^\+27\d{9}$/.test(clean); }
function safeFileName(value: string) { return value.toLowerCase().replace(/[^a-z0-9.]+/g, "-").replace(/^-+|-+$/g, "") || "document"; }

/** Local category photography: reveal each image only after it has finished loading. */
function VehicleCategoryPhoto({ src, alt }: { src: string; alt: string }) {
  const [loaded, setLoaded] = useState(false);
  const photoRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = photoRef.current;
    setLoaded(Boolean(image?.complete && image.naturalWidth > 0));
  }, [src]);

  return (
    <span className="relative mb-4 block h-36 w-full overflow-hidden rounded-[16px] bg-white/[.045] sm:h-40">
      {!loaded ? <span aria-hidden="true" className="pointer-events-none absolute inset-0 animate-pulse bg-current/[.045]" /> : null}
      <LoadLinkImage
        ref={photoRef}
        src={src}
        alt={alt}
        loading="eager"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={`h-full w-full object-cover object-center transition-[opacity,transform] duration-700 ease-out ${loaded ? "scale-100 opacity-100" : "scale-[1.025] opacity-0"}`}
      />
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/20 via-transparent to-transparent" />
    </span>
  );
}


/** Images are illustrative only when the selected year is supported by catalogue evidence. */
function VehicleModelReferencePhoto({ photo, year }: { photo: LightCommercialPhoto; year: number }) {
  const [src, setSrc] = useState(photo.url);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { setSrc(photo.url);setFailed(false);setLoaded(false); },[photo.url]);
  const onError=()=>{
    if(photo.fallbackUrl && src!==photo.fallbackUrl){setSrc(photo.fallbackUrl);setLoaded(false);}
    else setFailed(true);
  };
  return <figure className="min-w-0 overflow-hidden rounded-xl border border-current/10">
    {failed ? <div role="status" className="flex aspect-[16/10] items-center justify-center bg-current/[.04] px-4 text-center text-sm font-semibold">Reference photo could not load. Your own vehicle photos can still be uploaded.</div>
      : <div className="relative aspect-[16/10] overflow-hidden bg-current/[.04]">
        {!loaded ? <div className="absolute inset-0 animate-pulse bg-current/[.04]"/> : null}
        <img src={src} alt={photo.title+" reference for model year "+year} loading="eager" decoding="async"
          onLoad={()=>setLoaded(true)} onError={onError}
          className={`h-full w-full object-contain transition-opacity duration-500 ${loaded?"opacity-100":"opacity-0"}`} />
      </div>}
    <figcaption className="p-3 text-xs leading-5 opacity-65">
      {photo.matchKind==="model-family" ? "Model-family photograph. Exact year and trim are not verified." : photo.matchKind==="generation" ? `Model-generation example compatible with ${year}. Appearance and trim may differ.` : `Model-year reference labelled ${year}. Check the vehicle's trim and registration papers.`}
      {" "}Upload actual vehicle photographs for your listing.{photo.credit&&<span className="block mt-1">{photo.credit}{photo.license?" · "+photo.license:""}</span>}
    </figcaption>
  </figure>;
}

function categoryLabel(category: VehicleCategory) { return category === "truck" ? "Truck" : category === "bakkie_van" ? "Bakkie or Van" : category === "trailer" ? "Trailer" : "Mobile Unit"; }
function offerLabel(mode: OfferMode) { return mode === "sale" ? "For sale only" : mode === "rental" ? "Rental only" : mode === "sale_or_rental" ? "Sale or rental" : "Price on application (POA)"; }
function unitSpecSchema(category: VehicleCategory | null, subtype: string): Array<[string, string]> {
  const clean = subtype.toLowerCase();
  if (category === "bakkie_van") return [["Engine / power", "Engine size, output or power rating"], ["Cab / seating", "Single cab, double cab or passenger seats"], ["Cargo dimensions", "Load bin, panel dimensions or cargo volume"], ["Features", "Canopy, towbar, refrigeration or safety equipment"]];
  if (category === "truck") return [["Engine / power", "Engine displacement, output or power rating"], ["Cab configuration", "Sleeper cab, day cab, crew cab"], ["Braking / retarder", "Retarder, engine brake, EBS or ABS"], ["Suspension", "Air, steel or mixed suspension"]];
  if (category === "trailer") return [["Braking system", "EBS, ABS, drum/disc, handbrake"], ["Suspension and axles", "Air/steel, axle count and tyre sizes"], ["Body / deck dimensions", "Length × width × height (m), volume for tankers"], ["Loading and coupling", "Kingpin/drawbar, side or rear loading, ramps, tipper hydraulics"]];
  if (clean.includes("fridge") || clean.includes("cold room") || clean.includes("refrigerated")) return [["Temperature range", "Operating temperature range"], ["Refrigeration system", "Unit brand/model and cooling setup"], ["Power supply", "Mains, generator, solar or hybrid"], ["Internal capacity", "Usable refrigerated space / volume"]];
  if (clean.includes("kitchen") || clean.includes("food truck")) return [["Power supply", "Electrical, generator or gas setup"], ["Water system", "Fresh/grey water capacity and pumps"], ["Included kitchen equipment", "Cooking, refrigeration and prep equipment"], ["Extraction / ventilation", "Extraction hood and ventilation setup"]];
  return [["Power supply", "Electrical, generator, solar or other"], ["Internal dimensions", "Usable internal dimensions"], ["Fit-out / equipment", "Installed fixtures and equipment"], ["Operating capability", "What this unit is ready to do"]];
}
export default function ListYourVehiclePage({ entryMode, initialPackage = "standard", resumeDraft = false, embedded = false }: { entryMode?: "vehicle" | "mobile-unit"; initialPackage?: "standard" | "pro" | "dealer"; resumeDraft?: boolean; embedded?: boolean } = {}) {
  const router = useRouter();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [wizardStep, setWizardStep] = useState(0);
  const [restoringDraftPhotos,setRestoringDraftPhotos]=useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [accountIdentity,setAccountIdentity]=useState<IdentityAccess|null>(null);
  const [identityError,setIdentityError]=useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [listingFlowOpen, setListingFlowOpen] = useState(Boolean(entryMode));
  const [listingIntent, setListingIntent] = useState<ListingIntent | null>(entryMode === "mobile-unit" ? "mobile_unit" : null);
  const [saving, setSaving] = useState(false);
  const [preparingVehiclePhotos, setPreparingVehiclePhotos] = useState(false);
  const [vehiclePhotoProgress, setVehiclePhotoProgress] = useState("");
  const [photoRecoveryNotice,setPhotoRecoveryNotice] = useState("");
  const [message, setMessage] = useState("");
  const [submissionSuccess, setSubmissionSuccess] = useState(false);
  const [photoLimitToast, setPhotoLimitToast] = useState(false);
  const [monthlyLimitNotice, setMonthlyLimitNotice] = useState<{limit:number;used:number}|null>(null);
  const [submittedListingId, setSubmittedListingId] = useState<string | null>(null);
  const [sellerType, setSellerType] = useState<SellerType>("private");
  const [vehicleCategory, setVehicleCategory] = useState<VehicleCategory | null>(entryMode === "mobile-unit" ? "mobile_unit" : null);
  const [vehicleSubtype, setVehicleSubtype] = useState("");
  const [dealershipId, setDealershipId] = useState("");
  const [dealershipName, setDealershipName] = useState("");
  const [dealerPost, setDealerPost] = useState(false);

  const [year, setYear] = useState(2026);
  const [brand, setBrand] = useState("");
  const [modelName, setModelName] = useState("");
  const [modelConfirmed, setModelConfirmed] = useState(false);
  const [referenceImage, setReferenceImage] = useState<ReferenceImage | null>(null);
  const [imageLoading, setImageLoading] = useState(false);
  const [lightCommercialPhotos, setLightCommercialPhotos] = useState<LightCommercialPhoto[]>([]);
  const [lightCommercialPhotoLoading, setLightCommercialPhotoLoading] = useState(false);
  const [lightCommercialPhotoUnavailable, setLightCommercialPhotoUnavailable] = useState(false);
  const [truckYearPhotos, setTruckYearPhotos] = useState<LightCommercialPhoto[]>([]);
  const [truckPhotoUnavailable, setTruckPhotoUnavailable] = useState(false);
  const [title, setTitle] = useState("");
  const [city, setCity] = useState("Johannesburg");
  const [bodyType, setBodyType] = useState("");
  const [transmission, setTransmission] = useState("");
  const [fuelType, setFuelType] = useState("");
  const [axleConfiguration, setAxleConfiguration] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [vin, setVin] = useState("");
  const [engineNumber, setEngineNumber] = useState("");
  const [odometerKm, setOdometerKm] = useState("");
  const [previousOwners, setPreviousOwners] = useState("");
  const [condition, setCondition] = useState("");
  const [serviceHistory, setServiceHistory] = useState("Not specified");
  const [engineCondition,setEngineCondition]=useState("Not assessed");
  const [tyreCondition,setTyreCondition]=useState("Not assessed");
  const [accidentHistory,setAccidentHistory]=useState("Not disclosed");
  const [lastServiceDate,setLastServiceDate]=useState("");
  const [roadworthyStatus,setRoadworthyStatus]=useState("Not confirmed");
  const [fuelUseL100,setFuelUseL100]=useState("");
  const [gvmKg, setGvmKg] = useState("");
  const commonFuelTypes=["Diesel","Petrol","Electric","Hybrid","CNG","LNG","Hydrogen","Not applicable"];
  const commonAxles=["4x2","4x4","6x2","6x4","6x6","8x2","8x4","8x6","8x8","Single axle","Tandem axle","Tri-axle","Quad axle","Not applicable"];
  const [payloadKg, setPayloadKg] = useState("");
  const [rate, setRate] = useState("");
  const [offerMode, setOfferMode] = useState<OfferMode>("sale");
  const [requestBoost, setRequestBoost] = useState(false);
  const [boostRequestNotice, setBoostRequestNotice] = useState("");
  const [rentalRate, setRentalRate] = useState("");
  const [rentalPeriod, setRentalPeriod] = useState<RentalPeriod>("month");
  const [specA, setSpecA] = useState("");
  const [specB, setSpecB] = useState("");
  const [specC, setSpecC] = useState("");
  const [specD, setSpecD] = useState("");
  const [postedBy, setPostedBy] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [description, setDescription] = useState("");
  const [packageType, setPackageType] = useState<"standard" | "pro" | "dealer">(initialPackage);
  const [verifiedAccess,setVerifiedAccess] = useState<PackageAccess | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<BusinessPlanId | "standard" | null>(entryMode ? initialPackage : null);
  const [vehiclePhotos, setVehiclePhotos] = useState<File[]>([]);
  const [vehiclePreviews, setVehiclePreviews] = useState<string[]>([]);
  const [documents, setDocuments] = useState<VerificationFiles>(emptyVerificationFiles);
  const [sellerFaceMode,setSellerFaceMode]=useState<"camera"|"manual"|null>(null);
  const [sellerFaceEvidence,setSellerFaceEvidence]=useState<{portrait:File;video:File;consentAt:string}|null>(null);
  const [sellerFaceConsentAt,setSellerFaceConsentAt]=useState<string|null>(null);
  const [preReviewSubmitted,setPreReviewSubmitted]=useState(false);
  const [confirmOwnership, setConfirmOwnership] = useState(false);
  const [confirmAccuracy, setConfirmAccuracy] = useState(false);
  const [companyRegistrationNumber, setCompanyRegistrationNumber] = useState("");
  const [taxNumber, setTaxNumber] = useState("");
  const submitLockRef = useRef(false);
  const draftOwnerRef = useRef("");
  const listingSubmittedRef = useRef(false);
  const photoSelectionVersionRef = useRef(0);
  const submissionIdRef = useRef("");
  const vehiclePreviewUrlsRef = useRef<string[]>([]);

  const availableModels = useMemo(() => vehicleCategory === "truck" ? getTruckModels(brand, year) : [], [brand, vehicleCategory, year]);
  const lightCommercialYearStatus = useMemo(() => vehicleCategory === "bakkie_van" ? getLightCommercialModelYearStatus(brand, modelName, year) : null, [brand, modelName, year, vehicleCategory]);
  const bakkieVanModels = useMemo(() => vehicleCategory === "bakkie_van" ? getLightCommercialModels(brand, year) : [], [brand, vehicleCategory, year]);
  const selectedModel = useMemo(() => vehicleCategory === "truck" ? getTruckModel(brand, modelName, year) : null, [brand, modelName, vehicleCategory, year]);
  const curatedModelPhoto = useMemo(() => (vehicleCategory === "truck" || vehicleCategory === "bakkie_van")
    ? modelFamilyPhoto(vehicleCategory === "truck" ? "truck" : "bakkie", brand, modelName, year) : null,
  [vehicleCategory, brand, modelName, year]);
  const transmissionCheck = useMemo(() => vehicleCategory === "truck" && transmission ? validateTruckTransmission(brand, modelName, year, transmission) : null, [brand, modelName, transmission, vehicleCategory, year]);
  const smartChecks = useMemo(() => assessVehicleListing({
    category:vehicleCategory||"",year,make:brand,model:modelName,bodyType,condition,
    transmission,fuel:fuelType,mileage:odometerKm,gvm:gvmKg,payload:payloadKg,
    offer:offerMode,salePrice:rate,rentalPrice:rentalRate,rentalPeriod,
    serviceHistory,description,photoCount:vehiclePhotos.length,packageType
  }),[vehicleCategory,year,brand,modelName,bodyType,condition,transmission,fuelType,odometerKm,gvmKg,payloadKg,offerMode,rate,rentalRate,rentalPeriod,serviceHistory,description,vehiclePhotos.length,packageType]);
  const specSchema = useMemo(() => unitSpecSchema(vehicleCategory, bodyType || vehicleSubtype), [bodyType, vehicleCategory, vehicleSubtype]);

  useEffect(() => {
    if (!window.location.hash) window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, []);

  useEffect(() => {
    async function requireAccount() {
      if (!isSupabaseConfigured) { setAuthReady(true); return; }
      const user = await getFreshAuthenticatedUser();
      if (!user) { setAuthReady(true); return; }
      scopeVehicleDraft(user.id,entryMode || "vehicle");
      draftOwnerRef.current = user.id;
      setSignedIn(true);
      const identityRequest=getMyIdentityAccess().then(value=>{setAccountIdentity(value);setIdentityError(false);}).catch(()=>setIdentityError(true));
      void syncAccountState().catch(() => undefined);
      const intelligenceRequest=getLoadLinkIntelligence().catch(()=>null);
      const intelligence=await intelligenceRequest; await identityRequest;
      if(intelligence?.seller_kind==="independent"||intelligence?.seller_kind==="fleet")setSellerType("private");

      const params = new URLSearchParams(window.location.search);
      const requestedPlan = params.get("plan");
      if (requestedPlan === "pro" || requestedPlan === "dealer") {
        setSelectedPlan(requestedPlan);
        setPackageType(requestedPlan);
      } else if (requestedPlan === "manual" || requestedPlan === "standard") {
        setSelectedPlan("standard");
        setPackageType("standard");
      }
      const requestedDealer = params.get("dealership") || "";
      if (requestedDealer) {
        const { data, error } = await supabase.rpc("loadlink_dealer_listing_context", { p_dealership_id: requestedDealer });
        if (error) throw error;
        if (data) {
          setDealershipId(String(data.id));
          setDealershipName(String(data.name || ""));
          setPostedBy(String(data.name || postedBy));
          setContactNumber(String(data.phone_number || ""));
          setWhatsappNumber(String(data.whatsapp_number || ""));
          setSellerType("dealership");
          setDealerPost(true);
          setListingIntent("vehicle");
          setListingFlowOpen(true);
          setSelectedPlan("dealer");
          setPackageType("dealer");
        }
      }
      setAuthReady(true);
    }
    void requireAccount().catch(() => setAuthReady(true));
  }, [router]);

  useEffect(()=>{if(!signedIn)return;let active=true;const sync=()=>void getMyIdentityAccess().then(value=>{if(active){setAccountIdentity(value);setIdentityError(false);}}).catch(()=>{if(active)setIdentityError(true);});window.addEventListener("focus",sync);return()=>{active=false;window.removeEventListener("focus",sync);};},[signedIn]);
  useEffect(()=>{if(!draftHydrated||!identitySubmissionReady(accountIdentity,"full")||dealerPost)return;setPostedBy(accountIdentity?.legalName||"");if(accountIdentity?.contactNumber)setContactNumber(accountIdentity.contactNumber.replace(/^\+27/,"0").replace(/\D/g,"").slice(0,10));},[draftHydrated,accountIdentity,dealerPost]);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void getVehicleListingAccess().then(access => {
      if(active)setVerifiedAccess(access);
    }).catch(() => {
      if(active)setVerifiedAccess(null);
    });
    return () => { active = false; };
  }, [signedIn]);

  useEffect(() => {
    if (!authReady || !signedIn) return;
    try {
      submissionIdRef.current = localStorage.getItem("loadlink-vehicle-submission-id") || createSafeRandomId();
      localStorage.setItem("loadlink-vehicle-submission-id", submissionIdRef.current);
      const resumeCurrentTab = isVehicleDraftActiveInTab(draftOwnerRef.current);
      const d = resumeDraft || resumeCurrentTab ? readVehicleDraft(draftOwnerRef.current,entryMode || "vehicle") as Record<string, any> | null : null;
      setRestoringDraftPhotos(Boolean(d));
      if (!d) { setWizardStep(0); setDraftHydrated(true); return; }
      setWizardStep(readVehicleWizardStep());
      setSellerType(dealerPost?"dealership":"private"); setVehicleCategory(entryMode==="mobile-unit"?"mobile_unit":d.vehicleCategory === "mobile_unit"?null:d.vehicleCategory || null); setVehicleSubtype(d.vehicleSubtype || "");
      setYear(d.year || 2026); setBrand(d.brand || ""); setModelName(d.modelName || ""); setModelConfirmed(Boolean(d.modelConfirmed));
      setTitle(d.title || ""); setCity(d.city || "Johannesburg"); setBodyType(d.bodyType || ""); setTransmission(d.transmission || "");
      setFuelType(d.fuelType || ""); setAxleConfiguration(d.axleConfiguration || ""); setRegistrationNumber(d.registrationNumber || "");
      setVin(d.vin || ""); setEngineNumber(d.engineNumber || ""); setOdometerKm(d.odometerKm || ""); setPreviousOwners(d.previousOwners || "");
      setCondition(d.condition || ""); setServiceHistory(d.serviceHistory || "Not specified");
      setEngineCondition(d.engineCondition||"Not assessed");setTyreCondition(d.tyreCondition||"Not assessed");
      setAccidentHistory(d.accidentHistory||"Not disclosed");setLastServiceDate(d.lastServiceDate||"");
      setRoadworthyStatus(d.roadworthyStatus||"Not confirmed");setFuelUseL100(d.fuelUseL100||""); setGvmKg(d.gvmKg || "");
      setPayloadKg(d.payloadKg || ""); setRate(d.rate || ""); setOfferMode(d.offerMode || "sale"); setRentalRate(d.rentalRate || ""); setRentalPeriod(d.rentalPeriod || "month"); setSpecA(d.specA || ""); setSpecB(d.specB || ""); setSpecC(d.specC || ""); setSpecD(d.specD || ""); 
       setDescription(d.description || ""); setConfirmOwnership(Boolean(d.confirmOwnership));
      setConfirmAccuracy(Boolean(d.confirmAccuracy)); setSelectedPlan(entryMode ? initialPackage : d.selectedPlan || initialPackage); setPackageType(entryMode ? initialPackage : d.packageType || "standard");
      setListingIntent(d.vehicleCategory === "mobile_unit" ? "mobile_unit" : "vehicle");
      setListingFlowOpen(true);
      submissionIdRef.current = String(d.submissionId || submissionIdRef.current);
      localStorage.setItem("loadlink-vehicle-submission-id", submissionIdRef.current);
    } catch {
      submissionIdRef.current ||= createSafeRandomId();
    }
    finally { setDraftHydrated(true); }
  }, [resumeDraft, authReady, signedIn]);

  useEffect(() => {
    if (!listingFlowOpen || !vehicleCategory || !draftHydrated || !signedIn || !identitySubmissionReady(accountIdentity,"full")) return;
    const draft = { updatedAt: Date.now(), entryMode: entryMode || "vehicle", sellerType, vehicleCategory, vehicleSubtype, year, brand, modelName, modelConfirmed, title, city, bodyType, transmission, fuelType, axleConfiguration, registrationNumber, vin, engineNumber, odometerKm, previousOwners, condition, serviceHistory, engineCondition, tyreCondition, accidentHistory, lastServiceDate, roadworthyStatus, fuelUseL100, gvmKg, payloadKg, rate, offerMode, rentalRate, rentalPeriod, specA, specB, specC, specD, description, confirmOwnership, confirmAccuracy, selectedPlan, packageType, submissionId: submissionIdRef.current || "" };
    const persist = () => {
      try {
        if (!listingSubmittedRef.current && localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY) === draftOwnerRef.current && activeVehicleDraftMode() === (entryMode || (vehicleCategory==="mobile_unit"?"mobile-unit":"vehicle")) && localStorage.getItem("loadlink-vehicle-submission-id") === submissionIdRef.current) {
          localStorage.setItem("loadlink-vehicle-draft-v1", JSON.stringify(draft));
          markVehicleDraftActiveInTab(draftOwnerRef.current);
        }
      } catch {}
    };
    const timer = window.setTimeout(persist, 150);
    window.addEventListener("pagehide", persist);
    return () => { window.clearTimeout(timer); window.removeEventListener("pagehide", persist); persist(); };
  }, [draftHydrated, signedIn, identitySubmissionReady(accountIdentity,"full"), sellerType, vehicleCategory, vehicleSubtype, year, brand, modelName, modelConfirmed, title, city, bodyType, transmission, fuelType, axleConfiguration, registrationNumber, vin, engineNumber, odometerKm, previousOwners, condition, serviceHistory, engineCondition, tyreCondition, accidentHistory, lastServiceDate, roadworthyStatus, fuelUseL100, gvmKg, payloadKg, rate, offerMode, rentalRate, rentalPeriod, specA, specB, specC, specD, description, confirmOwnership, confirmAccuracy, selectedPlan, packageType]);

  useEffect(() => {
    if (vehicleCategory !== "truck" || !brand || !modelName) { setReferenceImage(null); return; }
    const reference = findTruckReference(brand, modelName);
    setReferenceImage(reference ? truckReferenceResponse(reference, year) as ReferenceImage : null);
    setImageLoading(false);
  }, [brand, modelName, vehicleCategory, year]);

  useEffect(() => {
    if (vehicleCategory !== "bakkie_van" || !brand.trim() || !modelName.trim() || (lightCommercialYearStatus && !lightCommercialYearStatus.valid)) {
      setLightCommercialPhotos([]); setLightCommercialPhotoLoading(false); setLightCommercialPhotoUnavailable(false); return;
    }
    const stored = storedLightCommercialPhotos(brand, modelName, year, bodyType);
    if (stored.length) {
      setLightCommercialPhotos(stored); setLightCommercialPhotoLoading(false); setLightCommercialPhotoUnavailable(false); return;
    }
    setLightCommercialPhotos([]);
    setLightCommercialPhotoLoading(true);
    setLightCommercialPhotoUnavailable(false);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const query = new URLSearchParams({make:brand.trim(), model:modelName.trim(), year:String(year), body:bodyType, kind:"bakkie_van", v:"4"});
        const response = await fetch(`/api/light-commercial-reference?${query}`, {signal:AbortSignal.any([controller.signal, AbortSignal.timeout(12000)])});
        if(!response.ok) throw new Error("reference lookup failed");
        const data = await response.json() as {photos?:LightCommercialPhoto[]};
        if(controller.signal.aborted) return;
        setLightCommercialPhotos(data.photos || []);
        setLightCommercialPhotoUnavailable(!(data.photos || []).length);
      } catch {
        if(!controller.signal.aborted) {setLightCommercialPhotos([]);setLightCommercialPhotoUnavailable(true);}
      } finally {if(!controller.signal.aborted) setLightCommercialPhotoLoading(false);}
    },420);
    return () => {window.clearTimeout(timer);controller.abort();};
  }, [vehicleCategory,brand,modelName,year,bodyType,lightCommercialYearStatus]);


  useEffect(() => {
    if(vehicleCategory!=="truck" || !brand.trim() || !modelName.trim() || !selectedModel || referenceImage?.imageUrl || curatedModelPhoto){
      setTruckYearPhotos([]);setTruckPhotoUnavailable(false);setImageLoading(false);return;
    }
    const controller=new AbortController();
    setImageLoading(true);setTruckPhotoUnavailable(false);setTruckYearPhotos([]);
    const timer=window.setTimeout(async ()=>{
      try{
        const params=new URLSearchParams({make:brand.trim(),model:modelName.trim(),year:String(year),kind:"truck",v:"3"});
        const response=await fetch(`/api/light-commercial-reference?${params}`,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
        if(!response.ok)throw new Error("Unable to load model references");
        const data=await response.json() as {photos?:LightCommercialPhoto[]};
        if(controller.signal.aborted)return;
        setTruckYearPhotos(data.photos||[]);
        setTruckPhotoUnavailable(!(data.photos||[]).length);
      }catch{if(!controller.signal.aborted){setTruckYearPhotos([]);setTruckPhotoUnavailable(true);}}
      finally{if(!controller.signal.aborted)setImageLoading(false);}
    },400);
    return ()=>{window.clearTimeout(timer);controller.abort();};
  },[vehicleCategory,brand,modelName,year,selectedModel,referenceImage?.imageUrl,curatedModelPhoto]);

  function choosePlan(plan: BusinessPlanId) {
    setSelectedPlan(plan);
    setPackageType(plan);
    // A Dealer package does not make an independent owner a dealership.
    setMessage("");
    requestAnimationFrame(() => document.getElementById("vehicle-type")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  function chooseCategory(category: VehicleCategory) {
    setVehicleCategory(category);
    setVehicleSubtype("");
    setBodyType(category === "truck" ? "Tractor unit / horse" : "");
    setBrand(""); setModelName(""); setModelConfirmed(false); setReferenceImage(null);
    setTransmission(category === "trailer" ? "Not applicable" : "");
    setFuelType(category === "trailer" ? "Not applicable" : "");
    setAxleConfiguration(""); setTitle(""); setMessage("");
    setCondition("");
    setServiceHistory("Not specified");
    setEngineCondition(category === "trailer" ? "Not applicable" : "Not assessed");
    setTyreCondition("Not assessed");
    setAccidentHistory("Not disclosed");
  }

  function selectTruckModel(name: string) {
    setModelName(name);
    setModelConfirmed(false);
    const reference = findTruckReference(brand, name);
    const catalogue = getTruckModel(brand, name, year);
    // Autofill only a confirmed reference value or a unique model-family option.
    // Never infer the exact engine, GVM or payload from a model-family name.
    setTransmission(reference?.verified_transmission || (catalogue?.transmissions.length === 1 ? catalogue.transmissions[0] : ""));
    setFuelType(reference?.verified_fuel || (catalogue?.fuels.length === 1 ? catalogue.fuels[0] : ""));
    setAxleConfiguration(reference?.axle_options.length === 1 ? reference.axle_options[0] : catalogue?.axleConfigurations.length === 1 ? catalogue.axleConfigurations[0] : "");
  }

  function confirmSelectedModel() {
    if (!selectedModel) { setMessage("Choose a valid year, truck brand and model first."); return; }
    setTitle(`${year} ${brand} ${modelName}`);
    const reference = findTruckReference(brand, modelName);
    setTransmission(reference?.verified_transmission || (selectedModel.transmissions.length === 1 ? selectedModel.transmissions[0] : ""));
    setFuelType(reference?.verified_fuel || (selectedModel.fuels.length === 1 ? selectedModel.fuels[0] : ""));
    setAxleConfiguration(reference?.axle_options.length === 1 ? reference.axle_options[0] : selectedModel.axleConfigurations.length === 1 ? selectedModel.axleConfigurations[0] : "");
    setModelConfirmed(true);
    setMessage("");
  }

  function selectLightCommercialModel(name: string) {
    const previous = getLightCommercialModelPrefill(brand, modelName, year);
    const suggested = getLightCommercialModelPrefill(brand, name, year);
    setModelName(name);
    setModelConfirmed(false);
    // Recalculate only fields that are empty or that we previously auto-filled;
    // preserve a different value deliberately entered by the seller.
    setFuelType(current => !current || current === previous?.fuelType ? suggested?.fuelType || "" : current);
    setBodyType(current => !current || current === previous?.bodyType ? suggested?.bodyType || "" : current);
  }

  function confirmBakkieVanModel() {
    if (year < 2009 || year > new Date().getFullYear()) { setMessage("Select a model year from 2009 to the current year."); return; }
    if (lightCommercialYearStatus && !lightCommercialYearStatus.valid) { setMessage(`The ${brand} ${lightCommercialYearStatus.model} is not listed for ${year}. Check the year or exact model variant before continuing.`); return; }
    const supported = getLightCommercialModelPrefill(brand, modelName, year);
    if (!brand.trim() || !modelName.trim() || !(bodyType || supported?.bodyType || "").trim()) {
      setMessage("Enter the make, model and body type as shown on the papers."); return;
    }
    if (!bodyType && supported?.bodyType) setBodyType(supported.bodyType);
    if (!fuelType && supported?.fuelType) setFuelType(supported.fuelType);
    setTitle(`${year} ${brand.trim()} ${modelName.trim()}`);
    setModelConfirmed(true);
    setMessage("");
  }

  async function handleVehiclePhotos(event: ChangeEvent<HTMLInputElement>) {
    const max = packageType === "dealer" ? 30 : packageType === "pro" ? 10 : 2;
    const allSelected = Array.from(event.target.files ?? []) as File[];
    event.target.value = "";
    if (!allSelected.length) return;
    const remaining = Math.max(0, max - vehiclePhotos.length);
    if (!remaining) {
      setMessage(`All ${max} photo slots are already filled. Remove one to add a different photo.`);
      return;
    }
    const candidates = allSelected.slice(0, remaining);
    const selectionVersion = ++photoSelectionVersionRef.current;
    setMessage("");
    setPreparingVehiclePhotos(true);
    const preparedFiles: File[] = [];
    const preparedPreviews: string[] = [];
    const failures: string[] = [];
    try {
      for (let index = 0; index < candidates.length; index++) {
        const source = candidates[index];
        const validation = validateImageFile(source, source.name || `Vehicle photo ${index + 1}`);
        if (validation) { failures.push(validation); continue; }
        try {
          setVehiclePhotoProgress(`Preparing photo ${vehiclePhotos.length + index + 1} of ${max}…`);
          // Photo quality checks are advisory and must never discard a valid upload.
          // Avoid a second full-resolution decode on mobile photo-picker return.
          const prepared = await prepareImageFileForForm(source, {
            maxWidth: 1200, maxHeight: 1200, quality: 0.72,
            namePrefix: `loadlink-vehicle-${vehiclePhotos.length + index + 1}`,
          });
          preparedFiles.push(prepared.file);
          preparedPreviews.push(prepared.previewUrl);
          await saveVehiclePhotoDraft(draftOwnerRef.current,currentSubmissionId(),[...vehiclePhotos,...preparedFiles]);
        } catch (error) {
          failures.push(readableUploadError(error, `Photo ${index + 1} could not be prepared.`));
        }
        await new Promise(resolve => window.setTimeout(resolve, 15));
      }
      if (selectionVersion !== photoSelectionVersionRef.current) {
        preparedPreviews.forEach(revokePreviewUrl);
        return;
      }
      if (preparedFiles.length) {
        const combined = [...vehiclePhotos, ...preparedFiles];
        const combinedPreviews = [...vehiclePreviews, ...preparedPreviews];
        vehiclePreviewUrlsRef.current = combinedPreviews;
        setVehiclePhotos(combined);
        setVehiclePreviews(combinedPreviews);
        // Private, local recovery: never includes identity documents or face evidence.
        const saved = await saveVehiclePhotoDraft(draftOwnerRef.current, currentSubmissionId(), combined);
        setPhotoRecoveryNotice(saved
          ? "Vehicle photos saved on this device in case your browser reloads."
          : "Photos are selected, but this browser could not save a recovery copy. Keep this tab open until submission.");
      }
      if (allSelected.length > remaining) {
        failures.push(`Only ${remaining} more photo${remaining === 1 ? "" : "s"} fit your current plan.`);
        setPhotoLimitToast(true);
      }
      if (failures.length) setMessage(failures.join(" · ").slice(0, 450));
    } finally {
      setPreparingVehiclePhotos(false);
      setVehiclePhotoProgress("");
    }
  }

  function removeVehiclePhoto(index: number) {
    photoSelectionVersionRef.current++;
    const preview = vehiclePreviews[index];
    const nextFiles = vehiclePhotos.filter((_, i) => i !== index);
    const nextPreviews = vehiclePreviews.filter((_, i) => i !== index);
    setVehiclePhotos(nextFiles);
    setVehiclePreviews(nextPreviews);
    vehiclePreviewUrlsRef.current = nextPreviews;
    if (preview) revokePreviewUrl(preview);
    void saveVehiclePhotoDraft(draftOwnerRef.current, currentSubmissionId(), nextFiles);
  }

  useEffect(() => {
    // Safari can discard the page after opening its camera/photo picker.
    // Restore only the same account's photos for a resumed listing; ID/face data
    // is never cached here and still requires explicit selection/consent.
    if (!draftHydrated || !signedIn || !restoringDraftPhotos) return;
    const ownerId = draftOwnerRef.current, id = submissionIdRef.current;
    if (!ownerId || !id) return;
    let alive = true;
    const selectionVersion = photoSelectionVersionRef.current;
    void restoreVehiclePhotoDraft(ownerId, id).then(files => {
      if (!alive || selectionVersion !== photoSelectionVersionRef.current || !files.length) return;
      if (vehiclePreviewUrlsRef.current.length) return;
      const urls = files.map(file => URL.createObjectURL(file));
      vehiclePreviewUrlsRef.current = urls;
      setVehiclePhotos(files);
      setVehiclePreviews(urls);
      setPhotoRecoveryNotice(`Restored ${files.length} vehicle photo${files.length === 1 ? "" : "s"} from this device. Please reselect identity documents if your browser restarted.`);
    });
    return () => { alive = false; };
  }, [draftHydrated, signedIn, restoringDraftPhotos]);

  useEffect(() => () => {
    vehiclePreviewUrlsRef.current.forEach(revokePreviewUrl);
  }, []);

  function currentSubmissionId() {
    if (!submissionIdRef.current) {
      submissionIdRef.current = createSafeRandomId();
      try { localStorage.setItem("loadlink-vehicle-submission-id", submissionIdRef.current); } catch {}
    }
    return submissionIdRef.current;
  }

  function setDocument(key: keyof VerificationFiles, file: File | null) { setDocuments((current) => ({ ...current, [key]: file })); }

  async function uploadVehiclePhoto(file: File, userId: string, submissionId: string, index: number) {
    const contentType = inferUploadContentType(file);
    const path = `${userId}/vehicles/${submissionId}/${index}.${imageExtension(contentType)}`;
    await withTransientRetry(async () => {
      const result = await supabase.storage.from("job-photos").upload(path, file, {
        cacheControl: "3600",
        contentType,
        upsert: true,
      });
      if (result.error) throw result.error;
    });
    const publicUrl = supabase.storage.from("job-photos").getPublicUrl(path).data.publicUrl;
    if (!publicUrl) throw new Error("The uploaded vehicle photo URL could not be created.");
    return publicUrl;
  }

  async function uploadVerificationDocument(file: File, userId: string, folder: string, label: string) {
    if (file.size > 10 * 1024 * 1024) throw new Error(`${label} must be smaller than 10 MB.`);
    const extension = safeFileName(file.name);
    const path = `${userId}/${folder}/${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${extension}`;
    await withTransientRetry(async () => {
      const result = await supabase.storage.from("vehicle-verification").upload(path, file, {
        cacheControl: "3600",
        contentType: inferUploadContentType(file),
        upsert: true,
      });
      if (result.error) throw result.error;
    });
    return path;
  }

  function validateBeforeSubmit() {
    if (!vehicleCategory) return "Choose a truck, bakkie or van, trailer, or mobile unit.";
    if (vehicleCategory === "truck") {
      if (!modelConfirmed || !selectedModel) return "Confirm the exact truck model before continuing.";
      if (!transmissionCheck?.valid) return transmissionCheck?.message || "Choose a valid gearbox.";
    } else if (vehicleCategory === "bakkie_van") {
      if (year < 2009 || year > new Date().getFullYear()) return "Bakkie and van listings support model years from 2009 onwards.";
      if (lightCommercialYearStatus && !lightCommercialYearStatus.valid) return "This model is not listed for the selected year. Check the registration year and model variant.";
      if (!brand.trim() || !modelName.trim() || !bodyType.trim() || !modelConfirmed) return "Enter make, model and body type, then confirm the vehicle details.";
    } else {
      if (!vehicleSubtype) return `Choose the ${vehicleCategory === "trailer" ? "trailer" : "mobile unit"} type.`;
      if (!brand.trim() || !modelName.trim()) return "Enter the make and model.";
    }
    if (!title.trim() || !postedBy.trim() || !description.trim()) return "Complete all required vehicle and listing fields.";
    if (offerMode !== "poa" && !rate.trim()) return offerMode === "rental" ? "Enter the advertised rental rate." : "Enter the advertised sale price.";
    if (offerMode === "sale_or_rental" && !rentalRate.trim()) return "Enter the advertised rental rate as well as the sale price.";
    const registrationError=validateVehicleRegistration(registrationNumber);
    if(registrationError)return registrationError;
    const vinError=validateVehicleVin(vin,year,vehicleCategory);
    if(vinError)return vinError;
    const engineError=validateEngineNumber(engineNumber);
    if(engineError)return engineError;
    if(fuelType==="Other (specify)"||axleConfiguration==="Other (specify)")return "Specify the actual fuel type or axle configuration before continuing.";
    const measurementsError=validateVehicleMeasurements({odometerKm,previousOwners,gvmKg,payloadKg,rate,rentalRate,offerMode});
    if(measurementsError)return measurementsError;
    if (!odometerKm || Number(odometerKm) < 0) return "Enter a valid mileage or usage reading.";
    if (!isValidSouthAfricanPhone(contactNumber)) return "Enter a valid South African contact number.";
    if (whatsappNumber && !isValidSouthAfricanPhone(whatsappNumber)) return "Enter a valid WhatsApp number or leave it blank.";
    if (preparingVehiclePhotos) return "Wait for the selected photos to finish preparing.";
    const blocking = smartChecks.find(item=>item.level==="warning");
    if (blocking) return blocking.message;
    if (sellerType === "dealership" && packageType === "dealer" && vehiclePhotos.length < 10) return "Dealer listings require at least 10 clear photos. Your Dealer package supports up to 30.";
    if (vehiclePhotos.length < 2) return "Upload at least two clear photos of the actual vehicle or unit.";
    if(!identitySubmissionReady(accountIdentity,"full"))return "Submit your identity documents before submitting this vehicle.";
    if (!documents.registrationPaper || !documents.ownershipProof) return "Upload the registration paper and proof of ownership or authority to list.";
    if(!identitySubmissionReady(accountIdentity,"full")&&sellerType==="private"&&(!sellerFaceMode||(sellerFaceMode==="camera"&&!sellerFaceEvidence)))
      return "Complete the guided owner camera check or request private staff identity review.";
    if(!identitySubmissionReady(accountIdentity,"full")&&sellerType==="private"&&!sellerFaceConsentAt)return "Agree to the private seller identity verification before submitting.";
    if (transmissionCheck?.requiresModificationProof && !documents.modificationProof) return "Upload gearbox conversion or engineering paperwork.";
    if (sellerType === "dealership" && !dealerPost) {
      if (!dealershipName.trim() || !companyRegistrationNumber.trim() || !taxNumber.trim()) return "Enter the dealership and registration information.";
      if (!documents.companyRegistration || !documents.taxDocument || !documents.businessAddress || !documents.representativeAuthority) return "Upload the dealership verification documents.";
    }
    if (!confirmOwnership || !confirmAccuracy) return "Confirm ownership authority and the accuracy of the information.";
    return "";
  }

  async function submitPreliminaryVehicleReview(userId:string) {
    const token=currentSubmissionId();
    const folder=token,photoUrls:string[]=[];
    for(let i=0;i<vehiclePhotos.length;i++)photoUrls.push(await uploadVehiclePhoto(vehiclePhotos[i],userId,folder,i));
    const idPath=null;
    const registrationPath=await uploadVerificationDocument(documents.registrationPaper!,userId,folder,"Vehicle registration paper");
    const ownershipPath=await uploadVerificationDocument(documents.ownershipProof!,userId,folder,"Proof of ownership");
    const facePortraitPath=sellerType==="private"&&sellerFaceMode==="camera"&&sellerFaceEvidence?
      await uploadVerificationDocument(sellerFaceEvidence.portrait,userId,folder,"Private seller face portrait"):null;
    const faceVideoPath=sellerType==="private"&&sellerFaceMode==="camera"&&sellerFaceEvidence?
      await uploadVerificationDocument(sellerFaceEvidence.video,userId,folder,"Private seller guided video"):null;
    const payload={
      sellerType,category:vehicleCategory,brand,model:modelName,year,condition,mileage:odometerKm,
      title:title.trim(),location:city,registration:registrationNumber.trim(),vin:vin.trim(),
      description:description.trim(),price:rate,offerMode,photoCount:photoUrls.length,
      engineCondition,tyreCondition,accidentHistory,lastServiceDate,roadworthyStatus,serviceHistory,
      selectedPlan,packageType,submittedFor:"preliminary identity and vehicle document review"
    };
    const {error}=await supabase.from("vehicle_prelisting_reviews").insert({
      user_id:userId,request_token:token,title:title.trim(),payload,photo_urls:photoUrls,
      id_document_path:idPath,registration_document_path:registrationPath,ownership_document_path:ownershipPath,
      face_portrait_path:facePortraitPath,face_video_path:faceVideoPath,
      face_mode:sellerType==="private"?sellerFaceMode||"manual":"manual",
      face_consent_at:sellerType==="private"?sellerFaceConsentAt:null,seller_type:sellerType
    });
    if(error){
      if(error.code!=="23505")throw error;
      const prior=await supabase.from("vehicle_prelisting_reviews").select("id").eq("user_id",userId).eq("request_token",token).maybeSingle();
      if(prior.error||!prior.data?.id)throw error;
    }
    setPreReviewSubmitted(true);setMessage("");
    window.dispatchEvent(new Event("loadlink-account-state-changed"));
  }

  async function submitVehicle(event: FormEvent) {
    event.preventDefault();
    if (submitLockRef.current || saving || preparingVehiclePhotos || preReviewSubmitted) return;
    setMessage("");
    const validationMessage = validateBeforeSubmit();
    if (validationMessage) { setMessage(validationMessage); return; }
    submitLockRef.current = true;
    setSaving(true);
    let createdListingId = "";
    let createdOwnerKey = "";
    let createdThisAttempt = false;
    try {
      const user = await getFreshAuthenticatedUser();
      if (!user) throw new Error("Your sign-in session could not be confirmed.");
      await requireVerifiedContacts([contactNumber,whatsappNumber],true);
      const identity=await getMyIdentityAccess();if(!identitySubmissionReady(identity,"full")){setAccountIdentity(identity);return;}
      if(!dealerPost&&whatsappNumber&&whatsappNumber!==contactNumber){setMessage("Use your saved contact number for WhatsApp enquiries.");return;}
      if(!dealerPost&&!identity.contactLocked){await supabase.rpc("loadlink_save_identity_contact",{p_phone:contactNumber.trim()}).then(({error})=>{if(error)throw error;});setAccountIdentity(await getMyIdentityAccess());}
      const intelligence = await getLoadLinkIntelligence();
      const effectivePackage: "standard"|"pro"|"dealer" = intelligence.capabilities.can_post_vehicle
        && intelligence.plan === "dealer" ? "dealer"
        : intelligence.capabilities.can_post_vehicle && intelligence.plan === "pro" ? "pro" : "standard";
      const standardAccess = !intelligence.capabilities.can_post_vehicle ? await getVehicleListingAccess() : null;
      if (!intelligence.capabilities.can_post_vehicle && !(standardAccess?.allowed && standardAccess.plan === "manual")) {
        if (["blocked","suspended"].includes(intelligence.account_status)) throw new Error(intelligence.account_reason || "You cannot post while this account is restricted.");
        if (intelligence.plan_state === "under_review") {
          await submitPreliminaryVehicleReview(user.id);
          return;
        }
        if (intelligence.plan === "dealer" && !intelligence.dealer_ready) throw new Error("Complete your seller setup or dealership verification before publishing vehicles.");
        if (["approved_for_payment","payment_pending"].includes(String(intelligence.plan_state))) throw new Error("Complete your approved plan payment before publishing a vehicle.");
        throw new Error("Standard requires R14 paid daily listing access. Visit Packages to purchase access, or upgrade to Pro or Dealer.");
      }
      const preflight = await supabase.rpc("loadlink_vehicle_preflight",{
        p_vin:normalizeVehicleIdentity(vin),p_registration:registrationNumber.trim().toUpperCase()
      });
      if(preflight.error) throw preflight.error;
      const pre = preflight.data as {owned_duplicate?:boolean;monthly_used?:number;monthly_limit?:number|null;photo_limit?:number} | null;
      if(pre?.owned_duplicate) throw new Error("This vehicle is already listed on your account. Edit the existing listing instead.");
      if(pre?.monthly_limit!==null&&pre?.monthly_limit!==undefined&&Number(pre.monthly_used||0)>=pre.monthly_limit) {
        setMonthlyLimitNotice({limit:pre.monthly_limit,used:Number(pre.monthly_used||0)});
        return;
      }
      if(pre?.photo_limit && vehiclePhotos.length>pre.photo_limit)throw new Error(`Your package allows ${pre.photo_limit} photos per listing.`);
      const submissionId = currentSubmissionId();
      const ownerKey = getAccountOwnerKey(user.id); createdOwnerKey = ownerKey;
      const folder = submissionId;
      const photoUrls: string[] = [];
      for (let index = 0; index < vehiclePhotos.length; index += 1) {
        photoUrls.push(await uploadVehiclePhoto(vehiclePhotos[index], user.id, submissionId, index));
      }

      const idPath = null;
      const licencePath = documents.driverLicence ? await uploadVerificationDocument(documents.driverLicence, user.id, folder, "Driver's licence") : null;
      const registrationPath = await uploadVerificationDocument(documents.registrationPaper!, user.id, folder, "Vehicle registration paper");
      const ownershipPath = await uploadVerificationDocument(documents.ownershipProof!, user.id, folder, "Proof of ownership");
      const roadworthyPath = documents.roadworthy ? await uploadVerificationDocument(documents.roadworthy, user.id, folder, "Roadworthy certificate") : null;
      const operatingLicencePath = documents.operatingLicence ? await uploadVerificationDocument(documents.operatingLicence, user.id, folder, "Operating licence") : null;
      const modificationProofPath = documents.modificationProof ? await uploadVerificationDocument(documents.modificationProof, user.id, folder, "Modification paperwork") : null;
      const companyRegistrationPath = sellerType === "dealership" && !dealerPost && documents.companyRegistration ? await uploadVerificationDocument(documents.companyRegistration, user.id, folder, "Company registration") : null;
      const taxDocumentPath = sellerType === "dealership" && !dealerPost && documents.taxDocument ? await uploadVerificationDocument(documents.taxDocument, user.id, folder, "Tax document") : null;
      const businessAddressPath = sellerType === "dealership" && !dealerPost && documents.businessAddress ? await uploadVerificationDocument(documents.businessAddress, user.id, folder, "Business address proof") : null;
      const representativeAuthorityPath = sellerType === "dealership" && !dealerPost && documents.representativeAuthority ? await uploadVerificationDocument(documents.representativeAuthority, user.id, folder, "Representative authority") : null;

      const label = categoryLabel(vehicleCategory!);
      const subtype = vehicleCategory === "truck" || vehicleCategory === "bakkie_van" ? bodyType : vehicleSubtype;
      const displayRate = offerMode === "poa" ? "POA" : offerMode === "rental" ? `${formatListingRate(rate)} / ${rentalPeriod}` : formatListingRate(rate);
      const storedDescription = [
        `Listing type: ${label}`,
        `Vehicle subtype: ${subtype}`,
        `Offer: ${offerLabel(offerMode)}`,
        offerMode === "sale" || offerMode === "sale_or_rental" ? `Sale price: ${formatListingRate(rate)}` : "",
        offerMode === "rental" ? `Rental rate: ${formatListingRate(rate)} / ${rentalPeriod}` : "",
        offerMode === "sale_or_rental" && rentalRate ? `Rental rate: ${formatListingRate(rentalRate)} / ${rentalPeriod}` : "",
        `Year: ${year}`,
        `Make: ${brand.trim()}`,
        `Model: ${modelName.trim()}`,
        `Mileage: ${Number(odometerKm).toLocaleString("en-ZA")} km`,
        previousOwners ? `Previous owners: ${previousOwners}` : "",
        `Engine and gearbox condition: ${engineCondition}`,
        `Tyre condition: ${tyreCondition}`,
        `Accident / damage history: ${accidentHistory}`,
        lastServiceDate ? `Last service date: ${lastServiceDate}` : "",
        `Roadworthy evidence: ${roadworthyStatus}`,
        fuelUseL100 ? `Fuel consumption (L/100 km): ${fuelUseL100}` : "",
        transmission ? `Transmission: ${transmission}` : "",
        fuelType ? `Fuel: ${fuelType}` : "",
        axleConfiguration ? `Axle configuration: ${axleConfiguration}` : "",
        `Condition: ${condition}`,
        `Service history: ${serviceHistory}`,
        gvmKg ? `GVM: ${Number(gvmKg).toLocaleString("en-ZA")} kg` : "",
        payloadKg ? `Payload: ${Number(payloadKg).toLocaleString("en-ZA")} kg` : "",
        specA.trim() ? `${specSchema[0][0]}: ${specA.trim()}` : "",
        specB.trim() ? `${specSchema[1][0]}: ${specB.trim()}` : "",
        specC.trim() ? `${specSchema[2][0]}: ${specC.trim()}` : "",
        specD.trim() ? `${specSchema[3][0]}: ${specD.trim()}` : "",
        `Seller: ${sellerType === "dealership" ? dealershipName || postedBy : postedBy}`,
        "",
        "Description:",
        description.trim(),
      ].filter(Boolean).join("\n");

      const listingPayload = {
        title: title.trim(), city,
        vehicle_group: vehicleCategory === "mobile_unit" ? "Mobile Units" : vehicleCategory === "bakkie_van" ? "Vehicles" : "Trucks / Trailers",
        rate: displayRate, posted_by: postedBy.trim(), contact_number: contactNumber.trim(), whatsapp_number: whatsappNumber.trim(),
        description: storedDescription, photos: photoUrls,
        // Published tier must come from the verified server entitlement, never
        // from the package tab the seller clicked before payment/approval.
        sponsored: effectivePackage === "pro" || effectivePackage === "dealer", package_type: effectivePackage,
        listing_kind: "vehicle", display_tier: effectivePackage === "dealer" ? 4 : effectivePackage === "pro" ? 3 : 1,
        stock_status: "available", dealership_id: dealershipId || null, owner_key: ownerKey, user_id: user.id,
        vehicle_year:year,brand:brand.trim(),model:modelName.trim(),body_type:bodyType||subtype,
        condition,service_history:serviceHistory,previous_owners:previousOwners?Number(previousOwners):null,
        odometer_km:Number(odometerKm),fuel_type:fuelType||null,transmission:transmission||null,
        price_amount:(offerMode==="sale"||offerMode==="sale_or_rental")&&Number(String(rate).replace(/[^0-9.]/g,""))>0?Number(String(rate).replace(/[^0-9.]/g,"")):null,
        status: "active", moderation_status: "pending", client_request_id: submissionId,
      };

      createdListingId = await submitListingDirect(listingPayload, user.id, submissionId);
      createdThisAttempt = Boolean(createdListingId);
      if (!createdListingId) throw new Error("The vehicle listing could not be created.");
      const listingId = createdListingId;

      if (vehicleCategory === "truck" || vehicleCategory === "bakkie_van") {
        const detailsResult = await supabase.from("truck_listing_details").upsert({
          listing_id: listingId, user_id: user.id, vehicle_year: year, brand, model: modelName, body_type: bodyType,
          transmission, fuel_type: fuelType, axle_configuration: axleConfiguration,
          registration_number: registrationNumber.trim().toUpperCase(), vin: normalizeVehicleIdentity(vin), engine_number: engineNumber.trim().toUpperCase(),
          odometer_km: Number(odometerKm), gvm_kg: gvmKg ? Number(gvmKg) : null, payload_kg: payloadKg ? Number(payloadKg) : null,
          reference_image_url: curatedModelPhoto?.src || referenceImage?.imageUrl || (vehicleCategory==="truck"?truckYearPhotos[0]?.url:lightCommercialPhotos[0]?.url) || null, reference_image_source: referenceImage?.sourceUrl || null,
          factory_transmissions: selectedModel?.transmissions || [], specification_status: transmissionCheck?.requiresModificationProof ? "modified_pending_review" : "catalogue_match",
        }, { onConflict: "listing_id" });
        if (detailsResult.error) throw detailsResult.error;
      }

      const facePortraitPath=sellerType==="private"&&sellerFaceMode==="camera"&&sellerFaceEvidence?
        await uploadVerificationDocument(sellerFaceEvidence.portrait,user.id,folder,"Private seller face portrait"):null;
      const faceVideoPath=sellerType==="private"&&sellerFaceMode==="camera"&&sellerFaceEvidence?
        await uploadVerificationDocument(sellerFaceEvidence.video,user.id,folder,"Private seller guided video"):null;
      const verificationResult = await supabase.from("vehicle_verifications").upsert({
        listing_id: listingId, user_id: user.id, id_document_path: idPath, licence_document_path: licencePath,
        registration_document_path: registrationPath, ownership_document_path: ownershipPath, roadworthy_document_path: roadworthyPath,
        operating_licence_document_path: operatingLicencePath, modification_document_path: modificationProofPath,
        dealership_application: sellerType === "dealership" && !dealerPost,
        dealership_name: sellerType === "dealership" ? dealershipName.trim() : null,
        company_registration_number: sellerType === "dealership" && !dealerPost ? companyRegistrationNumber.trim().toUpperCase() : null,
        tax_number: sellerType === "dealership" && !dealerPost ? taxNumber.trim().toUpperCase() : null,
        company_registration_document_path: companyRegistrationPath, tax_document_path: taxDocumentPath,
        business_address_document_path: businessAddressPath, representative_authority_document_path: representativeAuthorityPath,
        face_portrait_path:facePortraitPath,face_video_path:faceVideoPath,face_review_mode:sellerType==="private"?sellerFaceMode||"manual":"manual",
        face_consent_at:sellerType==="private"?sellerFaceConsentAt:null,status:"pending",
      }, { onConflict: "listing_id" });
      if (verificationResult.error) throw verificationResult.error;

      const owned = getOwnedJobKeys(); owned[listingId] = ownerKey; setOwnedJobKeys(owned);
      window.dispatchEvent(new Event("loadlink-account-state-changed"));
      await recordUserActivity("vehicle_listing_posted", { entityType: "listing", entityId: listingId, metadata: { title: title.trim(), category: vehicleCategory, dealershipId: dealershipId || null } }).catch(() => undefined);
      listingSubmittedRef.current = true;
      await syncAccountState().catch(() => undefined);
      clearVehicleDraft();
      void clearVehiclePhotoDraft(user.id, folder);
      submissionIdRef.current = createSafeRandomId();
      if (requestBoost) {
        // An opt-in request generates a manual R14 payment reference. The boost
        // is NOT activated until payment is confirmed by the existing backend.
        const boost = await supabase.from("job_boosts").insert({
          listing_id: listingId, user_id: user.id,
          amount_cents: 1400, currency: "ZAR", status: "pending_payment",
          metadata: { listing_type: "vehicle", source: "vehicle_posting_flow" },
        }).select("payment_reference").single();
        if (boost.error) {
          setBoostRequestNotice("Your listing was submitted, but its optional promotion request could not be created. You can still manage the listing in My Posts.");
        } else {
          setBoostRequestNotice(`Promotion requested. R14 payment reference: ${boost.data?.payment_reference || "Check your notifications"}. It activates only after payment is confirmed.`);
        }
      }
      setSubmittedListingId(listingId); requestEmailOptIn();
      setSubmissionSuccess(true);
    } catch (error) {
      if (createdListingId && createdThisAttempt) {
        try { await supabase.rpc("delete_my_listing", { p_listing_id: createdListingId, p_owner_key: createdOwnerKey }); } catch {}
      }
      setMessage(postingErrorMessage(error, readableUploadError(error, "The vehicle listing could not be submitted.")));
    } finally {
      submitLockRef.current = false;
      setSaving(false);
    }
  }

  const surface = darkMode ? "border-white/12 bg-[#101010] text-white" : "border-black/10 bg-white text-[#151515]";
  const muted = darkMode ? "text-white/55" : "text-black/55";
  const inputClass = `block h-12 w-full min-w-0 max-w-full rounded-lg border px-3.5 text-base font-medium outline-none focus:border-[#f6b800] ${darkMode ? "border-white/20 bg-[#171717] text-white placeholder:text-white/35" : "border-black/15 bg-white text-[#151515] placeholder:text-black/40"}`;
  const textAreaClass = `${inputClass} min-h-32 py-4`;
  const categoryChosen = Boolean(vehicleCategory);
  const detailsReady = vehicleCategory === "truck" || vehicleCategory === "bakkie_van" ? modelConfirmed : Boolean(vehicleSubtype && brand.trim() && modelName.trim());
  const activeWizardStep = detailsReady ? wizardStep : 0;
  useEffect(() => { if (draftHydrated && !detailsReady && wizardStep !== 0) setWizardStep(0); }, [draftHydrated, detailsReady, wizardStep]);

  return (
    <main className={`min-h-screen transition-colors ${darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black"}`}>
      {boostRequestNotice ? <div role="status" className="fixed inset-x-4 top-4 z-[9999] mx-auto max-w-xl rounded-2xl border border-[#f6b800]/40 bg-[#131313] px-5 py-4 text-sm font-semibold text-white shadow-xl"><button type="button" onClick={() => setBoostRequestNotice("")} className="float-right ml-2 text-[#f6b800]">Close</button>{boostRequestNotice}</div> : null}
      {monthlyLimitNotice ? <div className="fixed inset-x-3 bottom-[max(16px,env(safe-area-inset-bottom))] z-[12000] mx-auto max-w-md" role="status" aria-live="polite"><div className={`rounded-2xl border p-5 shadow-xl ${darkMode?"border-white/15 bg-[#141414] text-white":"border-black/10 bg-white text-black"}`}><h2 className="text-lg font-bold">Monthly listing limit reached</h2><p className="mt-2 text-sm leading-6">Your current package allows {monthlyLimitNotice.limit} new vehicle listings per month. You have used {monthlyLimitNotice.used}. {monthlyLimitNotice.limit <= 5 ? "Pro allows up to 10 new listings per month." : "The Dealer package offers unlimited new listings, subject to verification."}</p><p className="mt-2 text-xs">Your draft stays here. You can review packages and return to it.</p><div className="mt-4 flex flex-wrap gap-2"><a href="/packages" target="_blank" rel="noopener noreferrer" className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-[#f6b800] px-4 text-sm font-semibold text-black">View {monthlyLimitNotice.limit <= 5 ? "Pro" : "Dealer"} package</a><button type="button" onClick={()=>setMonthlyLimitNotice(null)} className="min-h-11 rounded-lg border border-current/20 px-4 text-sm font-semibold">Not now</button></div></div></div> : null}
      <PhotoLimitUpgradeToast open={photoLimitToast} onClose={() => setPhotoLimitToast(false)} limit={packageType === "dealer" ? 30 : packageType === "pro" ? 10 : 2} plan={packageType} />
      <SubmissionSuccess
        open={submissionSuccess}
        title="Submission complete"
        message={dealershipId ? "Your vehicle submission has been received." : "Your vehicle and documents have been received."}
        listingId={submittedListingId}
        listingTitle={title.trim()}
        surface="vehicle"
        enableFeedback
        continueLabel="View submission"
        onContinue={() => router.push(submittedListingId ? "/submissions/"+encodeURIComponent(submittedListingId) : "/my-posts")}
      />
      {!embedded ? <Header darkMode={darkMode} sellerType={sellerType} dealerPost={dealerPost} onToggleTheme={toggleTheme} onToggleSellerType={() => {
        if (dealerPost) return;
        if (sellerType === "dealership") {
          setSellerType("private");
          if (selectedPlan === "dealer") { setSelectedPlan(null); setPackageType("standard"); }
        } else {
          router.push("/dealer");return;
        }
        setMessage("");
      }} /> : null}

      {!entryMode ? <section className="relative min-h-[520px] overflow-hidden md:min-h-[620px]">
        <LoadLinkImage
          src="/images/jobs/jobs-hero-fleet.jpg"
          alt="Approved LoadLink commercial vehicles and mobile units"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-black/45 to-black/90" />

        <div className="relative mx-auto flex min-h-[520px] max-w-6xl flex-col justify-end px-5 pb-8 pt-24 text-center text-white md:min-h-[620px] md:pb-12">
          <h1 className="mx-auto max-w-4xl text-5xl font-black tracking-[-.055em] md:text-7xl">
            {dealerPost ? `Add stock to ${dealershipName}` : "Find a vehicle or list your own"}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm font-semibold leading-7 text-white/75 md:text-base">
            Browse approved trucks, trailers and mobile units or create your own LoadLink vehicle listing.
          </p>

          {!dealerPost ? (
            <div className="mx-auto mt-6 grid w-full max-w-md gap-3">
              <a href="#vehicle-marketplace-vehicles" onClick={() => { setListingFlowOpen(false); setListingIntent(null); setSelectedPlan(null); }} className="flex min-h-14 items-center justify-center rounded-full bg-[#f6b800] px-6 text-sm font-black uppercase tracking-[.1em] text-black shadow-[0_12px_32px_rgba(0,0,0,.28)] transition active:scale-[.99]">
                View available vehicles
              </a>
              <button type="button" onClick={() => {
                setListingFlowOpen(true);
                setListingIntent(null);
                setVehicleCategory(null);
                setSelectedPlan(null);
                setPackageType("standard");
                window.setTimeout(() => document.getElementById("vehicle-listing-choice")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
              }} className="flex min-h-14 items-center justify-center rounded-full border border-white/55 bg-black/80 px-6 text-sm font-black uppercase tracking-[.1em] text-white shadow-[0_12px_32px_rgba(0,0,0,.24)] backdrop-blur transition active:scale-[.99]">
                List your vehicle
              </button>
            </div>
          ) : null}
        </div>
      </section> : null}

      {listingFlowOpen && !listingIntent && !dealerPost ? (
        <section id="vehicle-listing-choice" className={`scroll-mt-24 border-b px-4 py-8 md:px-6 ${darkMode ? "border-white/10 bg-[#0b0b0b]" : "border-black/10 bg-white"}`}>
          <div className="ll-vehicle-entry-choice mx-auto max-w-5xl text-left">
            <h2 className="ll-vehicle-entry-title text-2xl font-semibold tracking-[-.025em]">List a vehicle</h2>
            <p className={`mx-auto mt-2 max-w-2xl text-sm font-semibold leading-6 ${muted}`}>Choose your vehicle type to get started.</p>
            <div className="ll-vehicle-type-choices mt-6 grid max-w-3xl gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => {
                setListingIntent("vehicle");
                chooseCategory("truck");
                setSelectedPlan(entryMode ? initialPackage : null);
                setPackageType(entryMode ? initialPackage : "standard");
                window.setTimeout(() => document.getElementById("vehicle-listing-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
              }} className={`ll-vehicle-type-card min-h-28 rounded-xl border px-6 py-5 text-left transition ${darkMode ? "border-white/15 bg-black text-white" : "border-black/10 bg-[#faf8f2] text-black"}`}>
                <VehicleCategoryPhoto src="/images/vehicle-types/truck.webp" alt="Truck at a warehouse loading dock" /><span className="block text-lg font-semibold">Truck</span>
                <span className={`mt-2 block text-sm font-semibold leading-6 ${muted}`}>Commercial trucks and tractor units.</span>
              </button>
              <button type="button" onClick={() => {
                setListingIntent("vehicle"); chooseCategory("bakkie_van");
                setYear(Math.min(new Date().getFullYear(), 2026));
                setSelectedPlan(entryMode ? initialPackage : null);
                setPackageType(entryMode ? initialPackage : "standard");
                window.setTimeout(() => document.getElementById("vehicle-listing-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
              }} className={`ll-vehicle-type-card min-h-28 rounded-xl border px-6 py-5 text-left transition ${darkMode ? "border-white/15 bg-black text-white" : "border-black/10 bg-[#faf8f2] text-black"}`}>
                <VehicleCategoryPhoto src="/images/vehicle-types/bakkie-van.webp" alt="Red pickup bakkie driving through a shallow river" />
                <span className="block text-lg font-semibold">Bakkie &amp; Van</span>
                <span className={`mt-2 block text-sm font-semibold leading-6 ${muted}`}>Bakkies and vans for business and work use.</span>
              </button>
              <button type="button" onClick={() => {
                setListingIntent("vehicle");
                chooseCategory("trailer");
                setSelectedPlan(entryMode ? initialPackage : null);
                setPackageType(entryMode ? initialPackage : "standard");
                window.setTimeout(() => document.getElementById("vehicle-listing-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
              }} className={`ll-vehicle-type-card min-h-28 rounded-xl border px-6 py-5 text-left transition ${darkMode ? "border-white/15 bg-black text-white" : "border-black/10 bg-[#faf8f2] text-black"}`}>
                <VehicleCategoryPhoto src="/images/vehicle-types/trailer.webp" alt="Galvanised utility trailer parked on paving" /><span className="block text-lg font-semibold">Trailer</span>
                <span className={`mt-2 block text-sm font-semibold leading-6 ${muted}`}>Commercial trailer listings.</span>
              </button>
              {!entryMode ?               <button type="button" onClick={() => {
                setListingIntent("mobile_unit");
                chooseCategory("mobile_unit");
                setSelectedPlan(entryMode ? initialPackage : null);
                setPackageType(entryMode ? initialPackage : "standard");
                window.setTimeout(() => document.getElementById("vehicle-listing-form")?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
              }} className={`ll-vehicle-type-card min-h-28 rounded-xl border px-6 py-5 text-left transition ${darkMode ? "border-white/15 bg-black text-white" : "border-black/10 bg-[#faf8f2] text-black"}`}>
                <span className="block text-lg font-semibold">Mobile Unit</span>
                <span className={`mt-2 block text-sm font-semibold leading-6 ${muted}`}>Mobile fridge, kitchen, clinic, office and other units.</span>
              </button> : null}
            </div>
          </div>
        </section>
      ) : null}

      {listingFlowOpen && listingIntent && !authReady && !signedIn ? <p role="status" className="mx-auto max-w-5xl px-4 py-5 text-sm opacity-70">Checking account…</p>:null}
      {listingFlowOpen && listingIntent && authReady && !signedIn ? <section id="vehicle-listing-form" className="mx-auto max-w-5xl scroll-mt-24 px-4 py-8 md:px-6"><div className={`loadlink-glass rounded-[24px] border p-6 text-center ${surface}`}><h2 className="text-3xl font-black tracking-[-.04em]">Sign in to list a vehicle</h2><p className={`mx-auto mt-3 max-w-xl text-sm font-semibold leading-6 ${muted}`}>Approved marketplace stock remains available below. Sign in when you are ready to create a truck, trailer or mobile-unit listing.</p><a href={loginHref(currentRelativePath())} className="mt-5 inline-flex h-12 items-center justify-center rounded-xl bg-[#f6b800] px-6 text-xs font-black uppercase tracking-[.1em] text-black">Sign in or create account</a></div></section> : null}

      {listingFlowOpen && signedIn && listingIntent && !selectedPlan ? <>
        <section className="mx-auto max-w-6xl px-4 pt-5"><button type="button" onClick={() => {setSelectedPlan("standard");setPackageType("standard");setSellerType("private");}} className="flex min-h-12 w-full items-center justify-center rounded-full border border-[#f6b800] bg-[#f6b800] px-4 text-sm font-black text-black">Standard — R14 per listing day</button><p className={`mt-2 text-center text-xs ${muted}`}>Two photos and five new listings monthly. Paid daily access required before submission.</p></section>
        <BusinessPlans darkMode={darkMode} selectable selectedPlan={null} onSelect={choosePlan} />
      </> : null}

      {listingFlowOpen && signedIn && listingIntent && selectedPlan && !identitySubmissionReady(accountIdentity,"full") ? <div className="mx-auto max-w-5xl px-4 py-7">{identityError?<div><p role="alert" className="text-sm">Your verification could not be checked.</p><button type="button" onClick={()=>{setIdentityError(false);void getMyIdentityAccess().then(setAccountIdentity).catch(()=>setIdentityError(true));}} className="mt-3 rounded-xl border border-current/15 px-4 py-3 text-sm font-semibold">Try again</button></div>:accountIdentity?<IdentityRequirementPanel level="full" access={accountIdentity} onReady={()=>void getMyIdentityAccess().then(setAccountIdentity)}/>:<p role="status">Checking your account…</p>}</div>:null}
      {listingFlowOpen && signedIn && listingIntent && selectedPlan && identitySubmissionReady(accountIdentity,"full") ? <LoadLinkVehicleWizardController20260825 darkMode={darkMode} listingKind={entryMode === "mobile-unit" ? "mobile-unit" : "vehicle"} activeStep={activeWizardStep} onStepChange={setWizardStep} ready={draftHydrated && categoryChosen} availableSteps={detailsReady ? 4 : 1}/> : null}
      {listingFlowOpen && signedIn && listingIntent && selectedPlan && identitySubmissionReady(accountIdentity,"full") ? <form id="vehicle-listing-form" data-loadlink-guided-form="true" data-loadlink-wizard-ready="true" onSubmit={submitVehicle} className="mx-auto grid w-full min-w-0 max-w-5xl scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-5 px-4 py-7 md:px-6 md:py-12">
        {categoryChosen ? <>
          <section hidden={activeWizardStep !== 0} aria-hidden={activeWizardStep !== 0} data-loadlink-wizard-step="1" data-loadlink-wizard-active={activeWizardStep === 0 ? "true" : "false"} style={activeWizardStep !== 0 ? {display:"none"} : undefined} className={`overflow-hidden rounded-2xl border ${surface}`}>
            <SectionHeading step="01" title={`${categoryLabel(vehicleCategory!)} identity`} description={vehicleCategory === "truck" ? "Select the registration year, manufacturer and exact truck model." : vehicleCategory === "bakkie_van" ? "Choose a bakkie or van make and model, or enter one manually." : vehicleCategory==="mobile_unit"?"Choose the kind of unit you offer. Its capacity and fittings will be requested next.":"Choose the trailer type and identify the manufacturer and model."} />
            <div className="grid gap-5 p-5 md:grid-cols-3 md:p-7">
              {vehicleCategory !== "truck" && vehicleCategory !== "bakkie_van" ? <Field label={`${vehicleCategory === "trailer" ? "Trailer" : "Mobile unit"} type`}><select value={vehicleSubtype} onChange={(event) => { setVehicleSubtype(event.target.value); setBodyType(event.target.value); }} className={inputClass} required><option value="">Select type</option>{(vehicleCategory === "trailer" ? trailerTypes : mobileUnitTypes).map((item) => <option key={item}>{item}</option>)}</select></Field> : null}
              <Field label={vehicleCategory==="mobile_unit"?"Manufacture / model year":"Registration / model year"}><select value={year} onChange={(event) => { setYear(Number(event.target.value)); setModelName(""); setModelConfirmed(false); setTransmission(vehicleCategory === "trailer" ? "Not applicable" : ""); setFuelType(vehicleCategory === "trailer" ? "Not applicable" : ""); setAxleConfiguration(""); if (vehicleCategory === "bakkie_van") setBodyType(""); }} className={inputClass}>{(vehicleCategory === "bakkie_van" ? lightCommercialYears : truckYears).map((item) => <option key={item} value={item}>{item}</option>)}</select></Field>
              <Field label="Make / manufacturer">{vehicleCategory === "truck" ? <select value={brand} onChange={(e) => {setBrand(e.target.value);setModelName("");setModelConfirmed(false);setTransmission("");setFuelType("");setAxleConfiguration("");}} className={inputClass} required><option value="">Choose manufacturer</option>{truckCatalog.map((item)=><option key={item.name} value={item.name}>{item.name}</option>)}</select> : vehicleCategory === "bakkie_van" ? <><input list="loadlink-light-commercial-makes" value={brand} onChange={e=>{setBrand(e.target.value);setModelName("");setModelConfirmed(false);setTransmission("");setFuelType("");setAxleConfiguration("");setBodyType("");}} placeholder="Choose or enter any make" className={inputClass} required /><datalist id="loadlink-light-commercial-makes">{lightCommercialCatalog.map(item=><option key={item.name} value={item.name}/>)}</datalist></> : <input value={brand} onChange={e=>setBrand(e.target.value)} placeholder={vehicleCategory==="mobile_unit"?"Unit builder or manufacturer":"Make or manufacturer"} className={inputClass} required />}</Field>
              <Field label="Model">{vehicleCategory === "truck" ? <select value={modelName} onChange={e=>selectTruckModel(e.target.value)} className={inputClass} disabled={!brand} required><option value="">Choose model family</option>{availableModels.map(item=><option key={item.name}>{item.name}</option>)}</select> : vehicleCategory === "bakkie_van" ? <><input list="loadlink-light-commercial-models" value={modelName} onChange={e=>selectLightCommercialModel(e.target.value)} placeholder="Select or type your exact model" className={inputClass} required /><datalist id="loadlink-light-commercial-models">{bakkieVanModels.map(name=><option key={name} value={name}/>)}</datalist><p className={`mt-2 text-xs ${muted}`}>Enter the exact make and model from the registration papers.
                  {getLightCommercialModelPrefill(brand, modelName, year)
                    ? " Supported model details are suggested automatically; verify them against the actual vehicle."
                    : ""}
                </p></> : <input value={modelName} onChange={e=>setModelName(e.target.value)} placeholder="Model name or number" className={inputClass} required />}</Field>

              {vehicleCategory==="bakkie_van" ? <Field label="Cab / van body type"><select value={bodyType} onChange={event=>{setBodyType(event.target.value);setModelConfirmed(false);}} required className={inputClass}><option value="">Choose the actual body type</option>{bakkieVanTypes.map(item=><option key={item}>{item}</option>)}</select></Field> : null}
            </div>
            {vehicleCategory && vehicleCategory!=="mobile_unit" && !curatedModelPhoto && !referenceImage?.imageUrl && !(vehicleCategory==="truck"?truckYearPhotos.length:lightCommercialPhotos.length) ? <figure className="mx-5 mb-4 overflow-hidden rounded-xl border border-current/15 md:mx-7"><img src={vehicleCategory==="truck"?"/images/vehicle-types/truck.webp":vehicleCategory==="trailer"?"/images/vehicle-types/trailer.webp":"/images/vehicle-types/bakkie-van.webp"} alt={`${categoryLabel(vehicleCategory)} type example`} className="w-full max-h-56 object-cover"/><figcaption className="p-3 text-xs leading-5"><strong className="block text-sm">{brand&&modelName?`${brand} ${modelName} · reference pending`:`${categoryLabel(vehicleCategory)} reference`}</strong>Vehicle type example only — not a verified image of this make or model. Upload photos of your actual vehicle.</figcaption></figure>:null}
            {curatedModelPhoto && (vehicleCategory === "truck" || vehicleCategory === "bakkie_van") ? (
              <div className="border-t border-current/10 px-5 py-4 md:px-7">
                <ModelFamilyPhotoCard kind={vehicleCategory === "truck" ? "truck" : "bakkie"}
                  make={brand} model={modelName} year={year} darkMode={darkMode} compact />
              </div>
            ) : null}
            {vehicleCategory === "truck" ? <div className="border-t border-current/10 p-5 md:p-7">
              {!modelConfirmed?<button type="button" onClick={confirmSelectedModel} className="h-12 rounded-xl bg-[#f6b800] px-6 text-xs font-black uppercase text-black">Confirm truck model</button>:
                <div data-loadlink-model-confirmed="true" className="flex flex-wrap items-center gap-3">
                  <span className="rounded-full bg-[#eaf8ed] px-4 py-2 text-xs font-bold text-[#267648]">Model confirmed · {year} {brand} {modelName}</span>
                  <button type="button" onClick={()=>window.dispatchEvent(new Event("loadlink-vehicle-next-step"))} className="min-h-12 rounded-xl bg-[#f6b800] px-5 text-xs font-black uppercase text-black">Next: Vehicle details</button>
                </div>}
              {selectedModel && !modelConfirmed ? <div className={`mt-4 rounded-xl border px-4 py-3 ${darkMode ? "border-white/12 bg-white/[.03]" : "border-black/10 bg-black/[.02]"}`}>
                <h3 className="text-sm font-bold">Model reference · {year} {brand} {modelName}</h3>
                <p className={`mt-1 text-xs leading-5 ${muted}`}>Loaded from the LoadLink make/model catalogue. Fields with one supported value are filled in automatically; choose the actual vehicle configuration when several exist.</p>
                <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs sm:grid-cols-3">
                  <div><span className={muted}>Fuel options</span><strong className="mt-1 block">{selectedModel.fuels.join(" / ")}</strong></div>
                  <div><span className={muted}>Gearbox options</span><strong className="mt-1 block">{selectedModel.transmissions.join(" / ")}</strong></div>
                  <div><span className={muted}>Axle options</span><strong className="mt-1 block">{selectedModel.axleConfigurations.join(" / ")}</strong></div>
                </div>
                {referenceImage?.specSourceUrl ? <a href={referenceImage.specSourceUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex text-xs font-semibold text-[#b98900] underline underline-offset-4">Manufacturer specification source</a> : null}
              </div> : null}
              {imageLoading ? <p className={`mt-3 text-sm ${muted}`}>Finding a model-year reference…</p> : null}
              {!curatedModelPhoto && referenceImage?.imageUrl ? <div className="mt-4 max-w-xl"><VehicleModelReferencePhoto photo={{url:referenceImage.imageUrl,title:referenceImage.title,credit:"",license:"",matchKind:"generation"}} year={year}/></div> : null}
              {!curatedModelPhoto && !referenceImage?.imageUrl && truckYearPhotos.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{truckYearPhotos.map(photo=><VehicleModelReferencePhoto key={photo.url} photo={photo} year={year}/>)}</div> : null}
              {!curatedModelPhoto && !referenceImage?.imageUrl && !imageLoading && truckPhotoUnavailable ? <p role="status" className={`mt-3 text-xs ${muted}`}>No model-matched photo was found for this truck. Please check the manufacturer&apos;s specifications and upload photos of your actual truck.</p> : null}
              {referenceImage?.specSourceUrl ? <p className={`mt-3 text-xs ${muted}`}>Model specifications can vary by year and trim. Confirm gearbox and fuel type against your vehicle.</p> : null}
            </div> : vehicleCategory === "bakkie_van" ? <div className="border-t border-current/10 p-5 md:p-7"><button type="button" onClick={confirmBakkieVanModel} className="inline-flex min-h-12 max-w-full items-center justify-center whitespace-nowrap rounded-full bg-[#f6b800] px-6 text-sm font-black uppercase text-black transition-transform duration-150 active:scale-[.98]">Confirm vehicle</button><p className={`mt-2 text-xs ${muted}`}>Verify the exact make, model and year against the registration papers.</p>
              {lightCommercialYearStatus && !lightCommercialYearStatus.valid ? <p role="alert" className="mt-3 rounded-xl border border-amber-500/40 p-3 text-sm font-semibold text-amber-500">This {brand} {lightCommercialYearStatus.model} is not listed as produced in {year}. Check the model variant or registration year before confirming.</p> : null}
              {!curatedModelPhoto && lightCommercialPhotoLoading ? <div className={`mt-4 flex min-h-32 items-center justify-center rounded-xl border text-sm font-semibold ${muted}`}>Looking for model-family photos…</div> : null}
              {!curatedModelPhoto && lightCommercialPhotos.length > 0 ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{lightCommercialPhotos.map(photo => <VehicleModelReferencePhoto key={photo.url} photo={photo} year={year} />)}</div> : null}
              {!curatedModelPhoto && !lightCommercialPhotoLoading && lightCommercialPhotoUnavailable ? <p className={`mt-3 text-xs ${muted}`}>No model-matched reference photo was found. Check the registration details and upload photos of the actual vehicle.</p> : null}
              </div> : <div className="border-t border-current/10 p-5 md:p-7"><button type="button" onClick={() => { setTitle(`${year} ${brand} ${modelName} ${vehicleSubtype}`.replace(/\s+/g, " ").trim()); setMessage(""); }} className="h-12 rounded-xl bg-[#f6b800] px-6 text-xs font-black uppercase text-black">Confirm vehicle details</button></div>}
          </section>

          {detailsReady ? <>
            <section hidden={activeWizardStep !== 1} aria-hidden={activeWizardStep !== 1} data-loadlink-wizard-step="2" data-loadlink-wizard-active={activeWizardStep === 1 ? "true" : "false"} style={activeWizardStep !== 1 ? {display:"none"} : undefined} className={`overflow-hidden rounded-2xl border ${surface}`}>
              <SectionHeading step="02" title={vehicleCategory==="mobile_unit"?"Unit specifications & pricing":"Vehicle details"} description={vehicleCategory==="mobile_unit"?"Describe the installed equipment, condition, dimensions, power and available rental or sale terms.":"Add the information buyers need before opening the full product view."} />
               <div data-loadlink-plan-entitlements="verified" className={`flex flex-wrap items-center gap-x-2 px-5 pt-4 text-xs leading-5 md:px-7 ${muted}`}>
                 <span>{VEHICLE_PLAN_RULES[packageType].label} · {VEHICLE_PLAN_RULES[packageType].monthlyListings??"Unlimited"} new listings/month · {VEHICLE_PLAN_RULES[packageType].photoLimit} photos</span>
                 <a href="/packages" target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">Packages</a>
               </div>
              <div className="grid gap-5 p-5 md:grid-cols-2 md:p-7">
                {vehicleCategory==="mobile_unit"?<div className="col-span-full rounded-lg border border-current/15 p-3 text-sm"><strong>Mobile unit listing</strong><p className="mt-1 text-xs leading-5">Use the actual unit specifications, not the towing vehicle’s. Select Not applicable for drivetrain fields without a drivetrain. A registered unit must have verifiable registration and ownership documents; do not invent a VIN.</p></div>:null}
                <Field label="Listing title" wide><input value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} required /></Field>
                <Field label={vehicleCategory === "truck" ? "Body type" : "Type"}><select value={bodyType || vehicleSubtype} onChange={(event) => setBodyType(event.target.value)} className={inputClass}>{(vehicleCategory === "truck" ? truckBodyTypes : vehicleCategory === "bakkie_van" ? bakkieVanTypes : vehicleCategory === "trailer" ? trailerTypes : mobileUnitTypes).map((item) => <option key={item}>{item}</option>)}</select></Field>
                <Field label="Condition"><select value={condition} onChange={(event) => setCondition(event.target.value)} className={inputClass} required><option value="">Choose actual condition</option><option>Excellent</option><option>Very good</option><option>Good</option><option>Fair</option><option>Needs attention</option></select></Field>
                <Field label={vehicleCategory==="mobile_unit"?"Transmission (if fitted)":"Transmission"}><select value={transmission} onChange={(event) => setTransmission(event.target.value)} className={inputClass} required><option value="">Choose gearbox</option>{gearboxOptions.map((item) => <option key={item}>{item}</option>)}</select></Field>
                <Field label="Fuel / power type">{vehicleCategory === "truck" && selectedModel
                  ? <select value={fuelType} onChange={(event) => setFuelType(event.target.value)} className={inputClass} required><option value="">Choose actual fuel type</option>{Array.from(new Set([...selectedModel.fuels, ...(fuelType ? [fuelType as typeof selectedModel.fuels[number]] : [])])).map((item) => <option key={item} value={item}>{item}</option>)}</select>
                  
: <div className="space-y-2">
 <select value={fuelType&&!commonFuelTypes.includes(fuelType)?"Other":fuelType}
 onChange={event=>setFuelType(event.target.value==="Other"?"Other (specify)":event.target.value)}
 className={inputClass} required>
 <option value="">Choose fuel / power type</option>
 {commonFuelTypes.map(item=><option key={item} value={item}>{item}</option>)}
 <option value="Other">Other — specify</option>
 </select>
 {fuelType&&!commonFuelTypes.includes(fuelType)?
 <input value={fuelType==="Other (specify)"?"":fuelType}
 onChange={event=>setFuelType(event.target.value||"Other (specify)")}
 placeholder="Enter exact fuel / power type" maxLength={60} aria-label="Other fuel or power type" className={inputClass} required/>:null}
 </div>}</Field>
                <Field label={vehicleCategory==="trailer"||vehicleCategory==="mobile_unit"?"Mileage / usage (enter 0 if not recorded)":"Mileage / usage"}><input type="number" min="0" max="99999999" step="1" value={odometerKm} onChange={(event) => setOdometerKm(event.target.value)} placeholder="Kilometres or usage reading" className={inputClass} required /></Field>
                <Field label="How is this unit available?"><select value={offerMode} onChange={(event) => setOfferMode(event.target.value as OfferMode)} className={inputClass}><option value="sale">For sale only</option><option value="rental">Rental only</option><option value="sale_or_rental">Sale or rental</option><option value="poa">POA — price on application</option></select></Field>
                {offerMode !== "poa" ? <Field label={offerMode === "rental" ? "Rental rate" : "Sale price"}><input value={rate} onChange={(event) => setRate(event.target.value)} placeholder={offerMode === "rental" ? "Example: 25000" : "Example: 850000"} inputMode="decimal" className={inputClass} required /></Field> : <Field label="Price"><div className={`${inputClass} flex items-center`}>POA — interested users must contact the seller</div></Field>}
                {offerMode === "rental" || offerMode === "sale_or_rental" ? <Field label="Rental period"><select value={rentalPeriod} onChange={(event) => setRentalPeriod(event.target.value as RentalPeriod)} className={inputClass}><option value="day">Per day</option><option value="week">Per week</option><option value="month">Per month</option></select></Field> : null}
                {offerMode === "sale_or_rental" ? <Field label="Rental rate"><input value={rentalRate} onChange={(event) => setRentalRate(event.target.value)} placeholder="Example: 25000" inputMode="decimal" className={inputClass} required /></Field> : null}
                <Field label="Previous owners"><input type="number" min="0" max="100" step="1" value={previousOwners} onChange={(event) => setPreviousOwners(event.target.value)} placeholder="0" className={inputClass} /></Field>
                <Field label="Service history"><select value={serviceHistory} onChange={(event) => setServiceHistory(event.target.value)} className={inputClass}><option>Not specified</option><option>Full service history</option><option>Partial service history</option><option>No service history</option><option>Not applicable</option></select></Field>
                <Field label={vehicleCategory==="mobile_unit"?"Engine / drivetrain condition (if fitted)":"Engine / drivetrain condition"}><select value={engineCondition} onChange={e=>setEngineCondition(e.target.value)} className={inputClass}><option>Not assessed</option><option>Excellent</option><option>Good</option><option>Needs inspection</option><option>Needs repair</option><option>Not applicable</option></select></Field>
                <Field label={vehicleCategory==="mobile_unit"?"Tyre condition (if fitted)":"Tyre condition"}><select value={tyreCondition} onChange={e=>setTyreCondition(e.target.value)} className={inputClass}><option>Not assessed</option><option>New</option><option>Good</option><option>Worn</option><option>Replacement needed</option><option>Not applicable</option></select></Field>
                <Field label="Accident / structural damage"><select value={accidentHistory} onChange={e=>setAccidentHistory(e.target.value)} className={inputClass}><option>Not disclosed</option><option>No known accident history</option><option>Previous damage repaired</option><option>Structural damage disclosed</option><option>Unknown</option></select></Field>
                <Field label="Last service date — optional"><input type="date" value={lastServiceDate} onChange={e=>setLastServiceDate(e.target.value)} max={new Date().toISOString().slice(0,10)} className={inputClass}/></Field>
                <Field label="Roadworthy status"><select value={roadworthyStatus} onChange={e=>setRoadworthyStatus(e.target.value)} className={inputClass}><option>Not confirmed</option><option>Valid certificate provided</option><option>Inspection required</option><option>Expired / not roadworthy</option></select></Field>
                
<Field label="Registration number">
 <input value={registrationNumber} onChange={event=>{setRegistrationNumber(event.target.value.toUpperCase());event.target.setCustomValidity("");}}
 onInvalid={event=>event.currentTarget.setCustomValidity(validateVehicleRegistration(registrationNumber)||"")}
 autoCapitalize="characters" spellCheck={false} maxLength={15} minLength={2} pattern="[A-Z0-9 -]{2,15}"
 placeholder="As shown on licence disc / NaTIS" className={inputClass} required/>
 <p className={`mt-1 text-[11px] leading-5 ${muted}`}>Enter the registration exactly as printed. Personalised and older plates can vary.</p>
 {registrationNumber.trim()&&validateVehicleRegistration(registrationNumber)?
 <p role="alert" className="mt-1 text-xs text-red-600">{validateVehicleRegistration(registrationNumber)}</p>:null}
</Field>
                
<Field label="VIN / chassis number">
 <input value={vin}
 onChange={event=>{setVin(event.target.value.toUpperCase().replace(/\s+/g,""));event.target.setCustomValidity("");}}
 onInvalid={event=>event.currentTarget.setCustomValidity(validateVehicleVin(vin,year,vehicleCategory)||"")}
 autoCapitalize="characters" spellCheck={false} autoComplete="off" maxLength={17}
 minLength={year>=1981?17:5}
 pattern={year>=1981?"[A-HJ-NPR-Z0-9]{17}":"[A-Z0-9]{5,17}"}
 placeholder={year>=1981?"17 characters from registration paper":"Original chassis number"}
 className={inputClass} required/>
 <p className={`mt-1 text-[11px] leading-5 ${muted}`}>{year>=1981?
 `Modern VIN: ${normalizeVehicleIdentity(vin).length}/17 characters; no I, O or Q.`:
 "Historic chassis number: 5–17 alphanumeric characters."} Copy it from the registration papers or chassis plate; format checks cannot verify ownership.</p>
 {vin&&validateVehicleVin(vin,year,vehicleCategory)?<p role="alert" className="mt-1 text-xs text-red-600">{validateVehicleVin(vin,year,vehicleCategory)}</p>:null}
</Field>
                
<Field label={vehicleCategory==="trailer"?"Chassis / trailer serial number (if applicable)":"Engine / serial number"}>
 <input value={engineNumber} maxLength={20} pattern="[A-Za-z0-9/\\-]{1,20}"
 autoCapitalize="characters" spellCheck={false}
 onChange={event=>{setEngineNumber(event.target.value.toUpperCase());event.target.setCustomValidity("");}}
 onInvalid={event=>event.currentTarget.setCustomValidity(validateEngineNumber(engineNumber)||"")}
 placeholder="As shown on registration documents" className={inputClass}/>
 {engineNumber&&validateEngineNumber(engineNumber)?<p role="alert" className="mt-1 text-xs text-red-600">{validateEngineNumber(engineNumber)}</p>:null}
</Field>
                <Field label="Axle configuration">{vehicleCategory === "truck" && selectedModel
                  ? <select value={axleConfiguration} onChange={(event) => setAxleConfiguration(event.target.value)} className={inputClass}><option value="">Choose actual axle configuration</option>{Array.from(new Set([...selectedModel.axleConfigurations, ...(axleConfiguration ? [axleConfiguration] : [])])).map((item) => <option key={item}>{item}</option>)}</select>
                  
: <div className="space-y-2">
 <select value={axleConfiguration&&!commonAxles.includes(axleConfiguration)?"Other":axleConfiguration}
 onChange={event=>setAxleConfiguration(event.target.value==="Other"?"Other (specify)":event.target.value)}
 className={inputClass}><option value="">Choose axle arrangement (if applicable)</option>
 {commonAxles.map(item=><option key={item} value={item}>{item}</option>)}
 <option value="Other">Other — specify</option></select>
 {axleConfiguration&&!commonAxles.includes(axleConfiguration)?
 <input value={axleConfiguration==="Other (specify)"?"":axleConfiguration}
 onChange={event=>setAxleConfiguration(event.target.value||"Other (specify)")}
 placeholder="Enter the actual axle arrangement" maxLength={50} aria-label="Other axle arrangement" className={inputClass} required/>:null}
 </div>}</Field>
                <Field label="GVM kg"><input data-loadlink-gvm="true" type="number" min="1" max="150000" step="1" value={gvmKg} onChange={(event) => setGvmKg(event.target.value)} className={inputClass} /></Field>
                <Field label="Payload / capacity kg"><input data-loadlink-payload="true" type="number" min="1" max="150000" step="1" value={payloadKg} onChange={(event) => setPayloadKg(event.target.value)} className={inputClass} /></Field>
                <Field label={specSchema[0][0]}><input value={specA} onChange={(event) => setSpecA(event.target.value)} placeholder={specSchema[0][1]} className={inputClass} /></Field>
                <Field label={specSchema[1][0]}><input value={specB} onChange={(event) => setSpecB(event.target.value)} placeholder={specSchema[1][1]} className={inputClass} /></Field>
                <Field label={specSchema[2][0]}><input value={specC} onChange={(event) => setSpecC(event.target.value)} placeholder={specSchema[2][1]} className={inputClass} /></Field>
                <Field label={specSchema[3][0]}><input value={specD} onChange={(event) => setSpecD(event.target.value)} placeholder={specSchema[3][1]} className={inputClass} /></Field>
                <Field label="Location"><SouthAfricaLocationInput value={city} onChange={setCity} darkMode={darkMode} placeholder="City, town or province" ariaLabel="Vehicle location" className={inputClass} required /></Field>
                <Field label="Description" wide><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the vehicle, maintenance, features, faults and anything a buyer should know." className={textAreaClass} required /></Field>
                <div className="md:col-span-2 min-w-0" data-loadlink-vehicle-automatic-pricing="true">
                  <VehicleIntelligentPricingPanel darkMode={darkMode} category={vehicleCategory || "vehicle"}
                    make={brand} model={modelName} year={year} condition={condition} mileage={odometerKm}
                    bodyType={bodyType || vehicleSubtype} salePrice={rate} offerMode={offerMode}
                    readyForEstimate={Boolean(title.trim() && registrationNumber.trim() && vin.trim() && description.trim() && city.trim())}
                    onUsePrice={setRate} />
                </div>
                <div className="md:col-span-2 min-w-0" data-loadlink-vehicle-ownership-after-details="true">
                  <VehicleOwnershipEstimator darkMode={darkMode} category={vehicleCategory || "vehicle"}
                    make={brand} model={modelName} condition={condition} fuelType={fuelType}
                    initialFuel={fuelUseL100} onFuelChange={setFuelUseL100} posting />
                </div>
              </div>
              <div className="px-5 pb-5 md:px-7"><SensitiveInformationNotice /></div>
            </section>

            <section hidden={activeWizardStep !== 2} aria-hidden={activeWizardStep !== 2} data-loadlink-wizard-step="3" data-loadlink-wizard-active={activeWizardStep === 2 ? "true" : "false"} style={activeWizardStep !== 2 ? {display:"none"} : undefined} className={`overflow-hidden rounded-2xl border ${surface}`}>
              <SectionHeading step="03" title="Photos and verification" description="Upload clear product photos and the critical documents required for review." />
              <div className="p-5 md:p-7"><label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#f6b800]/50 bg-[#f6b800]/5 px-5 text-center"><span className="text-sm font-black uppercase">Upload vehicle photos</span><span className={`mt-2 text-xs ${muted}`}>{vehiclePhotoProgress || `Minimum 2 photos · up to ${packageType === "dealer" ? 30 : packageType === "pro" ? 10 : 2}`}</span><input type="file" accept="image/*" multiple onChange={handleVehiclePhotos} disabled={preparingVehiclePhotos || saving} className="hidden" /></label>{photoRecoveryNotice ? <p role="status" className="px-5 text-xs leading-5 opacity-65">{photoRecoveryNotice}</p> : null}{vehiclePreviews.length ? <div className="mt-4 flex snap-x gap-3 overflow-x-auto pb-2">{vehiclePreviews.map((preview, index) => <div key={preview} className="relative w-32 shrink-0 snap-start"><LoadLinkImage src={preview} alt={`Vehicle preview ${index + 1}`} className="aspect-square w-32 rounded-xl object-cover" /><button type="button" onClick={() => removeVehiclePhoto(index)} aria-label={`Remove vehicle photo ${index + 1}`} disabled={saving || preparingVehiclePhotos} className="mt-1 min-h-9 w-full rounded-md border border-current/15 text-xs font-semibold disabled:opacity-50">Remove</button></div>)}</div> : null}</div>
              {sellerType === "dealership" && !dealerPost ? <div className="grid gap-4 border-t border-current/10 p-5 md:grid-cols-2 md:p-7"><Field label="Dealership name"><input value={dealershipName} onChange={(event) => setDealershipName(event.target.value)} className={inputClass} required /></Field><Field label="Company registration number"><input value={companyRegistrationNumber} onChange={(event) => setCompanyRegistrationNumber(event.target.value)} className={inputClass} required /></Field><Field label="SARS tax number"><input value={taxNumber} onChange={(event) => setTaxNumber(event.target.value)} className={inputClass} required /></Field><DocumentInput label="CIPC company registration" required file={documents.companyRegistration} onChange={(file) => setDocument("companyRegistration", file)} /><DocumentInput label="SARS tax document" required file={documents.taxDocument} onChange={(file) => setDocument("taxDocument", file)} /><DocumentInput label="Proof of business address" required file={documents.businessAddress} onChange={(file) => setDocument("businessAddress", file)} /><DocumentInput label="Representative authority" required file={documents.representativeAuthority} onChange={(file) => setDocument("representativeAuthority", file)} /></div> : null}
              <div className="grid gap-4 border-t border-current/10 p-5 md:grid-cols-2 md:p-7"><p className="md:col-span-2 text-sm font-semibold text-emerald-600">Account identity verified. Only vehicle-specific evidence is required.</p><DocumentInput label="Vehicle registration certificate" required file={documents.registrationPaper} onChange={(file) => setDocument("registrationPaper", file)} /><DocumentInput label="Proof of ownership or authority to list" required file={documents.ownershipProof} onChange={(file) => setDocument("ownershipProof", file)} /><DocumentInput label="Roadworthy certificate" file={documents.roadworthy} onChange={(file) => setDocument("roadworthy", file)} /><DocumentInput label="Operating licence" file={documents.operatingLicence} onChange={(file) => setDocument("operatingLicence", file)} />{transmissionCheck?.requiresModificationProof ? <DocumentInput label="Gearbox conversion paperwork" required file={documents.modificationProof} onChange={(file) => setDocument("modificationProof", file)} /> : null}</div>
              {!identitySubmissionReady(accountIdentity,"full")&&sellerType==="private"?<div className="border-t border-current/10 p-5 md:p-7">
                <VehicleSellerCameraCheck darkMode={darkMode} disabled={saving||preparingVehiclePhotos}
                  onChange={(evidence,mode)=>{setSellerFaceEvidence(evidence);setSellerFaceMode(mode);setSellerFaceConsentAt(mode?evidence?.consentAt||new Date().toISOString():null)}}/>
              </div>:null}
              <div className="px-5 pb-5 md:px-7"><SensitiveInformationNotice /></div>
            </section>

            <section hidden={activeWizardStep !== 3} aria-hidden={activeWizardStep !== 3} data-loadlink-wizard-step="4" data-loadlink-wizard-active={activeWizardStep === 3 ? "true" : "false"} style={activeWizardStep !== 3 ? {display:"none"} : undefined} className={`overflow-hidden rounded-2xl border ${surface}`}>
              <SectionHeading step="04" title="Contact and confirmation" description="Confirm the details before the product is added to LoadLink." />
              <div className="grid gap-5 p-5 md:grid-cols-2 md:p-7"><Field label={sellerType === "dealership" ? "Dealership / contact name" : "Owner / company name"}><input value={postedBy} readOnly className={inputClass} required /></Field><Field label="Contact number"><input value={contactNumber} readOnly={dealerPost||accountIdentity?.contactLocked} onChange={(event) => setContactNumber(event.target.value.replace(/\D/g,"").slice(0,10))} type="tel" inputMode="tel" maxLength={10} placeholder="0821234567" className={inputClass} required /></Field>{dealerPost?<Field label="WhatsApp number — optional"><input value={whatsappNumber} readOnly className={inputClass}/></Field>:<label className="flex items-center gap-3 text-sm md:col-span-2"><input type="checkbox" checked={Boolean(whatsappNumber)&&whatsappNumber===contactNumber} onChange={event=>setWhatsappNumber(event.target.checked?contactNumber:"")} className="accent-[#f6b800]"/>Allow WhatsApp enquiries on my contact number</label>}<p className={`text-xs leading-5 md:col-span-2 ${muted}`}>{dealerPost?"Contact details come from your dealership profile.":"Your legal name is taken from your submitted identity details and cannot be edited here. Your contact number is locked once saved; contact LoadLink support for corrections."}</p><Field label="Selected plan"><div className={`${inputClass} flex items-center`}>{packageType === "standard" ? "Standard — R14 per active listing day" : selectedPlan === "pro" ? "Pro — daily vehicle charge included" : "Dealer — daily vehicle charge included"}</div></Field></div>
              <div className="border-t border-current/10 p-5 md:p-7">
                <h3 className="text-base font-black">Listing checks</h3>
                <p className={`mt-1 text-xs ${muted}`}>These checks help improve accuracy. They do not verify ownership or guarantee the vehicle&apos;s condition.</p>
                {smartChecks.length ? <ul className="mt-3 space-y-2">{smartChecks.slice(0,6).map((check,index)=><li key={index} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${check.level==="warning"?"border-amber-500/30":"border-current/10"}`}><span>{check.message}</span>{/year/i.test(check.message) ? <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("loadlink-vehicle-open-step", { detail: { step: 0 } }))} className="ml-2 font-semibold underline underline-offset-4">Edit model year</button> : null}</li>)}</ul> : <p className="mt-2 text-sm font-semibold">All basic listing checks passed.</p>}
              </div>
              <div className="border-t border-current/10 p-5 md:p-7">
                <ServiceVehicleAssist/>
                <h3 className="mt-6 text-lg font-black">Promote your listing</h3>
                <p className={`mt-2 text-xs leading-5 ${muted}`}>Optional R14 promotion request. Your listing is reviewed normally; if approved and payment is confirmed, it receives a 7-day placement in Promoted Listings. No payment is taken when you submit this form.</p>
                <label className={`mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border p-4 ${darkMode ? "border-white/15 bg-white/[.035]" : "border-black/10 bg-black/[.02]"}`}>
                  <input type="checkbox" checked={requestBoost} onChange={e => setRequestBoost(e.target.checked)} className="mt-1 h-5 w-5 accent-[#f6b800]" />
                  <span className="text-sm font-bold">Request a 7-day promoted placement — R14 (payment required)</span>
                </label>
              </div>
              <div className="grid gap-3 px-5 pb-5 md:px-7 md:pb-7"><CheckRow checked={confirmOwnership} onChange={setConfirmOwnership} label="I own this vehicle or have written authority from the owner to list it." /><CheckRow checked={confirmAccuracy} onChange={setConfirmAccuracy} label="I confirm that the details, mileage, ownership history and uploaded documents are accurate." /></div>
              <div className={`border-t border-[#f6b800]/25 p-5 md:p-7 ${darkMode?"bg-[#111] text-white":"bg-[#f8f9fa] text-black"}`}>{preReviewSubmitted?<div role="status" className={`mb-4 rounded-xl border p-4 text-sm font-bold leading-6 ${darkMode?"border-emerald-500/35 bg-emerald-900/15 text-emerald-200":"border-emerald-500/30 bg-emerald-50 text-emerald-900"}`}>Your vehicle details and documents were sent to the Control Centre for preliminary review. Your plan is still awaiting approval; this vehicle is not published. Your draft stays saved until you can publish.</div>:null}{message ? <div role="alert" className={`mb-4 rounded-xl border p-4 text-sm font-semibold leading-6 ${darkMode?"border-red-500/40 bg-red-500/10 text-red-200":"border-red-600/30 bg-red-50 text-red-900"}`}>{message}</div> : null}<button type="submit" disabled={saving || preparingVehiclePhotos || preReviewSubmitted} className="flex h-14 w-full items-center justify-center rounded-2xl bg-[#f6b800] px-6 text-sm font-black uppercase tracking-[0.12em] text-black disabled:opacity-50">{preReviewSubmitted ? "Sent to Control Centre" : saving ? "Submitting vehicle…" : dealershipId ? "Add to dealership inventory" : "Submit vehicle for verification"}</button><p className={`mt-3 text-center text-xs leading-5 ${darkMode?"text-white/55":"text-black/55"}`}>The product will appear in the dealership slider when linked to an approved dealership. Analytics remains available only on Pro listings.</p></div>
            <div className="px-5 pb-5 md:px-7"><SensitiveInformationNotice purpose="listing" /></div>
            </section>
          </> : null}
        </> : null}
      </form> : null}
      {!listingFlowOpen && !entryMode && !dealerPost ? <VehicleMarketplaceHub darkMode={darkMode} /> : null}
    </main>
  );
}

function Header({ darkMode, sellerType, dealerPost, onToggleTheme, onToggleSellerType }: { darkMode: boolean; sellerType: SellerType; dealerPost: boolean; onToggleTheme: () => void; onToggleSellerType: () => void }) {
  return (
    <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={onToggleTheme} />
  );
}
function SectionHeading({ step, title, description }: { step: string; title: string; description: string }) { return <div className="min-w-0 border-b border-current/10 px-5 py-5 md:px-7"><p className="text-[11px] font-semibold opacity-55">{step}</p><h2 className="mt-1 text-xl font-bold tracking-[-0.025em] sm:text-2xl">{title}</h2><p className="mt-2 text-sm leading-6 opacity-60">{description}</p></div>; }
function Field({ label, children, wide = false }: { label: string; children: React.ReactNode; wide?: boolean }) { return <label className={wide ? "block min-w-0 md:col-span-2" : "block min-w-0"}><span className="mb-2 block text-xs font-semibold opacity-80">{label}</span>{children}</label>; }
function CategoryButton({ label, description, active, onClick }: { label: string; description: string; active: boolean; onClick: () => void }) { return <button type="button" onClick={onClick} className={`min-h-28 rounded-2xl border p-4 text-left transition ${active ? "border-[#f6b800] bg-[#f6b800] text-black" : "border-current/15"}`}><span className="text-lg font-black">{label}</span><span className={`mt-2 block text-xs leading-5 ${active ? "text-black/60" : "opacity-55"}`}>{description}</span></button>; }
function DocumentInput({ label, required = false, file, onChange }: { label: string; required?: boolean; file: File | null; onChange: (file: File | null) => void }) { return <DocumentUpload label={label} required={required} fileName={file?.name} accept={acceptedDocuments} hint="JPG, PNG, WEBP or PDF · up to 10 MB" onFile={onChange} />; }
function CheckRow({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) { return <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#f6b800]/30 p-4"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-1 h-5 w-5 accent-[#f6b800]" /><span className="text-sm font-semibold leading-6">{label}</span></label>; }


