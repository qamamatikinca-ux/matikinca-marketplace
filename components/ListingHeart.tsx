"use client";
import {useState} from "react";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {useLikedPosts,setListingLiked} from "@/lib/likedPosts";
import {loginHref} from "@/lib/auth";
export default function ListingHeart({id,ownerId,overlay=true}:{id:string;ownerId?:string|null;overlay?:boolean}){
 const saved=useLikedPosts(),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const liked=saved.ids.includes(id);
 if(!saved.authReady||ownerId&&ownerId===saved.owner)return null;
 async function toggle(){
  if(!saved.owner){window.location.assign(loginHref(window.location.pathname+window.location.search+window.location.hash));return;}
  if(busy)return;if(saved.error){void saved.reload();return;}setBusy(true);setError(false);
  try{await setListingLiked(saved.owner,id,!liked);}catch{setError(true);}finally{setBusy(false);}
 }
 return <button type="button" onClick={e=>{e.preventDefault();e.stopPropagation();void toggle();}} onKeyDown={e=>e.stopPropagation()} disabled={busy||!saved.ready} aria-label={error?"Could not save post. Try again":liked?"Unlike post":"Like post"} aria-pressed={liked} title={error?"Could not save post. Try again":liked?"Remove from liked posts":"Add to liked posts"} className={`${overlay?"absolute right-3 top-3 z-10":""} grid h-11 w-11 shrink-0 place-items-center rounded-full border shadow-sm transition-colors disabled:opacity-60 ${liked?"border-[#f6b800] bg-[#f6b800] text-black":overlay?"border-white/50 bg-white text-black":"border-current/15 bg-transparent"}`}><LoadLinkIcon name="heart" size={20} fill={liked?"currentColor":"none"}/>{error?<span className="sr-only" role="alert">Could not save post. Please retry.</span>:null}</button>;
}
