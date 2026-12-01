"use client";

import { usePathname } from "next/navigation";
import { clearVehicleDraft, readVehicleWizardStep, saveVehicleWizardStep, VEHICLE_DRAFT_OWNER_KEY, VEHICLE_SUBMISSION_KEY } from "@/lib/vehicleDraft";
import { clearVehiclePhotos as clearVehiclePhotoDraft } from "@/lib/vehiclePhotoDraft";
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from "react";

const STEP_LABELS = ["Type", "Vehicle details", "Photos & documents", "Review"] as const;
const FORM_ID = "vehicle-listing-form";
type ListingKind = "vehicle" | "mobile-unit";

function getWizardSections() {
  const form = document.querySelector<HTMLFormElement>(`form#${FORM_ID}`);
  if (!form) return { form: null, sections: [] as HTMLElement[] };
  const sections = Array.from(form.querySelectorAll<HTMLElement>(":scope > section")).slice(0, STEP_LABELS.length);
  return { form, sections };
}

function revealStep(step: number) {
  const { form, sections } = getWizardSections();
  if (!form || !sections.length) return false;
  const safeStep = Math.max(0, Math.min(step, sections.length - 1));

  sections.forEach((section, index) => {
    const active = index === safeStep;
    section.hidden = !active;
    section.setAttribute("aria-hidden", active ? "false" : "true");
    section.dataset.loadlinkWizardStep = String(index + 1);
    section.dataset.loadlinkWizardActive = active ? "true" : "false";
  });

  form.dataset.loadlinkWizardReady = "true";
  return true;
}

