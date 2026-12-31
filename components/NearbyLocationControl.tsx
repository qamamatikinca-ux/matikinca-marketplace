"use client";
import {useEffect,useRef,useState} from "react";
import {useNearbyLocation} from "@/components/NearbyLocationProvider";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import {distanceLabel} from "@/lib/nearbyDistance";

function Pin({size=19}:{size?:number}){
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>;
}
export default function NearbyLocationControl({darkMode,browseHref,className=""}:{darkMode:boolean;browseHref?:string;className?:string}){
 const {origin,dismissed,dismiss,enableDevice,enableTown,pending,error}=useNearbyLocation();
 const dialog=useRef<HTMLDialogElement>(null),[expanded,setExpanded]=useState(false),[manual,setManual]=useState(false),[town,setTown]=useState(""),[selectedTown,setSelectedTown]=useState("");
 function close(){setExpanded(false);setManual(false);dismiss();dialog.current?.close();}
 useEffect(()=>{if(expanded&&!dialog.current?.open)dialog.current?.showModal();else if(!expanded&&dialog.current?.open)dialog.current.close();},[expanded]);
 useEffect(()=>{if(origin){setExpanded(false);setManual(false);}},[origin]);
 if(origin||dismissed)return null;
 return <div data-ll-nearby-compact data-theme={darkMode?"dark":"light"} className={className}>
  <div className="ll-nearby-bar">
   <button type="button" className="ll-nearby-pill" aria-haspopup="dialog" onClick={()=>setExpanded(true)}><Pin size={17}/><span>Use my location</span></button>
  </div>
  <dialog ref={dialog} className="ll-nearby-sheet" data-theme={darkMode?"dark":"light"} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===dialog.current)close()}}>
   <div className="ll-nearby-sheet-inner">
    <div className="ll-nearby-sheet-title"><h2>Search near you</h2><button type="button" aria-label="Close" onClick={close}>×</button></div>
    <p>Choose a town or share your approximate location to find nearby listings and estimate distances.</p>
    <button type="button" className="ll-nearby-sheet-gold" disabled={pending} onClick={enableDevice}><Pin size={19}/>{pending&&!manual?"Finding your location…":"Use current location"}</button>
    <button type="button" className="ll-nearby-sheet-secondary" onClick={()=>setManual(v=>!v)} aria-expanded={manual}>Choose a town</button>
    {manual?<div className="ll-nearby-manual"><SouthAfricaLocationInput value={town} onChange={(v,selected)=>{setTown(v);setSelectedTown(selected?.kind==="place"?[selected.name,selected.province].filter(Boolean).join(", "):"");}} darkMode={darkMode} placesOnly allowAllSouthAfrica={false} placeholder="Town or city" ariaLabel="Starting town for distance estimates" className="h-11 w-full rounded-lg border border-current/15 bg-transparent px-3 text-base outline-none"/><button type="button" className="ll-nearby-sheet-gold" disabled={pending||!town.trim()} onClick={()=>void enableTown(selectedTown||town)}>Use town</button></div>:null}
    {error?<p className="ll-nearby-sheet-error" role="status">{error}</p>:null}
    <small>Optional. Stored only in this tab for up to two hours. Distances are straight-line estimates to listed towns, not driving distances.</small>

    <small>Geoapify · OpenStreetMap contributors</small>
   </div>
  </dialog>
 </div>;
}
export function NearbyDistanceBadge({place}:{place:string|null|undefined}){
 const {origin,lookup,distanceFor}=useNearbyLocation();
 useEffect(()=>{if(origin&&place)lookup([place]);},[origin,place,lookup]);
 const km=distanceFor(place);
 if(!origin||km===undefined)return null;
 return <span data-ll-nearby-distance title="Approximate straight-line distance to the listing's town centre" aria-label={distanceLabel(km)+(origin.source==="device"?" from you":" from "+origin.label)}><Pin size={13}/>{distanceLabel(km)} {origin.source==="device"?"from you":"from "+origin.label}</span>;
}
