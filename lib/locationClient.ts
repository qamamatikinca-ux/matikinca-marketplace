"use client";
import {supabase} from "@/lib/supabaseClient";
export type GeoPoint={latitude:number;longitude:number};
export type GeoSelection=GeoPoint&{label:string;city:string;province:string;placeId?:string;source:"geoapify"|"gps"};
export async function locationRequest(body:Record<string,unknown>,signal?:AbortSignal){
 const {data:{session}}=await supabase.auth.getSession();
 if(!session?.access_token)throw Error("Sign in to use live address search.");
 const response=await fetch("/api/location",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify(body),signal,cache:"no-store"});
 const data=await response.json();if(!response.ok)throw Error(data.error||"Location service unavailable.");return data;
}
export function validGeoPoint(p:GeoPoint){return Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&p.latitude>=-90&&p.latitude<=90&&p.longitude>=-180&&p.longitude<=180}
export function straightLineKm(a:GeoPoint,b:GeoPoint){if(!validGeoPoint(a)||!validGeoPoint(b))throw Error("Invalid coordinates.");const rad=Math.PI/180,dlat=(b.latitude-a.latitude)*rad,dlon=(b.longitude-a.longitude)*rad;const h=Math.sin(dlat/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(dlon/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));}
export function locateDevice():Promise<GeolocationPosition>{return new Promise((resolve,reject)=>{if(typeof navigator==="undefined"||!navigator.geolocation){reject(Error("Location is not available on this device."));return;}navigator.geolocation.getCurrentPosition(resolve,error=>reject(Error(error.code===1?"Location permission denied. You can still type an address.":error.code===3?"Location timed out. Try again or enter an address.":"Your location could not be detected.")),{enableHighAccuracy:true,timeout:12000,maximumAge:60000});});}
