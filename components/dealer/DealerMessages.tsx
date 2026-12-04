"use client";
import LoadLinkImage from "@/components/LoadLinkImage";
import {useEffect,useRef,useState} from "react";
import {dealerFetch,relativeAge} from "@/lib/dealer/client";
import type {DealerMessageThread,DealerThreadMessage} from "@/lib/dealer/types";
import {EmptyState,Input,PrimaryButton,SecondaryButton,Surface} from "./ui";

export default function DealerMessages({darkMode}:{darkMode:boolean}){
 const [items,setItems]=useState<DealerMessageThread[]>([]),[query,setQuery]=useState(""),[folder,setFolder]=useState("inbox");
 const [selected,setSelected]=useState<DealerMessageThread|null>(null),[messages,setMessages]=useState<DealerThreadMessage[]>([]),[draft,setDraft]=useState("");
 const [loading,setLoading]=useState(true),[threadLoading,setThreadLoading]=useState(false),[sending,setSending]=useState(false),[listError,setListError]=useState(""),[threadError,setThreadError]=useState("");
 const selectedRef=useRef<string|null>(null),listSequence=useRef(0),threadSequence=useRef(0),sendLock=useRef(false),endRef=useRef<HTMLDivElement>(null);
 async function load(){
  const seq=++listSequence.current;setLoading(true);setListError("");
  try{const response=await dealerFetch<{items:DealerMessageThread[]}>(`/api/dealer/messages?${new URLSearchParams({q:query,folder})}`);if(seq===listSequence.current)setItems(response.items||[]);}
  catch(e){if(seq===listSequence.current)setListError(e instanceof Error?e.message:"Could not load conversations.");}
  finally{if(seq===listSequence.current)setLoading(false);}
 }
 function back(){if(sendLock.current)return;threadSequence.current++;selectedRef.current=null;setSelected(null);setMessages([]);setDraft("");setThreadError("");setThreadLoading(false);window.scrollTo({top:0,behavior:"auto"});}
 async function openThread(item:DealerMessageThread,refresh=false){
  if(sendLock.current&&!refresh)return;
  if(selectedRef.current!==item.id){setDraft("");setMessages([]);}
  const seq=++threadSequence.current;selectedRef.current=item.id;setSelected(item);setThreadLoading(true);setThreadError("");
  if(!refresh)window.scrollTo({top:0,behavior:"auto"});
  try{const response=await dealerFetch<{items:DealerThreadMessage[]}>(`/api/dealer/messages?thread=${encodeURIComponent(item.id)}`);if(seq===threadSequence.current&&selectedRef.current===item.id){setMessages(response.items||[]);setItems(old=>old.map(t=>t.id===item.id?{...t,unread_count:0}:t));requestAnimationFrame(()=>{if(seq===threadSequence.current&&selectedRef.current===item.id)endRef.current?.scrollIntoView({block:"nearest"});});}}
  catch(e){if(seq===threadSequence.current)setThreadError(e instanceof Error?e.message:"Could not open conversation.");}
  finally{if(seq===threadSequence.current)setThreadLoading(false);}
 }
 async function send(){
  if(!selected||selectedRef.current!==selected.id||!draft.trim()||sendLock.current||threadLoading)return;
  const thread=selected;const body=draft.trim();sendLock.current=true;setSending(true);setThreadError("");
  try{await dealerFetch("/api/dealer/messages",{method:"POST",body:JSON.stringify({action:"send",thread_id:thread.id,body})});if(selectedRef.current===thread.id){setDraft("");await openThread(thread,true);}await load();}
  catch(e){if(selectedRef.current===thread.id)setThreadError(e instanceof Error?e.message:"Message could not be sent.");}
  finally{sendLock.current=false;setSending(false);}
 }
 useEffect(()=>{const t=window.setTimeout(()=>void load(),250);return()=>{window.clearTimeout(t);listSequence.current++;};},[query,folder]);
 useEffect(()=>()=>{threadSequence.current++;selectedRef.current=null;},[]);
 const border=darkMode?"border-white/10":"border-black/10";
 return <div className="grid gap-3">
  <Surface darkMode={darkMode} className={selected?"hidden xl:block p-4":"p-4"}>
   <div className="flex items-center justify-between gap-2"><h1 className="text-xl font-bold tracking-tight">Inbox</h1><a href="/messages" className="flex min-h-11 items-center px-2 text-sm font-semibold">All LoadLink chats</a></div>
   <Input darkMode={darkMode} className="mt-3" aria-label="Search conversations" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search customer or vehicle"/>
   <div className="mt-3 flex flex-wrap gap-2" aria-label="Conversation filters">{[["inbox","Inbox"],["potential","Deals"],["archived","Archived"]].map(([value,label])=><button key={value} type="button" disabled={sending} aria-pressed={folder===value} onClick={()=>{back();setFolder(value);}} className={"min-h-11 rounded-lg border px-3 text-sm font-semibold "+(folder===value?"border-[#f6b800] bg-[#f6b800]/15":"border-current/15")}>{label}</button>)}</div>
   {listError?<p role="alert" className="mt-3 text-sm text-red-500">{listError} <button type="button" onClick={()=>void load()} className="font-semibold">Retry</button></p>:null}
  </Surface>
  <Surface darkMode={darkMode} className="overflow-hidden xl:grid xl:grid-cols-[minmax(250px,340px)_minmax(0,1fr)]">
   <div className={(selected?"hidden xl:block ":"")+"min-w-0 xl:border-r "+border}>
    {loading?<p role="status" className="p-5 text-sm opacity-65">Loading conversations…</p>:items.length?<div className="divide-y divide-current/10">{items.map(item=><button type="button" key={item.id} disabled={sending} onClick={()=>void openThread(item)} className={"flex w-full items-center gap-3 p-4 text-left "+(selected?.id===item.id?"bg-current/[.05]":"")}><span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-current/[.06] text-sm font-semibold">{item.other_photo?<LoadLinkImage src={item.other_photo} alt="" className="h-full w-full object-cover"/>:item.other_name.slice(0,2).toUpperCase()}</span><span className="min-w-0 flex-1"><strong className="block truncate text-sm font-semibold">{item.other_name}</strong><span className="mt-1 block truncate text-sm opacity-65">{item.preview||item.listing_title||"Open conversation"}</span></span><span className="shrink-0 text-right text-xs opacity-80">{relativeAge(item.updated_at)}{item.unread_count>0?<span className="mt-1 ml-auto flex min-w-5 h-5 w-fit items-center justify-center rounded-full bg-[#f6b800] px-1 font-bold !text-black">{item.unread_count}</span>:null}</span></button>)}</div>:!listError?<EmptyState title="No conversations" detail="Customer messages connected to dealership stock appear here."/>:null}
   </div>
   <div className={selected?"flex min-w-0 min-h-[420px] flex-col":"hidden xl:flex min-w-0 min-h-[420px] items-center justify-center"}>
    {selected?<><div className="flex items-center gap-2 border-b border-current/10 p-3"><button type="button" disabled={sending} onClick={back} className="min-h-11 min-w-11 text-lg font-semibold" aria-label="Back to conversations">←</button><div className="min-w-0 flex-1"><strong className="block truncate text-base font-semibold">{selected.other_name}</strong><p className="mt-1 truncate text-xs opacity-65">{selected.listing_title||"Dealership enquiry"}</p></div><a href={`/messages?thread=${selected.id}`} className="min-h-11 flex items-center text-xs font-semibold">Full chat</a></div>
    {threadError?<div role="alert" className="p-3 text-sm text-red-500">{threadError} <button type="button" onClick={()=>void openThread(selected,true)} disabled={sending} className="font-semibold">Retry</button></div>:null}
    <div className="flex-1 overflow-y-auto p-3 sm:p-4" style={{minHeight:240,maxHeight:"52dvh"}}>{threadLoading?<p role="status" className="py-8 text-center text-sm opacity-65">Loading conversation…</p>:<div className="grid gap-2">{messages.map(m=><div key={m.id} className={`max-w-[84%] break-words rounded-xl px-3 py-2 text-sm leading-5 ${m.sender_role==="owner"?`ml-auto ${darkMode?"bg-[#382c10] text-white":"bg-[#fff0c8] text-black"}`:`mr-auto ${darkMode?"bg-[#242424]":"bg-[#f0f1f2]"}`}`}><div className="whitespace-pre-wrap">{m.body}</div>{m.file_name?<p className="mt-2 border-t border-current/15 pt-2 text-xs font-semibold">{m.file_name}</p>:null}<p className="mt-1 text-right text-[11px] opacity-65">{new Date(m.created_at).toLocaleTimeString("en-ZA",{hour:"2-digit",minute:"2-digit"})}</p></div>)}<div ref={endRef}/></div>}</div>
    <div className="flex items-end gap-2 border-t border-current/10 p-3"><textarea aria-label="Message" value={draft} disabled={sending||threadLoading} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}} rows={2} maxLength={4000} placeholder="Message" className={`min-h-12 min-w-0 flex-1 resize-none rounded-xl border bg-transparent px-3 py-2 text-sm ${border}`}/><PrimaryButton type="button" onClick={()=>void send()} disabled={sending||threadLoading||!draft.trim()}>{sending?"Sending…":"Send"}</PrimaryButton></div></>:<p className="p-5 text-sm opacity-65">Select a conversation.</p>}
   </div>
  </Surface>
 </div>;
}
