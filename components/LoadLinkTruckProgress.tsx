"use client";
import LoadLinkIcon from "@/components/LoadLinkIcon";
export default function LoadLinkTruckProgress({step,total,label,complete=false,scope="Posting"}:{step:number;total:number;label:string;complete?:boolean;scope?:string}){
 const safeTotal=Math.max(1,total),safeStep=Math.max(1,Math.min(step,safeTotal));
 const percent=complete?100:Math.round((safeStep-1)/safeTotal*100);
 return <div data-loadlink-native-ui="true" className="mb-3" aria-label={scope+" progress"}>
 <div className="mb-2 flex items-center justify-between gap-3 text-xs font-semibold"><span className="opacity-65">{complete?scope+" complete":`Step ${safeStep} of ${safeTotal}`}</span><span className="text-right">{label}</span></div>
 <div role="progressbar" aria-label={scope+" progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="relative h-8 pr-7">
 <div className="absolute left-0 right-7 top-[22px] h-[3px] rounded-full bg-current/15"/>
 <div className="absolute inset-x-0 top-[22px] h-[3px] pr-7"><div className="h-full rounded-full bg-[#f6b800] transition-[width] duration-300 motion-reduce:transition-none" style={{width:percent+"%"}}/></div>
 <div className="relative h-7"><div className="absolute top-0 -translate-x-1/2 text-[#f6b800] transition-[left] duration-300 ease-out motion-reduce:transition-none" style={{left:`calc(${percent}% + ${12*(1-percent/100)}px - ${12*(percent/100)}px)`}}><LoadLinkIcon name="truck" size={26}/></div></div>
 <svg aria-hidden="true" className="absolute right-0 top-0 h-7 w-6 opacity-70" viewBox="0 0 24 28" fill="none"><path d="M4 26V3" stroke="currentColor" strokeWidth="1.6"/><path d="M5 3h16v14H5z" stroke="currentColor" strokeWidth="1.3"/><path d="M5 3h5v5H5zm10 0h6v5h-6zm-5 5h5v5h-5zm-5 5h5v4H5zm10 0h6v4h-6z" fill="currentColor"/></svg>
 </div></div>;
}
