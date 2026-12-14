"use client";
import {useEffect,useState,useRef} from "react";
import Link from "next/link";
import GeoLocationPicker from "@/components/GeoLocationPicker";
import PrivateHomeLocation from "@/components/PrivateHomeLocation";
import {supabase} from "@/lib/supabaseClient";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {locationRequest,straightLineKm,validGeoPoint,type GeoPoint} from "@/lib/locationClient";
type Result={distanceKm:number;durationMinutes?:number;source:string};
export default function DistancePage(){
 const {darkMode,toggleTheme}=useLoadLinkTheme();
 const [from,setFrom]=useState(""),[to,setTo]=useState(""),[a,setA]=useState<GeoPoint|null>(null),[b,setB]=useState<GeoPoint|null>(null),[mode,setMode]=useState<"drive"|"truck">("truck"),[result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[configured,setConfigured]=useState(false);
 const rev=useRef(0);
 useEffect(()=>{let active=true;void fetch("/api/location",{cache:"no-store"}).then(r=>r.json()).then(r=>{if(active)setConfigured(r.available===true)}).catch(()=>{});return()=>{active=false;rev.current++}},[]);
 useEffect(()=>{const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(event==="SIGNED_OUT"){rev.current++;setFrom("");setTo("");setA(null);setB(null);setResult(null);setError("");}});return()=>subscription.unsubscribe()},[]);
 function invalidate(){rev.current++;setResult(null);setError("");}
 async function calculate(){if(!a||!b||busy)return;const version=++rev.current;setBusy(true);setError("");setResult(null);try{if(!validGeoPoint(a)||!validGeoPoint(b))throw Error("Choose valid coordinates.");if(configured){try{const r=await locationRequest({operation:"route",from:a,to:b,mode});if(version===rev.current)setResult(r);return;}catch{if(version===rev.current)setError("Road route unavailable. Showing straight-line distance instead.");}}if(version===rev.current)setResult({distanceKm:straightLineKm(a,b),source:"straight-line"});}catch(e){if(version===rev.current)setError(e instanceof Error?e.message:"Could not calculate distance.");}finally{setBusy(false)}}
 const input="min-h-12 w-full rounded-xl border border-current/15 bg-transparent px-3 text-sm";
 const surface=darkMode?"bg-black text-white":"bg-[#f6f5f0] text-black";
 return <main className={`min-h-screen ${surface}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><section className="mx-auto max-w-3xl px-4 py-8"><Link href="/tools" className="text-sm font-semibold underline">All tools</Link><h1 className="mt-4 text-3xl font-black">Distance calculator</h1><p className="mt-2 text-sm opacity-70">Plan a collection or delivery. Choose two addresses or coordinates.</p><div className="mt-6 grid gap-5 rounded-2xl border border-current/10 p-4 sm:p-6">
 <div><label className="mb-2 block text-sm font-semibold">Starting location</label><GeoLocationPicker privateUse value={from} onValueChange={v=>{setFrom(v);setA(null);invalidate()}} onSelect={p=>{setA(p);invalidate()}} darkMode={darkMode} className={input}/><Coordinates point={a} onChange={p=>{setA(p);invalidate()}}/></div>
 <div><label className="mb-2 block text-sm font-semibold">Destination</label><GeoLocationPicker privateUse value={to} onValueChange={v=>{setTo(v);setB(null);invalidate()}} onSelect={p=>{setB(p);invalidate()}} darkMode={darkMode} className={input}/><Coordinates point={b} onChange={p=>{setB(p);invalidate()}}/></div>
 <label className="grid gap-2 text-sm font-semibold">Vehicle type<select className={input} value={mode} onChange={e=>{setMode(e.target.value==="drive"?"drive":"truck");invalidate()}}><option value="truck">Truck</option><option value="drive">Car / light vehicle</option></select></label>
 <button type="button" disabled={!a||!b||busy} onClick={()=>void calculate()} className="min-h-12 rounded-xl bg-[#f6b800] text-sm font-bold text-black disabled:opacity-45">{busy?"Calculating…":"Calculate distance"}</button>
 {!configured?<p className="text-xs opacity-70">Road routing and address suggestions require the location provider. GPS and coordinate-based straight-line distance work without it.</p>:null}
 {error?<p role="status" className="text-sm">{error}</p>:null}{result?<div className="border-t border-current/10 pt-4" aria-live="polite"><p className="text-xs font-semibold opacity-70">{result.source==="geoapify"?"Estimated road distance":"Straight-line distance (not road distance)"}</p><p className="mt-1 text-3xl font-black">{result.distanceKm.toFixed(1)} km</p>{result.durationMinutes!==undefined?<p className="mt-1 text-sm">Estimated travel time: {Math.floor(result.durationMinutes/60)} h {Math.round(result.durationMinutes%60)} min</p>:null}<p className="mt-3 text-xs opacity-65">{result.source==="geoapify"?"Routing by Geoapify · © OpenStreetMap contributors. Confirm truck restrictions, clearances and site access independently.":"Straight-line distances cannot be used as driving distances or travel times."}</p></div>:null}
 </div><PrivateHomeLocation darkMode={darkMode} onUse={(address,point)=>{setFrom(address);setA(point);invalidate();if(!point)setError("Choose coordinates or search for the saved address before calculating.");}}/></section></main>
}
function Coordinates({point,onChange}:{point:GeoPoint|null;onChange:(p:GeoPoint|null)=>void}){
 const [lat,setLat]=useState(""),[lon,setLon]=useState("");
 useEffect(()=>{setLat(point?String(point.latitude):"");setLon(point?String(point.longitude):"")},[point]);
 return <details className="mt-2 text-xs"><summary className="cursor-pointer font-semibold opacity-70">Enter coordinates manually</summary><div className="mt-2 grid grid-cols-2 gap-2"><input aria-label="Latitude" inputMode="decimal" value={lat} onChange={e=>setLat(e.target.value)} placeholder="-26.2" className="min-h-10 rounded-lg border border-current/15 bg-transparent px-2"/><input aria-label="Longitude" inputMode="decimal" value={lon} onChange={e=>setLon(e.target.value)} placeholder="28.0" className="min-h-10 rounded-lg border border-current/15 bg-transparent px-2"/></div><button type="button" disabled={!lat.trim()||!lon.trim()||!validGeoPoint({latitude:Number(lat),longitude:Number(lon)})} onClick={()=>onChange({latitude:Number(lat),longitude:Number(lon)})} className="mt-2 rounded-lg border border-current/15 px-3 py-2 font-semibold disabled:opacity-40">Use coordinates</button></details>
}
