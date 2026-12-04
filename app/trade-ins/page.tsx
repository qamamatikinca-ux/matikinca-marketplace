"use client";
import {useEffect,useState} from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import TradeInNetwork from "@/components/dealer/TradeInNetwork";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {supabase} from "@/lib/supabaseClient";
import {loginHref} from "@/lib/auth";
export default function CustomerTradeIns(){const {darkMode,toggleTheme}=useLoadLinkTheme();const [ready,setReady]=useState(false),[error,setError]=useState("");useEffect(()=>{let live=true;void supabase.auth.getUser().then(({data,error})=>{if(!live)return;if(error){setError("Sign in again to view your trade-ins.");return;}if(!data.user||data.user.is_anonymous){window.location.assign(loginHref("/trade-ins"));return;}setReady(true);});return()=>{live=false;};},[]);return <main className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f8f9fa] text-black"}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><div className="mx-auto max-w-2xl px-4 py-6 pb-24">{ready?<TradeInNetwork darkMode={darkMode} mode="customer"/>:error?<p role="alert" className="text-sm">{error} <a className="font-semibold underline" href={loginHref("/trade-ins")}>Sign in</a></p>:<p role="status" className="text-sm opacity-65">Loading trade-ins…</p>}</div></main>;}
