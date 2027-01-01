"use client";
import {requestEmailOptIn} from "@/lib/emailOptIn";
import ListingMediaRecommendation, { LISTING_MEDIA_REQUIRED } from "@/components/ListingMediaRecommendation";
import ListingCoverCustomizer from "@/components/ListingCoverCustomizer";
import {requireVerifiedContacts} from "@/lib/contactVerificationClient";
import LoadLinkTruckProgress from "@/components/LoadLinkTruckProgress";
import PostingPartySetup, {type PostingParty,type PostingSetupStage,clearPostingPartyChoice} from "@/components/PostingPartySetup";
import {PostingSelect, EQUIPMENT_OPTIONS, TRANSPORT_OPTIONS, vehicleGroupForOption} from "@/components/PostingSelect";

import {getMyIdentityAccess,identitySubmissionReady,type IdentityAccess} from "@/lib/identityAccess";

import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";

import {saveVehiclePhotos,restoreVehiclePhotos,clearVehiclePhotos} from "@/lib/vehiclePhotoDraft";
import LoadLinkImage from "@/components/LoadLinkImage";
import PostingIntentCards, { type PostingIntent } from "@/components/PostingIntentCards";

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import GoogleLocationPicker, { type GoogleLocationSelection } from "@/components/GoogleLocationPicker";
import GoogleMapPreview from "@/components/GoogleMapPreview";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import PosterTransportPriceGuide from "@/components/PosterTransportPriceGuide";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import LoadLinkLoading from "@/components/LoadLinkLoading";
import { loginHref } from "@/lib/auth";
import { getLoadLinkIntelligence } from "@/lib/loadlinkIntelligence";
import {
  createSafeRandomId,
  imageExtension,
  inferUploadContentType,
  prepareImageFileForForm,
  readableUploadError,
  validateImageFile,
} from "@/lib/mobilePosting";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type VehicleGroup = "Catering / Event" | "Trucks / Trailers" | "Farming / Mining";
const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const cleanPhone = (value: string) => value.replace(/[^\d+]/g, "");
const validPhone = (value: string) => /^0\d{9}$/.test(cleanPhone(value)) || /^\+27\d{9}$/.test(cleanPhone(value));

function readablePostError(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === "object") {
    const candidate = error as { message?: unknown; details?: unknown; hint?: unknown; error?: unknown };
    for (const value of [candidate.message, candidate.details, candidate.hint, candidate.error]) {
      if (typeof value === "string" && value.trim()) return value.trim();
    }
  }
  if (typeof error === "string" && error.trim() && error !== "[object Object]") return error.trim();
  return "LoadLink could not publish this post right now. Your information is still saved.";
}

