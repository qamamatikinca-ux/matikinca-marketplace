"use client";
import {createContext,useContext,useEffect,useMemo,useCallback,useRef,useState,type ReactNode} from "react";
import {approximateDevicePoint,validPoint,validSouthAfricanTownPoint,publicTown,townKey,straightLineKm,nearestFirst as orderNearest,type GeoPoint} from "@/lib/nearbyDistance";

const SESSION_KEY="loadlink-nearby-session-v2";
const DISMISSED_KEY="loadlink-nearby-intro-v2";
const TTL=2*60*60*1000;
type Origin={point:GeoPoint;source:"device"|"town";label:string;expiresAt:number};
type LookupEntry={point:GeoPoint|null;expiresAt:number};
type ContextValue={
  origin:Origin|null; nearest:boolean; setNearest:(value:boolean)=>void;
  dismissed:boolean; dismiss:()=>void; enableDevice:()=>void; enableTown:(place:string)=>Promise<void>; disable:(showPrompt?:boolean)=>void;
  pending:boolean; error:string; loadingTowns:number; lookup:(places:string[])=>void; distanceFor:(place:string|null|undefined)=>number|undefined;
};
const Context=createContext<ContextValue|null>(null);
async function fetchTown(place:string,signal?:AbortSignal):Promise<{point:GeoPoint;name:string;province:string}|null>{
  const town=publicTown(place);
  if(!town)return null;
  const response=await fetch("/api/location-coordinates?"+new URLSearchParams({mode:"distance",place:town.query}),{signal,cache:"default"});
  if(!response.ok)return null;
  const data:unknown=await response.json();
  if(!validSouthAfricanTownPoint(data))return null;
  const info=data as GeoPoint&{name?:unknown;province?:unknown};
  return {point:{lat:info.lat,lon:info.lon},name:typeof info.name==="string"?info.name:town.name,province:typeof info.province==="string"?info.province:town.province};
}

