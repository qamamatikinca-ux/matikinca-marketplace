"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import LoadLinkIcon,{type LoadLinkIconName} from "@/components/LoadLinkIcon";
import {readLoadLinkSimpleMode,setLoadLinkSimpleMode} from "@/components/SimpleModeCoordinator";
export function NativeSettingsLink({href,title,copy,icon}:{href:string;title:string;copy:string;icon:LoadLinkIconName}){
 return <Link href={href} className="ll-native-settings-row"><span className="ll-settings-row-icon"><LoadLinkIcon name={icon} size={19}/></span><span className="ll-settings-row-copy"><strong>{title}</strong><small>{copy}</small></span><LoadLinkIcon name="chevronRight" size={16}/></Link>;
}
export default function BrowsePreferences({inline=false}:{darkMode?:boolean;signedIn?:boolean;inline?:boolean}){
 const [simple,setSimple]=useState(false);
 useEffect(()=>{const sync=()=>setSimple(readLoadLinkSimpleMode());sync();window.addEventListener("loadlink-simple-mode-changed",sync);return()=>window.removeEventListener("loadlink-simple-mode-changed",sync);},[]);
 const rows=<><label className="ll-native-settings-row ll-native-settings-toggle"><span className="ll-settings-row-icon"><LoadLinkIcon name="settings" size={19}/></span><span className="ll-settings-row-copy"><strong>Simple mode</strong><small>Larger text and a simpler browsing experience</small></span><span className="ll-native-switch"><input type="checkbox" aria-label="Simple mode" checked={simple} onChange={e=>{setSimple(e.target.checked);setLoadLinkSimpleMode(e.target.checked);}}/><i aria-hidden="true"/></span></label><NativeSettingsLink href="/location-settings" title="Search location" copy="Nearby results and location sharing" icon="locator"/><NativeSettingsLink href="/start" title="Getting started" copy="Take the optional LoadLink tour" icon="tools"/></>;
 return inline?rows:<div className="ll-settings-modern"><section className="ll-settings-group" aria-label="Preferences"><h2 className="ll-settings-group-heading">Preferences</h2><div className="ll-settings-menu">{rows}</div></section></div>;
}
