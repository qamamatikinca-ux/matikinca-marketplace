"use client";

import LoadLinkIcon from "@/components/LoadLinkIcon";
import TradeInNetworkRequest from "./TradeInNetworkRequest";

import { useEffect, useMemo, useRef, useState } from "react";
import { dealerFetch, formatZar } from "@/lib/dealer/client";
import type { DealerAppointment, DealerInventoryItem, DealerLead, DealerQuote, DealerTradeIn } from "@/lib/dealer/types";
import { EmptyState, Input, Modal, PrimaryButton, SectionHeading, Select, SecondaryButton, Surface, Textarea } from "./ui";

const FINANCE = [
  ["not_required", "Not required"], ["documents_needed", "Documents needed"], ["submitted", "Submitted"], ["under_review", "Under review"], ["approved", "Approved"], ["declined", "Declined"],
] as const;

export default function DealerSalesTools({ darkMode, selectedLead, inventory, allowNetwork=false }: { darkMode: boolean; selectedLead?: DealerLead | null; inventory: DealerInventoryItem[]; allowNetwork?: boolean }) {
  const [recordTab,setRecordTab]=useState<"quotes"|"viewings"|"tradeins">("quotes");
  const [quotes, setQuotes] = useState<DealerQuote[]>([]);
  const [appointments, setAppointments] = useState<DealerAppointment[]>([]);
  const [tradeIns, setTradeIns] = useState<DealerTradeIn[]>([]);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [appointmentOpen, setAppointmentOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [message, setMessage] = useState("");
  const loadSeq=useRef(0);const actionLock=useRef(false);const [busy,setBusy]=useState(false);const [financeState,setFinanceState]=useState<string>(selectedLead?.finance_status||(selectedLead?.finance_required?"documents_needed":"not_required"));
  async function runAction(work:()=>Promise<void>){if(actionLock.current||tradeLock.current)return;actionLock.current=true;setBusy(true);setMessage("");try{await work();}catch(e){setMessage(e instanceof Error?e.message:"Could not save the change.");}finally{actionLock.current=false;setBusy(false);}}const tradeLock=useRef(false);const [tradeSaving,setTradeSaving]=useState(false);
  const [quoteForm, setQuoteForm] = useState({ listing_id: selectedLead?.listing_id || "", vehicle_price: "", fees: "0", extras: "0", trade_in: "0", expires_at: "", notes: "" });
  const [appointmentForm, setAppointmentForm] = useState({ listing_id: selectedLead?.listing_id || "", starts_at: "", ends_at: "", location: "", notes: "" });
  const [tradeForm, setTradeForm] = useState({ make: "", model: "", vehicle_year: "", mileage_km: "", condition: "", expected_amount: "", registration_number: "", notes: "" });

  async function load() {
    if(!selectedLead)return;
    const seq=++loadSeq.current;
    try {
      const suffix = selectedLead?.id ? `?lead_id=${selectedLead.id}` : "";
      const [q, a, t] = await Promise.all([
        dealerFetch<{ items: DealerQuote[] }>(`/api/dealer/quotes${suffix}`),
        dealerFetch<{ items: DealerAppointment[] }>(`/api/dealer/appointments${suffix}`),
        dealerFetch<{ items: DealerTradeIn[] }>(`/api/dealer/trade-ins${suffix}`),
      ]);
      if(seq===loadSeq.current){setQuotes(q.items || []); setAppointments(a.items || []); setTradeIns(t.items || []);}
    } catch {if(seq===loadSeq.current)setMessage("Could not load sales tools. Reopen the enquiry to retry.");}
  }
  useEffect(() => { void load(); return()=>{loadSeq.current++;}; }, [selectedLead?.id]);
  useEffect(() => {
    setQuoteForm((v) => ({ ...v, listing_id: selectedLead?.listing_id || v.listing_id }));
    setAppointmentForm((v) => ({ ...v, listing_id: selectedLead?.listing_id || v.listing_id }));
  }, [selectedLead?.listing_id]);

  const selectedVehicle = useMemo(() => inventory.find((item) => item.id === quoteForm.listing_id), [inventory, quoteForm.listing_id]);
  useEffect(() => { if (selectedVehicle?.price_amount && !quoteForm.vehicle_price) setQuoteForm((v) => ({ ...v, vehicle_price: String(selectedVehicle.price_amount) })); }, [selectedVehicle?.id]);

  async function createQuote() {
    if(!selectedLead)return;
    const nums=[quoteForm.vehicle_price,quoteForm.fees,quoteForm.extras,quoteForm.trade_in];if(!quoteForm.listing_id||!quoteForm.vehicle_price.trim()||nums.some(n=>!Number.isFinite(Number(n))||Number(n)<0)||Number(quoteForm.vehicle_price)<=0||Number(quoteForm.trade_in)>Number(quoteForm.vehicle_price)+Number(quoteForm.fees)+Number(quoteForm.extras)){setMessage("Choose a vehicle and enter valid quote amounts.");return;}
    await runAction(async()=>{await dealerFetch("/api/dealer/quotes", { method: "POST", body: JSON.stringify({ action: "create", lead_id: selectedLead.id, ...quoteForm }) }); setQuoteOpen(false); await load();setMessage("Quote saved.");});
  }
  async function createAppointment() {
    if(!selectedLead)return;const start=Date.parse(appointmentForm.starts_at),end=Date.parse(appointmentForm.ends_at);if(!Number.isFinite(start)||start<=Date.now()||(appointmentForm.ends_at&&(!Number.isFinite(end)||end<=start))){setMessage("Choose a future viewing time and an end time after the start.");return;}
    await runAction(async()=>{await dealerFetch("/api/dealer/appointments", { method: "POST", body: JSON.stringify({ action: "create", lead_id: selectedLead.id, ...appointmentForm }) }); setAppointmentOpen(false);await load();setMessage("Viewing booked.");});
  }
  async function createTradeIn() {
    if (!selectedLead || tradeLock.current||actionLock.current) return; setMessage("");
    if(!tradeForm.make.trim()||!tradeForm.model.trim()||!tradeForm.vehicle_year||!tradeForm.mileage_km||!Number.isInteger(Number(tradeForm.vehicle_year))||Number(tradeForm.vehicle_year)<1980||Number(tradeForm.vehicle_year)>new Date().getFullYear()+1||!Number.isInteger(Number(tradeForm.mileage_km))||Number(tradeForm.mileage_km)<0||Number(tradeForm.mileage_km)>5000000){setMessage("Enter make, model, a valid year and mileage.");return;}
    tradeLock.current=true;setTradeSaving(true);
    try { await dealerFetch("/api/dealer/trade-ins", { method: "POST", body: JSON.stringify({ action: "create", lead_id: selectedLead.id, ...tradeForm }) }); setTradeOpen(false);setTradeForm({make:"",model:"",vehicle_year:"",mileage_km:"",condition:"",expected_amount:"",registration_number:"",notes:""}); await load(); }
    catch (e) { setMessage(e instanceof Error ? e.message : "Trade-in could not be saved."); }finally{tradeLock.current=false;setTradeSaving(false);}
  }
  async function finance(value: string) {
    if(!selectedLead)return;await runAction(async()=>{await dealerFetch("/api/dealer/leads",{method:"POST",body:JSON.stringify({action:"finance",lead_id:selectedLead.id,finance_status:value})});setFinanceState(value);setMessage("Finance status saved.");});
  }
  async function markQuoteSent(id: string) {await runAction(async()=>{await dealerFetch("/api/dealer/quotes", { method: "POST", body: JSON.stringify({ action: "mark_sent", quote_id: id }) });await load();setMessage("Saved.");});}
  async function quoteStatus(id: string, status: "accepted" | "declined" | "cancelled") {await runAction(async()=>{await dealerFetch("/api/dealer/quotes", { method: "POST", body: JSON.stringify({ action: "status", quote_id: id, status }) });await load();setMessage("Saved.");});}
  async function appointmentStatus(id: string, status: "scheduled" | "completed" | "cancelled" | "no_show") {await runAction(async()=>{await dealerFetch("/api/dealer/appointments", { method: "POST", body: JSON.stringify({ action: "status", appointment_id: id, status }) });await load();setMessage("Saved.");});}
  async function tradeInStatus(id: string, status: DealerTradeIn["status"]) {await runAction(async()=>{await dealerFetch("/api/dealer/trade-ins", { method: "POST", body: JSON.stringify({ action: "status", trade_in_id: id, status }) });await load();setMessage("Saved.");});}
  async function shareQuote(id: string) {
    if(actionLock.current||tradeLock.current)return;actionLock.current=true;setBusy(true);setMessage("");
    try {
      const result = await dealerFetch<{ share_token: string }>("/api/dealer/quotes", { method: "POST", body: JSON.stringify({ action: "share", quote_id: id }) });
      const url = `${window.location.origin}/dealer/quote/share/${result.share_token}`;
      if(navigator.share){try{await navigator.share({title:"LoadLink vehicle quote",url});await load();return;}catch(e){if(e instanceof DOMException&&e.name==="AbortError")return;}}
      await navigator.clipboard.writeText(url); setMessage("Quote link copied."); await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Quote link could not be created."); }finally{actionLock.current=false;setBusy(false);}
  }

  if (!selectedLead) return <Surface darkMode={darkMode} className="overflow-hidden"><EmptyState title="Select a lead" detail="Quotes, viewings, trade-ins and sales actions appear here when you open a lead." /></Surface>;

  return <div className="grid gap-4">
    <Surface darkMode={darkMode} className="p-4 sm:p-5">
      <SectionHeading title={selectedLead.customer_name || "Lead"} detail={`${selectedLead.listing_title || "No vehicle selected"} · ${selectedLead.source}`} />
      {selectedLead.customer_phone?<div className="ll-clean-primary mt-3">{selectedLead.customer_phone ? <a className={`flex min-h-11 items-center rounded-xl border px-4 text-sm font-black ${darkMode ? "border-white/14" : "border-black/10"}`} data-dealer-control="secondary" href={`tel:${selectedLead.customer_phone}`}>Call</a> : null}{selectedLead.customer_phone ? <a className={`flex min-h-11 items-center rounded-xl border px-4 text-sm font-black ${darkMode ? "border-white/14" : "border-black/10"}`} data-dealer-control="secondary" href={`https://wa.me/${selectedLead.customer_phone.replace(/\D/g,"").replace(/^0/,"27")}`} target="_blank" rel="noreferrer">WhatsApp</a> : null}</div>:null}
      <div className="mt-4 max-w-sm"><label className="text-xs font-black">Finance<Select darkMode={darkMode} className="mt-1" value={financeState} disabled={busy||tradeSaving} onChange={(e) => void finance(e.target.value)}>{FINANCE.map(([value,label]) => <option value={value} key={value}>{label}</option>)}</Select></label></div>
      <details className="mt-4 border-t border-current/10 pt-3"><summary className="cursor-pointer text-sm font-semibold">Quick reply templates</summary><SalesTemplates lead={selectedLead} inventory={inventory} darkMode={darkMode}/></details>
      {message ? <p className="mt-3 text-sm font-bold text-red-500">{message}</p> : null}
    </Surface>

    <nav className="ll-dealer-status-nav" aria-label="Customer sales records">{([{id:"quotes",label:"Quotes",count:quotes.length},{id:"viewings",label:"Viewings",count:appointments.length},{id:"tradeins",label:"Trade-ins",count:tradeIns.length}] as const).map(t=><button type="button" key={t.id} aria-current={recordTab===t.id?"page":undefined} onClick={()=>setRecordTab(t.id)}>{t.label} ({t.count})</button>)}</nav>
    {recordTab==="quotes"?<Surface darkMode={darkMode} className="overflow-hidden"><div className="border-b border-current/10 px-4 py-3"><SectionHeading title="Quotes" action={<PrimaryButton type="button" disabled={busy||tradeSaving} onClick={()=>{setMessage("");setQuoteOpen(true);}}>Create quote</PrimaryButton>}/></div>{quotes.length ? <div className="divide-y divide-current/10">{quotes.map((q) => <div key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><div><div className="text-sm font-black">{q.quote_number}</div><div className="mt-1 text-xs opacity-50">{formatZar(q.total_amount)} · {q.status}</div></div><div className="flex flex-wrap items-center gap-3">{q.status === "draft" ? <button type="button" onClick={() => void markQuoteSent(q.id)} className="text-xs font-black">Mark sent</button> : null}{q.status === "sent" ? <button type="button" onClick={() => void quoteStatus(q.id, "accepted")} className="text-xs font-black">Accepted</button> : null}{q.status === "sent" ? <button type="button" onClick={() => void quoteStatus(q.id, "declined")} className="text-xs font-black opacity-65">Declined</button> : null}{["draft","sent"].includes(q.status) ? <button type="button" onClick={() => void quoteStatus(q.id, "cancelled")} className="text-xs font-black opacity-50">Cancel</button> : null}<button type="button" onClick={() => void shareQuote(q.id)} className="text-xs font-black">Share quote</button><a href={`/dealer/quote/${q.id}`} target="_blank" className="text-xs font-black">Open <LoadLinkIcon name="chevronRight" size={16} className="inline-block align-middle" /></a></div></div>)}</div> : <EmptyState title="No quotes yet" detail="Create a clean LoadLink quote that can be printed or shared outside the platform." />}</Surface>:null}

    {recordTab==="viewings"?<Surface darkMode={darkMode} className="overflow-hidden"><div className="border-b border-current/10 px-4 py-3"><SectionHeading title="Viewings" action={<PrimaryButton type="button" disabled={busy||tradeSaving} onClick={()=>{setMessage("");setAppointmentOpen(true);}}>Book viewing</PrimaryButton>}/></div>{appointments.length ? <div className="divide-y divide-current/10">{appointments.map((a) => <div key={a.id} className="px-4 py-3"><div className="text-sm font-black">{new Date(a.starts_at).toLocaleString("en-ZA", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</div><div className="mt-1 text-xs opacity-50">{a.location || "Dealership"} · {a.status.replace("_", " ")}</div>{a.status === "scheduled" ? <div className="mt-2 flex flex-wrap gap-3"><button type="button" className="text-xs font-black" onClick={() => void appointmentStatus(a.id, "completed")}>Completed</button><button type="button" className="text-xs font-black opacity-65" onClick={() => void appointmentStatus(a.id, "no_show")}>No-show</button><button type="button" className="text-xs font-black opacity-50" onClick={() => void appointmentStatus(a.id, "cancelled")}>Cancel</button></div> : null}</div>)}</div> : <EmptyState title="No viewing booked" detail="Schedule a customer viewing without leaving the lead." />}</Surface>:null}{recordTab==="tradeins"?<Surface darkMode={darkMode} className="overflow-hidden"><div className="border-b border-current/10 px-4 py-3"><SectionHeading title="Trade-in" action={<SecondaryButton type="button" darkMode={darkMode} disabled={busy||tradeSaving} onClick={()=>{setMessage("");setTradeOpen(true);}}>Add vehicle</SecondaryButton>}/></div>{tradeIns.length ? <div className="divide-y divide-current/10">{tradeIns.map((t) => <div key={t.id} className="px-4 py-3"><div className="text-sm font-black">{[t.vehicle_year,t.make,t.model].filter(Boolean).join(" ")}</div><div className="mt-1 text-xs opacity-50">{t.mileage_km ? `${Number(t.mileage_km).toLocaleString()} km · ` : ""}{t.expected_amount ? `${formatZar(t.expected_amount)} · ` : ""}{t.status}</div><div className="mt-2 max-w-[190px]"><Select darkMode={darkMode} value={t.status} onChange={(e) => void tradeInStatus(t.id, e.target.value as DealerTradeIn["status"])}><option value="captured">Captured</option><option value="reviewing">Reviewing</option><option value="valued">Valued</option><option value="accepted">Accepted</option><option value="declined">Declined</option></Select></div>{allowNetwork?<TradeInNetworkRequest key={t.id} id={t.id} darkMode={darkMode}/>:<p className="mt-3 text-sm opacity-75">Network offers require an approved dealership, active subscription and authorised team access.</p>}</div>)}</div> : <EmptyState title="No trade-in captured" detail="Record the customer's current vehicle and expected allowance." />}</Surface>:null}

    <Modal open={quoteOpen} onClose={() => {if(!actionLock.current)setQuoteOpen(false);}} darkMode={darkMode} title="Create quote"><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-black">Vehicle<Select darkMode={darkMode} className="mt-1" value={quoteForm.listing_id} onChange={(e) => setQuoteForm({ ...quoteForm, listing_id: e.target.value, vehicle_price: String(inventory.find((i) => i.id === e.target.value)?.price_amount || "") })}><option value="">Choose vehicle</option>{inventory.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</Select></label><label className="text-xs font-black">Vehicle price<Input darkMode={darkMode} className="mt-1" inputMode="decimal" value={quoteForm.vehicle_price} onChange={(e) => setQuoteForm({ ...quoteForm, vehicle_price: e.target.value })} /></label><label className="text-xs font-black">Fees<Input darkMode={darkMode} className="mt-1" inputMode="decimal" value={quoteForm.fees} onChange={(e) => setQuoteForm({ ...quoteForm, fees: e.target.value })} /></label><label className="text-xs font-black">Extras<Input darkMode={darkMode} className="mt-1" inputMode="decimal" value={quoteForm.extras} onChange={(e) => setQuoteForm({ ...quoteForm, extras: e.target.value })} /></label><label className="text-xs font-black">Trade-in allowance<Input darkMode={darkMode} className="mt-1" inputMode="decimal" value={quoteForm.trade_in} onChange={(e) => setQuoteForm({ ...quoteForm, trade_in: e.target.value })} /></label><label className="text-xs font-black">Valid until<Input darkMode={darkMode} className="mt-1" type="date" value={quoteForm.expires_at} onChange={(e) => setQuoteForm({ ...quoteForm, expires_at: e.target.value })} /></label></div><label className="mt-3 block text-xs font-black">Notes<Textarea darkMode={darkMode} className="mt-1" value={quoteForm.notes} onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })} /></label><div className="mt-5 grid gap-2">{message?<p role="status" className="text-sm">{message}</p>:null}<PrimaryButton type="button" disabled={busy||tradeSaving} onClick={createQuote}>{busy?"Saving…":"Save quote"}</PrimaryButton></div></Modal>

    <Modal open={appointmentOpen} onClose={() => {if(!actionLock.current)setAppointmentOpen(false);}} darkMode={darkMode} title="Book viewing"><div className="grid gap-3"><label className="text-xs font-black">Vehicle<Select darkMode={darkMode} className="mt-1" value={appointmentForm.listing_id} onChange={(e) => setAppointmentForm({ ...appointmentForm, listing_id: e.target.value })}><option value="">Choose vehicle</option>{inventory.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</Select></label><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-black">Starts<Input darkMode={darkMode} className="mt-1" type="datetime-local" value={appointmentForm.starts_at} onChange={(e) => setAppointmentForm({ ...appointmentForm, starts_at: e.target.value })} /></label><label className="text-xs font-black">Ends<Input darkMode={darkMode} className="mt-1" type="datetime-local" value={appointmentForm.ends_at} onChange={(e) => setAppointmentForm({ ...appointmentForm, ends_at: e.target.value })} /></label></div><label className="text-xs font-black">Location<Input darkMode={darkMode} className="mt-1" value={appointmentForm.location} onChange={(e) => setAppointmentForm({ ...appointmentForm, location: e.target.value })} /></label><label className="text-xs font-black">Notes<Textarea darkMode={darkMode} className="mt-1" value={appointmentForm.notes} onChange={(e) => setAppointmentForm({ ...appointmentForm, notes: e.target.value })} /></label></div><div className="mt-5 flex justify-end"><PrimaryButton type="button" disabled={busy||tradeSaving} onClick={createAppointment}>{busy?"Saving…":"Book viewing"}</PrimaryButton></div></Modal>

    <Modal open={tradeOpen} onClose={() => {if(!tradeSaving)setTradeOpen(false);}} darkMode={darkMode} title="Capture trade-in"><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-black">Make<Input darkMode={darkMode} className="mt-1" value={tradeForm.make} onChange={(e) => setTradeForm({ ...tradeForm, make: e.target.value })} /></label><label className="text-xs font-black">Model<Input darkMode={darkMode} className="mt-1" value={tradeForm.model} onChange={(e) => setTradeForm({ ...tradeForm, model: e.target.value })} /></label><label className="text-xs font-black">Year<Input darkMode={darkMode} className="mt-1" type="number" min={1980} max={new Date().getFullYear()+1} value={tradeForm.vehicle_year} onChange={(e) => setTradeForm({ ...tradeForm, vehicle_year: e.target.value })} /></label><label className="text-xs font-black">Mileage<Input darkMode={darkMode} className="mt-1" type="number" min={0} value={tradeForm.mileage_km} onChange={(e) => setTradeForm({ ...tradeForm, mileage_km: e.target.value })} /></label><label className="text-xs font-black">Condition<Input darkMode={darkMode} className="mt-1" value={tradeForm.condition} onChange={(e) => setTradeForm({ ...tradeForm, condition: e.target.value })} /></label><label className="text-xs font-black">Customer expectation<Input darkMode={darkMode} className="mt-1" inputMode="decimal" value={tradeForm.expected_amount} onChange={(e) => setTradeForm({ ...tradeForm, expected_amount: e.target.value })} /></label><label className="text-xs font-black sm:col-span-2">Registration<Input darkMode={darkMode} className="mt-1" value={tradeForm.registration_number} onChange={(e) => setTradeForm({ ...tradeForm, registration_number: e.target.value })} /></label></div><label className="mt-3 block text-xs font-black">Notes<Textarea darkMode={darkMode} className="mt-1" value={tradeForm.notes} onChange={(e) => setTradeForm({ ...tradeForm, notes: e.target.value })} /></label><div className="mt-5 flex justify-end">{message?<p role="alert" className="text-sm text-red-500">{message}</p>:null}<PrimaryButton type="button" disabled={tradeSaving} onClick={createTradeIn}>{tradeSaving?"Saving…":"Save trade-in"}</PrimaryButton></div></Modal>
  </div>;
}


function SalesTemplates({ lead, inventory, darkMode }: { lead: DealerLead; inventory: DealerInventoryItem[]; darkMode: boolean }) {
  const vehicle = inventory.find((item) => item.id === lead.listing_id);
  const firstName = (lead.customer_name || "there").trim().split(/\s+/)[0];
  const vehicleName = lead.listing_title || vehicle?.title || "the vehicle";
  const link = typeof window !== "undefined" && lead.listing_id ? `${window.location.origin}/vehicles/${lead.listing_id}` : "";
  const templates = [
    `Hi ${firstName}. ${vehicleName} is currently available. I can send the full specifications or arrange a viewing if that suits you.`,
    `Hi ${firstName}. I’m following up regarding ${vehicleName}. Let me know if you would like to continue with a viewing, quote or finance discussion.`,
    link ? `Here is the LoadLink vehicle page for ${vehicleName}: ${link}` : `I can send you the full vehicle details for ${vehicleName}.`,
  ];
  return <div className={`mt-4 border-t pt-4 ${darkMode ? "border-white/10" : "border-black/10"}`}><div className="mb-2 text-[10px] font-black uppercase tracking-[.1em] opacity-40">Quick replies</div><div className="grid gap-2">{templates.map((text,index)=><button key={index} type="button" onClick={()=>navigator.clipboard?.writeText(text)} className={`w-full border p-3 text-left text-xs font-semibold leading-5 transition hover:border-current/35 ${darkMode?"border-white/10":"border-black/10"}`}><span className="line-clamp-2">{text}</span><span className="mt-1 block text-[10px] font-black opacity-45">Copy</span></button>)}</div></div>;
}
