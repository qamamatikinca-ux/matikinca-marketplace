"use client";
import {useState} from "react";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import {LoadLinkFilterTrigger,LoadLinkFilterPanel} from "@/components/LoadLinkFilterControl";
export type WorkFilters={category:string;vehicle:string;city:string;keyword:string;sort:string};
export default function WorkListingFilters({value,onApply,categories,vehicles,count,darkMode}:{value:WorkFilters;onApply:(value:WorkFilters)=>void;categories:readonly string[];vehicles:readonly string[];sortOptions?:readonly {value:string;label:string}[];count:(draft:WorkFilters)=>number;darkMode:boolean}){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState(value);
 const change=(key:keyof WorkFilters,v:string)=>setDraft(d=>({...d,[key]:v}));
 const active=[value.category,value.vehicle,value.city,value.keyword].filter(Boolean).length;
 return <><LoadLinkFilterTrigger count={active} open={open} onClick={()=>{setDraft(value);setOpen(true)}}/><LoadLinkFilterPanel open={open} onClose={()=>setOpen(false)} darkMode={darkMode} footer={<><button type="button" className="ll-filter-reset" onClick={()=>setDraft({category:"",vehicle:"",city:"",keyword:"",sort:value.sort})}>Clear all</button><button type="button" className="ll-filter-apply" onClick={()=>{onApply({...draft,sort:value.sort});setOpen(false)}}>Show {count({...draft,sort:value.sort})} results</button></>}>
 <label className="ll-filter-field"><span>Keyword</span><input value={draft.keyword} onChange={e=>change("keyword",e.target.value)} placeholder="e.g. mining, delivery"/></label>
 <div className="ll-filter-field"><span>Location</span><SouthAfricaLocationInput value={draft.city} onChange={v=>change("city",v)} ariaLabel="Filter by location" darkMode={darkMode} placeholder="All South Africa"/></div>
 <div className="ll-filter-field"><span>Category</span><select data-loadlink-native-ui="true" aria-label="Category" value={draft.category} onChange={e=>change("category",e.target.value)}><option value="">All categories</option>{categories.map(v=><option key={v} value={v}>{v}</option>)}</select></div>
 <div className="ll-filter-field"><span>Vehicle or equipment</span><select data-loadlink-native-ui="true" aria-label="Vehicle or equipment" value={draft.vehicle} onChange={e=>change("vehicle",e.target.value)}><option value="">All vehicles and equipment</option>{vehicles.map(v=><option key={v} value={v}>{v}</option>)}</select></div>
 </LoadLinkFilterPanel></>;
}
