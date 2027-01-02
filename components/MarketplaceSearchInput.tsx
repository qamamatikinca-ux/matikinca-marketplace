"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import SearchPopup from "@/components/SearchPopup";
import { marketplaceSuggestions, type SearchScope, type SearchResult, type SearchSuggestion } from "@/lib/loadlinkSearch";

export default function MarketplaceSearchInput({id,value,onChange,onSubmit,scope,darkMode,placeholder,ariaLabel="Search LoadLink",inventory,location="",extraTerms,onFocus,onOpenResult,maxLength=200}: {
  id?:string; value:string; onChange:(value:string)=>void; onSubmit:()=>void; scope:SearchScope; darkMode:boolean;
  placeholder:string; ariaLabel?:string; inventory?:SearchResult[]; location?:string; extraTerms?:string[];
  onFocus?:()=>void; onOpenResult?:(href:string)=>void; maxLength?:number;
}) {
  const unique=useId(), listId=unique+"-options";
  const field=useRef<HTMLDivElement>(null), input=useRef<HTMLInputElement>(null), panel=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false), [active,setActive]=useState(-1);
  const suggestions=useMemo(()=>marketplaceSuggestions(value,scope,onOpenResult?inventory:undefined,extraTerms,location),[value,scope,inventory,extraTerms,location,onOpenResult]);
  const show=open&&suggestions.length>0;
  const focused=active>=0&&active<suggestions.length?active:-1;
  function close(){setOpen(false);setActive(-1);}
  useEffect(()=>{
    const outside=(event:PointerEvent)=>{const target=event.target as Node;if(!field.current?.contains(target)&&!panel.current?.contains(target))close();};
    document.addEventListener("pointerdown",outside);
    return ()=>document.removeEventListener("pointerdown",outside);
  },[]);
  useEffect(()=>{if(show&&focused>=0)document.getElementById(listId+"-"+focused)?.scrollIntoView({block:"nearest"});},[show,focused,listId]);
  function pick(item:SearchSuggestion){
    close();
    if(item.href&&onOpenResult){input.current?.blur();onOpenResult(item.href);}
    else if(item.query){onChange(item.query);input.current?.blur();}
  }
  return <>
    <div ref={field} data-ll-query-field data-theme={darkMode?"dark":"light"}>
      <svg aria-hidden="true" className="ll-search-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
      <input ref={input} id={id||unique} type="search" inputMode="search" enterKeyHint="search" aria-label={ariaLabel}
        role="combobox" aria-autocomplete="list" aria-expanded={show} aria-controls={show?listId:undefined} aria-activedescendant={show&&focused>=0?listId+"-"+focused:undefined}
        maxLength={maxLength} autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        value={value} placeholder={placeholder}
        onFocus={()=>{onFocus?.();setOpen(true);}}
        onBlur={event=>{if(event.relatedTarget&&!panel.current?.contains(event.relatedTarget as Node)&&!field.current?.contains(event.relatedTarget as Node))close();}}
        onChange={event=>{onChange(event.target.value);setActive(-1);setOpen(true);}}
        onKeyDown={event=>{
          if(event.nativeEvent.isComposing)return;
          if(event.key==="Escape"){close();return;}
          if((event.key==="ArrowDown"||event.key==="ArrowUp")&&suggestions.length){
            event.preventDefault();setOpen(true);setActive(index=>event.key==="ArrowDown"?(index+1)%suggestions.length:(index<=0?suggestions.length-1:index-1));return;
          }
          if(event.key==="Enter"){event.preventDefault();if(show&&focused>=0)pick(suggestions[focused]);else{close();input.current?.blur();onSubmit();}}
        }}
      />
      {value?<button type="button" data-ll-search-clear aria-label="Clear search" onMouseDown={e=>e.preventDefault()} onClick={()=>{onChange("");close();input.current?.focus();}}><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18"/></svg></button>:<span aria-hidden="true" style={{width:12}}/>}
    </div>
    {show?<SearchPopup anchorRef={field} panelRef={panel} darkMode={darkMode}>
      <div role="listbox" id={listId} aria-label="Search suggestions">
        {!value.trim()&&<div className="ll-search-popup-status">Popular searches</div>}
        {suggestions.map((item,index)=><button type="button" key={item.id} id={listId+"-"+index} role="option" tabIndex={-1} aria-selected={index===focused} data-ll-search-option
          onMouseDown={event=>event.preventDefault()} onClick={()=>pick(item)}>
          <svg aria-hidden="true" className="ll-search-option-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{item.href?<><path d="M5 12h14m-6-6 6 6-6 6"/></>:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></>}</svg>
          <span className="ll-search-option-copy"><span className="ll-search-option-label">{item.label}</span><span className="ll-search-option-meta">{item.meta}</span></span>
        </button>)}
      </div>
    </SearchPopup>:null}
  </>;
}

