"use client";
import GeoLocationPicker from "@/components/GeoLocationPicker";
import type {GeoSelection} from "@/lib/locationClient";
export type GoogleLocationSelection=Omit<GeoSelection,"source">&{source:"google"|"gps"|"geoapify"};
export default function GoogleLocationPicker(props:{value:string;onValueChange:(value:string)=>void;onSelect:(selection:GoogleLocationSelection)=>void;darkMode:boolean;className?:string;placeholder?:string;ariaLabel?:string;allowCurrentLocation?:boolean}){return <GeoLocationPicker {...props}/>;}
