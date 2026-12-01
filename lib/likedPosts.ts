"use client";
import {useEffect,useSyncExternalStore} from "react";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
type Snapshot={owner:string;ids:readonly string[];ready:boolean;error:boolean};
const empty:Snapshot={owner:"",ids:[],ready:false,error:false};
let current=empty;
let request:Promise<void>|null=null;
const listeners=new Set<()=>void>();
function emit(next:Snapshot){current=next;listeners.forEach(fn=>fn());}
function subscribe(fn:()=>void){listeners.add(fn);return()=>{listeners.delete(fn);};}
function load(owner:string,force=false){
 if(!owner){if(current.owner)emit(empty);return Promise.resolve();}
 if(current.owner!==owner){emit({...empty,owner});request=null;}
 if(request)return request;
 if(current.ready&&!force)return Promise.resolve();
 const task=Promise.resolve(supabase.from("saved_marketplace_items").select("entity_id").eq("user_id",owner).eq("entity_type","listing").order("created_at",{ascending:false})).then(({data,error})=>{
  if(current.owner!==owner)return;
  if(error){emit({...current,error:true,ready:true});return;}
  emit({owner,ids:(data||[]).map(row=>String(row.entity_id)),ready:true,error:false});
 }).catch(()=>{if(current.owner===owner)emit({...current,error:true,ready:true});}).finally(()=>{if(request===task)request=null;});
 request=task;return task;
}
export function useLikedPosts(){
 const account=useLoadLinkAccount();
 const owner=account.user&&!account.user.is_anonymous?account.user.id:"";
 const state=useSyncExternalStore(subscribe,()=>current,()=>empty);
 useEffect(()=>{if(account.ready)void load(owner);},[owner,account.ready]);
 return {owner,authReady:account.ready,ids:state.owner===owner?state.ids:empty.ids,ready:account.ready&&(!owner||state.owner===owner&&state.ready),error:state.owner===owner&&state.error,reload:()=>load(owner,true)};
}
function change(owner:string,id:string,liked:boolean){if(current.owner!==owner)return;emit({...current,ids:liked?[id,...current.ids.filter(x=>x!==id)]:current.ids.filter(x=>x!==id)});}
const pending=new Set<string>();
export async function setListingLiked(owner:string,id:string,liked:boolean){
 const key=owner+":"+id;if(pending.has(key))return;
 pending.add(key);change(owner,id,liked);
 try{
  const {data,error}=await supabase.rpc("loadlink_set_listing_liked",{p_listing_id:id,p_liked:liked});
  if(error||data!==liked)throw Error("Could not update liked posts. Please try again.");
  window.dispatchEvent(new Event("loadlink-liked-listings-updated"));
 }catch(e){change(owner,id,!liked);throw e;}finally{pending.delete(key);}
}

// Each heart subscribes to its own value; a tap does not rerender every listing card.
export function useLikedPost(id:string){
 const account=useLoadLinkAccount();const owner=account.user&&!account.user.is_anonymous?account.user.id:"";
 const liked=useSyncExternalStore(subscribe,()=>current.owner===owner&&current.ids.includes(id),()=>false);
 const ready=useSyncExternalStore(subscribe,()=>!owner||current.owner===owner&&current.ready,()=>false);
 const error=useSyncExternalStore(subscribe,()=>current.owner===owner&&current.error,()=>false);
 useEffect(()=>{if(account.ready)void load(owner);},[owner,account.ready]);
 return {owner,liked,ready:account.ready&&ready,authReady:account.ready,error,reload:()=>load(owner,true)};
}