export default function ListJobPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const isContract = searchParams.get("type") === "contract";
  const postName = isContract ? "contract" : "job";
  const postNameTitle = isContract ? "Contract" : "Job";
  const returnPath = isContract ? "/jobs/list?type=contract" : "/jobs/list";
  const draftVersion = isContract ? "loadlink-contract-draft-v282" : "loadlink-job-draft-v282";
  const submissionKeyPrefix = isContract ? "loadlink-contract-submission-id" : "loadlink-job-submission-id";

  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(1);
  const [postingIntent, setPostingIntent] = useState<PostingIntent>("transport");
  const [group, setGroup] = useState<VehicleGroup>("Trucks / Trailers");
  const [neededOn, setNeededOn] = useState(today());
  const [city, setCity] = useState("Johannesburg");
  const [locationLabel, setLocationLabel] = useState("Johannesburg");
  const [province, setProvince] = useState("Gauteng");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [title, setTitle] = useState("");
  const [rate, setRate] = useState("");
  const [acceptOffers, setAcceptOffers] = useState(false);
  const [description, setDescription] = useState("");
  const [postedBy, setPostedBy] = useState("");
  const [contact, setContact] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const photoOwner=useRef("");const photoBusy=useRef(false);const [preparingPhotos,setPreparingPhotos]=useState(false);
  const [previews, setPreviews] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [identityNeeded,setIdentityNeeded]=useState<IdentityAccess|null>(null);
  const [party,setParty]=useState<PostingParty|null>(null);const [setupStage,setSetupStage]=useState<PostingSetupStage>("loading");
  const [vehicleNeeded,setVehicleNeeded]=useState("");
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const submission = useRef("");

  const page = darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black";
  const surface = darkMode
    ? "border-white/12 bg-white/[.045] text-white shadow-[0_24px_80px_rgba(0,0,0,.26)] backdrop-blur-2xl"
    : "border-white/75 bg-white/[.56] text-black shadow-[0_22px_70px_rgba(43,31,8,.08)] backdrop-blur-2xl";
  const input = `h-12 w-full rounded-[15px] border px-4 text-sm font-semibold outline-none transition focus:border-[#f6b800] ${darkMode ? "border-white/12 bg-white/[.045] text-white placeholder:text-white/30" : "border-black/10 bg-white/[.46] text-black placeholder:text-black/35"}`;
  const muted = darkMode ? "text-white/52" : "text-black/52";

  useEffect(() => {
    void (async () => {
      if (!isSupabaseConfigured) {
        window.location.assign(loginHref(returnPath));
        return;
      }
      const intelligence = await getLoadLinkIntelligence();
      if (!intelligence.authenticated) {
        window.location.assign(loginHref(returnPath));
        return;
      }
      if (["blocked", "suspended"].includes(intelligence.account_status)) {
        setMessage(intelligence.account_reason || "You cannot post while this account is restricted.");
      }
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        const profile = await supabase.from("profiles").select("full_name,company_name,phone").eq("id", auth.user.id).maybeSingle();
        const name = String(profile.data?.company_name || profile.data?.full_name || auth.user.user_metadata?.full_name || "");
        const phone = String(profile.data?.phone || "");
        setPostedBy(name);
        setContact(phone);
        const submissionKey = `${submissionKeyPrefix}:${auth.user.id}`;
        submission.current = createSafeRandomId();
        try { submission.current = localStorage.getItem(submissionKey) || submission.current; } catch {}
        photoOwner.current=auth.user.id;const recoveredPhotos=await restoreVehiclePhotos(auth.user.id,"job:"+submission.current);if(recoveredPhotos.length){setFiles(recoveredPhotos.slice(0,5));setPreviews(recoveredPhotos.slice(0,5).map(file=>URL.createObjectURL(file)));}
        try { localStorage.setItem(submissionKey, submission.current); } catch {}
        let draft: string | null = null; try { draft = localStorage.getItem(`${draftVersion}:${auth.user.id}`); } catch {}
        if (draft) {
          try {
            const data = JSON.parse(draft);
            setPostingIntent(data.postingIntent === "driver" || data.postingIntent === "equipment" ? data.postingIntent : "transport");
            setGroup(data.group || "Trucks / Trailers");setVehicleNeeded(data.vehicleNeeded||"");
            setNeededOn(data.neededOn || today());
            setCity(data.city || "Johannesburg");
            setLocationLabel(data.locationLabel || data.city || "Johannesburg");
            setProvince(data.province || "");
            setLatitude(typeof data.latitude === "number" ? data.latitude : null);
            setLongitude(typeof data.longitude === "number" ? data.longitude : null);
            setTitle(data.title || "");
            setRate(data.rate || "");
            setAcceptOffers(Boolean(data.acceptOffers));
            setDescription(data.description || "");
            setPostedBy(data.postedBy || name);
            setContact(data.contact || phone);
            setStep(Math.min(recoveredPhotos.length ? 5 : 4, Math.max(1, Number(data.step || 1))));
          } catch { /* ignore a damaged local draft */ }
        }
      }
      setReady(true);
    })().catch(() => setReady(true));
  }, [draftVersion, returnPath, submissionKeyPrefix]);

  useEffect(() => {
    if (!ready || submitted) return;
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active || !data.user || data.user.id !== photoOwner.current) return;
      try { localStorage.setItem(`${draftVersion}:${photoOwner.current}`, JSON.stringify({
        postingIntent,
        group,
        vehicleNeeded,
        neededOn,
        city,
        locationLabel,
        province,
        latitude,
        longitude,
        title,
        rate,
        acceptOffers,
        description,
        postedBy,
        contact,
        step,
      })); } catch {}
    });
    return () => { active = false; };
  }, [ready, submitted, draftVersion, postingIntent, group, vehicleNeeded, neededOn, city, locationLabel, province, latitude, longitude, title, rate, acceptOffers, description, postedBy, contact, step]);

  useEffect(() => {
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      if(photoOwner.current && session?.user.id !== photoOwner.current) { window.location.reload(); }
    });
    return ()=>subscription.unsubscribe();
  }, []);

  async function applyIllustration(file:File){
    if(photoBusy.current||files.length||saving||submitted)throw Error("Remove the selected photos before using an illustration.");
    photoBusy.current=true;setPreparingPhotos(true);
    try{
      const {data:{user}}=await supabase.auth.getUser();
      if(!user||user.id!==photoOwner.current||!submission.current)throw Error("Sign in again before saving your cover.");
      await saveVehiclePhotos(user.id,"job:"+submission.current,[file]);
      setFiles([file]);setPreviews([URL.createObjectURL(file)]);setMessage("");
    }finally{photoBusy.current=false;setPreparingPhotos(false);}
  }
  function removePhoto(index:number){if(photoBusy.current)return;const next=files.filter((_,i)=>i!==index);const removed=previews[index];if(removed?.startsWith("blob:"))URL.revokeObjectURL(removed);setFiles(next);setPreviews(previews.filter((_,i)=>i!==index));if(photoOwner.current)void saveVehiclePhotos(photoOwner.current,"job:"+submission.current,next);}
  async function photos(event: ChangeEvent<HTMLInputElement>) {
    const selected=Array.from(event.target.files||[]);event.target.value="";if(!selected.length||photoBusy.current)return;
    if(files.length>=5){setMessage("Five photo slots are filled.");return;}
    photoBusy.current=true;setPreparingPhotos(true);setMessage("");let next=[...files],urls=[...previews];
    try{for(const source of selected.slice(0,5-files.length)){const issue=validateImageFile(source);if(issue){setMessage(issue);continue;}try{const prepared=await prepareImageFileForForm(source,{maxWidth:1200,maxHeight:1200,quality:.72,namePrefix:"loadlink-job"});next=[...next,prepared.file];urls=[...urls,prepared.previewUrl];setFiles(next);setPreviews(urls);}catch(error){setMessage(readableUploadError(error,"Photo could not be prepared. Try a smaller JPG."));}}}finally{if(photoOwner.current)await saveVehiclePhotos(photoOwner.current,"job:"+submission.current,next);photoBusy.current=false;setPreparingPhotos(false);}
  }

  function updateLocationText(value: string) {
    setLocationLabel(value);
    setCity(value);
    setProvince("");
    setLatitude(null);
    setLongitude(null);
  }

  function selectGoogleLocation(selection: GoogleLocationSelection) {
    setLocationLabel(selection.label);
    setCity(selection.city || selection.label);
    setProvince(selection.province);
    setLatitude(selection.latitude);
    setLongitude(selection.longitude);
  }

  function next() {
    if(photoBusy.current){setMessage("Photos are still being prepared.");return;}
    setMessage("");
    if (step === 1 && postingIntent === "driver") {
      router.push(`/jobs/driver/post?term=${isContract ? "contract" : "job"}`);
      return;
    }
    if (step === 2 && (!neededOn || neededOn < today() || !locationLabel.trim())) {
      setMessage(!neededOn ? "Choose the date this is needed." : neededOn < today() ? "That date has already passed. Choose today or a future date." : `Choose the ${postName} location.`);
      return;
    }
    if (step === 3 && (!title.trim() || !description.trim() || !vehicleNeeded)) {
      setMessage(`Add a short title and enough ${postName} detail for an operator to understand the work.`);
      return;
    }
    if (step === 4 && (!postedBy.trim() || !validPhone(contact))) {
      setMessage(!postedBy.trim() ? "Add the contact or company name." : "Enter a valid South African contact number.");
      return;
    }
    if (step === 4 && !files.length) { setMessage(LISTING_MEDIA_REQUIRED); return; }
    setStep((value) => Math.min(5, value + 1));
  }

  async function upload(userId: string) {
    const urls: string[] = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const type = inferUploadContentType(file);
      const path = `${userId}/${postName}s/${submission.current}/${index}.${imageExtension(type)}`;
      const result = await supabase.storage.from("job-photos").upload(path, file, { cacheControl: "3600", contentType: type, upsert: true });
      if (result.error) throw result.error;
      urls.push(supabase.storage.from("job-photos").getPublicUrl(path).data.publicUrl);
    }
    return urls;
  }

  async function submit(event: FormEvent) {
    if(photoBusy.current){event.preventDefault();setMessage("Photos are still being prepared.");return;}
    event.preventDefault();
    if (step !== 5) { next(); return; }
    if (!files.length) { setStep(4); setMessage(LISTING_MEDIA_REQUIRED); return; }
    if (submitLock.current || saving || submitted || !party || identityNeeded) return;
    submitLock.current = true;
    setSaving(true);
    setMessage("");

    try {
      if (postingIntent === "driver") throw new Error("Choose the transport option to use this job form.");
      const intelligence = await getLoadLinkIntelligence();
      if (!intelligence.authenticated) throw new Error(`Sign in to post this ${postName}.`);
      if (["blocked", "suspended"].includes(intelligence.account_status)) throw new Error(intelligence.account_reason || "You cannot post while this account is restricted.");
      if(!vehicleNeeded) {setStep(3);throw Error("Choose the vehicle or equipment needed.");}
      if (!neededOn || neededOn < today()) throw new Error("Choose today or a future date.");
      if (!locationLabel.trim()) throw new Error(`Choose the ${postName} location.`);
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || !photoOwner.current || auth.user.id !== photoOwner.current) throw new Error("Your account changed. Reopen this posting form before submitting.");
      await requireVerifiedContacts([contact],true);
      const identity=await getMyIdentityAccess();if(!identitySubmissionReady(identity,isContract?"full":"basic")){setIdentityNeeded(identity);return;}setIdentityNeeded(null);
      window.dispatchEvent(new CustomEvent("loadlink:toast", { detail: { id: "loadlink-post-submit", kind: "progress", title: `Submitting ${postName}`, message: "Submitting your post.", progress: 42 } }));
      const photoUrls = await upload(auth.user.id);
      if (!photoUrls.length) { setStep(4); throw new Error(LISTING_MEDIA_REQUIRED); }
      const rpcName = isContract ? "loadlink_submit_contract_v2" : "loadlink_submit_job_v2";
      const result = await supabase.rpc(rpcName, {
        p_title: title.trim(),
        p_city: city.trim() || locationLabel.trim(),
        p_vehicle_group: group,
        p_vehicle_needed: vehicleNeeded,
        p_needed_on: neededOn,
        p_rate: rate.trim(),
        p_posted_by: postedBy.trim(),
        p_contact_number: contact.trim(),
        p_description: description.trim(),
        p_photos: photoUrls,
        p_client_request_id: submission.current,
        p_province: province.trim() || null,
        p_latitude: latitude,
        p_longitude: longitude,
      });
      if (result.error) throw result.error;
      const listingId=result.data && typeof result.data === "object" && "id" in result.data ? String(result.data.id||"") : "";
      if(!listingId)throw new Error("This listing was received, but no reference was returned for its offer settings.");
      const {error:offerError}=await supabase.from("job_offer_preferences").upsert({
        listing_id:listingId,owner_user_id:auth.user.id,accepts_offers:acceptOffers
      },{onConflict:"listing_id"});
      if(offerError)throw new Error("The listing was saved but its offer setting did not save. Please retry.");
      void clearVehiclePhotos(auth.user.id,"job:"+submission.current);
      try { localStorage.removeItem(`${draftVersion}:${auth.user.id}`); localStorage.removeItem(`${submissionKeyPrefix}:${auth.user.id}`); } catch { /* A confirmed submission must not fail because the browser blocks local storage. */ }
      setSubmitted(true); requestEmailOptIn();
      window.dispatchEvent(new CustomEvent("loadlink:toast", { detail: { id: "loadlink-post-submit", kind: "success", title: `${postNameTitle} submitted`, message: `LoadLink received your ${postName}. Opening your private submission.`, duration: 5600 } }));
      window.dispatchEvent(new Event("loadlink-account-state-changed"));
      window.setTimeout(() => router.replace(listingId?"/submissions/"+encodeURIComponent(listingId):"/my-posts"), 850);
    } catch (error) {
      const raw = readablePostError(error);
      setMessage(/postgres|supabase|row level security|pgrst/i.test(raw) ? `LoadLink could not publish this ${postName} right now. Your information is still saved.` : raw);
      window.dispatchEvent(new CustomEvent("loadlink:toast", { detail: { id: "loadlink-post-submit", kind: "error", title: `${postNameTitle} not submitted`, message: "Your information is still saved. Review the message on this page and try again.", duration: 6500 } }));
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  if (!ready) return <main className={`min-h-screen ${page}`}><LoadLinkLoading /></main>;

  const labels = ["Need", "Date & location", "Details", "Contact", "Review"];

  return (
    <main className={`min-h-screen ${page}`}>
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />
      <section className="mx-auto max-w-3xl px-4 pb-16 pt-7 sm:px-5 sm:pt-10">
        <div className="mb-6">
          <p className={`text-[10px] font-black uppercase tracking-[.14em] ${muted}`}>{isContract ? "Contract opportunity" : "LoadLink jobs"}</p>
          <h1 className="mt-2 text-[38px] font-black tracking-[-.055em] sm:text-[44px]">Post a {postName}</h1>
          <p className={`mt-2 max-w-xl text-sm font-semibold leading-6 ${muted}`}>{isContract ? "Add the opportunity in five clear steps." : "Job posting is free. Add what you need and when you need it."}</p>
        </div>

          {!(((step>1&&!party)||identityNeeded)&&setupStage==="received")?<LoadLinkTruckProgress step={((step>1&&!party)||identityNeeded)?(1+(setupStage==="details"?3:setupStage==="identity"?2:1)):(step===1?1:step+3)} total={8} label={submitted?"Submitted":((step>1&&!party)||identityNeeded)?(setupStage==="details"?"Posting details":setupStage==="identity"?"Identity":"Posting account"): labels[step-1]} complete={submitted}/>:null}
        {(step>1&&!party)||identityNeeded?<PostingPartySetup onStage={setSetupStage} darkMode={darkMode} level={isContract?"full":"basic"} onReady={next=>{setParty(next);setPostedBy(next.name);setContact(next.contact);setIdentityNeeded(null);setMessage("");}}/>:<form onSubmit={submit}>

          <section className={`rounded-[30px] border p-5 sm:p-7 ${surface}`}>
            {step === 1 ? (
              <>
                <PostingIntentCards value={postingIntent} darkMode={darkMode} onChange={(next) => { if(next!==postingIntent){setPostingIntent(next);setVehicleNeeded("");} setMessage(""); }} />

              </>
            ) : null}

            {step === 2 ? (
              <>
                <h2 className="text-2xl font-black tracking-[-.035em]">When and where?</h2>
                <p className={`mt-2 text-xs font-semibold ${muted}`}>Choose the date and add the operating location. Exact street address is optional.</p>
                <div className="mt-5 grid gap-4">
                  <Field label={isContract ? "Contract starts" : "Needed on"}>
                    <span className="relative block">
                      <input type="date" data-loadlink-future-date="true" value={neededOn} min={today()} onChange={(event) => setNeededOn(event.target.value)} className={`${input} pr-12`} />
                      <span className={`pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 ${darkMode ? "text-[#f6b800]" : "text-[#8d6800]"}`}><LoadLinkIcon name="calendar" size={19} /></span>
                    </span>
                  </Field>
                  <Field label="Location">
                    <GoogleLocationPicker
                      value={locationLabel}
                      onValueChange={updateLocationText}
                      onSelect={selectGoogleLocation}
                      darkMode={darkMode}
                      className={input}
                      ariaLabel={`${postNameTitle} location`}
                    />
                  </Field>
                  {latitude !== null && longitude !== null ? (
                    <GoogleMapPreview
                      latitude={latitude}
                      longitude={longitude}
                      label={`${city}${province ? `, ${province}` : ""}`}
                      darkMode={darkMode}
                    />
                  ) : null}
                </div>
              </>
            ) : null}

            {step === 3 ? (
              <>
                <h2 className="text-2xl font-black tracking-[-.035em]">{postNameTitle} details</h2>
                <p className={`mt-2 text-xs font-semibold ${muted}`}>Keep it clear enough for an operator to decide whether the work suits them.</p>
                <div className="mt-5 grid gap-4">
                  <Field label={postingIntent==="equipment"?"Equipment / mobile unit needed":"Vehicle needed"}><PostingSelect required value={vehicleNeeded} onChange={value=>{setVehicleNeeded(value);setGroup(vehicleGroupForOption(value));}} options={postingIntent==="equipment"?EQUIPMENT_OPTIONS:TRANSPORT_OPTIONS} className={input}/></Field>
                  <Field label={`${postNameTitle} title`}><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={`Short ${postName} title`} className={input} /></Field>
                  <Field label="Rate or budget — optional"><input value={rate} onChange={(event) => setRate(event.target.value)} inputMode="decimal" placeholder="e.g. R18 000 or R28/km" className={input} /></Field>
                  {postingIntent!=="equipment"?<PosterTransportPriceGuide darkMode={darkMode} contract={isContract} onUseRate={setRate}/>:null}
                  <label className="flex items-start gap-3 rounded-xl border border-current/15 p-3 text-sm font-semibold"><input type="checkbox" className="mt-1" checked={acceptOffers} onChange={e=>setAcceptOffers(e.target.checked)}/><span>Accept formal offers<span className="mt-1 block text-xs font-normal opacity-65">Suppliers can send a structured quotation through LoadLink Messages. You can accept or decline.</span></span></label>
                   <Field label="Details"><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder={postingIntent==="equipment"?"Quantity, capacity, site access, hire period, delivery, installation and operator requirements":isContract ? "Describe the transport scope, suitable vehicles, route, duration and requirements" : "Describe the goods, pickup and delivery route, suitable vehicle and any requirements"} className={`${input} min-h-36 resize-y py-4`} /></Field>
                </div>
              </>
            ) : null}

            {step === 4 ? (
              <>
                <h2 className="text-2xl font-black tracking-[-.035em]">Contact</h2>
                <p className={`mt-2 text-xs font-semibold ${muted}`}>Use the person or company operators should contact about this {postName}.</p>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <Field label={party?.kind==="organisation"?"Organisation":"Your name"}><input value={postedBy} readOnly placeholder="Your name or company" className={input} /></Field>
                  <Field label="Contact number"><input value={contact} readOnly type="tel" inputMode="numeric" autoComplete="tel" placeholder="0821234567" className={input} /></Field>
                </div>
                <button type="button" onClick={()=>{clearPostingPartyChoice();setSetupStage("loading");setParty(null);}} className="mt-3 text-xs font-semibold">Change posting account</button>
                <label className={`mt-5 block rounded-[20px] border p-4 ${darkMode ? "border-white/12 bg-white/[.025]" : "border-black/8 bg-white/[.30]"}`}>
                  <span className="text-xs font-black">Listing cover</span>
                  <span className={`mt-1 block text-[10px] font-semibold ${muted}`}>Upload up to 5 relevant photos, or choose an illustration. Required.</span>
                  <input type="file" accept="image/*" multiple disabled={preparingPhotos} onChange={photos} className="mt-3 block w-full text-xs" />
                </label>
                <ListingMediaRecommendation/>{!previews.length?<ListingCoverCustomizer details={{title,location:locationLabel||city,vehicle:vehicleNeeded||group,rate,timing:neededOn,poster:postedBy}} kind={postingIntent==="equipment"?"equipment":isContract?"contract":"job"} disabled={preparingPhotos||saving} onApply={applyIllustration}/>:null}{previews.length ? <div className="mt-3 grid grid-cols-3 gap-2">{previews.map((url, index) => <div key={`${url}-${index}`} className="relative"><LoadLinkImage src={url} alt={`Selected photo ${index + 1}`} className="aspect-square w-full rounded-[16px] object-cover" /><span className="absolute left-1.5 top-1.5 rounded-full bg-black/75 px-2 py-1 text-[8px] font-black text-white">Photo {index + 1}</span><button type="button" disabled={preparingPhotos} onClick={()=>removePhoto(index)} aria-label={`Remove photo ${index+1}`} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-black/75 text-white">×</button></div>)}</div> : null}
              </>
            ) : null}

            {step === 5 ? (
              <>
                <div className="flex items-end justify-between gap-3"><div><h2 className="text-2xl font-black tracking-[-.035em]">Review</h2><p className={`mt-2 text-xs font-semibold ${muted}`}>Check everything before submitting.</p></div></div>
                <div className={`mt-5 divide-y rounded-[20px] border ${darkMode ? "divide-white/10 border-white/10 bg-white/[.02]" : "divide-black/8 border-black/8 bg-white/[.26]"}`}>
                  <Review label="Vehicle or equipment" value={vehicleNeeded} onEdit={()=>setStep(3)}/>
                  <Review label="Requirements" value={description.trim()} onEdit={() => setStep(3)} />
                  <Review label="Date" value={neededOn ? new Date(`${neededOn}T12:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" }) : "Not selected"} onEdit={() => setStep(2)} />
                  <Review label="Location" value={locationLabel || city} onEdit={() => setStep(2)} />
                  <Review label={postNameTitle} value={title} onEdit={() => setStep(3)} />
                  <Review label="Rate" value={rate.trim() || "Negotiable"} onEdit={() => setStep(3)} />
                   <Review label="Formal offers" value={acceptOffers?"Accepting offers":"Not accepting offers"} onEdit={() => setStep(3)}/>
                  <Review label="Contact" value={`${postedBy} · ${contact}`} onEdit={() => setStep(4)} />
                  <Review label="Photos" value={files.length ? `${files.length} selected` : "Required — add media"} onEdit={() => setStep(4)} />
                </div>
                {latitude !== null && longitude !== null ? (
                  <div className="mt-4">
                    <GoogleMapPreview
                      latitude={latitude}
                      longitude={longitude}
                      label={`${city}${province ? `, ${province}` : ""}`}
                      darkMode={darkMode}
                    />
                  </div>
                ) : null}
              </>
            ) : null}

            {message ? <div role="status" className={`mt-5 rounded-[17px] border px-4 py-3 text-xs font-bold ${darkMode ? "border-[#f6b800]/28 bg-[#f6b800]/[.07] text-white/82" : "border-[#b98b00]/25 bg-[#f6b800]/[.08] text-black/70"}`}>{message}</div> : null}

            <div className="mt-6 flex gap-2">
              {step > 1 ? <button type="button" onClick={() => { setMessage(""); setStep((value) => value - 1); }} className={`h-12 rounded-[16px] border px-5 text-xs font-black ${darkMode ? "border-white/14 bg-white/[.035]" : "border-black/10 bg-white/[.30]"}`}>Back</button> : null}
              {step < 5 ? <button type="button" onClick={next} disabled={step === 4 && (!files.length || preparingPhotos)} aria-describedby={step === 4 ? "listing-media-recommendation" : undefined} className="h-12 flex-1 rounded-[16px] bg-[#f6b800] text-sm font-black text-black transition active:scale-[.99]">Continue</button> : <button type="submit" disabled={saving || submitted || preparingPhotos || !files.length} className="h-12 flex-1 rounded-[16px] bg-[#f6b800] text-sm font-black text-black disabled:opacity-45">{submitted ? "Submitted" : saving ? "Submitting…" : `Submit ${postName}`}</button>}
            </div>
            {step === 4 ? <SensitiveInformationNotice purpose="listing" /> : null}
          </section>
        </form>}
      </section>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-[10px] font-black uppercase tracking-[.08em] opacity-48">{label}</span>{children}</label>;
}

function Review({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return <div className="grid grid-cols-[88px_1fr_auto] items-center gap-3 px-4 py-3.5"><span className="text-[10px] font-black uppercase opacity-40">{label}</span><span className="min-w-0 truncate text-xs font-semibold">{value}</span><button type="button" onClick={onEdit} className="text-[10px] font-black text-[#a47700]">Edit</button></div>;
}

