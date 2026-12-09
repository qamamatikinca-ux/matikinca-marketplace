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
import DealerLoading from "./DealerLoading";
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
  const [salesStage,setSalesStage]=useState(params.get("stage")||"all");
  const [salesQuery,setSalesQuery]=useState(params.get("q")||"");
  const [salesSelection,setSalesSelection]=useState(params.get("lead")||"");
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
      const previous=contextRef.current;
      if(!previous?.dealership_id)return;
      const scope=previous.dealership_id;
      // Resolve current permissions before requesting or presenting dealership data.
      let latestContext: {context:DealerWorkspaceState|null;profile:DealerProfile|null};
      try {
        latestContext=await dealerFetch("/api/dealer/context");
      } catch {
        if(contextRef.current?.dealership_id===scope){
          setFailedAreas(["Account access"]);setHasSummary(false);
          setSummary(emptySummary);setLeads([]);setInventory([]);setAppointments([]);setStaff([]);setInsights([]);
        }
        return;
      }
      if(contextRef.current?.dealership_id!==scope)return;
      const next=latestContext.context;
      if(!next||next.dealership_id!==scope||!latestContext.profile){
        contextRef.current=null;setContext(null);setProfile(null);setSummary(emptySummary);setHasSummary(false);
        setLeads([]);setInventory([]);setAppointments([]);setStaff([]);setInsights([]);
        setFailedAreas([]);setUpdatedAt("");setError("Your dealership access changed. Reload to continue.");return;
      }
      const can=(permission:DealerWorkspaceState["permissions"][number])=>next.permissions.includes(permission);
      if(previous.role!==next.role||previous.permissions.slice().sort().join(",")!==next.permissions.slice().sort().join(",")){
        setSummary(emptySummary);setHasSummary(false);setLeads([]);setInventory([]);setAppointments([]);setStaff([]);setInsights([]);setUpdatedAt("");
      }
      contextRef.current=next;setContext(next);
      const incoming=latestContext.profile;setProfile(old=>old&&JSON.stringify(old)===JSON.stringify(incoming)?old:incoming);
      if(!can("leads.read")){setLeads([]);setAppointments([]);}
      if(!can("inventory.read"))setInventory([]);
      if(!can("team.read"))setStaff([]);
      const [summaryData,intelligence,leadData,inventoryData,appointmentData,teamData]=await Promise.allSettled([
        dealerFetch<DealerSummary>("/api/dealer/summary"),
        dealerFetch<{items:DealerInsight[]}>("/api/dealer/intelligence"),
        can("leads.read")?dealerFetch<{items:DealerLead[]}>(`/api/dealer/leads?page=1&page_size=6&scope=${next.role==="sales_agent"?"mine":"all"}`):Promise.resolve({items:[]}),
        can("inventory.read")?dealerFetch<{items:DealerInventoryItem[]}>("/api/dealer/inventory?page=1&page_size=60&stock=all&publication=all&moderation=all&sort=newest"):Promise.resolve({items:[]}),
        can("leads.read")?dealerFetch<{items:DealerAppointment[]}>("/api/dealer/appointments?range=today"):Promise.resolve({items:[]}),
        can("team.read")?dealerFetch<{staff:DealerStaffMember[]}>("/api/dealer/team"):Promise.resolve({staff:[]}),
      ]);
      if(contextRef.current!==next)return;
      if(summaryData.status==="fulfilled"){setSummary(summaryData.value);setHasSummary(true);setUpdatedAt(new Date().toISOString());}
      else {setHasSummary(false);setSummary(emptySummary);setUpdatedAt("");}
      setFailedAreas([summaryData,intelligence,leadData,inventoryData,appointmentData,teamData].flatMap((result,index)=>result.status==="rejected"?[["Summary","Briefing","Leads","Inventory","Appointments","Team"][index]]:[]));
      setInsights(intelligence.status==="fulfilled"?intelligence.value.items||[]:[]);
      setLeads(leadData.status==="fulfilled"?leadData.value.items||[]:[]);
      setInventory(inventoryData.status==="fulfilled"?inventoryData.value.items||[]:[]);
      setAppointments(appointmentData.status==="fulfilled"?appointmentData.value.items||[]:[]);
      setStaff(teamData.status==="fulfilled"?teamData.value.staff||[]:[]);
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
    contextRef.current=null;setContext(null);setProfile(null);setSummary(emptySummary);setHasSummary(false);setLeads([]);setInventory([]);setAppointments([]);setStaff([]);setInsights([]);setUpdatedAt("");setFailedAreas([]);setSellerSetup(null);
    setLoading(true); setError(""); setRequiresDealerPlan(false);
    try {
      const { data: { user },error:authError } = await supabase.auth.getUser();
      if (!isAuthenticatedUser(user)) { if(authError&&authError.name!=="AuthSessionMissingError")throw authError;window.location.assign(loginHref("/dealer")); return; }
      const data = await dealerFetch<{ context: DealerWorkspaceState | null; profile: DealerProfile | null }>("/api/dealer/context");
      if (!data.context?.dealership_id || !data.profile) {
        const intelligence = await getLoadLinkIntelligence();
        if(!intelligence.seller_kind||intelligence.seller_kind==="dealership"){window.location.replace("/dealer/apply");return;}
        const entitled = intelligence.capabilities?.dealer_tools === true || (intelligence.plan === "dealer" && ["active","trial","trialing","grace_period","cancelled"].includes(String(intelligence.plan_state)));
        if (!entitled) {
          setRequiresDealerPlan(true);
          return;
        }
        setSetupIdentity(await getMyIdentityAccess());
        setSellerSetup(intelligence.seller_kind||"choose");
        return;
      }
      if(data.context?.role==="owner"&&data.context.verification_status!=="approved"){window.location.replace("/dealer/apply");return;}
      if (data.context?.role === "owner" && data.context.subscription_status === "expired") {
        setRequiresDealerPlan(true);
        return;
      }
      contextRef.current=data.context;setContext(data.context); setProfile(data.profile);
      if (data.context?.dealership_id) void refreshCore();
    } catch (e) { setError(e instanceof Error ? e.message : "Dealer could not be opened."); }
    finally { setLoading(false); }
  }, [refreshCore]);

  useEffect(() => { void boot(); }, [boot]);
  useEffect(() => {
    if (!context?.dealership_id) return;
    const channel = supabase.channel(`dealer-${context.dealership_id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_leads", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "job_listings", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_statuses", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_updates", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dealership_staff", filter: `dealership_id=eq.${context.dealership_id}` }, queueRefresh)
      .subscribe();
    const refreshVisible=()=>{if(!document.hidden)queueRefresh();};
    window.addEventListener("focus",refreshVisible);
    window.addEventListener("online",refreshVisible);
    document.addEventListener("visibilitychange",refreshVisible);
    const interval=window.setInterval(refreshVisible,90000);
    return () => {
      window.removeEventListener("focus",refreshVisible);
      window.removeEventListener("online",refreshVisible);
      document.removeEventListener("visibilitychange",refreshVisible);
      window.clearInterval(interval);
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [context?.dealership_id, queueRefresh]);

  const validSection = useMemo<DealerSection>(() => ["overview","inventory","leads","customers","messages","analytics","marketing","team","showroom","verification","billing","reviews","activity","settings","support","tradeins"].includes(section) ? section : "overview", [section]);
  const sectionAllowed = context ? canOpenDealerSection(context, validSection) : false;
  useEffect(()=>{const restore=()=>{const p=new URLSearchParams(window.location.search);setSection((p.get("section") as DealerSection)||"overview");setStatusComposerRequested(false);setSalesStage(p.get("stage")||"all");setSalesQuery(p.get("q")||"");setSalesSelection(p.get("lead")||"");};window.addEventListener("popstate",restore);return()=>window.removeEventListener("popstate",restore);},[]);
  function navigate(next: DealerSection, options?:{stage?:string;query?:string;lead?:string}) {
    if(!window.dispatchEvent(new Event("loadlink-dealer-before-navigate",{cancelable:true})))return false;
    setStatusComposerRequested(false);setSection(next);setSalesStage(options?.stage||"all");setSalesQuery(options?.query||"");setSalesSelection(options?.lead||"");
    const p=new URLSearchParams({section:next});
    if(next==="leads"&&options?.stage)p.set("stage",options.stage);
    if(next==="leads"&&options?.query)p.set("q",options.query);
    if(next==="leads"&&options?.lead)p.set("lead",options.lead);
    const href="/dealer?"+p.toString();
    if(window.location.pathname+window.location.search!==href)window.history.pushState({},"",href);
    window.scrollTo({top:0,behavior:"auto"});return true;
  }
  function openSuccess(title: string, message: string) { setSuccessText({ title, message }); setSuccess(true); window.setTimeout(() => setSuccess(false), 1800); }
  function addVehicle() {
    if (!context?.dealership_id||!context.can_add_stock||!context.permissions.includes("inventory.write"))return;
    window.location.assign(`/list-your-vehicle?entry=vehicle&dealership=${encodeURIComponent(context.dealership_id)}`);
  }

  async function createWorkspace(){if(setupBusy||!setupAuthority||!setupIdentity?.full||!setupName.trim()||!setupLocation.trim())return;setSetupBusy(true);setError("");try{await dealerFetch("/api/dealer/context",{method:"POST",body:JSON.stringify({action:"create_profile",name:setupName.trim(),location:setupLocation.trim()})});setSellerSetup(null);await boot();}catch(e){setError(e instanceof Error?e.message:"Could not create workspace.");}finally{setSetupBusy(false);}}
  if (loading) return <DealerLoading darkMode={darkMode}/>;
  if (requiresDealerPlan) return <main className={`min-h-screen ${darkMode ? "bg-black text-white" : "bg-[#f4f0e7] text-black"}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme} /><div className="px-4 py-8 sm:py-12"><DealerAccessPanel darkMode={darkMode} /></div></main>;
  if(sellerSetup&&!context)return <main className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f8f9fa] text-black"}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><div className="mx-auto max-w-lg px-4 py-7">{setupIdentity&&!setupIdentity.full?<IdentityRequirementPanel level="full" access={setupIdentity} onReady={()=>void boot()}/>:sellerSetup==="choose"?<DealerSellerClassification darkMode={darkMode} onSaved={()=>{setSellerSetup(null);void boot();}}/>:sellerSetup==="dealership"?<Surface darkMode={darkMode} className="p-5"><h1 className="text-xl font-bold">Set up your dealership</h1><p className="mt-2 text-sm opacity-70">Your personal identity is already verified. Only your dealership details and proof of authority are needed.</p><p className="mt-4 text-xs opacity-65">Verified representative</p><p className="mt-1 text-sm font-semibold">{setupIdentity?.legalName}</p><label className="mt-4 block text-sm font-semibold">Dealership name<input className="mt-2 min-h-12 w-full rounded-xl border border-current/15 bg-transparent px-3" value={setupName} onChange={e=>setSetupName(e.target.value)} maxLength={120}/></label><label className="mt-4 block text-sm font-semibold">Business location<input className="mt-2 min-h-12 w-full rounded-xl border border-current/15 bg-transparent px-3" value={setupLocation} onChange={e=>setSetupLocation(e.target.value)} maxLength={180}/></label>{error?<p role="alert" className="mt-3 text-sm text-red-500">{error}</p>:null}<label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={setupAuthority} onChange={e=>setSetupAuthority(e.target.checked)} className="mt-1 accent-[#f6b800]"/>I have authority to register this dealership.</label><button type="button" disabled={setupBusy||!setupAuthority||!setupIdentity?.full||!setupName.trim()||!setupLocation.trim()} onClick={()=>void createWorkspace()} className="mt-5 min-h-12 w-full rounded-xl bg-[#f6b800] text-sm font-semibold !text-black disabled:opacity-45">Continue</button><SensitiveInformationNotice purpose="business"/></Surface>:<Surface darkMode={darkMode} className="p-5"><h1 className="text-xl font-bold">{sellerSetup==="fleet"?"Your fleet listings":"Your vehicle listings"}</h1><p className="mt-2 text-sm leading-6 opacity-70">Your Dealer package includes unlimited monthly vehicle listings and up to 30 photos per vehicle. Your account is not a dealership showroom.</p><a href="/list-your-vehicle?entry=vehicle" className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] text-sm font-semibold !text-black">List a vehicle</a><a href="/my-posts" className="mt-2 flex min-h-12 items-center justify-center rounded-xl border border-current/15 text-sm font-semibold">Manage vehicle listings</a><a href="/packages/manage" className="mt-2 flex min-h-12 items-center justify-center text-sm underline">Manage package</a></Surface>}</div></main>;
  if (error && !context) return <DealerLoading darkMode={darkMode} error={error} onRetry={()=>void boot()}/>;
  if (!context || !profile) return <DealerLoading darkMode={darkMode} error={error||"Your dealership could not be loaded."} onRetry={()=>void boot()}/>;

  function postStatus(){if(!context?.permissions.includes("marketing.write")||!canOpenDealerSection(context,"marketing"))return;if(navigate("marketing"))setStatusComposerRequested(true);}
  return <><SubmissionSuccess open={success} title={successText.title} message={successText.message} /><DealerShell darkMode={darkMode} toggleTheme={toggleTheme} profile={profile} context={context} section={validSection} setSection={navigate} onAddVehicle={addVehicle} unreadMessages={hasSummary ? summary.unread_messages : 0}>
    {failedAreas.length ? <div className="ll-dealer-native-attention" role="status"><span>Could not refresh: {failedAreas.join(", ")}. Unavailable data is not counted.</span><button type="button" disabled={refreshing} onClick={()=>void refreshCore()}>{refreshing?"Refreshing…":"Retry"}</button></div> : null}
    {!sectionAllowed ? <DealerAccessPanel darkMode={darkMode} section={validSection} reason="permission" /> : <>
    {validSection === "overview" && !hasSummary ? <Surface darkMode={darkMode} className="p-6"><h1 className="text-xl font-bold">{refreshing?"Loading your overview…":"Your overview is unavailable"}</h1><p className="mt-2 text-sm opacity-60">{refreshing?"Fetching your latest dealership activity.":"Refresh to retry. Your other dealership tools are available below."}</p><PrimaryButton type="button" className="mt-3" disabled={refreshing} onClick={()=>void refreshCore()}>Retry</PrimaryButton></Surface>:null}
    {validSection === "overview" && !hasSummary ? <DealerToolDirectory context={context} onSelect={navigate}/>:null}
    {validSection === "overview" && hasSummary ? <DealerCompactOverview darkMode={darkMode} summary={summary} leads={leads} appointments={appointments} setSection={navigate} onRefresh={refreshCore} context={context} onPostStatus={postStatus} onAddVehicle={addVehicle} updatedAt={updatedAt} failedAreas={failedAreas} onOpenNewLeads={()=>navigate("leads",{stage:"new"})} onOpenLead={(lead)=>navigate("leads",{query:lead.customer_name||lead.listing_title||"",lead:lead.id})}><DealerOverview darkMode={darkMode} context={context} summary={summary} leads={leads} appointments={appointments} insights={insights} inventory={inventory} setSection={navigate} onRefresh={refreshCore} /><DealerIntelligencePanel darkMode={darkMode} insights={insights} setSection={navigate} unavailable={failedAreas.includes("Briefing")} /></DealerCompactOverview> : null}
    {validSection === "inventory" ? <DealerInventory darkMode={darkMode} context={context} onAddVehicle={addVehicle} /> : null}
    {validSection === "leads" ? <DealerLeads key={`${context.dealership_id}:${context.role}:${salesStage}:${salesQuery}:${salesSelection}`} darkMode={darkMode} context={context} inventory={inventory} staff={staff} initialStage={salesStage} initialQuery={salesQuery} initialLeadId={salesSelection} onChanged={queueRefresh} /> : null}
    {validSection === "tradeins" ? <TradeInNetwork darkMode={darkMode} onCreateRequest={()=>navigate("leads")} /> : null}
    {validSection === "customers" ? <DealerCustomers darkMode={darkMode} /> : null}
    {validSection === "messages" ? <DealerMessages darkMode={darkMode} /> : null}
    {validSection === "analytics" ? <DealerAnalytics darkMode={darkMode} /> : null}
    {validSection === "marketing" ? <DealerMarketing darkMode={darkMode} context={context} inventory={inventory} insights={insights} initialComposer={statusComposerRequested} onComposerConsumed={()=>setStatusComposerRequested(false)} /> : null}
    {validSection === "team" ? <DealerTeam darkMode={darkMode} context={context} /> : null}
    {validSection === "showroom" ? <DealerShowroom darkMode={darkMode} profile={profile} context={context} onProfile={(next) => { setProfile(next); void refreshCore(); }} /> : null}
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
  return <Suspense fallback={<DealerLoading/>}><DealerWorkspace /></Suspense>;
}
