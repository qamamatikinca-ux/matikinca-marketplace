"use client";
import Link from "next/link";
import {useState} from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {useNearbyLocation} from "@/components/NearbyLocationProvider";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
export default function LocationSettings(){
 const {darkMode,toggleTheme}=useLoadLinkTheme(),{origin,nearest,setNearest,enableDevice,enableTown,disable,pending,error}=useNearbyLocation();
 const [town,setTown]=useState(""),[selected,setSelected]=useState(""),[useTown,setUseTown]=useState(false);
 const destination="/search";
 return <main className="ll-location-settings" data-theme={darkMode?"dark":"light"}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><section className="ll-location-content">
 <Link href={destination} className="ll-location-back"><LoadLinkIcon name="chevronLeft" size={18}/> Marketplace</Link>
 <h1>Search location</h1><p>Find jobs, contracts, vehicles and services closest to you.</p>
 <div className="ll-location-card"><div className="ll-location-status"><span className="ll-location-icon"><LoadLinkIcon name="pin" size={23}/></span><div><strong>{origin?origin.source==="town"?origin.label:"Current location":"All South Africa"}</strong><small>{origin?"Nearby search is on":"No location selected"}</small></div>{origin&&<button type="button" className="ll-location-text" onClick={()=>{disable(true);setUseTown(false)}}>Turn off</button>}</div>
 {origin&&<label className="ll-location-sort"><span><strong>Nearest first</strong><small>Sort results by estimated distance</small></span><input type="checkbox" checked={nearest} onChange={e=>setNearest(e.target.checked)}/></label>}
 <button className="ll-location-primary" disabled={pending} onClick={()=>{setUseTown(false);enableDevice()}}><LoadLinkIcon name="pin" size={19}/>{pending&&!useTown?"Finding location…":origin?.source==="device"?"Update current location":"Use current location"}</button>
 <button className="ll-location-secondary" type="button" onClick={()=>setUseTown(v=>!v)} aria-expanded={useTown}>Choose a town <LoadLinkIcon name="chevronDown" size={16}/></button>
 {useTown&&<div className="ll-location-town"><label htmlFor="ll-location-town">City or town</label><SouthAfricaLocationInput id="ll-location-town" value={town} onChange={(v,s)=>{setTown(v);setSelected(s?.kind==="place"?[s.name,s.province].filter(Boolean).join(", "):"")}} darkMode={darkMode} placesOnly allowAllSouthAfrica={false} placeholder="Search town" ariaLabel="Search location" className="ll-location-input"/><button className="ll-location-primary" disabled={pending||!town.trim()} onClick={()=>void enableTown(selected||town)}>{pending?"Checking town…":"Save town"}</button></div>}
 {error&&<div className="ll-location-error" role="status">{error}<button className="ll-location-text" onClick={()=>setUseTown(true)}>Choose a town instead</button></div>}
 </div>
 {origin&&<Link href={destination} className="ll-location-primary ll-location-browse">View nearby listings <LoadLinkIcon name="chevronRight" size={16}/></Link>}
 <details className="ll-location-privacy"><summary>How we use your location</summary><p>Optional. Your approximate location stays in this tab for up to two hours. No background tracking. Distances are straight-line estimates to town centres, not driving distances.</p><small>Geoapify · OpenStreetMap contributors</small></details>
 </section></main>
}
