export const VEHICLE_DRAFT_KEY = "loadlink-vehicle-draft-v1";
export const VEHICLE_DRAFT_OWNER_KEY = "loadlink-smart-vehicle-draft-owner";
export const VEHICLE_SUBMISSION_KEY = "loadlink-vehicle-submission-id";
export const VEHICLE_DRAFT_MODE_KEY = "loadlink-vehicle-draft-mode";
export type VehicleDraftMode = "vehicle" | "mobile-unit";
export function vehicleDraftMode(draft: VehicleDraft | null): VehicleDraftMode { return draft?.vehicleCategory === "mobile_unit" || (!draft?.vehicleCategory && draft?.entryMode === "mobile-unit") ? "mobile-unit" : "vehicle"; }
export function activeVehicleDraftMode(): VehicleDraftMode { try { const raw = localStorage.getItem(VEHICLE_DRAFT_MODE_KEY); if(raw==="vehicle"||raw==="mobile-unit") return raw; return vehicleDraftMode(JSON.parse(localStorage.getItem(VEHICLE_DRAFT_KEY)||"null")); } catch { return "vehicle"; } }
function modeKey(key:string,userId:string,mode:VehicleDraftMode){return `${key}:${userId}:${mode}`;}

/** Preserve the selected listing step across mobile photo-picker tab reloads.
 * Keys are scoped to the signed-in account and individual submission. */
export function vehicleWizardStepKey(userId: string, submissionId: string) {
  return `loadlink:vehicle-wizard-step:${userId}:${submissionId}`;
}
export function readVehicleWizardStep(userId?: string, submissionId?: string) {
  if (typeof window === "undefined") return 0;
  try {
    const owner = userId || localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY) || "";
    const submission = submissionId || localStorage.getItem(VEHICLE_SUBMISSION_KEY) || "";
    if (!owner || !submission || !hasVehicleDraft(readVehicleDraft(owner))) return 0;
    const n = Number(localStorage.getItem(vehicleWizardStepKey(owner, submission)));
    return Number.isInteger(n) && n >= 0 && n <= 3 ? n : 0;
  } catch { return 0; }
}
export function saveVehicleWizardStep(step: number) {
  if (typeof window === "undefined" || !Number.isInteger(step) || step < 0 || step > 3) return;
  try {
    const owner=localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY)||"";
    const submission=localStorage.getItem(VEHICLE_SUBMISSION_KEY)||"";
    if (owner && submission) localStorage.setItem(vehicleWizardStepKey(owner,submission),String(step));
  } catch {}
}

const VEHICLE_ACTIVE_TAB_KEY = "loadlink-vehicle-draft-active-tab:";
export function isVehicleDraftActiveInTab(userId: string) {
  try { return Boolean(userId && sessionStorage.getItem(VEHICLE_ACTIVE_TAB_KEY + userId + ":" + activeVehicleDraftMode()) === "1"); }
  catch { return false; }
}
export function markVehicleDraftActiveInTab(userId: string) {
  try { if (userId) sessionStorage.setItem(VEHICLE_ACTIVE_TAB_KEY + userId + ":" + activeVehicleDraftMode(), "1"); }
  catch {}
}

export type VehicleDraft = Record<string, string | number | boolean | null>;

export function hasVehicleDraft(draft: VehicleDraft | null) {
  return Boolean(draft && ["vehicleCategory", "vehicleSubtype", "brand", "modelName", "title", "description"].some(key => typeof draft[key] === "string" && String(draft[key]).trim()));
}
export function readVehicleDraft(userId?: string, mode?:VehicleDraftMode): VehicleDraft | null {
  if (typeof window === "undefined") return null;
  try {
    if (userId && localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY) !== userId) return null;
    const value = JSON.parse(localStorage.getItem(VEHICLE_DRAFT_KEY) || "null");
    if(mode && vehicleDraftMode(value)!==mode) return null;
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return Object.fromEntries(Object.entries(value).filter(([, item]) => item === null || ["string", "number", "boolean"].includes(typeof item))) as VehicleDraft;
  } catch { return null; }
}
export function scopeVehicleDraft(userId: string, requestedMode?:VehicleDraftMode) {
  if (typeof window === "undefined") return;
  try {
    const previous = localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY)||"";
    const raw = readVehicleDraft();
    // A pre-upgrade draft is classified from its actual category, not the entry URL.
    const previousMode = raw && hasVehicleDraft(raw) ? vehicleDraftMode(raw) : activeVehicleDraftMode();
    const mode = requestedMode || (previous===userId ? previousMode : "vehicle");
    if(previous===userId && previousMode===mode) { localStorage.setItem(VEHICLE_DRAFT_MODE_KEY,mode); return; }
    if(previous) for(const key of [VEHICLE_DRAFT_KEY,VEHICLE_SUBMISSION_KEY]){
      const value=localStorage.getItem(key);
      if(value) localStorage.setItem(modeKey(key,previous,previousMode),value);
      else localStorage.removeItem(modeKey(key,previous,previousMode));
    }
    const legacyRaw=userId?localStorage.getItem(`${VEHICLE_DRAFT_KEY}:${userId}`):null;
    let legacyMode:VehicleDraftMode="vehicle";
    try{legacyMode=vehicleDraftMode(JSON.parse(legacyRaw||"null"));}catch{}
    for(const key of [VEHICLE_DRAFT_KEY,VEHICLE_SUBMISSION_KEY]){
      let value=userId?localStorage.getItem(modeKey(key,userId,mode)):null;
      if(userId&&legacyRaw&&legacyMode===mode){if(!value)value=localStorage.getItem(`${key}:${userId}`);localStorage.removeItem(`${key}:${userId}`);}
      if(value) localStorage.setItem(key,value);else localStorage.removeItem(key);
    }
    if(userId){localStorage.setItem(VEHICLE_DRAFT_OWNER_KEY,userId);localStorage.setItem(VEHICLE_DRAFT_MODE_KEY,mode);}
    else{localStorage.removeItem(VEHICLE_DRAFT_OWNER_KEY);localStorage.removeItem(VEHICLE_DRAFT_MODE_KEY);}
  }catch{}
}
export function clearVehicleDraft(userId?: string) {
  if (typeof window === "undefined") return;
  try {
    const owner = userId || localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY);
    const submission = localStorage.getItem(VEHICLE_SUBMISSION_KEY) || (owner ? localStorage.getItem(`${VEHICLE_SUBMISSION_KEY}:${owner}`) : "") || "";
    if (owner && submission) localStorage.removeItem(vehicleWizardStepKey(owner, submission));
    for (const key of [VEHICLE_DRAFT_KEY, VEHICLE_SUBMISSION_KEY]) {
      if (!userId || localStorage.getItem(VEHICLE_DRAFT_OWNER_KEY) === userId) localStorage.removeItem(key);
      if (owner) localStorage.removeItem(modeKey(key,owner,activeVehicleDraftMode()));
    }
    if (owner) try { sessionStorage.removeItem(VEHICLE_ACTIVE_TAB_KEY + owner + ":" + activeVehicleDraftMode()); } catch {}
    window.dispatchEvent(new Event("loadlink-vehicle-draft-changed"));
  } catch {}
}
export function vehicleDraftHref(draft: VehicleDraft) {
  return `/list-your-vehicle?entry=${draft.vehicleCategory === "mobile_unit" ? "mobile-unit" : "vehicle"}&resume=1#listing-form`;
}
