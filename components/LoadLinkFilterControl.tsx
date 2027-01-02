"use client";
import {useEffect,useId,useRef,type ReactNode} from "react";
import {createPortal} from "react-dom";

export function LoadLinkFilterTrigger({onClick,open=false,count=0,id,className=""}:{onClick:()=>void;open?:boolean;count?:number;id?:string;className?:string}){
 return <button type="button" data-loadlink-native-ui="true" data-loadlink-filter-trigger="true" className={"ll-unified-filter "+className} aria-haspopup="dialog" aria-expanded={open} aria-controls={id?`${id}-dialog`:undefined} onClick={onClick}>
  <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M7 14v6"/></svg><span>Filters</span>{count>0?<span className="ll-filter-count" aria-label={count+" active filters"}>{count}</span>:null}
 </button>
}
/** Direct choices avoid nesting the global dropdown overlay inside a filter sheet. */
export function LoadLinkFilterChoices<T extends string>({label,value,options,onChange,variant="list"}:{label:string;value:T;options:readonly {value:T;label:string;ariaLabel?:string}[];onChange:(value:T)=>void;variant?:"list"|"segments"}){
 return <fieldset className="ll-filter-field ll-filter-choice-field"><legend>{label}</legend><div className={`ll-filter-choice-list ll-filter-choice-${variant}`}>{options.map(option=><button key={option.value} type="button" aria-label={option.ariaLabel||option.label} aria-pressed={value===option.value} onClick={()=>onChange(option.value)}><span>{option.label}</span>{variant==="list"?<span className="ll-filter-choice-dot" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 6 2.2 2.2 4.8-4.8"/></svg></span>:null}</button>)}</div></fieldset>
}
export function LoadLinkFilterPanel({open,onClose,darkMode,children,footer,id}:{open:boolean;onClose:()=>void;darkMode:boolean;children:ReactNode;footer:ReactNode;id?:string}){
 const generated=useId(),title=id||generated,ref=useRef<HTMLElement>(null),closeRef=useRef(onClose);closeRef.current=onClose;
 useEffect(()=>{if(!open)return;const old=document.body.style.overflow,previous=document.activeElement as HTMLElement|null;document.body.style.overflow="hidden";const frame=requestAnimationFrame(()=>ref.current?.querySelector<HTMLButtonElement>("button")?.focus());function key(e:KeyboardEvent){if(e.key==="Escape"){e.preventDefault();closeRef.current();}if(e.key==="Tab"){const nodes=Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]')||[]).filter(n=>n.getClientRects().length>0);if(!nodes.length){e.preventDefault();return;}const i=nodes.indexOf(document.activeElement as HTMLElement);if(e.shiftKey&&i<=0){e.preventDefault();nodes.at(-1)?.focus();}else if(!e.shiftKey&&i===nodes.length-1){e.preventDefault();nodes[0]?.focus();}}}document.addEventListener("keydown",key);return()=>{cancelAnimationFrame(frame);document.body.style.overflow=old;document.removeEventListener("keydown",key);previous?.focus();};},[open]);
 if(!open||typeof document==="undefined")return null;
 return createPortal(<div className="ll-filter-overlay" data-layout="compact" data-theme={darkMode?"dark":"light"} onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><section ref={ref} className="ll-filter-dialog" id={id?`${id}-dialog`:undefined} data-loadlink-native-ui="true" role="dialog" aria-modal="true" aria-labelledby={title}>
 <header><h2 id={title}>Filters</h2><button type="button" className="ll-filter-close" onClick={onClose} aria-label="Close filters"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
 <div className="ll-filter-body">{children}</div><footer>{footer}</footer></section></div>,document.body);
}
