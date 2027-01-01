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
import LoadLinkContractCancel20260826 from "@/components/LoadLinkContractCancel20260826";

import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import PosterTransportPriceGuide from "@/components/PosterTransportPriceGuide";
import LoadLinkLoading from "@/components/LoadLinkLoading";
import LoadLinkDatePicker from "@/components/LoadLinkDatePicker";
import ExactListingLocationField, { type ListingCoordinates } from "@/components/ExactListingLocationField";
import { getLoadLinkIntelligence } from "@/lib/loadlinkIntelligence";
import { CONTRACT_TYPES, type ContractType } from "@/lib/contractTypes";
import { suggestContractEndDate } from "@/lib/contractCompletionDate";
import { createSafeRandomId, imageExtension, inferUploadContentType, prepareImageFileForForm, readableUploadError, validateImageFile } from "@/lib/mobilePosting";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";

type VehicleGroup = "Catering / Event" | "Trucks / Trailers" | "Farming / Mining";
const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
const validPhone = (value: string) => /^0\d{9}$/.test(value.replace(/\D/g, "")) || /^27\d{9}$/.test(value.replace(/\D/g, ""));
const DRAFT = "loadlink-contract-draft-v20260823";

export default function PostContractPage() {
  const router = useRouter();
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const [ready, setReady] = useState(false);
  const [step, setStep] = useState(1);
  const [postingIntent, setPostingIntent] = useState<PostingIntent>("transport");
  const [intentChosen, setIntentChosen] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [equipmentNeeded,setEquipmentNeeded] = useState("");
  const [contactName, setContactName] = useState("");
  const [contact, setContact] = useState("");
  const [title, setTitle] = useState("");
  const [group, setGroup] = useState<VehicleGroup>("Trucks / Trailers");
  const [contractType, setContractType] = useState<ContractType | "">("");
  const [city, setCity] = useState("");
  const [coordinates, setCoordinates] = useState<ListingCoordinates>(null);
  const [startDate, setStartDate] = useState(today());
  const [duration, setDuration] = useState("");
  const [endDate, setEndDate] = useState("");
  const [endDateOverridden, setEndDateOverridden] = useState(false);
  const [frequency, setFrequency] = useState("");
  const [rate, setRate] = useState("");
  const [acceptOffers, setAcceptOffers] = useState(false);
  const [applicationDeadline, setApplicationDeadline] = useState("");
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const photoOwner=useRef("");const photoBusy=useRef(false);const [preparingPhotos,setPreparingPhotos]=useState(false);
  const [previews, setPreviews] = useState<string[]>([]);
  const [businessCover,setBusinessCover]=useState<File|null>(null);
  const [businessCoverPreview,setBusinessCoverPreview]=useState("");
  const [message, setMessage] = useState("");
  const [identityNeeded,setIdentityNeeded]=useState<IdentityAccess|null>(null);
  const [party,setParty]=useState<PostingParty|null>(null);const [setupStage,setSetupStage]=useState<PostingSetupStage>("loading");
  const [saving, setSaving] = useState(false);
  const submitLock = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const requestId = useRef("");

  const page = darkMode ? "bg-black text-white" : "bg-[#f4efe3] text-black";
  const surface = darkMode ? "border-white/12 bg-white/[.045] text-white backdrop-blur-2xl" : "border-black/10 bg-white/[.62] text-black backdrop-blur-2xl";
  const input = `h-12 w-full rounded-[15px] border px-4 text-sm font-semibold outline-none ${darkMode ? "border-white/12 bg-white/[.045] text-white placeholder:text-white/30" : "border-black/10 bg-white/[.62] text-black placeholder:text-black/35"}`;
  const muted = darkMode ? "text-white/52" : "text-black/52";
  const expectedEndDate = endDateOverridden ? endDate : suggestContractEndDate(startDate, duration);

  useEffect(() => {
    void (async () => {
      if (!isSupabaseConfigured) {
        window.location.replace(`/login?returnTo=${encodeURIComponent("/contracts/post")}`);
        return;
      }
      const intelligence = await getLoadLinkIntelligence();
      if (!intelligence.authenticated) {
        window.location.replace(`/login?returnTo=${encodeURIComponent("/contracts/post")}`);
        return;
      }
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        requestId.current = createSafeRandomId();
        try { requestId.current = localStorage.getItem(`${DRAFT}:request:${auth.user.id}`) || requestId.current; } catch {}
        photoOwner.current=auth.user.id;const recoveredPhotos=await restoreVehiclePhotos(auth.user.id,"contract:"+requestId.current);if(recoveredPhotos.length){setFiles(recoveredPhotos.slice(0,5));setPreviews(recoveredPhotos.slice(0,5).map(file=>URL.createObjectURL(file)));}
        try { localStorage.setItem(`${DRAFT}:request:${auth.user.id}`, requestId.current); } catch {}
        const profile = await supabase.from("profiles").select("full_name,company_name,phone").eq("id", auth.user.id).maybeSingle();
        const defaultCompany = String(profile.data?.company_name || "");
        const defaultName = String(profile.data?.full_name || auth.user.user_metadata?.full_name || "");
        const defaultPhone = String(profile.data?.phone || "");
        setCompanyName(defaultCompany);
        setContactName(defaultName);
        setContact(defaultPhone);
        let stored: string | null = null; try { stored = localStorage.getItem(`${DRAFT}:${auth.user.id}`); } catch {}
        if (stored) {
          try {
            const draft = JSON.parse(stored);
            setPostingIntent(draft.postingIntent === "driver" || draft.postingIntent === "equipment" ? draft.postingIntent : "transport");
            setIntentChosen(Boolean(draft.intentChosen) || Number(draft.step || 1) > 1);
            setCompanyName(draft.companyName || defaultCompany);
            setContactName(draft.contactName || defaultName);
            setContact(draft.contact || defaultPhone);
            setTitle(draft.title || ""); setGroup(draft.group || "Trucks / Trailers"); setContractType(CONTRACT_TYPES.find((type) => type === draft.contractType) || "");
            setCity(draft.city || ""); setStartDate(draft.startDate || today()); setDuration(draft.duration || ""); setEndDate(draft.endDate || ""); setEndDateOverridden(Boolean(draft.endDateOverridden)); setFrequency(draft.frequency || "");
            setRate(draft.rate || ""); setEquipmentNeeded(draft.equipmentNeeded || ""); setAcceptOffers(Boolean(draft.acceptOffers)); setApplicationDeadline(draft.applicationDeadline || ""); setDescription(draft.description || "");
            setStep(Math.min(recoveredPhotos.length ? 6 : 5, Math.max(1, Number(draft.step || 1))));
          } catch {}
        }
      }
      setReady(true);
    })().catch(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready || submitted) return;
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active || !data.user || data.user.id !== photoOwner.current) return;
      try { localStorage.setItem(`${DRAFT}:${photoOwner.current}`, JSON.stringify({ postingIntent, intentChosen, companyName, contactName, contact, title, group, contractType, city, startDate, duration, endDate, endDateOverridden, frequency, rate, equipmentNeeded, acceptOffers, applicationDeadline, description, step })); } catch {}
    });
    return () => { active = false; };
  }, [ready, submitted, postingIntent, intentChosen, companyName, contactName, contact, title, group, contractType, city, startDate, duration, endDate, endDateOverridden, frequency, rate, equipmentNeeded, acceptOffers, applicationDeadline, description, step]);

  useEffect(() => {
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      if(photoOwner.current && session?.user.id !== photoOwner.current) { window.location.reload(); }
    });
    return ()=>subscription.unsubscribe();
  }, []);

  useEffect(()=>()=>{if(businessCoverPreview)URL.revokeObjectURL(businessCoverPreview)},[businessCoverPreview]);
  async function chooseBusinessCover(event:ChangeEvent<HTMLInputElement>){
    const source=event.target.files?.[0];event.target.value="";
    if(!source){setBusinessCover(null);setBusinessCoverPreview("");return}
    const issue=validateImageFile(source,source.name||"Business cover image");
    if(issue){setMessage(issue);return}
    try{
      const prepared=await prepareImageFileForForm(source,{maxWidth:1500,maxHeight:900,quality:.8,namePrefix:"loadlink-business-cover"});
      setBusinessCover(prepared.file);
      setBusinessCoverPreview(prepared.previewUrl);
      setMessage("");
    }catch(e){setMessage(readableUploadError(e,"The business image could not be prepared."))}
  }
  async function applyIllustration(file:File){
    if(photoBusy.current||files.length||saving||submitted)throw Error("Remove the selected photos before using an illustration.");
    photoBusy.current=true;setPreparingPhotos(true);
    try{
      const {data:{user}}=await supabase.auth.getUser();
      if(!user||user.id!==photoOwner.current||!requestId.current)throw Error("Sign in again before saving your cover.");
      await saveVehiclePhotos(user.id,"contract:"+requestId.current,[file]);
      setFiles([file]);setPreviews([URL.createObjectURL(file)]);setMessage("");
    }finally{photoBusy.current=false;setPreparingPhotos(false);}
  }
  function removePhoto(index:number){if(photoBusy.current)return;const next=files.filter((_,i)=>i!==index);const removed=previews[index];if(removed?.startsWith("blob:"))URL.revokeObjectURL(removed);setFiles(next);setPreviews(previews.filter((_,i)=>i!==index));if(photoOwner.current)void saveVehiclePhotos(photoOwner.current,"contract:"+requestId.current,next);}
  async function choosePhotos(event: ChangeEvent<HTMLInputElement>) {
    const selected=Array.from(event.target.files||[]);event.target.value="";if(!selected.length||photoBusy.current)return;
    if(files.length>=5){setMessage("Five photo slots are filled.");return;}
    photoBusy.current=true;setPreparingPhotos(true);setMessage("");let next=[...files],urls=[...previews];
    try{for(const source of selected.slice(0,5-files.length)){const issue=validateImageFile(source);if(issue){setMessage(issue);continue;}try{const prepared=await prepareImageFileForForm(source,{maxWidth:1200,maxHeight:1200,quality:.72,namePrefix:"loadlink-contract"});next=[...next,prepared.file];urls=[...urls,prepared.previewUrl];setFiles(next);setPreviews(urls);}catch(error){setMessage(readableUploadError(error,"Photo could not be prepared. Try a smaller JPG."));}}}finally{if(photoOwner.current)await saveVehiclePhotos(photoOwner.current,"contract:"+requestId.current,next);photoBusy.current=false;setPreparingPhotos(false);}
  }

  function next() {
    if(photoBusy.current){setMessage("Photos are still being prepared.");return;}
    setMessage("");
    if(step===1 && !intentChosen){
      setMessage("Choose transport, equipment or a professional driver to continue.");
      return;
    }
    if (postingIntent === "driver") {
      router.push("/jobs/driver/post?term=contract");
      return;
    }
    if (step === 2 && (!companyName.trim() || !contactName.trim() || !validPhone(contact))) {
      setMessage(!companyName.trim() ? "Add the company or contracting business name." : !contactName.trim() ? "Add a contact person." : "Enter a valid South African contact number.");
      return;
    }
    if (step === 3 && (!title.trim() || !contractType || !description.trim() || (postingIntent==="equipment"&&!equipmentNeeded))) {
      setMessage(!contractType ? "Choose the type of contract being offered." : "Add a contract title and describe the scope and requirements.");
      return;
    }
    if (step === 4 && (!city.trim() || !startDate || startDate < today() || !duration.trim() || !frequency.trim())) {
      setMessage("Add the operating location, a valid start date, contract duration and work frequency.");
      return;
    }
    if (step === 4 && expectedEndDate && expectedEndDate < startDate) {
      setMessage("The expected completion date cannot be earlier than the contract start date.");
      return;
    }
    if (step === 5 && applicationDeadline && applicationDeadline < today()) {
      setMessage("The application or decision deadline cannot be in the past.");
      return;
    }
    if (step === 5 && !files.length) { setMessage(LISTING_MEDIA_REQUIRED); return; }
    setStep((value) => Math.min(6, value + 1));
  }

  async function upload(userId: string) {
    const urls: string[] = [];
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const type = inferUploadContentType(file);
      const path = `${userId}/contracts/${requestId.current}/${index}.${imageExtension(type)}`;
      const result = await supabase.storage.from("job-photos").upload(path, file, { cacheControl: "3600", contentType: type, upsert: true });
      if (result.error) throw result.error;
      urls.push(supabase.storage.from("job-photos").getPublicUrl(path).data.publicUrl);
    }
    return urls;
  }

  async function submit(event: FormEvent) {
    if(photoBusy.current){event.preventDefault();setMessage("Photos are still being prepared.");return;}
    event.preventDefault();
    if (step !== 6) { next(); return; }
    if (!files.length) { setStep(5); setMessage(LISTING_MEDIA_REQUIRED); return; }
    if (submitLock.current || saving || submitted || !party || identityNeeded) return;
    submitLock.current = true;
    setSaving(true); setMessage("");
    try {
      const intelligence = await getLoadLinkIntelligence();
      if (!intelligence.authenticated) throw new Error("Sign in to post this contract.");
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || !photoOwner.current || auth.user.id !== photoOwner.current) throw new Error("Your account changed. Reopen this posting form before submitting.");
      if (postingIntent === "driver") throw new Error("Choose the transport option to use this contract form.");
      if (!contractType) throw new Error("Choose a contract type before submitting.");
       if(postingIntent==="equipment"&&!equipmentNeeded)throw new Error("Select the equipment needed.");
      if (expectedEndDate && expectedEndDate < startDate) throw new Error("The contract completion date must follow the start date.");
      await requireVerifiedContacts([contact],true);
      const identity=await getMyIdentityAccess();if(!identitySubmissionReady(identity,"full")){setIdentityNeeded(identity);return;}setIdentityNeeded(null);
      const photos = await upload(auth.user.id);
      if (!photos.length) { setStep(5); throw new Error(LISTING_MEDIA_REQUIRED); }
      const structuredDescription = [
        `${party.kind==="organisation"?"Organisation":"Poster"}: ${companyName.trim()}`,
        `Contract type: ${contractType}`,
        equipmentNeeded.trim() ? `Equipment / vehicle needed: ${equipmentNeeded.trim()}` : "",
        // The representative’s legal name is not published when posting for an organisation.
        `Contract duration: ${duration.trim()}`,
        expectedEndDate ? `Expected completion date: ${expectedEndDate}` : "",
        `Frequency: ${frequency.trim()}`,
        applicationDeadline ? `Application / decision deadline: ${applicationDeadline}` : "",
        "",
        description.trim(),
      ].filter(Boolean).join("\n");
      const result = await supabase.rpc("loadlink_submit_contract", {
        p_title: title.trim(),
        p_city: city.trim(),
        p_vehicle_group: group,
        p_vehicle_needed: equipmentNeeded.trim() || "See contract scope",
        p_needed_on: startDate,
        p_rate: rate.trim(),
        p_posted_by: companyName.trim(),
        p_contact_number: contact.trim(),
        p_description: structuredDescription,
        p_photos: photos,
        p_client_request_id: requestId.current,
      });
      if (result.error) throw result.error;
      const listingId = result.data && typeof result.data === "object" && "id" in result.data ? String(result.data.id || "") : "";
      if (!listingId) throw new Error("The server did not return a contract reference. Your draft is saved; retry or check My Posts.");
      if(listingId && expectedEndDate){
        // The start date alone is not a completion date. Persist the actual
        // expected end date so the History reminder can be scheduled safely.
        const dateUpdate=await supabase.from("job_listings")
          .update({work_ends_at:`${expectedEndDate}T12:00:00+02:00`})
          .eq("id",listingId).eq("user_id",auth.user.id).select("id").maybeSingle();
        if(dateUpdate.error||!dateUpdate.data?.id){
          throw new Error("The contract was created, but its completion reminder date did not save. Please check My Posts before resubmitting.");
        }
      }
      if(listingId){
        const {error:offerError}=await supabase.from("job_offer_preferences").upsert({
          listing_id:listingId,owner_user_id:auth.user.id,accepts_offers:acceptOffers
        },{onConflict:"listing_id"});
        if(offerError)throw new Error("The contract was saved but its offer setting did not save. Please retry.");
      }
      if(listingId&&businessCover){
        const type=inferUploadContentType(businessCover);
        const coverPath=`${auth.user.id}/contracts/${requestId.current}/business-cover.${imageExtension(type)}`;
        const uploaded=await supabase.storage.from("job-photos").upload(coverPath,businessCover,{cacheControl:"3600",contentType:type,upsert:true});
        if(uploaded.error)throw new Error("The contract was saved but the optional business image could not upload. Retry to attach it.");
        const coverUrl=supabase.storage.from("job-photos").getPublicUrl(coverPath).data.publicUrl;
        const updated=await supabase.from("job_listings").update({poster_photo:coverUrl}).eq("id",listingId).eq("user_id",auth.user.id);
        if(updated.error)throw new Error("The contract was saved but the optional business image was not attached. Retry or edit the image in My Posts.");
      }
      if (listingId && coordinates) {
        const locationUpdate = await supabase.from("job_listings").update({ latitude: coordinates.latitude, longitude: coordinates.longitude }).eq("id", listingId).eq("user_id", auth.user.id);
        if (locationUpdate.error) console.warn("LoadLink location coordinates could not be attached", locationUpdate.error.message);
      }
      void clearVehiclePhotos(auth.user.id,"contract:"+requestId.current);
      try { localStorage.removeItem(`${DRAFT}:${auth.user.id}`); localStorage.removeItem(`${DRAFT}:request:${auth.user.id}`); } catch { /* Confirmed server success remains valid when local storage is unavailable. */ }
      setSubmitted(true); requestEmailOptIn();
      window.dispatchEvent(new CustomEvent("loadlink:toast", { detail: { kind: "success", title: "Contract submitted", message: "LoadLink received the contract. Opening your submission.", duration: 5200 } }));
      window.setTimeout(() => router.replace(listingId?"/submissions/"+encodeURIComponent(listingId):"/my-posts"), 850);
    } catch (error) {
      const raw = error instanceof Error ? error.message : String((error as { message?: unknown })?.message || "");
      setMessage(/postgres|supabase|row level security|pgrst/i.test(raw) ? "LoadLink could not publish this contract right now. Your information is still saved." : raw || "The contract could not be submitted.");
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  if (!ready) return <main className={`min-h-screen ${page}`}><LoadLinkLoading /></main>;
  const labels = ["Type", "Company", "Scope", "Timeline", "Commercial", "Review"];

  return (
    <main className={`min-h-screen ${page}`} data-loadlink-contract-post="20260823-polish">
      <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} />
      <section className="mx-auto max-w-3xl px-4 pb-16 pt-7 sm:px-5 sm:pt-10">
        <div className="mb-6"><p className={`text-[10px] font-black uppercase tracking-[.14em] ${muted}`}>Contract opportunity</p><h1 className="mt-2 text-[38px] font-black tracking-[-.055em] sm:text-[46px]">Post a contract</h1><p className={`mt-2 max-w-xl text-sm font-semibold leading-6 ${muted}`}>A contract has different requirements from a once-off job. Add the business, scope, operating period and commercial details clearly.</p></div>
          {!(((step>1&&!party)||identityNeeded)&&setupStage==="received")?<LoadLinkTruckProgress step={((step>1&&!party)||identityNeeded)?(1+(setupStage==="details"?3:setupStage==="identity"?2:1)):(step===1?1:step+3)} total={9} label={submitted?"Submitted":((step>1&&!party)||identityNeeded)?(setupStage==="details"?"Posting details":setupStage==="identity"?"Identity":"Posting account"): labels[step-1]} complete={submitted}/>:null}
        {(step>1&&!party)||identityNeeded?<PostingPartySetup onStage={setSetupStage} darkMode={darkMode} level="full" onReady={next=>{setParty(next);setCompanyName(next.name);setContactName(next.legalName);setContact(next.contact);setIdentityNeeded(null);setMessage("");}}/>:<form onSubmit={submit}>
          <section className={`rounded-[30px] border p-5 sm:p-7 ${surface}`}>
            {step === 1 ? <PostingIntentCards value={intentChosen?postingIntent:null} darkMode={darkMode} onChange={(next)=>{if(next!==postingIntent){setPostingIntent(next);setEquipmentNeeded("");setContractType("");}setIntentChosen(true);setMessage("")}}/> : null}
            {step === 2 ? <div className="grid gap-4">
              <h2 className="text-2xl font-black">Contact details</h2>
              <p className={`text-xs font-semibold ${muted}`}>These details are taken from your posting account.</p>
              <Field label={party?.kind==="organisation"?"Organisation name":"Your name"}><input type="text" value={companyName} readOnly placeholder="Company or contracting business" className={input}/></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Contact person"><input type="text" value={contactName} readOnly placeholder="Full name" className={input}/></Field>
                <Field label="Contact number"><input value={contact} readOnly type="tel" inputMode="numeric" autoComplete="tel" placeholder="0821234567" className={input}/></Field>
              </div>
              <button type="button" onClick={()=>{clearPostingPartyChoice();setSetupStage("loading");setParty(null);}} className="text-left text-xs font-semibold">Change posting account</button>
              {party?.kind==="organisation"?<div className={`rounded-[16px] border p-3 ${darkMode?"border-white/15":"border-black/10"}`}>
                <label className="block text-xs font-bold">Business cover photo — optional
                  <span className="mt-1 block text-[11px] font-normal opacity-60">Shown with your business details on this contract. No image is displayed if skipped.</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseBusinessCover} className="mt-3 block w-full text-xs"/>
                </label>
                {businessCoverPreview?<div className="mt-3"><LoadLinkImage src={businessCoverPreview} alt="Business cover preview" className="h-24 w-full rounded-lg object-cover"/>
                  <button type="button" onClick={()=>{setBusinessCover(null);setBusinessCoverPreview("")}} className="mt-2 text-xs font-bold">Remove image</button>
                </div>:null}
              </div>:null}
            </div>:null}
            {step === 3 ? <><h2 className="text-2xl font-black">Contract scope</h2><p className={`mt-2 text-xs font-semibold ${muted}`}>Describe the transport work, vehicles and other requirements in the scope below.</p><div className="mt-5 grid gap-4"><Field label="Contract title"><input type="text" inputMode="text" data-loadlink-text-keyboard="true" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. 12-month side tipper transport contract" className={input} /></Field><Field label="Type of contract"><PostingSelect required value={contractType} onChange={v=>setContractType(v as ContractType)} options={postingIntent==="equipment"?CONTRACT_TYPES.filter(t=>/equipment|plant|mobile|power|municipal|public|construction/i.test(t)):CONTRACT_TYPES} placeholder="Select a contract type" className={input}/></Field><Field label={postingIntent==="equipment"?"Equipment / mobile unit needed":"Truck or trailer needed — optional"}><PostingSelect value={equipmentNeeded} onChange={value=>{setEquipmentNeeded(value);setGroup(vehicleGroupForOption(value));}} options={postingIntent==="equipment"?EQUIPMENT_OPTIONS:TRANSPORT_OPTIONS} className={input} placeholder={postingIntent==="equipment"?"Select equipment":"Select vehicle (optional)"} required={postingIntent==="equipment"}/></Field>
              <p className={`text-xs leading-5 ${muted}`}>{postingIntent==="equipment"?"Specify quantity, capacity, site requirements, hire period, setup and maintenance responsibilities.":"Specify the vehicles needed for this contract."}</p>
              <Field label="Scope and requirements"><textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder={postingIntent==="equipment"?"Equipment specifications, quantity, hire period, delivery, setup and maintenance requirements":"Routes, cargo, capacity, compliance and delivery requirements"} className={`${input} min-h-36 resize-y py-4`} /></Field></div></> : null}
            {step === 4 ? <><h2 className="text-2xl font-black">Timeline and location</h2><p className={`mt-2 text-xs font-semibold ${muted}`}>Set the operating area and how long/frequently the contract will run.</p><div className="mt-5 grid gap-4 sm:grid-cols-2"><Field label="Operating location"><ExactListingLocationField value={city} onChange={setCity} onCoordinatesChange={setCoordinates} darkMode={darkMode} className={input} id="loadlink-contract-operating-location" /></Field><Field label="Contract starts"><LoadLinkDatePicker value={startDate} onChange={setStartDate} min={today()} darkMode={darkMode} ariaLabel="Contract start date" /></Field><Field label="Duration"><input type="text" inputMode="text" data-loadlink-text-keyboard="true" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="e.g. 12 months" className={input} /></Field><Field label="Expected completion date — optional"><LoadLinkDatePicker value={expectedEndDate} onChange={(value)=>{setEndDate(value);setEndDateOverridden(true)}} min={startDate||today()} darkMode={darkMode} ariaLabel="Expected contract completion date" /><span className={`mt-1 block text-[11px] leading-4 ${muted}`}>For a History reminder after the contract ends. Simple durations such as 12 months fill this automatically; check the date.</span></Field><Field label="Frequency"><PostingSelect value={frequency} onChange={setFrequency} options={["Daily","Weekly","Monthly","On demand","Continuous","Project-based","Other — see scope"]} className={input}/></Field></div></> : null}
            {step === 5 ? <><h2 className="text-2xl font-black">Commercial details</h2><p className={`mt-2 text-xs font-semibold ${muted}`}>Give operators enough information to decide whether the opportunity fits.</p><div className="mt-5 grid gap-4"><Field label="Rate / budget / tender terms"><input value={rate} onChange={(e) => setRate(e.target.value)} inputMode="decimal" placeholder="e.g. R28/km, R180 000/month or tender terms" className={input} /></Field>{postingIntent!=="equipment"?<PosterTransportPriceGuide darkMode={darkMode} contract onUseRate={setRate}/>:null}<label className="flex items-start gap-3 rounded-xl border border-current/15 p-3 text-sm font-semibold"><input type="checkbox" className="mt-1" checked={acceptOffers} onChange={e=>setAcceptOffers(e.target.checked)}/><span>Accept formal offers<span className="mt-1 block text-xs font-normal opacity-65">Suppliers can quote through LoadLink Messages.</span></span></label><Field label="Application or decision deadline — optional"><LoadLinkDatePicker value={applicationDeadline} onChange={setApplicationDeadline} min={today()} darkMode={darkMode} ariaLabel="Application or decision deadline" /></Field><label className={`block rounded-[20px] border p-4 ${darkMode ? "border-white/12" : "border-black/8"}`}><span className="text-xs font-black">Listing cover</span><span className={`mt-1 block text-[10px] font-semibold ${muted}`}>Upload up to 5 relevant photos, or choose an illustration. Required.</span><input type="file" accept="image/*" multiple disabled={preparingPhotos} onChange={choosePhotos} className="mt-3 block w-full text-xs" /></label><ListingMediaRecommendation/>{!previews.length?<ListingCoverCustomizer details={{title,location:city,vehicle:equipmentNeeded||group,rate,timing:[contractType,duration,applicationDeadline&&"Closes "+applicationDeadline].filter(Boolean).join(" · "),poster:companyName}} kind={postingIntent==="equipment"?"equipment":"contract"} disabled={preparingPhotos||saving} onApply={applyIllustration}/>:null}{previews.length ? <div className="grid grid-cols-3 gap-2">{previews.map((url, index) => <div key={url} className="relative"><LoadLinkImage src={url} alt={`Selected contract photo ${index + 1}`} className="aspect-square w-full rounded-[16px] object-cover" /><button type="button" disabled={preparingPhotos} onClick={()=>removePhoto(index)} aria-label={`Remove photo ${index+1}`} className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-full bg-black/75 text-white">×</button></div>)}</div> : null}</div></> : null}
            {step === 6 ? <><h2 className="text-2xl font-black">Review contract</h2><p className={`mt-2 text-xs font-semibold ${muted}`}>Check the opportunity before submitting it to LoadLink.</p><div className={`mt-5 divide-y rounded-[20px] border ${darkMode ? "divide-white/10 border-white/10" : "divide-black/8 border-black/8"}`}><Review label={party?.kind==="organisation"?"Organisation":"Poster"} value={companyName} /><Review label="Contact" value={contact} /><Review label="Contract" value={title} /><Review label="Type" value={contractType} /><Review label="Start" value={`${startDate} · ${duration}`} /><Review label="Expected end" value={expectedEndDate || "Not specified — confirm completion from Messages"} /><Review label="Frequency" value={frequency} /><Review label="Location" value={city} /><Review label="Distance" value={coordinates ? "Exact coordinates enabled" : "City / province only"} /><Review label="Terms" value={rate || "Not specified"} /><Review label="Equipment" value={equipmentNeeded || "Not specified"} /><Review label="Formal offers" value={acceptOffers?"Accepting offers":"Not accepting offers"}/><Review label="Business photo" value={businessCover?"Included":"Not added"}/></div></> : null}
            {message ? <div role="status" className={`mt-5 rounded-[17px] border px-4 py-3 text-xs font-bold ${darkMode ? "border-white/14 bg-white/[.05]" : "border-black/10 bg-black/[.035]"}`}>{message}</div> : null}
            <div className="mt-6 flex flex-wrap gap-2">{intentChosen ? <LoadLinkContractCancel20260826 darkMode={darkMode} /> : null}{step > 1 ? <button type="button" onClick={() => { setMessage(""); setStep((value) => value - 1); }} className={`h-12 rounded-[16px] border px-5 text-xs font-black ${darkMode ? "border-white/14" : "border-black/10"}`}>Back</button> : null}{step < 6 ? <button type="button" onClick={next} disabled={step === 5 && (!files.length || preparingPhotos)} aria-describedby={step === 5 ? "listing-media-recommendation" : undefined} className={darkMode ? "h-12 flex-1 rounded-[16px] bg-white text-sm font-black text-black" : "h-12 flex-1 rounded-[16px] bg-black text-sm font-black text-white"}>Continue</button> : <button type="submit" disabled={saving || submitted || preparingPhotos || !files.length} className={darkMode ? "h-12 flex-1 rounded-[16px] bg-white text-sm font-black text-black disabled:opacity-45" : "h-12 flex-1 rounded-[16px] bg-black text-sm font-black text-white disabled:opacity-45"}>{submitted ? "Submitted" : saving ? "Submitting…" : "Submit contract"}</button>}</div>
            {step === 2 ? <SensitiveInformationNotice purpose="listing" /> : null}
          </section>
        </form>}
      </section>
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-2 block text-[10px] font-black uppercase tracking-[.08em] opacity-48">{label}</span>{children}</label>;
}
function Review({ label, value }: { label: string; value: string }) {
  return <div className="grid grid-cols-[88px_1fr] gap-3 px-4 py-3.5"><span className="text-[10px] font-black uppercase opacity-40">{label}</span><span className="min-w-0 text-xs font-semibold">{value}</span></div>;
}

