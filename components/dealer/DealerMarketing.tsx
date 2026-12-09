"use client";

import LoadLinkImage from "@/components/LoadLinkImage";

import { useEffect, useMemo, useState } from "react";
import { dealerFetch } from "@/lib/dealer/client";
import type { DealerCampaign, DealerInsight, DealerInventoryItem, DealerStatus, DealerUpdate, DealerWorkspaceState } from "@/lib/dealer/types";
import DealerCampaigns from "./DealerCampaigns";
import DealerMediaLibrary from "./DealerMediaLibrary";
import DealerStatusComposer from "./DealerStatusComposer";
import DealerUpdates from "./DealerUpdates";
import { EmptyState, SectionHeading, Surface, PrimaryButton, SecondaryButton } from "./ui";

type View = "status" | "updates" | "campaigns" | "calendar" | "media";

export default function DealerMarketing({ darkMode, context, inventory, insights, initialComposer=false, onComposerConsumed }: { darkMode: boolean; context: DealerWorkspaceState; inventory: DealerInventoryItem[]; insights: DealerInsight[]; initialComposer?:boolean; onComposerConsumed?:()=>void }) {
  const [statuses, setStatuses] = useState<DealerStatus[]>([]);
  const [updates, setUpdates] = useState<DealerUpdate[]>([]);
  const [campaigns, setCampaigns] = useState<DealerCampaign[]>([]);
  const [composer, setComposer] = useState(initialComposer);
  const [statusError,setStatusError]=useState("");const [statusLoading,setStatusLoading]=useState(true);
  const canWrite=context.permissions.includes("marketing.write");const canPost=canWrite&&context.can_publish_marketing;
  useEffect(()=>{if(initialComposer){if(canWrite)setComposer(true);onComposerConsumed?.();}},[initialComposer,onComposerConsumed,canWrite]);
  const [view, setView] = useState<View>("status");
  const [followers, setFollowers] = useState<number|null>(null);
  const [calendarFailed,setCalendarFailed]=useState(false);

  async function loadStatuses() {
    setStatusLoading(true);setStatusError("");try { const data = await dealerFetch<{ items: DealerStatus[] }>("/api/dealer/statuses"); setStatuses(data.items || []); }
    catch(e){setStatusError(e instanceof Error?e.message:"Could not load your statuses.");}finally{setStatusLoading(false);}
  }
  async function loadCalendarData() {
    const [u, c] = await Promise.allSettled([
      dealerFetch<{ items: DealerUpdate[] }>("/api/dealer/updates"),
      dealerFetch<{ items: DealerCampaign[] }>("/api/dealer/campaigns"),
    ]);
    setCalendarFailed(u.status==="rejected"||c.status==="rejected");
    setUpdates(u.status==="fulfilled"?u.value.items||[]:[]);
    setCampaigns(c.status==="fulfilled"?c.value.items||[]:[]);
  }
  useEffect(() => {
    void loadStatuses(); void loadCalendarData();
    void dealerFetch<{ followers?: number }>("/api/dealer/summary").then((r) => setFollowers(Number(r.followers || 0))).catch(() => setFollowers(null));
  }, []);

  const marketingInsights = useMemo(() => insights.filter((item) => item.kind === "marketing" || item.kind === "inventory"), [insights]);
  const activeStatus = statuses.filter((status) => status.publication_status === "published" && status.moderation_status === "approved" && new Date(status.starts_at).getTime() <= Date.now() && new Date(status.expires_at).getTime() > Date.now()).length;
  const publishedUpdates = updates.filter((item) => item.publication_status === "published").length;
  const activeCampaigns = campaigns.filter((item) => item.status === "active").length;

  return <div className="grid gap-3 sm:gap-4">
    <header className="ll-dealer-status-heading"><h1>Status & updates</h1></header>
    <nav className="ll-dealer-status-nav" aria-label="Marketing tools">{([["status","Status"],["updates","Updates"],["campaigns","Campaigns"],["calendar","Calendar"],["media","Media"]] as [View,string][]).map(([id,label])=><button key={id} type="button" aria-current={view===id?"page":undefined} onClick={()=>setView(id)}>{label}</button>)}</nav>
    {view==="status"?<><Surface darkMode={darkMode} className="p-4"><div className="ll-dealer-status-home"><span className="ll-dealer-status-home-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9" strokeDasharray="12 4"/><path d="M12 8v8M8 12h8"/></svg></span><div className="min-w-0 flex-1"><h2 className="font-semibold">My Status</h2><p className="mt-1 text-sm opacity-70">{statusLoading?"Loading…":statusError?"Status unavailable":activeStatus+" live"} · {followers===null?"Followers unavailable":`${followers} followers`}</p></div><PrimaryButton type="button" disabled={!canWrite} onClick={()=>setComposer(true)}>Post Status</PrimaryButton></div>{!canWrite?<p className="mt-3 text-sm opacity-75">Your team role can view statuses but cannot create them. Ask your dealership administrator for marketing access.</p>:!canPost?<p className="mt-3 text-sm opacity-75">Check your subscription and verification before publishing. Publishing eligibility is checked on the server.</p>:null}</Surface>
    {statusError?<Surface darkMode={darkMode} className="p-4"><p role="alert" className="text-sm text-red-500">{statusError}</p><SecondaryButton darkMode={darkMode} className="mt-3" type="button" onClick={()=>void loadStatuses()}>Retry</SecondaryButton></Surface>:null}</>:null}
    {view!=="status"&&marketingInsights.length ? <details className="ll-workbench-advice"><summary>Marketing suggestions</summary><Surface darkMode={darkMode} className="overflow-hidden rounded-3xl"><div className="border-b border-current/10 px-4 py-3.5 sm:px-5"><SectionHeading title="Opportunities" /></div><div className="divide-y divide-current/10">{marketingInsights.slice(0, 3).map((item) => <div key={item.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5"><span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${item.severity === "important" ? "bg-red-500" : item.severity === "recommended" ? "bg-[#f6b800]" : "bg-current opacity-20"}`} /><div><div className="text-sm font-black">{item.title}</div><div className="mt-1 text-sm opacity-50">{item.message}</div></div></div>)}</div></Surface></details> : null}

    {view === "status" && !statusLoading && !statusError ? <StatusList darkMode={darkMode} items={statuses} canWrite={context.permissions.includes("marketing.write")} canPublish={context.permissions.includes("marketing.publish")} onChanged={loadStatuses} onCreate={()=>setComposer(true)} /> : null}
    {view === "updates" ? <DealerUpdates darkMode={darkMode} context={context} inventory={inventory} onChanged={setUpdates} /> : null}
    {view === "campaigns" ? <DealerCampaigns darkMode={darkMode} inventory={inventory} /> : null}
    {view==="calendar"&&calendarFailed?<Surface darkMode={darkMode} className="p-4"><p role="alert" className="text-sm">Some scheduled items could not be loaded.</p><SecondaryButton darkMode={darkMode} onClick={()=>void loadCalendarData()}>Retry calendar</SecondaryButton></Surface>:null}
    {view === "calendar" ? <MarketingCalendar darkMode={darkMode} statuses={statuses} updates={updates} campaigns={campaigns} /> : null}
    {view === "media" ? <DealerMediaLibrary darkMode={darkMode} /> : null}
    <DealerStatusComposer darkMode={darkMode} open={composer} onClose={() => setComposer(false)} inventory={inventory} context={context} onDone={async () => { await loadStatuses(); await loadCalendarData(); }} />
  </div>;
}

function Tab({ active, subtle, onClick, children }: { active: boolean; subtle?: boolean; onClick: () => void; children: string }) {
  return <button type="button" onClick={onClick} className={`h-9 rounded-full border px-4 text-xs font-black transition ${active ? "border-current bg-current text-black dark:text-white" : subtle ? "border-current/10 opacity-45 hover:opacity-80" : "border-current/10 opacity-60 hover:opacity-100"}`}>{children}</button>;
}
function Mini({ label, value }: { label: string; value: string | number }) { return <div className="border-b border-r border-current/10 p-4"><div className="text-[9px] font-black uppercase tracking-[.1em] opacity-35">{label}</div><div className="mt-1 text-xl font-black tracking-[-.03em]">{value}</div></div>; }

function StatusList({ darkMode, items, canWrite, canPublish, onChanged,onCreate }: { darkMode: boolean; items: DealerStatus[]; canWrite: boolean; canPublish: boolean; onChanged: () => Promise<void>;onCreate:()=>void }) {
  const [busy, setBusy] = useState(""); const [error, setError] = useState("");
  async function action(kind: "repost" | "remove" | "publish", id: string) { if(busy)return;if(kind==="remove"&&!window.confirm("Remove this Status?"))return;setBusy(`${kind}-${id}`); setError(""); try { await dealerFetch("/api/dealer/statuses", { method: "POST", body: JSON.stringify({ action: kind, status_id: id }) }); await onChanged(); } catch (e) { setError(e instanceof Error ? e.message : "Status could not be changed."); } finally { setBusy(""); } }
  return <Surface darkMode={darkMode} className="overflow-hidden rounded-3xl"><div className="border-b border-current/10 px-4 py-4 sm:px-5"><SectionHeading title="Your posts" detail="Live, scheduled and previous statuses." />{error ? <p className="mt-2 text-sm font-bold text-red-500">{error}</p> : null}</div>{items.length ? <div className="divide-y divide-current/10">{items.map((item) => { const completion = item.views ? Math.round((item.completed_views / item.views) * 100) : 0; const ended = new Date(item.expires_at).getTime() <= Date.now() || item.publication_status === "expired" || item.publication_status === "removed"; return <div key={item.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-5"><div className="flex min-w-0 items-center gap-3">{item.media_url ? <div className="h-14 w-12 shrink-0 overflow-hidden rounded-xl bg-black/10">{item.content_type === "video" ? <video src={item.media_url} muted className="h-full w-full object-cover" /> : <LoadLinkImage src={item.media_url} alt="" className="h-full w-full object-cover" />}</div> : <div className="flex h-14 w-12 shrink-0 items-center justify-center rounded-xl border border-current/10 text-[9px] font-black uppercase">{item.content_type}</div>}<div className="min-w-0"><div className="truncate text-sm font-black">{item.title || item.listing_title || `${item.content_type} status`}</div><div className="mt-1 text-xs opacity-45">{item.publication_status.replaceAll("_", " ")} · {ended ? "ended" : `expires ${new Date(item.expires_at).toLocaleString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}</div>{canWrite ? <div className="mt-2 flex gap-3">{canPublish && item.moderation_status !== "approved" && item.publication_status !== "removed" ? <button disabled={Boolean(busy)} onClick={() => void action("publish", item.id)} className="text-[11px] font-black underline underline-offset-4 disabled:opacity-30">Publish</button> : null}<button disabled={Boolean(busy)} onClick={() => void action("repost", item.id)} className="text-[11px] font-black underline underline-offset-4 disabled:opacity-30">Repost</button>{item.publication_status !== "removed" ? <button type="button" disabled={Boolean(busy)} onClick={() => void action("remove", item.id)} className="text-[11px] font-black opacity-45 disabled:opacity-30">Remove</button> : null}</div> : null}</div></div><div className="grid grid-cols-4 gap-4 text-right text-xs"><Stat value={item.views} label="views" /><Stat value={`${completion}%`} label="complete" /><Stat value={item.vehicle_opens} label="opens" /><Stat value={item.messages_generated} label="leads" /></div></div>; })}</div> : <EmptyState title="No Dealer Status yet" detail="Share a photo, video, vehicle or text update. Status posts last 24 hours." action={canWrite?<PrimaryButton type="button" onClick={onCreate}>Create your first Status</PrimaryButton>:undefined} />}</Surface>;
}
function Stat({ value, label }: { value: string | number; label: string }) { return <div><b>{value}</b><span className="mt-1 block opacity-40">{label}</span></div>; }

function MarketingCalendar({ darkMode, statuses, updates, campaigns }: { darkMode: boolean; statuses: DealerStatus[]; updates: DealerUpdate[]; campaigns: DealerCampaign[] }) {
  const events = [
    ...statuses.filter((s) => new Date(s.starts_at).getTime() > Date.now()).map((s) => ({ id: `s-${s.id}`, at: s.starts_at, title: s.title || s.listing_title || `${s.content_type} Status`, kind: "Status" })),
    ...updates.filter((u) => u.scheduled_at && new Date(u.scheduled_at).getTime() > Date.now()).map((u) => ({ id: `u-${u.id}`, at: u.scheduled_at!, title: u.title, kind: "Update" })),
    ...campaigns.filter((c) => c.starts_at && new Date(c.starts_at).getTime() > Date.now()).map((c) => ({ id: `c-${c.id}`, at: c.starts_at!, title: c.title, kind: "Campaign" })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  return <Surface darkMode={darkMode} className="overflow-hidden rounded-3xl"><div className="border-b border-current/10 px-4 py-4 sm:px-5"><SectionHeading title="Marketing calendar" detail="Upcoming Status, dealership updates and campaigns." /></div>{events.length ? <div className="divide-y divide-current/10">{events.map((item) => <div key={item.id} className="flex items-center gap-4 px-4 py-4 sm:px-5"><div className="w-14 shrink-0 text-center"><div className="text-[9px] font-black uppercase opacity-35">{new Date(item.at).toLocaleDateString("en-ZA", { month: "short" })}</div><div className="text-xl font-black">{new Date(item.at).getDate()}</div></div><div className="min-w-0 flex-1"><div className="truncate text-sm font-black">{item.title}</div><div className="mt-1 text-xs opacity-40">{item.kind} · {new Date(item.at).toLocaleTimeString("en-ZA", { hour: "2-digit", minute: "2-digit" })}</div></div></div>)}</div> : <EmptyState title="Nothing scheduled" detail="Schedule a Status, dealership update or campaign and it will appear here." />}</Surface>;
}