function firstInvalidControl(section: HTMLElement) {
  const controls = Array.from(section.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input, select, textarea"));
  // Catch contradictory mass figures before users spend time uploading images.
  const gvm=section.querySelector<HTMLInputElement>('input[data-loadlink-gvm="true"]');
  const payload=section.querySelector<HTMLInputElement>('input[data-loadlink-payload="true"]');
  if(payload){
    const mismatch=Boolean(gvm?.value&&payload.value&&Number(payload.value)>Number(gvm.value));
    payload.setCustomValidity(mismatch?"Payload cannot exceed the vehicle's gross vehicle mass (GVM).":"");
  }
  return controls.find(control => !control.disabled && !control.checkValidity()) ?? null;
}

function confirmationButton(section: HTMLElement) {
  return Array.from(section.querySelectorAll<HTMLButtonElement>("button")).find((button) => /confirm (truck model|vehicle details)/i.test(button.textContent || "")) || null;
}

export default function LoadLinkVehicleWizardController20260825({ darkMode, listingKind = "vehicle" }: { darkMode: boolean; listingKind?: ListingKind }) {
  const pathname = usePathname();
  const onListingRoute = pathname === "/list-your-vehicle" || pathname === "/list-your-truck";
  const [activeStep, setActiveStep] = useState(() => typeof window === "undefined" ? 0 : readVehicleWizardStep());
  const [formReady, setFormReady] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const lastStep = STEP_LABELS.length - 1;
  const listingLabel = listingKind === "mobile-unit" ? "mobile unit" : "vehicle";
  // Safari/Android may discard the page when the OS photo picker or camera opens.
  // Initial state restores the saved step without flashing Step 1.
  useEffect(() => {
    if (onListingRoute && formReady) saveVehicleWizardStep(activeStep);
  }, [activeStep, formReady, onListingRoute]);

  const applyStep = useCallback(() => {
    const { sections } = getWizardSections();
    if (sections.length && activeStep >= sections.length) {
      setActiveStep(Math.max(0, sections.length - 1));
      return true;
    }
    const ready = revealStep(activeStep);
    setFormReady(ready);
    return ready;
  }, [activeStep]);

  useLayoutEffect(() => {
    if (!onListingRoute) return;
    let frame = 0;
    const sync = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => applyStep());
    };
    applyStep();
    const { form } = getWizardSections();
    const observer = new MutationObserver(sync);
    if (form) observer.observe(form, { childList: true, subtree: false });
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [applyStep, onListingRoute]);

  useEffect(() => {
    if (!formReady) return;
    revealStep(activeStep);
    const { sections } = getWizardSections();
    const section = sections[activeStep];
    if (!section) return;
    const timer = window.setTimeout(() => section.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    return () => window.clearTimeout(timer);
  }, [activeStep, formReady]);

  useEffect(() => {
    if (!onListingRoute || !formReady) return;
    const { form } = getWizardSections();
    if (!form) return;
    const showInvalid = (event: Event) => {
      const { sections } = getWizardSections();
      const index = sections.findIndex(section => section.contains(event.target as Node));
      if (index < 0) return;
      revealStep(index);
      setActiveStep(index);
    };
    form.addEventListener("invalid", showInvalid, true);
    return () => form.removeEventListener("invalid", showInvalid, true);
  }, [onListingRoute, formReady]);

  const progress = useMemo(() => `${Math.round(((activeStep + 1) / STEP_LABELS.length) * 100)}%`, [activeStep]);

  function goNext() {
    const { sections } = getWizardSections();
    const section = sections[activeStep];
    if (!section) return;

    const invalid = firstInvalidControl(section);
    if (invalid) {
      invalid.reportValidity();
      invalid.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (activeStep === 0 && confirmationButton(section) && !section.querySelector('[data-loadlink-model-confirmed="true"]')) {
      confirmationButton(section)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (activeStep === 0 && sections.length < 2) return;

    if (activeStep + 1 >= sections.length) return;
    setActiveStep((step) => Math.min(lastStep, step + 1));
  }

  // The inline Next control and the sticky wizard footer use the same step transition.
  useEffect(()=>{
    const go=()=>goNext();
    window.addEventListener("loadlink-vehicle-next-step",go);
    return()=>window.removeEventListener("loadlink-vehicle-next-step",go);
  });
  function goBack() {
    setActiveStep((step) => Math.max(0, step - 1));
  }

  function submitFromReview() {
    const { form } = getWizardSections();
    if (!form) return;
    const existingSubmit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    if (existingSubmit?.disabled) return;
    // Native validation remains in force; invalid controls reveal their step.
    if (typeof form.requestSubmit === "function") form.requestSubmit(existingSubmit || undefined);
    else existingSubmit?.click();
  }

  useEffect(() => {
    const openStep = (event: Event) => {
      const target = (event as CustomEvent<{ step?: number }>).detail?.step;
      if (typeof target !== "number" || !Number.isInteger(target)) return;
      setActiveStep(Math.min(lastStep, Math.max(0, target)));
    };
    window.addEventListener("loadlink-vehicle-open-step", openStep);
    return () => window.removeEventListener("loadlink-vehicle-open-step", openStep);
  }, [lastStep]);

  async function confirmCancelListing() {
    try {
      const owner = localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY) || "";
      const submissionId = localStorage.getItem(VEHICLE_SUBMISSION_KEY) || "";
      if (owner && submissionId) await Promise.race([
        clearVehiclePhotoDraft(owner, submissionId),
        new Promise<void>(resolve => window.setTimeout(resolve, 1500)),
      ]);
      clearVehicleDraft();
    } catch {}
    // A full reset is intentional: Next.js client navigation can retain old file-input state.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/list-your-vehicle";
  }

  if (!onListingRoute) return null;
  return (
    <>
      <section
        data-loadlink-owned-vehicle-wizard="true" className={`sticky top-20 z-30 border-y px-4 py-3 backdrop-blur-xl ${darkMode ? "border-white/10 bg-black/88" : "border-black/10 bg-[#f8f9fa]/90"}`}
        aria-label={`${listingLabel} listing progress`}
        data-loadlink-source-wizard="jobs-style-working-v3"
      >
        <div className="mx-auto max-w-5xl">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[.12em] opacity-45">Step {activeStep + 1} of {STEP_LABELS.length}</p>
              <p className="mt-1 text-sm font-bold">{STEP_LABELS[activeStep]}</p>
            </div>
            <span className="text-[11px] font-semibold opacity-45">{progress}</span>
          </div>
          <div className={`mt-3 h-1 overflow-hidden rounded-full ${darkMode ? "bg-white/10" : "bg-black/10"}`}>
            <div className="h-full rounded-full bg-[#f6b800] transition-[width] duration-300" style={{ width: progress }} />
          </div>
        </div>
      </section>

      {formReady ? (
        <nav
          data-loadlink-owned-vehicle-wizard="true" data-loadlink-vehicle-step-nav="true" className={`fixed inset-x-0 bottom-0 z-40 border-t px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 backdrop-blur-2xl ${darkMode ? "border-white/10 bg-black/88" : "border-black/10 bg-[#f8f9fa]/90"}`}
          aria-label={`${listingLabel} listing step controls`}
        >
          <div className="loadlink-vehicle-step-actions mx-auto max-w-5xl" data-has-back={activeStep > 0}>
            <button type="button" aria-label={`Cancel ${listingLabel} listing`} onClick={() => setCancelOpen(true)} className={`rounded-lg border font-semibold ${darkMode ? "border-white/14 bg-white/[.025] text-white/70" : "border-black/12 bg-white/30 text-black/65"}`}>Cancel</button>
            {activeStep > 0 ? <button type="button" onClick={goBack} className={`rounded-lg border font-semibold ${darkMode ? "border-white/14" : "border-black/12"}`}>Back</button> : null}
            {activeStep < lastStep ? <button type="button" onClick={goNext} className="rounded-lg bg-[#f6b800] font-semibold text-black transition active:scale-[.99]">Continue</button> : <button type="button" onClick={submitFromReview} className="min-h-12 rounded-lg bg-[#f6b800] px-4 text-sm font-semibold text-black">Submit for verification</button>}
          </div>
        </nav>
      ) : null}

      {cancelOpen ? (
        <div className="fixed inset-0 z-[2147483500] grid place-items-end bg-black/58 p-3 backdrop-blur-[6px] sm:place-items-center" role="dialog" aria-modal="true" aria-label={`Cancel ${listingLabel} listing`}>
          <section className={`w-full max-w-md rounded-[26px] border p-5 shadow-2xl backdrop-blur-2xl ${darkMode ? "border-white/12 bg-[#0b0b0b]/92 text-white" : "border-white/70 bg-white/88 text-black"}`}>
            <p className="text-[10px] font-black uppercase tracking-[.12em] opacity-45">Listing draft</p>
            <h2 className="mt-2 text-2xl font-black tracking-[-.035em]">Cancel {listingLabel} listing?</h2>
            <p className="mt-2 text-sm font-semibold leading-6 opacity-58">Your saved {listingLabel} draft will be cleared from this device. Nothing will be published.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setCancelOpen(false)} className={`min-h-12 rounded-[15px] border px-4 text-sm font-bold ${darkMode ? "border-white/14 bg-white/[.035]" : "border-black/10 bg-black/[.025]"}`}>Keep editing</button>
              <button type="button" onClick={confirmCancelListing} className="min-h-12 rounded-[15px] bg-[#f6b800] px-4 text-sm font-black text-black">Cancel listing</button>
            </div>
          </section>
        </div>
      ) : null}

      <style jsx global>{`
        body form#vehicle-listing-form[data-loadlink-guided-form="true"] > section[hidden],
        body form#vehicle-listing-form[data-loadlink-guided-form="true"][data-loadlink-wizard-ready="true"] > section:not([data-loadlink-wizard-active="true"]),
        body form#vehicle-listing-form[data-loadlink-guided-form="true"]:not([data-loadlink-wizard-ready="true"]) > section:not(:first-of-type) {
          display: none !important;
        }
        [data-loadlink-vehicle-listing-shell] #vehicle-listing-form [class*="text-[#b88900]"],
        [data-loadlink-vehicle-listing-shell] #vehicle-listing-form [class*="text-[#f6b800]"] {
          color: inherit !important;
          opacity: .52;
        }
      `}</style>
    </>
  );
}
