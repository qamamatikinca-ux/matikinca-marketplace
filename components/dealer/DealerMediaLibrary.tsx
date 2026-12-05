"use client";

import LoadLinkImage from "@/components/LoadLinkImage";

import { useEffect, useState } from "react";
import { dealerFetch } from "@/lib/dealer/client";
import { EmptyState, SecondaryButton, SectionHeading, Surface } from "./ui";

type MediaItem = { id: string; media_type: "image" | "video"; url: string; label?: string | null; created_at: string };

export default function DealerMediaLibrary({ darkMode }: { darkMode: boolean }) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading,setLoading]=useState(true),[error,setError]=useState("");
  async function load(){setLoading(true);setError("");try{const r=await dealerFetch<{items:MediaItem[]}>("/api/dealer/media");setItems(r.items||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load records.");}finally{setLoading(false);}}
  useEffect(()=>{void load();},[]);
  return <Surface darkMode={darkMode} className="overflow-hidden"><div className="border-b border-current/10 px-4 py-4 sm:px-5"><SectionHeading title="Media library" detail="Reusable dealership media from Statuses, campaigns and showroom uploads." /></div>{loading?<p role="status" className="p-4 text-sm">Loading…</p>:error?<div className="p-4"><p role="alert" className="text-sm">{error}</p><SecondaryButton darkMode={darkMode} onClick={()=>void load()}>Retry</SecondaryButton></div>:items.length ? <div className="grid grid-cols-2 gap-px bg-current/10 sm:grid-cols-4">{items.map((item) => <div key={item.id} className={`aspect-square overflow-hidden ${darkMode ? "bg-[#111]" : "bg-white"}`}>{item.media_type === "video" ? <video src={item.url} muted playsInline controls preload="metadata" className="h-full w-full object-cover" /> : <LoadLinkImage src={item.url} alt={item.label || "Dealer media"} className="h-full w-full object-cover" />}</div>)}</div> : <EmptyState title="Media library is empty" detail="Status and campaign media will become reusable here." />}</Surface>;
}
