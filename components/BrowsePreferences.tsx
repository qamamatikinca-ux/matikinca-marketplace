"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {readLoadLinkSimpleMode,setLoadLinkSimpleMode} from "@/components/SimpleModeCoordinator";
export default function BrowsePreferences({darkMode,signedIn=false}:{darkMode:boolean;signedIn?:boolean}){
 const [simple,setSimple]=useState(false);
 useEffect(()=>{const sync=()=>setSimple(readLoadLinkSimpleMode());sync();window.addEventListener("loadlink-simple-mode-changed",sync);return()=>window.removeEventListener("loadlink-simple-mode-changed",sync);},[]);
 const row="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left text-sm font-semibold";
 const links=[{href:"/location-settings",label:"Search location",icon:"locator" as const},{href:"/start",label:"Getting started",icon:"tools" as const},...(signedIn?[{href:"/account/activity",label:"Activity & access",icon:"lock" as const}]:[])];
 return <section className="mt-5" aria-label="Browsing preferences"><h2 className="ll-settings-group-heading mb-2">Browsing preferences</h2><div className={`divide-y overflow-hidden rounded-xl border ${darkMode?"divide-white/10 border-white/10 bg-[#111111] text-white":"divide-black/10 border-black/10 bg-white text-black"}`}>
 <button type="button" className={row} role="switch" aria-checked={simple} onClick={()=>setLoadLinkSimpleMode(!simple)}><LoadLinkIcon name="settings" size={19}/><span className="flex-1">Simple mode</span><span className={`rounded-full px-3 py-1 text-xs ${simple?"bg-[#f6b800] text-black":"bg-current/10"}`}>{simple?"On":"Off"}</span></button>
 {links.map(item=><Link key={item.href} href={item.href} className={row}><LoadLinkIcon name={item.icon} size={19}/><span className="flex-1">{item.label}</span><LoadLinkIcon name="chevronRight" size={16}/></Link>)}
 </div></section>
}
