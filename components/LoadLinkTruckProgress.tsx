"use client";
import LoadLinkIcon from "@/components/LoadLinkIcon";
export default function LoadLinkTruckProgress({step,total,label,complete=false,scope="Posting"}:{step:number;total:number;label:string;complete?:boolean;scope?:string}){
 const safeTotal=Math.max(1,total),safeStep=Math.max(1,Math.min(step,safeTotal));
 const percent=complete?100:Math.round((safeStep-1)/safeTotal*100);
 return <div data-loadlink-native-ui="true" data-loadlink-truck-progress="true" className="mb-4 min-w-0" aria-label={scope+" progress"}>
  <div className="mb-2 flex items-center justify-between gap-3 text-sm font-semibold leading-5"><span className="opacity-70">{complete?scope+" complete":`Step ${safeStep} of ${safeTotal}`}</span><span className="text-right">{label}</span></div>
  <div role="progressbar" aria-label={scope+" progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={complete?label:`Step ${safeStep} of ${safeTotal}: ${label}`} className="relative h-9">
   <div className="absolute left-[14px] right-[26px] top-[24px] h-[3px] rounded-full bg-current/15"/>
   <div className="absolute left-[14px] right-[26px] top-[24px] h-[3px]"><div className="h-full rounded-full bg-[#f6b800] transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{width:percent+"%"}}/></div>
   <div className="absolute left-[14px] right-[26px] top-0 h-7"><div className="absolute top-0 -translate-x-1/2 text-[#f6b800] transition-[left] duration-300 ease-out motion-reduce:transition-none" style={{left:percent+"%"}}><LoadLinkIcon name="truck" size={27}/></div></div>
   <svg aria-hidden="true" className="absolute right-0 top-0 h-8 w-6 opacity-75" viewBox="0 0 24 30" fill="none"><path d="M3 29V3" stroke="currentColor" strokeWidth="1.6"/><path d="M4 3h18v18H4z" stroke="currentColor" strokeWidth="1.3"/><path d="M4 3h6v6H4zm12 0h6v6h-6zm-6 6h6v6h-6zm-6 6h6v6H4zm12 0h6v6h-6z" fill="currentColor"/></svg>
  </div>
 </div>;
}
