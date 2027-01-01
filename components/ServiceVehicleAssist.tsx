"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {serviceAction} from "@/lib/serviceEcosystem";
export default function ServiceVehicleAssist(){
 const [allow,setAllow]=useState(false),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{serviceAction("read").then(s=>{setAllow(Boolean(s.allow_offers));setReady(true)}).catch(()=>{})},[]);
 async function update(next:boolean){setBusy(true);setError("");try{await serviceAction("preferences",{allow_offers:next});setAllow(next)}catch(e){setError(e instanceof Error?e.message:"Could not save preference.")}finally{setBusy(false)}}
 return <section className="border-b border-current/10 pb-5"><h3 className="text-base font-bold">Need work done before you sell?</h3><p className="mt-1 text-sm opacity-70">Find verified workshops, tyre suppliers and other fleet services.</p><div className="mt-3 flex flex-wrap gap-3"><Link target="_blank" rel="noopener" href="/services?category=repairs" className="rounded-lg border border-current/20 px-3 py-2 text-sm font-semibold">Find service providers ↗</Link><Link target="_blank" rel="noopener" href="/services/request?category=repairs" className="rounded-lg border border-current/20 px-3 py-2 text-sm font-semibold">Request a quote ↗</Link></div>{ready&&<label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-[#f6b800]" checked={allow} disabled={busy} onChange={e=>void update(e.target.checked)}/>Allow verified service businesses to send me relevant offers. I can switch this off anytime.</label>}{error&&<p role="alert" className="mt-2 text-xs">{error}</p>}</section>
}
