"use client";
import {useEffect,useState} from "react";
import ListingReportDialog from "@/components/ListingReportDialog";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
const LISTING_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function reportContext(button: Element) {
  const host = button.closest<HTMLElement>("[data-listing-id], article") || (/^\/(listing|vehicles|contracts)\/[0-9a-f-]{36}/i.test(window.location.pathname)?button.closest<HTMLElement>("main"):null);
  const candidates = [
    host?.dataset.listingId || "",
    host?.id?.replace(/^(job|contract|vehicle|listing)-/, "") || "",
    ...(host ? Array.from(host.querySelectorAll<HTMLAnchorElement>('a[href*="/listing/"],a[href*="/vehicles/"],a[href*="/contracts/"]')).map((anchor) => anchor.getAttribute("href") || "") : []),
    window.location.pathname,
  ];
  let listingId = "";
  for (const candidate of candidates) {
    if (LISTING_ID.test(candidate)) { listingId = candidate; break; }
    const match = String(candidate).match(/\/(?:listing|vehicles|contracts)\/([0-9a-f-]{36})(?:[/?#]|$)/i);
    if (match && LISTING_ID.test(match[1])) { listingId = match[1]; break; }
  }
  const heading = host?.querySelector<HTMLElement>("h1,h2,h3,[data-loadlink-listing-title]");
  return { listingId, title: (heading?.textContent || "listing").replace(/\s+/g, " ").trim() || "listing" };
}


export default function ListingReportGuard(){const {darkMode}=useLoadLinkTheme();const [report,setReport]=useState<{listingId:string;title:string}|null>(null);useEffect(()=>{function click(event:MouseEvent){const target=event.target;if(!(target instanceof Element)||target.closest('[role="dialog"]'))return;const button=target.closest("button,[role='button']");if(!button||!/^report(?: listing)?$/i.test((button.textContent||"").replace(/\s+/g," ").trim()))return;const context=reportContext(button);if(!context.listingId)return;event.preventDefault();event.stopImmediatePropagation();setReport(context);}document.addEventListener("click",click,true);return()=>document.removeEventListener("click",click,true);},[]);return report?<ListingReportDialog key={report.listingId} listingId={report.listingId} title={report.title} darkMode={darkMode} onClose={()=>setReport(null)}/>:null;}
