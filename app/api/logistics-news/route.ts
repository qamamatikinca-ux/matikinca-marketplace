import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { serverRateLimit } from "@/lib/serverRateLimit";
import { allowedNewsImage, articleImage, freshLogisticsNews, newsFeeds, parseNewsFeed, type NewsItem } from "@/lib/logisticsNews";
import seed from "@/data/logistics-news-seed.json";
export const maxDuration=45;
async function fetchText(url:string,hops=0):Promise<string>{const target=new URL(url);if(hops>3||target.protocol!=="https:"||target.username||target.password||(target.port&&target.port!=="443")||!newsFeeds.some(f=>f.hosts.includes(target.hostname)))throw new Error("Publisher URL rejected");const response=await fetch(target.href,{cache:"no-store",redirect:"manual",headers:{"User-Agent":"LoadLink News/2.0 (+https://matikinca-marketplace.vercel.app)"},signal:AbortSignal.timeout(15000)});if([301,302,303,307,308].includes(response.status)){const next=response.headers.get("location");if(!next)throw new Error("Invalid redirect");return fetchText(new URL(next,target).href,hops+1);}if(!response.ok)throw new Error("Publisher unavailable");const reader=response.body?.getReader();if(!reader)throw new Error("Empty publisher response");const decoder=new TextDecoder();let size=0,text="";while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>2*1024*1024){await reader.cancel();throw new Error("Publisher response too large");}text+=decoder.decode(part.value,{stream:true});}return text+decoder.decode();}
// Validate the actual publisher response, not just the presence of an image URL.
async function hasPublisherPhoto(item:NewsItem):Promise<boolean>{
  if(!allowedNewsImage(item.image))return false;
  try{
    const response=await fetch(item.image,{method:"GET",headers:{Accept:"image/avif,image/webp,image/png,image/jpeg,image/gif,*/*",Range:"bytes=0-4095","User-Agent":"LoadLinkNewsImage/1.1"},redirect:"error",signal:AbortSignal.timeout(6500),cache:"no-store"});
    const contentType=response.headers.get("content-type")||"";
    const size=Number(response.headers.get("content-range")?.split("/").pop()||response.headers.get("content-length")||0);
    const usable=response.ok&&/^image\/(jpeg|png|webp|avif|gif)(;|$)/i.test(contentType)&&(!size||size<=8*1024*1024);
    await response.body?.cancel();
    return usable;
  }catch{return false;}
}
async function photoReady(items:NewsItem[]):Promise<NewsItem[]>{
  const verified=await Promise.all(items.filter(item=>allowedNewsImage(item.image)).map(async item=>({item,ready:await hasPublisherPhoto(item)})));
  return verified.filter(result=>result.ready).map(result=>result.item);
}
const getNews=unstable_cache(async()=>{
  const feeds=await Promise.allSettled(newsFeeds.map(async feed=>parseNewsFeed(await fetchText(feed.url),feed)));
  const candidates=feeds.flatMap((result,index)=>(result.status==="fulfilled" && result.value.length ? result.value : freshLogisticsNews(seed,Date.now(),14).filter(item=>item.source===newsFeeds[index].source)).slice(0,6)).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
  const unique=[...new Map(candidates.map(item=>[item.url,item])).values()];
  const enriched=await Promise.allSettled(unique.slice(0,16).map(async item=>{if(!item.image){try{item.image=articleImage(await fetchText(item.url),item.url)}catch{/* Exclude the story if its publisher photo cannot be found. */}}return item;}));
  const valid=await photoReady(freshLogisticsNews(enriched.flatMap(result=>result.status==="fulfilled"?[result.value]:[]),Date.now(),21));const sources=new Set<string>();const first:NewsItem[]=[];const remaining:NewsItem[]=[];for(const item of valid){if(sources.has(item.source))remaining.push(item);else{sources.add(item.source);first.push(item);}}const items=[...first,...remaining].slice(0,8);
  if(!items.length)return {items:await photoReady(freshLogisticsNews(seed,Date.now(),14).slice(0,8)),updatedAt:new Date().toISOString(),partial:true};
  return {items,updatedAt:new Date().toISOString(),partial:feeds.some(result=>result.status==="rejected" || !result.value.length)};
},["loadlink-trucks-logistics-news-publisher-photo-required-v8"],{revalidate:3600,tags:["logistics-news"]});
export async function GET(request:Request){
  const limited=serverRateLimit(request,"logistics-news",60,60000);if(limited)return limited;
  try{return NextResponse.json({...await getNews(),refreshHours:1},{headers:{"Cache-Control":"public, max-age=300, s-maxage=3600, stale-while-revalidate=3600"}});}
  catch{const items=await photoReady(freshLogisticsNews(seed,Date.now(),14).slice(0,12));return NextResponse.json({items,updatedAt:items[0]?.publishedAt||null,refreshHours:1,stale:true},{headers:{"Cache-Control":"public, max-age=60, s-maxage=300, stale-while-revalidate=3600"}});}
}