export default function NearbyLocationProvider({children}:{children:ReactNode}){
  const [origin,setOrigin]=useState<Origin|null>(null);
  const [nearest,setNearestState]=useState(true);
  const [dismissed,setDismissed]=useState(false);
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [points,setPoints]=useState<Record<string,LookupEntry>>({});
  const [loadingTowns,setLoadingTowns]=useState(0);
  const active=useRef(false);
  const requestNumber=useRef(0);
  const cache=useRef(new Map<string,LookupEntry>());
  const queue=useRef<Array<{key:string;query:string}>>([]);
  const queued=useRef(new Set<string>());
  const running=useRef(0);
  const controllers=useRef(new Set<AbortController>());
  const originController=useRef<AbortController|null>(null);

  const disable=useCallback((showPrompt=false)=>{
    requestNumber.current++;
    originController.current?.abort();originController.current=null;
    active.current=false;
    queue.current=[];queued.current.clear();
    controllers.current.forEach(controller=>controller.abort());
    setOrigin(null);setPending(false);setNearestState(false);setError("");
    setDismissed(!showPrompt);setLoadingTowns(0);
    try{sessionStorage.removeItem(SESSION_KEY);if(showPrompt)sessionStorage.removeItem(DISMISSED_KEY);else sessionStorage.setItem(DISMISSED_KEY,"1");}catch{}
  },[]);

  useEffect(()=>{
    try{
      const raw=sessionStorage.getItem(SESSION_KEY);
      if(raw){
        const previous=JSON.parse(raw);
        if(validPoint(previous.point)&&["device","town"].includes(previous.source)&&typeof previous.label==="string"&&
          Number.isFinite(previous.expiresAt)&&previous.expiresAt>Date.now()&&previous.expiresAt<=Date.now()+TTL){
          const point=approximateDevicePoint(previous.point);
          if(point){sessionStorage.setItem(DISMISSED_KEY,"1");active.current=true;setOrigin({point,source:previous.source,label:previous.label.slice(0,100),expiresAt:previous.expiresAt});setNearestState(previous.nearest!==false);}
        }else sessionStorage.removeItem(SESSION_KEY);
      }
      setDismissed(sessionStorage.getItem(DISMISSED_KEY)==="1");
    }catch{}
  },[]);
  useEffect(()=>{
    if(!origin)return;
    const timer=window.setTimeout(disable,Math.max(0,origin.expiresAt-Date.now()));
    let permission:PermissionStatus|undefined;
    let cancelled=false;
    const revoke=()=>{if(permission?.state==="denied")disable();};
    if(origin.source==="device"&&navigator.permissions?.query){
      void navigator.permissions.query({name:"geolocation"}).then(status=>{
        if(cancelled)return;permission=status;
        if(status.state==="denied")disable();else status.addEventListener("change",revoke);
      }).catch(()=>undefined);
    }
    return()=>{cancelled=true;window.clearTimeout(timer);permission?.removeEventListener("change",revoke);};
  },[origin,disable]);

  const remember=useCallback((next:Origin)=>{
    active.current=true;setDismissed(true);setOrigin(next);setNearestState(true);setPending(false);setError("");
    try{sessionStorage.setItem(SESSION_KEY,JSON.stringify({...next,nearest:true}));sessionStorage.setItem(DISMISSED_KEY,"1");}catch{}
  },[]);
  const setNearest=useCallback((value:boolean)=>{
    setNearestState(value);
    try{const raw=sessionStorage.getItem(SESSION_KEY);if(raw)sessionStorage.setItem(SESSION_KEY,JSON.stringify({...JSON.parse(raw),nearest:value}));}catch{}
  },[]);
  const dismiss=useCallback(()=>{setDismissed(true);setError("");try{sessionStorage.setItem(DISMISSED_KEY,"1");}catch{}},[]);

  const enableDevice=useCallback(()=>{
    if(!navigator.geolocation||!window.isSecureContext){setError("This browser cannot share location. Choose a town instead.");return;}
    originController.current?.abort();const id=++requestNumber.current;setPending(true);setError("");
    // Never execute automatically. Only an explicit click invokes this API.
    navigator.geolocation.getCurrentPosition(position=>{
      if(id!==requestNumber.current)return;
      const point=approximateDevicePoint({lat:position.coords.latitude,lon:position.coords.longitude});
      if(!point){setPending(false);setError("Location could not be read. Choose a town instead.");return;}
      remember({point,source:"device",label:"Your location",expiresAt:Date.now()+TTL});
    },reason=>{
      if(id!==requestNumber.current)return;
      setPending(false);
      setError(reason.code===1?"Location permission was not granted. You can change it in your browser settings or choose a town instead.":"Location could not be found. Try again or choose a town instead.");
    },{enableHighAccuracy:false,timeout:12000,maximumAge:300000});
  },[remember]);

  const enableTown=useCallback(async(place:string)=>{
    const town=publicTown(place);
    if(!town){setError("Choose a South African town or city, rather than a province or address.");return;}
    originController.current?.abort();const controller=new AbortController();originController.current=controller;
    const id=++requestNumber.current;setPending(true);setError("");
    const timeout=window.setTimeout(()=>controller.abort(),9000);
    try{
      const result=await fetchTown(town.query,controller.signal);
      if(id!==requestNumber.current)return;
      if(!result)throw new Error("Town unavailable");
      const point=approximateDevicePoint(result.point)!;
      remember({point,source:"town",label:result.name,expiresAt:Date.now()+TTL});
    }catch{
      if(id===requestNumber.current){setPending(false);setError("We couldn’t verify that town. Choose another town or try again.");}
    }finally{window.clearTimeout(timeout);if(originController.current===controller)originController.current=null;}
  },[remember]);

  const pump=useCallback(function drain(){
    if(!active.current)return;
    while(running.current<3&&queue.current.length){
      const item=queue.current.shift()!;
      const controller=new AbortController();controllers.current.add(controller);running.current++;
      void fetchTown(item.query,controller.signal).then(result=>{
        if(controller.signal.aborted)return;
        const entry={point:result?.point||null,expiresAt:Date.now()+(result?86400000:120000)};
        cache.current.set(item.key,entry);setPoints(previous=>({...previous,[item.key]:entry}));
      }).catch(()=>{
        if(controller.signal.aborted)return;
        const entry={point:null,expiresAt:Date.now()+120000};cache.current.set(item.key,entry);setPoints(previous=>({...previous,[item.key]:entry}));
      }).finally(()=>{
        controllers.current.delete(controller);running.current--;
        // A cancelled old request may finish after the user opted in again.
        if(!controller.signal.aborted)queued.current.delete(item.key);
        if(active.current){setLoadingTowns(queue.current.length+running.current);drain();}
      });
    }
  },[]);
  const lookup=useCallback((places:string[])=>{
    if(!active.current)return;
    for(const place of places){
      const town=publicTown(place),key=townKey(place);
      if(!town||!key||queued.current.has(key))continue;
      const previous=cache.current.get(key);
      if(previous&&previous.expiresAt>Date.now())continue;
      queued.current.add(key);queue.current.push({key,query:town.query});
    }
    setLoadingTowns(queue.current.length+running.current);pump();
  },[pump]);
  const distanceFor=useCallback((place:string|null|undefined)=>{
    if(!origin)return undefined;
    const point=points[townKey(place)]?.point;
    return point?straightLineKm(origin.point,point):undefined;
  },[origin,points]);
  const value=useMemo(()=>({origin,nearest:!!origin&&nearest,setNearest,dismissed,dismiss,enableDevice,enableTown,disable,pending,error,loadingTowns,lookup,distanceFor}),
    [origin,nearest,setNearest,dismissed,dismiss,enableDevice,enableTown,disable,pending,error,loadingTowns,lookup,distanceFor]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useNearbyLocation(){
  const context=useContext(Context);
  if(!context)throw new Error("NearbyLocationProvider is missing.");
  return context;
}
export function useNearbyListings<T>(rows:readonly T[],getPlace:(row:T)=>string|null|undefined){
  const {origin,nearest,lookup,distanceFor}=useNearbyLocation();
  // The string keeps effects stable when a page recreates its accessor or list.
  const places=Array.from(new Set(rows.map(row=>publicTown(getPlace(row))?.query).filter((value):value is string=>Boolean(value)))).sort().join("|");
  useEffect(()=>{if(origin&&places)lookup(places.split("|"));},[origin,places,lookup]);
  const ordered=useMemo(()=>nearest?orderNearest(rows,row=>distanceFor(getPlace(row))):rows,[rows,nearest,distanceFor,getPlace]);
  return {ordered,nearest,origin,distanceFor};
}


