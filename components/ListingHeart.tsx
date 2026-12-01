"use client";
import {useState} from "react";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import {useLikedPost,setListingLiked} from "@/lib/likedPosts";
import {loginHref} from "@/lib/auth";
export default function ListingHeart({id,ownerId,overlay=true}:{id:string;ownerId?:string|null;overlay?:boolean}){
 const saved=useLikedPost(id),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const liked=saved.liked;
 if(!saved.authReady||ownerId&&ownerId===saved.owner)return null;
 async function toggle(){
  if(!saved.owner){window.location.assign(loginHref(window.location.pathname+window.location.search+window.location.hash));return;}
  if(busy||!saved.ready)return;if(saved.error){void saved.reload();return;}setBusy(true);setError(false);
  try{await setListingLiked(saved.owner,id,!liked);}catch{setError(true);}finally{setBusy(false);}
 }
 return <button type="button" onClick={e=>{e.preventDefault();e.stopPropagation();void toggle();}} onKeyDown={e=>e.stopPropagation()} aria-disabled={busy||!saved.ready} aria-label={error?"Could not save post. Try again":liked?"Unlike post":"Like post"} aria-pressed={liked} title={error?"Could not save post. Try again":liked?"Remove from liked posts":"Add to liked posts"} className={`${overlay?"absolute right-2 top-2 z-10":""} group grid h-11 w-11 shrink-0 touch-manipulation place-items-center !bg-transparent !border-0 !shadow-none !rounded-none ${liked?"!text-[#f6b800]":overlay?"!text-white":"!text-current"}`} style={{background:"transparent",border:0,boxShadow:"none",filter:overlay?"drop-shadow(0 1px 2px rgba(0,0,0,.85))":undefined}}><span className="inline-flex transition-transform duration-150 ease-out group-active:scale-90 motion-reduce:transition-none"><LoadLinkIcon name="heart" size={23} fill={liked?"currentColor":"none"}/></span>{error?<span className="sr-only" role="alert">Could not save post. Please retry.</span>:null}</button>;
}
