"use client";
import { useState } from "react";
import { chooseLoadLinkSellerKind, type SellerKind } from "@/lib/loadlinkIntelligence";
const choices: {kind:SellerKind;label:string;description:string}[]=[
 {kind:"independent",label:"Independent vehicle owner",description:"I sell vehicles that I own."},
 {kind:"fleet",label:"Fleet owner or transport company",description:"I sell vehicles from a business fleet."},
 {kind:"dealership",label:"Vehicle dealership",description:"I buy, sell or trade vehicles commercially, including on behalf of other owners."}
];
export default function DealerSellerClassification({darkMode,onSaved,onCancel}:{darkMode:boolean;onSaved:()=>void;onCancel?:()=>void}){
 const [kind,setKind]=useState<SellerKind|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState("");const [authority,setAuthority]=useState(false);
 async function submit(){if(!kind||busy||(kind==="dealership"&&!authority))return;setBusy(true);setError("");try{await chooseLoadLinkSellerKind(kind);onSaved();}catch(e){setError(e instanceof Error?e.message:"Could not save your seller type.");}finally{setBusy(false);}}
 return <section aria-label="Choose seller type" className={`rounded-2xl border p-5 ${darkMode?"border-white/15 bg-[#111]":"border-black/10 bg-white"}`}>
 <h2 className="text-xl font-bold">How do you sell vehicles?</h2><p className="mt-2 text-sm leading-6 opacity-70">All three seller types can use the Dealer listing allowance. Only an approved dealership can open a public dealership showroom.</p>
 <fieldset className="mt-4 grid gap-2"><legend className="sr-only">Seller type</legend>{choices.map(item=><label key={item.kind} className="flex items-start gap-3 rounded-xl border border-current/15 p-3"><input type="radio" name="seller-kind" checked={kind===item.kind} onChange={()=>{setKind(item.kind);setAuthority(false)}} className="mt-1 h-4 w-4 accent-[#f6b800]" disabled={busy}/><span><span className="block text-sm font-semibold">{item.label}</span><span className="block text-xs leading-5 opacity-70">{item.description}</span></span></label>)}</fieldset>
 {kind==="dealership"?<label className="mt-4 flex items-start gap-3 text-sm leading-5"><input type="checkbox" checked={authority} onChange={e=>setAuthority(e.target.checked)} className="mt-1 accent-[#f6b800]"/><span>I own this dealership or have written authority to register and represent it. Proof will be required before approval.</span></label>:null}
 <p className="mt-3 text-xs leading-5 opacity-70">Vehicle ownership checks still apply. Dealerships must provide business evidence before showroom approval.</p>{error?<p role="alert" className="mt-3 text-sm text-red-500">{error}</p>:null}
 <div className="mt-4 flex gap-2">{onCancel?<button type="button" onClick={onCancel} disabled={busy} className="min-h-11 rounded-xl border border-current/15 px-4 text-sm font-semibold">Not now</button>:null}<button type="button" disabled={!kind||busy||(kind==="dealership"&&!authority)} onClick={()=>void submit()} className="min-h-11 flex-1 rounded-xl bg-[#f6b800] px-4 text-sm font-semibold !text-black disabled:opacity-45">{busy?"Saving…":"Continue"}</button></div></section>;
}
