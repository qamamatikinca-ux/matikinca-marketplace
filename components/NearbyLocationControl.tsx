"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {useNearbyLocation} from "@/components/NearbyLocationProvider";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import {distanceLabel} from "@/lib/nearbyDistance";

function Pin({size=19}:{size?:number}){
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>;
}
export default function NearbyLocationControl({darkMode,browseHref,className=""}:{darkMode:boolean;browseHref?:string;className?:string}){
  const {origin,nearest,setNearest,dismissed,dismiss,enableDevice,enableTown,disable,pending,error,loadingTowns}=useNearbyLocation();
  const [expanded,setExpanded]=useState(false);
  const [manual,setManual]=useState(false);
  const [town,setTown]=useState("");
  const [selectedTown,setSelectedTown]=useState("");
  useEffect(()=>{if(origin){setExpanded(false);setManual(false);}},[origin]);
  const theme=darkMode?"dark":"light";
  if(origin)return <section data-ll-nearby-control data-theme={theme} className={className} aria-label="Nearby search">
    <div className="ll-nearby-heading">
      <span className="ll-nearby-icon"><Pin/></span>
      <span className="ll-nearby-copy"><strong>{origin.source==="device"?"Location enabled":"Near "+origin.label}</strong>
        <small>{loadingTowns?"Calculating town distances…":"Approximate straight-line distances · not live tracking"}</small></span>
      <button type="button" className="ll-nearby-link" onClick={disable}>Turn off</button>
    </div>
    <div className="ll-nearby-actions">
      <button type="button" className="ll-nearby-toggle" aria-pressed={nearest} onClick={()=>setNearest(!nearest)}><span aria-hidden="true">{nearest?"✓":"○"}</span> Nearest first</button>
      {browseHref?<Link className="ll-nearby-primary" href={browseHref}>Explore nearby</Link>:null}
      <button type="button" className="ll-nearby-link" disabled={pending} onClick={origin.source==="device"?enableDevice:()=>{disable();setExpanded(true);setManual(true);}}>{origin.source==="device"?"Refresh location":"Change town"}</button>
    </div>
    {error?<div role="status" className="ll-nearby-message">{error}</div>:null}
    <small className="ll-nearby-credit">Location data: Geoapify · OpenStreetMap contributors</small>
  </section>;

  if(dismissed&&!expanded&&!error)return <div className={className} data-ll-nearby-compact data-theme={theme}>
    <button type="button" className="ll-nearby-compact-button" onClick={()=>setExpanded(true)}><Pin size={16}/> Use my location <span>· Find nearby matches</span></button>
  </div>;

  return <section data-ll-nearby-control data-theme={theme} className={className} aria-label="Find nearby opportunities">
    <div className="ll-nearby-heading">
      <span className="ll-nearby-icon"><Pin/></span>
      <div className="ll-nearby-copy"><strong>Find opportunities near you</strong><small>Share your location to estimate distances and find nearby jobs, contracts, vehicles and drivers.</small></div>
    </div>
    <div className="ll-nearby-privacy">Optional. Your approximate location stays in this tab for up to 2 hours. No background tracking.<span> Distances are to the listed town, not driving distances.</span></div>
    <div className="ll-nearby-actions">
      <button type="button" className="ll-nearby-primary" onClick={enableDevice} disabled={pending}>{pending&&!manual?"Finding location…":"Use my location"}</button>
      <button type="button" className="ll-nearby-link" onClick={()=>setManual(v=>!v)} aria-expanded={manual}>Choose town instead</button>
      <button type="button" className="ll-nearby-link ll-nearby-later" onClick={()=>{disable();dismiss();setExpanded(false);setManual(false);}}>Not now</button>
    </div>
    {manual?<div className="ll-nearby-manual">
      <SouthAfricaLocationInput value={town} onChange={(value,selected)=>{setTown(value);setSelectedTown(selected?.kind==="place"?[selected.name,selected.province].filter(Boolean).join(", "):"");}} darkMode={darkMode} placesOnly allowAllSouthAfrica={false} placeholder="Choose your starting town" ariaLabel="Starting town for distance estimates" className="h-11 w-full rounded-xl border border-current/15 bg-transparent px-3 text-base outline-none"/>
      <button type="button" className="ll-nearby-primary" disabled={pending||!town.trim()} onClick={()=>void enableTown(selectedTown||town)}>{pending?"Finding town…":"Use town"}</button>
      <small>Only the town you choose is looked up. No device permission needed.</small>
    </div>:null}
    {error?<div role="status" className="ll-nearby-message">{error}</div>:null}
  </section>;
}

export function NearbyDistanceBadge({place}:{place:string|null|undefined}){
  const {origin,lookup,distanceFor}=useNearbyLocation();
  useEffect(()=>{if(origin&&place)lookup([place]);},[origin,place,lookup]);
  const km=distanceFor(place);
  if(!origin||km===undefined)return null;
  return <span data-ll-nearby-distance title="Approximate straight-line distance to the listing's town centre" aria-label={distanceLabel(km)+(origin.source==="device"?" from you":" from "+origin.label)}><Pin size={13}/>{distanceLabel(km)} {origin.source==="device"?"from you":"from "+origin.label}</span>;
}
