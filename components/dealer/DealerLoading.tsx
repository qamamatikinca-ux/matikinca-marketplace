"use client";
import LoadLinkLogo from "@/components/LoadLinkLogo";
import {useEffect,useState} from "react";
export default function DealerLoading({darkMode,error,onRetry}:{darkMode?:boolean;error?:string;onRetry?:()=>void}){
 const [slow,setSlow]=useState(false);
 useEffect(()=>{if(error)return;const t=window.setTimeout(()=>setSlow(true),12000);return()=>window.clearTimeout(t);},[error]);
 return <main className="ll-dealer-loading" data-loading-theme={darkMode===undefined?"auto":darkMode?"dark":"light"}><div className="ll-dealer-loading-body"><LoadLinkLogo theme={darkMode===undefined?"auto":darkMode?"dark":"light"} showGlow={false} containerClassName="ll-dealer-loading-logo"/>{error?<><h1>Unable to open Dealership Centre</h1><p role="alert">{error}</p><button type="button" onClick={onRetry}>Try again</button></>:<><div className="ll-dealer-loading-track" aria-hidden="true"><span/></div><p role="status">{slow?"Still connecting…":"Opening Dealership Centre"}</p>{slow?<button type="button" onClick={()=>window.location.reload()}>Reload</button>:null}</>}</div></main>;
}
