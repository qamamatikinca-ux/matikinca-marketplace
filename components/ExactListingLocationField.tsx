"use client";
import GeoLocationPicker from "@/components/GeoLocationPicker";
import type {LoadLinkLatLng} from "@/lib/googleMapsBrowser";
export type ListingCoordinates=LoadLinkLatLng|null;
export default function ExactListingLocationField({value,onChange,onCoordinatesChange,darkMode,className,id}:{value:string;onChange:(value:string)=>void;onCoordinatesChange?:(value:ListingCoordinates)=>void;darkMode:boolean;className:string;id?:string}){
 return <div id={id}><GeoLocationPicker value={value} onValueChange={next=>{onChange(next);onCoordinatesChange?.(null)}} onSelect={p=>onCoordinatesChange?.({latitude:p.latitude,longitude:p.longitude})} darkMode={darkMode} className={className} ariaLabel="Operating location"/></div>;
}
