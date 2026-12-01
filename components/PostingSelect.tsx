"use client";
export const VEHICLE_OPTIONS=["Tractor unit / horse","Superlink","Interlink","Side tipper","End tipper","Flatbed","Lowbed","Tautliner / curtainsider","Refrigerated truck","Tanker","Rigid truck","Dropside","Box body","Car carrier","Bakkie / van","Mobile fridge","Catering trailer","Plant / machinery","Other equipment"];
export const DRIVER_ROLES=["Truck driver","Superlink driver","Interlink driver","Side tipper driver","Tanker driver","Long-distance driver","Local delivery driver","Refrigerated truck driver","Lowbed driver","Bakkie / van driver","Other driver role"];
export const LICENCE_OPTIONS=["B","EB","C1","C","EC1","EC"];
export function PostingSelect({value,onChange,options,className,placeholder="Select an option",required=false}:{value:string;onChange:(value:string)=>void;options:readonly string[];className?:string;placeholder?:string;required?:boolean}){
 return <select data-loadlink-native-ui="true" value={value} onChange={e=>onChange(e.target.value)} className={className} required={required}><option value="">{placeholder}</option>{value&&!options.includes(value)?<option value={value}>{value}</option>:null}{options.map(option=><option value={option} key={option}>{option}</option>)}</select>;
}
