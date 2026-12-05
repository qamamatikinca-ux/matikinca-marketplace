"use client";

import IdentityRequirementPanel from "@/components/IdentityRequirementPanel";
import {getMyIdentityAccess,type IdentityAccess} from "@/lib/identityAccess";
import DealerSellerClassification from "@/components/DealerSellerClassification";
import SensitiveInformationNotice from "@/components/SensitiveInformationNotice";
import { getLoadLinkIntelligence, type SellerKind } from "@/lib/loadlinkIntelligence";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import SubmissionSuccess from "@/components/SubmissionSuccess";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import { canOpenDealerSection } from "@/lib/dealer/access";
import { isAuthenticatedUser, loginHref } from "@/lib/auth";
import { dealerFetch } from "@/lib/dealer/client";
import type { DealerAppointment, DealerInsight, DealerInventoryItem, DealerLead, DealerProfile, DealerSection, DealerStaffMember, DealerSummary, DealerWorkspaceState } from "@/lib/dealer/types";
import { supabase } from "@/lib/supabaseClient";
import { useLoadLinkTheme } from "@/lib/useLoadLinkTheme";
import DealerActivity from "./DealerActivity";
import TradeInNetwork from "./TradeInNetwork";
import DealerAnalytics from "./DealerAnalytics";
import DealerBilling from "./DealerBilling";
import DealerCustomers from "./DealerCustomers";
import DealerInventory from "./DealerInventory";
import DealerLeads from "./DealerLeads";
import DealerMarketing from "./DealerMarketing";
import DealerMessages from "./DealerMessages";
import DealerOverview from "./DealerOverview";
import DealerCompactOverview from "./DealerCompactOverview";
import DealerAccessPanel from "./DealerAccessPanel";
import DealerIntelligencePanel from "./DealerIntelligencePanel";
import DealerReviews from "./DealerReviews";
import DealerShell, {DealerToolDirectory} from "./DealerShell";
import DealerShowroom from "./DealerShowroom";
import DealerSettings from "./DealerSettings";
import DealerSupport from "./DealerSupport";
import DealerTeam from "./DealerTeam";
import DealerVerification from "./DealerVerification";
import { PrimaryButton, Surface } from "./ui";

const emptySummary: DealerSummary = { live_stock: 0, draft_stock: 0, pending_stock: 0, reserved_stock: 0, sold_30d: 0, new_leads: 0, overdue_followups: 0, unread_messages: 0, appointments_today: 0, quotes_open: 0, stock_views_30d: 0, leads_30d: 0, response_rate: 0, avg_response_minutes: null, followers: 0, active_statuses: 0, profile_completion: 0 };

