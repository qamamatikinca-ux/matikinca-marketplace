"use client";
import {useState} from "react";
import {LoadLinkFilterTrigger,LoadLinkFilterPanel} from "@/components/LoadLinkFilterControl";
type SortOption={value:string;label:string;description?:string};
type ListingFilter={value:string;onChange:(value:string)=>void;options:readonly SortOption[];resultCount?:number};
export default function LoadLinkSortControl({value,onChange,options,darkMode,className="",filter,equipment}:{value:string;onChange:(value:string)=>void;options:readonly SortOption[];darkMode:boolean;className?:string;filter?:ListingFilter;equipment?:ListingFilter}){
 const [open,setOpen]=useState(false);
 const active=Number(Boolean(filter&&filter.value!=="all"))+Number(Boolean(equipment&&equipment.value!=="all"));
 return <div className={"ll-unified-sort-wrap "+(filter?"ll-marketplace-toolbar ":"")+className} data-theme={darkMode?"dark":"light"}>
 <label data-loadlink-shared-sort="view-jobs" className="ll-unified-sort"><span>Sort by</span><select data-loadlink-native-ui="true" aria-label="Sort by" value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
 {filter?<><LoadLinkFilterTrigger open={open} count={active} onClick={()=>setOpen(true)}/><LoadLinkFilterPanel open={open} onClose={()=>setOpen(false)} darkMode={darkMode} footer={<><button type="button" className="ll-filter-reset" onClick={()=>{filter.onChange("all");equipment?.onChange("all");}}>Clear all</button><button type="button" className="ll-filter-apply" onClick={()=>setOpen(false)}>{typeof filter.resultCount==="number"?`Show ${filter.resultCount} ${filter.resultCount===1?"listing":"listings"}`:"Show listings"}</button></>}>
 {equipment?<label className="ll-filter-field"><span>Equipment type</span><select data-loadlink-native-ui="true" value={equipment.value} onChange={e=>equipment.onChange(e.target.value)} aria-label="Equipment type">{equipment.options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>:null}
 <fieldset className="ll-filter-field"><legend>Buying or renting</legend><div className="ll-filter-options">{filter.options.map(o=><button type="button" key={o.value} aria-pressed={o.value===filter.value} onClick={()=>filter.onChange(o.value)}>{o.label}</button>)}</div></fieldset>
 </LoadLinkFilterPanel></>:null}
 </div>;
}
