"use client";
import {useEffect,useState} from "react";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import JobContractHistory from "@/components/history/JobContractHistory";
import DriverHistoryOverview from "@/components/history/DriverHistoryOverview";

type Tab="job"|"contract"|"driver";
export default function HistoryPage(){
 const {darkMode,toggleTheme}=useLoadLinkTheme();
 const [tab,setTab]=useState<Tab>("job");
 useEffect(()=>{
  const sync=()=>{const hash=window.location.hash;setTab(["#driver-records","#driver-assignments","#driver-history"].includes(hash)?"driver":hash==="#contracts"?"contract":"job");};
  sync();window.addEventListener("hashchange",sync);window.addEventListener("popstate",sync);
  return()=>{window.removeEventListener("hashchange",sync);window.removeEventListener("popstate",sync);};
 },[]);
 function choose(next:Tab){setTab(next);const hash=next==="driver"?"#driver-records":next==="contract"?"#contracts":"#jobs";window.history.replaceState(window.history.state,"",hash);}
 const tabs=[{id:"job",title:"Jobs"},{id:"contract",title:"Contracts"},{id:"driver",title:"Drivers"}] as const;
 return <main data-loadlink-history="true" className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f8f8f7] text-black"}`}>
  <LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/>
  <div className="mx-auto max-w-5xl px-4 pb-24 pt-8 sm:px-6">
   <header className="mb-6">
    <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">History</h1>
    <p className="mt-2 text-sm opacity-65">Review completed work and manage jobs or contracts that are ready to confirm.</p>
   </header>
   <nav data-loadlink-native-ui="true" aria-label="History sections" className="loadlink-folder-tabs grid min-w-0 grid-cols-3 gap-1 rounded-full bg-[#8585780d] p-1" role="tablist">
    {tabs.map(item=><button key={item.id} type="button" role="tab" aria-selected={tab===item.id} aria-controls={`history-panel-${item.id}`} onClick={()=>choose(item.id)}
      className={`min-h-12 min-w-0 whitespace-nowrap rounded-full border-0 px-2 py-2.5 text-sm font-semibold transition-colors ${tab===item.id?"bg-[#f6b800] text-black":darkMode?"bg-transparent text-white/70":"bg-transparent text-black/65"}`}>
      {item.title}
    </button>)}
   </nav>
   <div id={`history-panel-${tab}`} className="mt-5" role="tabpanel" aria-label={`${tab} history`}>
    {tab==="driver"?<DriverHistoryOverview/>:<JobContractHistory key={tab} kind={tab}/>}
   </div>
   <details className="mt-4 rounded-xl border border-current/10 p-4"><summary className="flex cursor-pointer items-center justify-between gap-3 text-sm font-semibold">How History works <LoadLinkIcon name="chevronDown" size={16}/></summary><p className="mt-3 text-sm leading-6 opacity-75">Either participant may request completion. The original poster selects the actual worker or confirms their request. Both parties must agree before the listing is archived and credited to their History. An enquiry or expired listing is not proof of completed work.</p></details>
  </div>
 </main>;
}