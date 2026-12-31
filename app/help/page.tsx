"use client";
import Link from "next/link";
import {useEffect,useMemo,useState} from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import LinkBot from "@/components/LinkBot";
import HelpMascot from "@/components/HelpMascot";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {helpArticles,helpCategories,searchHelp} from "@/lib/helpKnowledge";
export default function HelpPage(){
 const {darkMode,toggleTheme}=useLoadLinkTheme();const [query,setQuery]=useState("");const [category,setCategory]=useState("");
 useEffect(()=>{if(new URLSearchParams(window.location.search).get("agent")==="refund"){const timer=window.setTimeout(()=>window.dispatchEvent(new Event("loadlink:open-agent-support")),150);return()=>window.clearTimeout(timer);}},[]);
 const results=useMemo(()=>query.trim()?searchHelp(query).map(x=>x.article):category?helpArticles.filter(x=>x.category===category):helpArticles.filter(x=>["posts","verification","messages"].includes(x.id)).slice(0,3),[query,category]);
 const surface=darkMode?"border-white/15 bg-[#141414]":"border-black/10 bg-white";const muted=darkMode?"text-white/65":"text-black/60";
 return <main className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f7f7f7] text-black"}`}>
 <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/>
 <div className="mx-auto max-w-3xl space-y-4 px-4 pb-16 pt-6 sm:px-6">
 <header><h1 className="text-2xl font-semibold tracking-tight">Help Centre</h1><p className={`mt-2 text-sm ${muted}`}>Find answers or get help from LoadLink.</p>
 <label className={`mt-5 flex min-h-12 items-center gap-3 rounded-xl border px-3 ${surface}`}><LoadLinkIcon name="search" size={19}/><input aria-label="Search help" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search for help" className="min-w-0 flex-1 bg-transparent text-base outline-none"/></label></header>
 <button type="button" onClick={()=>window.dispatchEvent(new Event("loadlink:open-linkbot"))} className={`flex w-full items-center gap-4 rounded-xl border p-4 text-left ${surface}`}><HelpMascot size={54}/><span className="min-w-0 flex-1"><strong className="block text-base">Ask for help</strong><span className={`mt-1 block text-sm ${muted}`}>Ask LinkBot a question about LoadLink.</span></span><LoadLinkIcon name="chevronRight" size={18}/></button>
 {!query.trim()?<details><summary className="cursor-pointer py-3 text-sm font-semibold">Browse help topics</summary><section><h2 className="mb-3 text-lg font-semibold">Help topics</h2><div className={`divide-y divide-current/10 rounded-xl border ${surface}`}>{helpCategories.map(item=><button key={item.id} type="button" aria-pressed={category===item.id} onClick={()=>setCategory(category===item.id?"":item.id)} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium"><span>{item.label}</span><LoadLinkIcon name={category===item.id?"check":"chevronRight"} size={16}/></button>)}</div></section></details>:null}
 {(query.trim()||category)?<section aria-label="Help articles"><h2 className="mb-3 text-lg font-semibold">{query.trim()?"Search results":category?helpCategories.find(item=>item.id===category)?.label:"Popular questions"}</h2><div className={`divide-y divide-current/10 rounded-xl border ${surface}`}>{results.length?results.map(a=><details key={a.id} className="px-4 py-3"><summary className="cursor-pointer text-sm font-semibold">{a.title}</summary><p className={`mt-3 text-sm leading-6 ${muted}`}>{a.answer}</p><Link className="mt-3 inline-flex min-h-10 items-center gap-2 text-sm font-semibold underline underline-offset-4" href={a.action.href}>{a.action.label}<LoadLinkIcon name="chevronRight" size={15}/></Link></details>):<p className="p-4 text-sm">No matching answers. Try different words or ask for help above.</p>}</div></section>:null}
 <section id="contact-support"><h2 className="mb-3 text-lg font-semibold">Contact us</h2><div className={`divide-y divide-current/10 rounded-xl border ${surface}`}><button onClick={()=>window.dispatchEvent(new Event("loadlink:open-agent-support"))} className="flex min-h-12 w-full items-center justify-between px-4 text-sm font-medium">Talk to an agent<LoadLinkIcon name="chevronRight" size={16}/></button><Link href="/account/packages" className="flex min-h-12 items-center justify-between px-4 text-sm font-medium">Payments &amp; refunds<LoadLinkIcon name="chevronRight" size={16}/></Link><Link href="/support/cases" className="flex min-h-12 items-center justify-between px-4 text-sm font-medium">My support cases<LoadLinkIcon name="chevronRight" size={16}/></Link></div></section></div><LinkBot hideLauncher/></main>
}

