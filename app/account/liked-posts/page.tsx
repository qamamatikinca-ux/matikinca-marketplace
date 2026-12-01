"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import LoadLinkImage from "@/components/LoadLinkImage";
import {loadPublicActivityCatalog} from "@/lib/publicActivityCatalog";
import ListingHeart from "@/components/ListingHeart";
import {useLikedPosts} from "@/lib/likedPosts";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
type Row={id:string;title?:string;city?:string;rate?:string;photos?:string[];user_id?:string;listing_kind?:string};
export default function LikedPosts(){
 const {darkMode,toggleTheme}=useLoadLinkTheme(),saved=useLikedPosts();
 const [rows,setRows]=useState<Row[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{let alive=true;setLoading(true);setFailed(false);loadPublicActivityCatalog(retry>0).then(data=>{if(alive)setRows(data as Row[]);}).catch(()=>{if(alive)setFailed(true);}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[retry]);
 const byId=new Map(rows.map(row=>[row.id,row]));
 return <main className={`min-h-screen ${darkMode?"bg-black text-white":"bg-[#f8f9fa] text-black"}`}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><section className="mx-auto max-w-4xl px-4 py-7"><h1 className="text-2xl font-bold">Liked posts</h1><p className="mt-2 text-sm opacity-70">Jobs, contracts and vehicles you've saved.</p>
 {!saved.authReady||!saved.ready||loading?<div className="mt-6 grid gap-3 sm:grid-cols-2" role="status" aria-label="Loading liked posts">{[0,1].map(i=><div key={i} className="overflow-hidden rounded-xl border border-current/10"><div className="aspect-video animate-pulse bg-current/5"/><div className="space-y-3 p-4"><div className="h-4 w-2/3 rounded bg-current/10"/><div className="h-3 w-1/2 rounded bg-current/5"/></div></div>)}</div>:!saved.owner?<Link href="/login?next=%2Faccount%2Fliked-posts" className="mt-6 inline-flex rounded-xl bg-[#f6b800] px-5 py-3 text-sm font-semibold !text-black">Sign in</Link>:failed||saved.error?<button onClick={()=>{void saved.reload();setRetry(n=>n+1)}} className="mt-6 rounded-xl border border-current/15 px-4 py-3 text-sm">Try again</button>:!saved.ids.length?<div className="mt-8 rounded-xl border border-current/10 p-5"><p className="font-semibold">No liked posts yet</p><p className="mt-1 text-sm opacity-70">Tap the heart on a listing to save it here.</p><Link href="/jobs" className="mt-4 inline-block text-sm font-semibold">Browse listings</Link></div>:<div className="mt-6 grid gap-3 sm:grid-cols-2">{saved.ids.map((id,index)=>{const row=byId.get(id);return <article key={id} className="relative overflow-hidden rounded-xl border border-current/15"><ListingHeart id={id} ownerId={row?.user_id}/>{row?<Link href={`/listing/${id}`} className="block">{row.photos?.[0]?<div className="aspect-video overflow-hidden"><LoadLinkImage src={row.photos[0]} alt="" loading={index<2?"eager":"lazy"} sizes="(max-width: 640px) 100vw, 400px" className="h-full w-full object-cover"/></div>:null}<div className="p-4 pr-16"><p className="text-xs capitalize opacity-65">{row.listing_kind||"Listing"}</p><h2 className="mt-1 font-semibold">{row.title||"Listing"}</h2><p className="mt-1 text-sm opacity-70">{[row.city,row.rate].filter(Boolean).join(" · ")}</p></div></Link>:<div className="p-4 pr-16"><p className="font-semibold">Listing unavailable</p><p className="mt-1 text-sm opacity-70">Remove it using the heart.</p></div>}</article>;})}</div>}
 </section></main>;
}