export default function DealerWorkspace() {
  const { darkMode, toggleTheme } = useLoadLinkTheme();
  const params = useSearchParams();
  const [loading, setLoading] = useState(true);
  const [requiresDealerPlan, setRequiresDealerPlan] = useState(false);
  const [sellerSetup,setSellerSetup]=useState<SellerKind|"choose"|null>(null);
  const [setupName,setSetupName]=useState("");const [setupLocation,setSetupLocation]=useState("");const [setupBusy,setSetupBusy]=useState(false);const [setupIdentity,setSetupIdentity]=useState<IdentityAccess|null>(null);const [setupAuthority,setSetupAuthority]=useState(false);
  const [context, setContext] = useState<DealerWorkspaceState | null>(null);
  const [profile, setProfile] = useState<DealerProfile | null>(null);
  const [summary, setSummary] = useState<DealerSummary>(emptySummary);
  const [insights, setInsights] = useState<DealerInsight[]>([]);
  const [leads, setLeads] = useState<DealerLead[]>([]);
  const [inventory, setInventory] = useState<DealerInventoryItem[]>([]);
  const [appointments, setAppointments] = useState<DealerAppointment[]>([]);
  const [staff, setStaff] = useState<DealerStaffMember[]>([]);
  const [statusComposerRequested,setStatusComposerRequested]=useState(false);
  const [section, setSection] = useState<DealerSection>((params.get("section") as DealerSection) || "overview");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [successText, setSuccessText] = useState({ title: "Done", message: "LoadLink updated your dealership." });
  const [refreshing,setRefreshing]=useState(false);
  const [failedAreas,setFailedAreas]=useState<string[]>([]);
  const [updatedAt,setUpdatedAt]=useState("");
  const [hasSummary,setHasSummary]=useState(false);
  const contextRef=useRef<DealerWorkspaceState|null>(null);
  const refreshTimer = useRef<number | null>(null);
  const refreshRunning = useRef(false);
  const refreshAgain = useRef(false);

  const refreshCore = useCallback(async () => {
    if (refreshRunning.current) { refreshAgain.current = true; return; }
    refreshRunning.current = true;setRefreshing(true);
    try {
      const can=(permission:string)=>Boolean(contextRef.current?.permissions.includes(permission as DealerWorkspaceState["permissions"][number]));
      const scope=contextRef.current?.dealership_id;
      const [summaryData, intelligence, leadData, inventoryData, appointmentData, teamData, latestContext] = await Promise.allSettled([
        dealerFetch<DealerSummary>("/api/dealer/summary"),
        dealerFetch<{ items: DealerInsight[] }>("/api/dealer/intelligence"),
        can("leads.read") ? dealerFetch<{ items: DealerLead[] }>(`/api/dealer/leads?page=1&page_size=6&scope=${contextRef.current?.role==="sales_agent"?"mine":"all"}`) : Promise.resolve({items:[]}),
        can("inventory.read") ? dealerFetch<{ items: DealerInventoryItem[] }>("/api/dealer/inventory?page=1&page_size=60&stock=all&publication=all&moderation=all&sort=newest") : Promise.resolve({items:[]}),
        can("leads.read") ? dealerFetch<{ items: DealerAppointment[] }>("/api/dealer/appointments?range=today") : Promise.resolve({items:[]}),
        can("team.read") ? dealerFetch<{ staff: DealerStaffMember[] }>("/api/dealer/team") : Promise.resolve({staff:[]}),
        dealerFetch<{context:DealerWorkspaceState|null;profile:DealerProfile|null}>("/api/dealer/context"),
      ]);
      if(contextRef.current?.dealership_id!==scope)return;
      if(latestContext.status==="fulfilled"){const next=latestContext.value.context;if(!next||next.dealership_id!==scope){contextRef.current=null;setContext(null);setProfile(null);setSummary(emptySummary);setHasSummary(false);setLeads([]);setInventory([]);setAppointments([]);setStaff([]);setInsights([]);setError("Your dealership access changed. Reload to continue.");return;}contextRef.current=next;setContext(next);if(latestContext.value.profile){const incoming=latestContext.value.profile;setProfile(old=>old&&JSON.stringify(old)===JSON.stringify(incoming)?old:incoming);}}
      if (summaryData.status === "fulfilled") {setSummary(summaryData.value);setHasSummary(true);setUpdatedAt(new Date().toISOString());}
      setFailedAreas([summaryData,intelligence,leadData,inventoryData,appointmentData,teamData,latestContext].flatMap((result,index)=>result.status==="rejected"?[["Summary","Briefing","Leads","Inventory","Appointments","Team","Account access"][index]]:[]));
      if (intelligence.status === "fulfilled") setInsights(intelligence.value.items || []);
      if (leadData.status === "fulfilled") setLeads(leadData.value.items || []);
      if (inventoryData.status === "fulfilled") setInventory(inventoryData.value.items || []);
      if (appointmentData.status === "fulfilled") setAppointments(appointmentData.value.items || []);
      if (teamData.status === "fulfilled") setStaff(teamData.value.staff || []);
    } finally {
      refreshRunning.current = false;setRefreshing(false);
      if (refreshAgain.current) { refreshAgain.current = false; void refreshCore(); }
    }
  }, []);

  const queueRefresh = useCallback(() => {
    if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
    refreshTimer.current = window.setTimeout(() => { refreshTimer.current = null; void refreshCore(); }, 300);
  }, [refreshCore]);

  const boot = useCallback(async () => {
    setLoading(true); setError(""); setRequiresDealerPlan(false);
    const { data: { user } } = await supabase.auth.getUser();
    if (!isAuthenticatedUser(user)) { window.location.assign(loginHref("/dealer")); return; }
    try {
      const data = await dealerFetch<{ context: DealerWorkspaceState | null; profile: DealerProfile | null }>("/api/dealer/context");
      if (!data.context?.dealership_id || !data.profile) {
        const intelligence = await getLoadLinkIntelligence();
        const entitled = intelligence.capabilities?.dealer_tools === true || (intelligence.plan === "dealer" && ["active","trial","trialing","grace_period","cancelled"].includes(String(intelligence.plan_state)));
        if (!entitled) {
          setRequiresDealerPlan(true);
          return;
        }
        setSetupIdentity(await getMyIdentityAccess());
        setSellerSetup(intelligence.seller_kind||"choose");
        return;
      }
      if (data.context?.role === "owner" && data.context.subscription_status === "expired") {
        setRequiresDealerPlan(true);
        return;
      }
      contextRef.current=data.context;setContext(data.context); setProfile(data.profile);
      if (data.context?.dealership_id) await refreshCore();
    } catch (e) { setError(e instanceof Error ? e.message : "Dealer could not be opened."); }
    finally { setLoading(false); }
  }, [refreshCore]);

  useEffect(() => { void boot(); }, [boot]);
  useEffect(() => {
    if (!context?.dealership_id) return;
    const channel = supabase.channel(`dealer-${context.dealership_id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "user_notifications" }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_leads", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "job_listings", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_statuses", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_updates", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_staff", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .subscribe();
    return () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [context?.dealership_id, queueRefresh]);

  const validSection = useMemo<DealerSection>(() => ["overview","inventory","leads","customers","messages","analytics","marketing","team","showroom","verification","billing","reviews","activity","settings","support","tradeins"].includes(section) ? section : "overview", [section]);
  const sectionAllowed = context ? canOpenDealerSection(context, validSection) : false;
  useEffect(()=>{const restore=()=>{setSection((new URLSearchParams(window.location.search).get("section") as DealerSection)||"overview");setStatusComposerRequested(false);};window.addEventListener("popstate",restore);return()=>window.removeEventListener("popstate",restore);},[]);
  function navigate(next: DealerSection) { setStatusComposerRequested(false); setSection(next); if(new URLSearchParams(window.location.search).get("section")!==next)window.history.pushState({}, "", `/dealer?section=${next}`); window.scrollTo({top:0,behavior:"auto"}); }
  function openSuccess(title: string, message: string) { setSuccessText({ title, message }); setSuccess(true); window.setTimeout(() => setSuccess(false), 1800); }
  function addVehicle() {
    if (!context?.dealership_id||!context.can_add_stock||!context.permissions.includes("inventory.write"))return;
    window.location.assign(`/list-your-vehicle?entry=vehicle&dealership=${encodeURIComponent(context.dealership_id)}`);
  }

  async function createWorkspace(){if(setupBusy||!setupAuthority||!setupIdentity?.full||!setupName.trim()||!setupLocation.trim())return;setSetupBusy(true);setError("");try{await dealerFetch("/api/dealer/context",{method:"POST",body:JSON.stringify({action:"create_profile",name:setupName.trim(),location:setupLocation.trim()})});setSellerSetup(null);await boot();}catch(e){setError(e instanceof Error?e.message:"Could not create workspace.");}finally{setSetupBusy(false);}}
  if (loading) return <main className={`min-h-screen ${darkMode ? "bg-black text-white" : "bg-[#f4f0e7] text-black"}`}><div className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-4"><Surface darkMode={darkMode} className="w-full p-8 text-center"><div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-current/10 border-t-[#f6b800]" /><div className="mt-4 text-sm font-black">Loading LoadLink</div></Surface></div></main>;
  if (requiresDealerPlan) return <main className={`min-h-screen ${darkMode ? "bg-black text-white" : "bg-[#f4f0e7] text-black"}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} /><div className="px-4 py-8 sm:py-12"><DealerAccessPanel darkMode={darkMode} /></div></main>;
  if(sellerSetup&&!context)return <main className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f8f9fa] text-black"}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><div className="mx-auto max-w-lg px-4 py-7">{setupIdentity&&!setupIdentity.full?<IdentityRequirementPanel level="full" access={setupIdentity} onReady={()=>void boot()}/>:sellerSetup==="choose"?<DealerSellerClassification darkMode={darkMode} onSaved={()=>{setSellerSetup(null);void boot();}}/>:sellerSetup==="dealership"?<Surface darkMode={darkMode} className="p-5"><h1 className="text-xl font-bold">Set up your dealership</h1><p className="mt-2 text-sm opacity-70">Your personal identity is already verified. Only your dealership details and proof of authority are needed.</p><p className="mt-4 text-xs opacity-65">Verified representative</p><p className="mt-1 text-sm font-semibold">{setupIdentity?.legalName}</p><label className="mt-4 block text-sm font-semibold">Dealership name<input className="mt-2 min-h-12 w-full rounded-xl border border-current/15 bg-transparent px-3" value={setupName} onChange={e=>setSetupName(e.target.value)} maxLength={120}/></label><label className="mt-4 block text-sm font-semibold">Business location<input className="mt-2 min-h-12 w-full rounded-xl border border-current/15 bg-transparent px-3" value={setupLocation} onChange={e=>setSetupLocation(e.target.value)} maxLength={180}/></label>{error?<p role="alert" className="mt-3 text-sm text-red-500">{error}</p>:null}<label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={setupAuthority} onChange={e=>setSetupAuthority(e.target.checked)} className="mt-1 accent-[#f6b800]"/>I have authority to register this dealership.</label><button type="button" disabled={setupBusy||!setupAuthority||!setupIdentity?.full||!setupName.trim()||!setupLocation.trim()} onClick={()=>void createWorkspace()} className="mt-5 min-h-12 w-full rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">Continue</button><SensitiveInformationNotice purpose="business"/></Surface>:<Surface darkMode={darkMode} className="p-5"><h1 className="text-xl font-bold">{sellerSetup==="fleet"?"Your fleet listings":"Your vehicle listings"}</h1><p className="mt-2 text-sm leading-6 opacity-70">Your Dealer package includes unlimited monthly vehicle listings and up to 30 photos per vehicle. Your account is not a dealership showroom.</p><a href="/list-your-vehicle?entry=vehicle" className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">List a vehicle</a><a href="/my-posts" className="mt-2 flex min-h-12 items-center justify-center rounded-xl border border-current/15 text-sm font-semibold">Manage vehicle listings</a><a href="/packages/manage" className="mt-2 flex min-h-12 items-center justify-center text-sm underline">Manage package</a></Surface>}</div></main>;
  if (error && !context) return <main className={`min-h-screen ${darkMode ? "bg-black text-white" : "bg-[#f4f0e7] text-black"}`}><div className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-4"><Surface darkMode={darkMode} className="w-full p-8"><h1 className="text-xl font-black">Dealer could not open</h1><p className="mt-2 text-sm opacity-60">{error}</p><PrimaryButton type="button" className="mt-5" onClick={() => void boot()}>Try again</PrimaryButton></Surface></div></main>;
  if (!context || !profile) return <main className={`min-h-screen ${darkMode ? "bg-black text-white" : "bg-[#f4f0e7] text-black"}`}><div className="mx-auto flex min-h-screen max-w-lg items-center justify-center px-4"><Surface darkMode={darkMode} className="w-full p-8 text-center"><div className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-current/10 border-t-[#f6b800]" /><div className="mt-4 text-sm font-black">Preparing Dealer workspace</div></Surface></div></main>;

  function postStatus(){navigate("marketing");setStatusComposerRequested(true);}
  return <><SubmissionSuccess open={success} title={successText.title} message={successText.message} /><DealerShell darkMode={darkMode} toggleTheme={toggleTheme} profile={profile} context={context} section={validSection} setSection={navigate} onAddVehicle={addVehicle} unreadMessages={hasSummary ? summary.unread_messages : 0}>
    {failedAreas.length ? <div className="ll-dealer-native-attention" role="status"><span>Could not refresh: {failedAreas.join(", ")}. Previous data may be shown.</span><button type="button" disabled={refreshing} onClick={()=>void refreshCore()}>{refreshing?"Refreshing…":"Retry"}</button></div> : null}
    {!sectionAllowed ? <DealerAccessPanel darkMode={darkMode} section={validSection} reason="permission" /> : <>
    {validSection === "overview" && !hasSummary ? <Surface darkMode={darkMode} className="p-6"><h1 className="text-xl font-bold">Your overview is unavailable</h1><p className="mt-2 text-sm opacity-60">Refresh to retry. Your other dealership tools are available below.</p><PrimaryButton type="button" className="mt-3" disabled={refreshing} onClick={()=>void refreshCore()}>Retry</PrimaryButton></Surface>:null}
    {validSection === "overview" && !hasSummary ? <DealerToolDirectory context={context} onSelect={navigate}/>:null}
    {validSection === "overview" && hasSummary ? <DealerCompactOverview darkMode={darkMode} summary={summary} leads={leads} appointments={appointments} setSection={navigate} onRefresh={refreshCore} context={context} onPostStatus={postStatus} onAddVehicle={addVehicle} updatedAt={updatedAt}><DealerOverview darkMode={darkMode} context={context} summary={summary} leads={leads} appointments={appointments} insights={insights} inventory={inventory} setSection={navigate} onRefresh={refreshCore} /><DealerIntelligencePanel darkMode={darkMode} insights={insights} setSection={navigate} unavailable={failedAreas.includes("Briefing")} /></DealerCompactOverview> : null}
    {validSection === "inventory" ? <DealerInventory darkMode={darkMode} context={context} onAddVehicle={addVehicle} /> : null}
    {validSection === "leads" ? <DealerLeads darkMode={darkMode} context={context} inventory={inventory} staff={staff} /> : null}
    {validSection === "tradeins" ? <TradeInNetwork darkMode={darkMode} onCreateRequest={()=>navigate("leads")} /> : null}
    {validSection === "customers" ? <DealerCustomers darkMode={darkMode} /> : null}
    {validSection === "messages" ? <DealerMessages darkMode={darkMode} /> : null}
    {validSection === "analytics" ? <DealerAnalytics darkMode={darkMode} /> : null}
    {validSection === "marketing" ? <DealerMarketing darkMode={darkMode} context={context} inventory={inventory} insights={insights} initialComposer={statusComposerRequested} onComposerConsumed={()=>setStatusComposerRequested(false)} /> : null}
    {validSection === "team" ? <DealerTeam darkMode={darkMode} context={context} /> : null}
    {validSection === "showroom" ? <DealerShowroom darkMode={darkMode} profile={profile} context={context} onProfile={(next) => { setProfile(next); openSuccess("Showroom saved", "Your dealership details are up to date."); }} /> : null}
    {validSection === "verification" ? <DealerVerification darkMode={darkMode} context={context} /> : null}
    {validSection === "billing" ? <DealerBilling darkMode={darkMode} context={context} /> : null}
    {validSection === "reviews" ? <DealerReviews darkMode={darkMode} /> : null}
    {validSection === "activity" ? <DealerActivity darkMode={darkMode} /> : null}
    {validSection === "settings" ? <DealerSettings darkMode={darkMode} /> : null}
    {validSection === "support" ? <DealerSupport darkMode={darkMode} /> : null}
    </>}
  </DealerShell></>;
}

export function DealerWorkspaceSuspense() {
  return <Suspense fallback={null}><DealerWorkspace /></Suspense>;
}
